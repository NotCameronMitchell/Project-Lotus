/**
 * The Web Audio engine (plan 6.9, SH-01).
 *
 * - One `AudioContext({latencyHint: 'interactive'})`, created lazily and
 *   unlocked on the first `pointerup`/`click` (a resume plus a silent buffer).
 *   Before unlock, cues are dropped, never queued.
 * - At unlock every cue recipe of `sfx.ts` is rendered once per element variant
 *   into an `AudioBuffer` with an `OfflineAudioContext`, in idle chunks.
 *   Budget: ≤ 150 ms of rendering in total and ≤ 3 MB of buffers.
 * - Mixing: 8 voices (the oldest voice of the same cue is stolen), a per-cue
 *   rate limit of 1 per 40 ms (`bud.ability` also plays once per batch), a
 *   master gain from `sfxVolume` (70% under calm motion), and a music bus of
 *   its own that ducks 6 dB under sound effects.
 * - Lifecycle: `navigator.audioSession.type = 'ambient'` where supported, so
 *   game audio mixes with the user's music and respects the silent switch;
 *   suspend when hidden and resume when visible; if `currentTime` stops
 *   advancing for 1 s after a resume (an iOS hang), the context is rebuilt.
 */
import { CALM_VOLUME } from './motion';
import { allCueKeys, resolveCue, SFX_SAMPLE_RATE, Synth, whiteNoise, cueFrames } from './sfx';
import type { CueId, ElementVariant, ResolvedCue } from './sfx';

export const MAX_VOICES = 8;
export const DEFAULT_MIN_GAP_MS = 40;
/** −6 dB. */
export const MUSIC_DUCK_GAIN = 0.5;
export const PRERENDER_BUDGET_MS = 150;
export const BUFFER_BUDGET_BYTES = 3 * 1024 * 1024;
/** How long a context may sit still after a resume before it is rebuilt. */
export const HANG_CHECK_MS = 1000;
/** A batch key is forgotten after this long (batch numbers can restart in a new duel). */
const BATCH_MEMORY_MS = 2000;

/** Slider value (0..1) to linear gain: a gentle curve so the low end of the slider is usable. */
export function volumeToGain(v: number): number {
  const c = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
  return c ** 1.5;
}

/** The master gain for a volume and calm motion (sounds play at 70% under calm motion). */
export function masterGain(volume: number, calm: boolean): number {
  return volumeToGain(volume) * (calm ? CALM_VOLUME : 1);
}

// ---------------------------------------------------------------------------
// Mixer: voices, rate limits and batches (pure, unit-tested)
// ---------------------------------------------------------------------------

export interface Voice {
  id: number;
  /** Buffer key (`card.land.ember`). */
  key: string;
  /** Key the rate limit and batch use (the base id for batch cues, else the buffer key). */
  rateKey: string;
  start: number;
  end: number;
}

export interface Admission {
  voice: Voice;
  /** A voice to stop to make room (the oldest of the same cue, else the oldest). */
  steal: Voice | null;
}

export class Mixer {
  private voices: Voice[] = [];
  private lastAt = new Map<string, number>();
  private lastBatch = new Map<string, { batch: string | number; at: number }>();
  private nextId = 1;

  constructor(readonly maxVoices = MAX_VOICES) {}

  /** Voices still sounding at `now`. */
  active(now: number): Voice[] {
    this.voices = this.voices.filter((v) => v.end > now);
    return this.voices;
  }

  /**
   * Decide whether a cue may play now. Returns null when it is rate-limited or
   * its batch already played.
   */
  admit(
    cue: Pick<ResolvedCue, 'key' | 'base' | 'spec'>,
    now: number,
    { batch, durMs }: { batch?: string | number; durMs: number },
  ): Admission | null {
    const rateKey = cue.spec.batchOnce ? cue.base : cue.key;
    const gap = cue.spec.minGapMs ?? DEFAULT_MIN_GAP_MS;
    const last = this.lastAt.get(rateKey);
    if (last !== undefined && now - last < gap) return null;
    if (cue.spec.batchOnce && batch !== undefined) {
      const prev = this.lastBatch.get(rateKey);
      if (prev && prev.batch === batch && now - prev.at < BATCH_MEMORY_MS) return null;
    }
    const live = this.active(now);
    let steal: Voice | null = null;
    if (live.length >= this.maxVoices) {
      steal = live.find((v) => v.key === cue.key) ?? live[0];
      this.voices = live.filter((v) => v !== steal);
    }
    const voice: Voice = { id: this.nextId++, key: cue.key, rateKey, start: now, end: now + durMs };
    this.voices.push(voice);
    this.lastAt.set(rateKey, now);
    if (cue.spec.batchOnce && batch !== undefined) this.lastBatch.set(rateKey, { batch, at: now });
    return { voice, steal };
  }

  /** A voice ended or was stopped. */
  release(id: number): void {
    this.voices = this.voices.filter((v) => v.id !== id);
  }

  clear(): void {
    this.voices = [];
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

let noiseCache: { rate: number; data: Float32Array } | null = null;
/** One second of the seeded noise, computed once per sample rate. */
function noiseFor(rate: number): Float32Array {
  if (!noiseCache || noiseCache.rate !== rate) noiseCache = { rate, data: whiteNoise(rate) };
  return noiseCache.data;
}

/** Cues rendered together in one offline context, one per channel. */
export const MAX_CUES_PER_CHUNK = 12;

/**
 * Render up to 12 cues at once: each cue gets its own channel of one
 * multichannel `OfflineAudioContext` (through a channel merger), all starting
 * at 0, so no node sits idle through another cue's time. Each channel becomes
 * the cue's buffer, normalised to the cue's peak level.
 */
export async function renderCues(
  cues: ResolvedCue[],
  createOffline: (channels: number, frames: number, sampleRate: number) => OfflineAudioContext,
  sampleRate = SFX_SAMPLE_RATE,
): Promise<Map<string, AudioBuffer>> {
  if (cues.length > MAX_CUES_PER_CHUNK) throw new Error(`renderCues: at most ${MAX_CUES_PER_CHUNK} cues at once`);
  const out = new Map<string, AudioBuffer>();
  if (!cues.length) return out;
  const frames = Math.max(1, ...cues.map((c) => cueFrames(c.spec, sampleRate)));
  const n = cues.length;
  const ctx = createOffline(n, frames, sampleRate);
  ctx.destination.channelInterpretation = 'discrete';
  const noise = ctx.createBuffer(1, sampleRate, sampleRate);
  noise.getChannelData(0).set(noiseFor(sampleRate));
  const merger = ctx.createChannelMerger(n);
  merger.connect(ctx.destination);
  cues.forEach((c, i) => {
    const bus = ctx.createGain();
    bus.channelCount = 1;
    bus.channelCountMode = 'explicit';
    bus.connect(merger, 0, i);
    c.spec.render(new Synth(ctx, bus, 0, noise), c.variant ?? 'none');
  });
  const rendered = await ctx.startRendering();
  cues.forEach((c, i) => {
    const len = cueFrames(c.spec, sampleRate);
    const src = rendered.getChannelData(i);
    let peak = 0;
    for (let k = 0; k < len; k++) peak = Math.max(peak, Math.abs(src[k]));
    const scale = peak > 1e-6 ? c.spec.level / peak : 0;
    const buf = ctx.createBuffer(1, len, sampleRate);
    const dst = buf.getChannelData(0);
    for (let k = 0; k < len; k++) dst[k] = src[k] * scale;
    // Soften the last 5 ms so a cut tail never clicks (and loops join cleanly).
    const fade = Math.min(len, Math.ceil(0.005 * sampleRate));
    for (let k = 0; k < fade; k++) dst[len - 1 - k] *= k / fade;
    out.set(c.key, buf);
  });
  return out;
}

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

/** What the engine needs from the platform (injectable for tests). */
export interface AudioPlatform {
  createContext(): AudioContext | null;
  createOffline(channels: number, frames: number, sampleRate: number): OfflineAudioContext;
  now(): number;
  /** Run in an idle moment (requestIdleCallback where it exists). */
  idle(cb: () => void): void;
  later(cb: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
  hidden(): boolean;
  /** `navigator.audioSession.type = 'ambient'` where supported. */
  ambientSession(): void;
  onVisibility(cb: () => void): void;
}

export interface PlayOptions {
  /** Element timbre for `bud.ability`. */
  el?: ElementVariant;
  /** Batch key: a batch of copies plays `bud.ability` once. */
  batch?: string | number;
  /** Playback rate (pitch); see `hitRate`. */
  rate?: number;
  /** Extra gain for this play (0..1). */
  gain?: number;
}

export interface CueHandle {
  stop(): void;
}

export interface AudioStats {
  supported: boolean;
  unlocked: boolean;
  state: string;
  sampleRate: number;
  /** Total time spent rendering cues (ms). */
  prerenderMs: number;
  rendered: number;
  total: number;
  bufferBytes: number;
  ready: boolean;
  voices: number;
  played: number;
  dropped: number;
  rebuilds: number;
  renderErrors: number;
}

interface LiveVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private queue: ResolvedCue[] = [];
  private rendering = false;
  private renderScheduled = false;
  private mixer = new Mixer();
  private live = new Map<number, LiveVoice>();
  private volume = 0.7;
  private calm = false;
  private duckUntil = 0;
  private hangTimer: unknown = null;
  private readyWaiters: Array<() => void> = [];
  private listening = false;
  private s = { prerenderMs: 0, played: 0, dropped: 0, rebuilds: 0, renderErrors: 0, supported: true };

  constructor(private readonly platform: AudioPlatform) {}

  // ---- settings ---------------------------------------------------------------

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
    this.applyGain();
  }

  setCalm(calm: boolean): void {
    this.calm = calm;
    this.applyGain();
  }

  private applyGain(): void {
    if (this.sfxBus && this.ctx)
      this.sfxBus.gain.setTargetAtTime(masterGain(this.volume, this.calm), this.ctx.currentTime, 0.015);
  }

  // ---- unlock and lifecycle -----------------------------------------------------

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  /**
   * Create and unlock the context. Call from a `pointerup`/`click` handler (the
   * app installs one); later calls only resume a context that stopped.
   */
  unlock(): void {
    if (this.ctx) {
      this.resume();
      return;
    }
    this.platform.ambientSession();
    let ctx: AudioContext | null = null;
    try {
      ctx = this.platform.createContext();
    } catch {
      ctx = null;
    }
    if (!ctx) {
      this.s.supported = false;
      return;
    }
    this.ctx = ctx;
    this.buildGraph();
    this.resume();
    try {
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      /* the resume alone is enough on most browsers */
    }
    if (!this.listening) {
      this.listening = true;
      this.platform.onVisibility(() => this.onVisibility());
    }
    this.prerender();
  }

  private buildGraph(): void {
    const ctx = this.ctx!;
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = masterGain(this.volume, this.calm);
    this.sfxBus.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 1;
    this.musicBus.connect(ctx.destination);
  }

  /** Resume a suspended or interrupted context (from a gesture), and watch for the iOS hang. */
  resume(): void {
    const ctx = this.ctx;
    if (!ctx || this.platform.hidden()) return;
    if (ctx.state === 'running') return;
    try {
      void ctx.resume().catch(() => {});
    } catch {
      /* ignore */
    }
    this.watchHang();
  }

  private watchHang(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.hangTimer !== null) this.platform.cancel(this.hangTimer);
    const t = ctx.currentTime;
    this.hangTimer = this.platform.later(() => {
      this.hangTimer = null;
      if (this.ctx !== ctx || this.platform.hidden()) return;
      if (ctx.currentTime === t) this.rebuild();
    }, HANG_CHECK_MS);
  }

  private onVisibility(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.platform.hidden()) {
      if (this.hangTimer !== null) this.platform.cancel(this.hangTimer);
      this.hangTimer = null;
      this.stopAll();
      try {
        void ctx.suspend().catch(() => {});
      } catch {
        /* ignore */
      }
    } else {
      try {
        void ctx.resume().catch(() => {});
      } catch {
        /* ignore */
      }
      this.watchHang();
    }
  }

  /** Replace a hung context (buffers are context-free and are kept). */
  private rebuild(): void {
    const old = this.ctx;
    this.stopAll();
    try {
      void old?.close().catch(() => {});
    } catch {
      /* ignore */
    }
    let ctx: AudioContext | null = null;
    try {
      ctx = this.platform.createContext();
    } catch {
      ctx = null;
    }
    this.ctx = ctx;
    this.s.rebuilds += 1;
    if (!ctx) return;
    this.buildGraph();
    try {
      void ctx.resume().catch(() => {});
    } catch {
      /* the next gesture resumes it */
    }
  }

  // ---- prerender ----------------------------------------------------------------

  /** Queue every cue that has no buffer yet and render in idle chunks. */
  prerender(): void {
    const have = new Set([...this.buffers.keys(), ...this.queue.map((c) => c.key)]);
    for (const c of allCueKeys()) if (!have.has(c.key)) this.queue.push(c);
    // Shortest first: the taps come first, and cues of a chunk share one length.
    this.queue.sort((a, b) => a.spec.dur - b.spec.dur);
    this.scheduleChunk();
  }

  private scheduleChunk(): void {
    if (this.rendering || this.renderScheduled) return;
    if (!this.queue.length) {
      this.flushReady();
      return;
    }
    this.renderScheduled = true;
    this.platform.idle(() => {
      this.renderScheduled = false;
      void this.renderChunk();
    });
  }

  private async renderChunk(): Promise<void> {
    if (this.rendering || !this.queue.length) return;
    this.rendering = true;
    const chunk = this.queue.splice(0, MAX_CUES_PER_CHUNK);
    const t0 = this.platform.now();
    try {
      const bufs = await renderCues(chunk, (ch, f, r) => this.platform.createOffline(ch, f, r));
      for (const [k, b] of bufs) this.buffers.set(k, b);
    } catch (err) {
      this.s.renderErrors += 1;
      if (this.s.renderErrors === 1) console.warn('[lotus] sound rendering failed; continuing without these cues', err);
    }
    this.s.prerenderMs += this.platform.now() - t0;
    this.rendering = false;
    this.scheduleChunk();
  }

  /** Move a cue to the front of the render queue (it was asked for before it was ready). */
  private prioritize(c: ResolvedCue): void {
    const i = this.queue.findIndex((q) => q.key === c.key);
    if (i > 0) this.queue.unshift(...this.queue.splice(i, 1));
  }

  private flushReady(): void {
    const w = this.readyWaiters;
    this.readyWaiters = [];
    for (const f of w) f();
  }

  /** Resolves once every cue is rendered (or rendering gave up). Never resolves before unlock. */
  whenReady(): Promise<void> {
    if (this.ctx && !this.queue.length && !this.rendering) return Promise.resolve();
    return new Promise((resolve) => this.readyWaiters.push(resolve));
  }

  // ---- playing ---------------------------------------------------------------------

  /**
   * Play a cue. Returns a handle, or null when the cue was dropped (not
   * unlocked yet, hidden, muted, not rendered yet, rate-limited or a repeat of
   * its batch).
   */
  play(id: CueId, opts: PlayOptions = {}): CueHandle | null {
    const c = resolveCue(id, opts.el);
    const ctx = this.ctx;
    if (!c || !ctx || !this.sfxBus || this.volume <= 0 || this.platform.hidden()) return this.drop();
    if (ctx.state !== 'running') {
      // Nudge it, but leave hang checks to gestures and visibility changes, so a
      // context the browser keeps suspended is never rebuilt over and over.
      try {
        void ctx.resume().catch(() => {});
      } catch {
        /* ignore */
      }
      return this.drop();
    }
    const buf = this.buffers.get(c.key);
    if (!buf) {
      this.prioritize(c);
      return this.drop();
    }
    const rate = opts.rate && opts.rate > 0 ? opts.rate : 1;
    const loop = !!c.spec.loop;
    const durMs = loop ? Number.POSITIVE_INFINITY : (buf.duration / rate) * 1000;
    const now = this.platform.now();
    const adm = this.mixer.admit(c, now, { batch: opts.batch, durMs });
    if (!adm) return this.drop();
    if (adm.steal) this.stopVoice(adm.steal.id);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.loop = loop;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, opts.gain ?? 1));
    src.connect(gain);
    gain.connect(this.sfxBus);
    const id_ = adm.voice.id;
    src.onended = () => this.cleanup(id_);
    src.start(ctx.currentTime);
    this.live.set(id_, { src, gain });
    this.s.played += 1;
    this.duck(loop ? 0 : durMs);
    return { stop: () => this.stopVoice(id_) };
  }

  private drop(): null {
    this.s.dropped += 1;
    return null;
  }

  private cleanup(id: number): void {
    const v = this.live.get(id);
    this.live.delete(id);
    this.mixer.release(id);
    if (!v) return;
    try {
      v.src.disconnect();
      v.gain.disconnect();
    } catch {
      /* already disconnected */
    }
  }

  private stopVoice(id: number): void {
    const v = this.live.get(id);
    const ctx = this.ctx;
    if (!v || !ctx) {
      this.mixer.release(id);
      return;
    }
    try {
      const t = ctx.currentTime;
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setValueAtTime(v.gain.gain.value, t);
      v.gain.gain.linearRampToValueAtTime(0, t + 0.012);
      v.src.stop(t + 0.015);
    } catch {
      this.cleanup(id);
    }
    this.mixer.release(id);
  }

  private stopAll(): void {
    for (const id of [...this.live.keys()]) this.stopVoice(id);
    this.mixer.clear();
  }

  /** Duck the music bus 6 dB while sound effects play. */
  private duck(durMs: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const t = ctx.currentTime;
    this.duckUntil = Math.max(this.duckUntil, t + Math.min(durMs, 2000) / 1000 + 0.08);
    const g = this.musicBus.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(MUSIC_DUCK_GAIN, t, 0.02);
    g.setTargetAtTime(1, this.duckUntil, 0.15);
  }

  /** The music bus (for SH-07's ambient bed); null before unlock. */
  music(): GainNode | null {
    return this.musicBus;
  }

  /** The live context (null before unlock). */
  context(): AudioContext | null {
    return this.ctx;
  }

  stats(): AudioStats {
    let bytes = 0;
    for (const b of this.buffers.values()) bytes += b.length * b.numberOfChannels * 4;
    const total = allCueKeys().length;
    return {
      supported: this.s.supported,
      unlocked: this.ctx !== null,
      state: this.ctx?.state ?? 'locked',
      sampleRate: SFX_SAMPLE_RATE,
      prerenderMs: Math.round(this.s.prerenderMs * 10) / 10,
      rendered: this.buffers.size,
      total,
      bufferBytes: bytes,
      ready: this.ctx !== null && !this.queue.length && !this.rendering,
      voices: this.mixer.active(this.platform.now()).length,
      played: this.s.played,
      dropped: this.s.dropped,
      rebuilds: this.s.rebuilds,
      renderErrors: this.s.renderErrors,
    };
  }
}

// ---------------------------------------------------------------------------
// The browser platform
// ---------------------------------------------------------------------------

type AudioCtor = new (opts?: AudioContextOptions) => AudioContext;

export const browserAudioPlatform: AudioPlatform = {
  createContext: () => {
    if (typeof window === 'undefined') return null;
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) as
      | AudioCtor
      | undefined;
    return AC ? new AC({ latencyHint: 'interactive' }) : null;
  },
  createOffline: (channels, frames, sampleRate) => new OfflineAudioContext(channels, frames, sampleRate),
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  idle: (cb) => {
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(cb, { timeout: 200 });
    else setTimeout(cb, 16);
  },
  later: (cb, ms) => setTimeout(cb, ms),
  cancel: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  hidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  ambientSession: () => {
    try {
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';
    } catch {
      /* not supported */
    }
  },
  onVisibility: (cb) => {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', cb);
  },
};

/** The app's audio engine. */
export const audio = new AudioEngine(browserAudioPlatform);

/** Play a sound cue (dropped before the first tap and when sound is off). */
export function playCue(id: CueId, opts?: PlayOptions): CueHandle | null {
  return audio.play(id, opts);
}
