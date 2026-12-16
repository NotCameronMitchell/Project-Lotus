import { describe, expect, it } from 'vitest';
import { newMeta, normalizeMeta } from '../../run/meta';
import {
  AudioEngine,
  BUFFER_BUDGET_BYTES,
  HANG_CHECK_MS,
  MAX_CUES_PER_CHUNK,
  MAX_VOICES,
  Mixer,
  MUSIC_DUCK_GAIN,
  masterGain,
  renderCues,
  volumeToGain,
} from './audio';
import type { AudioPlatform } from './audio';
import {
  detectHapticEnv,
  HAPTIC_MAP,
  HAPTIC_PATTERN_NAMES,
  HAPTIC_PATTERNS,
  Haptics,
  hapticPath,
  hapticsNote,
  HAPTICS_IOS_NOTE,
  iosMajorFromUA,
  iosTicks,
  IOS_DOUBLE_TICK_MS,
} from './haptics';
import type { HapticEnv, HapticHost } from './haptics';
import { applyFeelSettings, feelState, music, MUSIC_AVAILABLE, onFeelChange } from './index';
import { MusicPlayer, MUSIC_LEVEL, TICK_MS } from './music';
import {
  animSpeed,
  CALM_VOLUME,
  cssAnimFactor,
  DAMAGE_POP,
  decayTrauma,
  EASE,
  exitMs,
  hitStopMs,
  isCalm,
  linearPeak,
  MOTION_MS,
  motionVars,
  shakeAmplitude,
  tokenMs,
  traumaFor,
} from './motion';
import {
  allCueIds,
  allCueKeys,
  CUE_SPECS,
  cueFrames,
  ELEMENT_FAMILIES,
  ELEMENT_VARIANTS,
  hitRate,
  isPentatonic,
  note,
  resolveCue,
  SFX_SAMPLE_RATE,
  Synth,
  totalBufferBytes,
  whiteNoise,
} from './sfx';
import type { CueId, ResolvedCue } from './sfx';

// ---------------------------------------------------------------------------
// A small fake of the Web Audio API: records what recipes and the engine build.
// ---------------------------------------------------------------------------

class FakeParam {
  value = 0;
  events: Array<{ kind: string; v: number; t: number }> = [];
  private push(kind: string, v: number, t: number) {
    if (!Number.isFinite(v) || !Number.isFinite(t)) throw new Error(`${kind}: non-finite ${v} @ ${t}`);
    if (kind === 'exp' && v <= 0) throw new Error('exponential ramp to a value ≤ 0');
    this.events.push({ kind, v, t });
    return this;
  }
  setValueAtTime(v: number, t: number) {
    return this.push('set', v, t);
  }
  linearRampToValueAtTime(v: number, t: number) {
    return this.push('lin', v, t);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    return this.push('exp', v, t);
  }
  setTargetAtTime(v: number, t: number, _c: number) {
    return this.push('target', v, t);
  }
  cancelScheduledValues(t: number) {
    return this.push('cancel', 0, t);
  }
}

class FakeNode {
  out: Array<{ node: FakeNode; input: number }> = [];
  channelCount = 2;
  channelCountMode = 'max';
  channelInterpretation = 'speakers';
  disconnected = false;
  constructor(readonly ctx: FakeContext) {
    ctx.nodes.push(this);
  }
  connect(node: FakeNode, _output = 0, input = 0) {
    this.out.push({ node, input });
    return node;
  }
  disconnect() {
    this.disconnected = true;
  }
}

class FakeSource extends FakeNode {
  startAt: number | null = null;
  stopAt: number | null = null;
  onended: (() => void) | null = null;
  start(t = 0) {
    this.startAt = t;
  }
  stop(t = 0) {
    this.stopAt = t;
  }
}

class FakeOsc extends FakeSource {
  type = 'sine';
  frequency = new FakeParam();
  wave: unknown = null;
  setPeriodicWave(w: unknown) {
    this.wave = w;
    this.type = 'custom';
  }
}

class FakeBufferSource extends FakeSource {
  buffer: FakeBuffer | null = null;
  loop = false;
  playbackRate = new FakeParam();
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeBiquad extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakeBuffer {
  private data: Float32Array[];
  constructor(
    readonly numberOfChannels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  get duration() {
    return this.length / this.sampleRate;
  }
  getChannelData(i: number) {
    return this.data[i];
  }
}

class FakeContext {
  nodes: FakeNode[] = [];
  currentTime = 0;
  state = 'running';
  sampleRate = 48000;
  closed = false;
  destination: FakeNode;
  constructor() {
    this.destination = new FakeNode(this);
  }
  createOscillator() {
    return new FakeOsc(this);
  }
  createGain() {
    const g = new FakeGain(this);
    g.gain.value = 1;
    return g;
  }
  createBiquadFilter() {
    return new FakeBiquad(this);
  }
  createBufferSource() {
    return new FakeBufferSource(this);
  }
  createPeriodicWave(real: Float32Array, imag: Float32Array) {
    if (real.length !== imag.length) throw new Error('periodic wave arrays differ in length');
    return { real, imag };
  }
  createChannelMerger(_n: number) {
    return new FakeNode(this);
  }
  createBuffer(ch: number, len: number, rate: number) {
    return new FakeBuffer(ch, len, rate);
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  close() {
    this.closed = true;
    this.state = 'closed';
    return Promise.resolve();
  }
}

class FakeOffline extends FakeContext {
  constructor(
    readonly channels: number,
    readonly frames: number,
    rate: number,
  ) {
    super();
    this.sampleRate = rate;
  }
  startRendering() {
    const b = new FakeBuffer(this.channels, this.frames, this.sampleRate);
    // Something non-silent in every channel, so normalisation has a peak to scale.
    for (let c = 0; c < this.channels; c++) b.getChannelData(c).fill(0.25);
    return Promise.resolve(b);
  }
}

/** A recipe's nodes, built into a fake context. */
function build(r: ResolvedCue) {
  const ctx = new FakeContext();
  const out = new FakeGain(ctx);
  const noise = new FakeBuffer(1, SFX_SAMPLE_RATE, SFX_SAMPLE_RATE);
  const s = new Synth(ctx as unknown as BaseAudioContext, out as unknown as AudioNode, 0, noise as unknown as AudioBuffer);
  r.spec.render(s, r.variant ?? 'none');
  return { ctx, out, s };
}

class FakePlatform implements AudioPlatform {
  t = 0;
  isHidden = false;
  contexts: FakeContext[] = [];
  offline: FakeOffline[] = [];
  idleQueue: Array<() => void> = [];
  timers: Array<{ at: number; cb: () => void; id: number }> = [];
  visibility: Array<() => void> = [];
  ambient = 0;
  private nextTimer = 1;
  createContext() {
    const c = new FakeContext();
    this.contexts.push(c);
    return c as unknown as AudioContext;
  }
  createOffline(channels: number, frames: number, rate: number) {
    const o = new FakeOffline(channels, frames, rate);
    this.offline.push(o);
    return o as unknown as OfflineAudioContext;
  }
  now() {
    return this.t;
  }
  idle(cb: () => void) {
    this.idleQueue.push(cb);
  }
  later(cb: () => void, ms: number) {
    const id = this.nextTimer++;
    this.timers.push({ at: this.t + ms, cb, id });
    return id;
  }
  cancel(h: unknown) {
    this.timers = this.timers.filter((t) => t.id !== h);
  }
  hidden() {
    return this.isHidden;
  }
  ambientSession() {
    this.ambient += 1;
  }
  onVisibility(cb: () => void) {
    this.visibility.push(cb);
  }
  advance(ms: number) {
    this.t += ms;
    const due = this.timers.filter((t) => t.at <= this.t);
    this.timers = this.timers.filter((t) => t.at > this.t);
    for (const t of due) t.cb();
  }
  /** Run idle callbacks (and the renders they start) until nothing is left. */
  async drainIdle() {
    for (let i = 0; i < 100 && this.idleQueue.length; i++) {
      const q = this.idleQueue.splice(0);
      for (const cb of q) cb();
      for (let k = 0; k < 5; k++) await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  setVisibility(hidden: boolean) {
    this.isHidden = hidden;
    for (const cb of this.visibility) cb();
  }
}

async function readyEngine() {
  const p = new FakePlatform();
  const e = new AudioEngine(p);
  e.unlock();
  await p.drainIdle();
  return { p, e, ctx: p.contexts[0] };
}

const sourcesOf = (ctx: FakeContext) =>
  ctx.nodes.filter((n): n is FakeBufferSource => n instanceof FakeBufferSource && n.buffer !== null && n.buffer.length > 1);

// ---------------------------------------------------------------------------
// Motion (6.8)
// ---------------------------------------------------------------------------

describe('motion tokens', () => {
  it('has the 6.8 timings', () => {
    expect(MOTION_MS).toEqual({ press: 80, quick: 150, base: 250, move: 350, slow: 500, beat: 300, hold: 800 });
  });

  it('fast animations halve every token except hold (500) and beat (300)', () => {
    const fast = { fast: true };
    expect(tokenMs('press', fast)).toBe(40);
    expect(tokenMs('quick', fast)).toBe(75);
    expect(tokenMs('base', fast)).toBe(125);
    expect(tokenMs('move', fast)).toBe(175);
    expect(tokenMs('slow', fast)).toBe(250);
    expect(tokenMs('hold', fast)).toBe(500);
    expect(tokenMs('beat', fast)).toBe(300);
    expect(tokenMs('beat', { fast: false })).toBe(300);
    expect(tokenMs('hold', { fast: false })).toBe(800);
  });

  it('exits run at 0.8× the enter time', () => {
    expect(exitMs(250)).toBe(200);
    expect(exitMs(350)).toBe(280);
  });

  it('exposes the tokens as --t-* custom properties', () => {
    const v = motionVars({ fast: false });
    expect(v['--t-press']).toBe('80ms');
    expect(v['--t-quick']).toBe('150ms');
    expect(v['--t-base']).toBe('250ms');
    expect(v['--t-move']).toBe('350ms');
    expect(v['--t-slow']).toBe('500ms');
    expect(motionVars({ fast: true })['--t-slow']).toBe('250ms');
  });

  it('calm motion: on, or system with reduced motion; durations at 0.2', () => {
    expect(isCalm('on', false)).toBe(true);
    expect(isCalm('system', true)).toBe(true);
    expect(isCalm('system', false)).toBe(false);
    expect(isCalm('off', true)).toBe(false);
    expect(animSpeed({ fast: false, calm: false })).toBe(1);
    expect(animSpeed({ fast: true, calm: false })).toBe(0.5);
    expect(animSpeed({ fast: true, calm: true })).toBe(0.2);
    expect(cssAnimFactor({ fast: false, calm: true })).toBeLessThan(0.05);
    expect(cssAnimFactor({ fast: true, calm: false })).toBe(0.5);
  });

  it('easing curves, with a spring overshoot of at most 6%', () => {
    expect(EASE.enter).toBe('cubic-bezier(0.16, 1, 0.3, 1)');
    expect(EASE.exit).toBe('cubic-bezier(0.7, 0, 0.84, 0)');
    expect(EASE.move).toBe('cubic-bezier(0.65, 0, 0.35, 1)');
    const peak = linearPeak(EASE.spring);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(1.06);
  });

  it('hit-stop is 40 + 12 × damage, capped at 100, and off under calm motion', () => {
    expect(hitStopMs(1)).toBe(52);
    expect(hitStopMs(5)).toBe(100);
    expect(hitStopMs(9)).toBe(100);
    expect(hitStopMs(0)).toBe(0);
    expect(hitStopMs(3, true)).toBe(0);
  });

  it('shake trauma by damage, its amplitude and decay', () => {
    expect(traumaFor(4)).toBe(0);
    expect(traumaFor(5)).toBe(0.3);
    expect(traumaFor(7)).toBe(0.3);
    expect(traumaFor(8)).toBe(0.5);
    expect(traumaFor(11)).toBe(0.5);
    expect(traumaFor(12)).toBe(0.8);
    expect(traumaFor(2, { lethal: true })).toBe(0.8);
    expect(traumaFor(12, { calm: true })).toBe(0);
    const a = shakeAmplitude(0.5);
    expect(a.px).toBeCloseTo(1.5);
    expect(a.deg).toBeCloseTo(0.375);
    expect(shakeAmplitude(1)).toEqual({ px: 6, deg: 1.5 });
    expect(decayTrauma(0.8, 200)).toBeCloseTo(0.5);
    expect(decayTrauma(0.3, 1000)).toBe(0);
    expect(DAMAGE_POP.popMs).toBe(180);
  });
});

// ---------------------------------------------------------------------------
// Haptics (6.11, SH-04, SH-06)
// ---------------------------------------------------------------------------

const IOS18 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IOS17_4 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const IOS16 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const DESKTOP_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

function fakeHost(env: HapticEnv, activated = true) {
  const calls: string[] = [];
  const later: Array<{ fn: () => void; ms: number }> = [];
  const host: HapticHost = {
    env: () => env,
    tick: () => calls.push('tick'),
    vibrate: (p) => calls.push(`vibrate:${JSON.stringify(p)}`),
    activated: () => activated,
    later: (fn, ms) => later.push({ fn, ms }),
  };
  return { host, calls, later };
}

describe('haptics', () => {
  it('names the six patterns with the 6.11 vibration timings', () => {
    expect(HAPTIC_PATTERN_NAMES).toEqual(['light', 'medium', 'heavy', 'success', 'warning', 'alert']);
    expect(HAPTIC_PATTERNS).toEqual({
      light: 10,
      medium: 20,
      heavy: 35,
      success: [12, 40, 18],
      warning: [8, 30, 8],
      alert: [15, 60, 15],
    });
  });

  it('maps every 6.11 moment, round 2 included, to a known pattern', () => {
    for (const p of Object.values(HAPTIC_MAP)) expect(HAPTIC_PATTERN_NAMES).toContain(p);
    expect(HAPTIC_MAP['card.lift']).toBe('light');
    expect(HAPTIC_MAP['card.land']).toBe('medium');
    expect(HAPTIC_MAP['card.invalid']).toBe('warning');
    expect(HAPTIC_MAP['budding.wake']).toBe('alert');
    expect(HAPTIC_MAP['bud.unfurl']).toBe('light');
    expect(HAPTIC_MAP['bud.nip']).toBe('medium');
    expect(HAPTIC_MAP['spirit.fall']).toBe('medium');
    expect(HAPTIC_MAP['damage.big']).toBe('heavy');
    expect(HAPTIC_MAP['combat.attack']).toBe('medium');
    expect(HAPTIC_MAP['combat.block']).toBe('light');
    expect(HAPTIC_MAP['duel.win']).toBe('success');
    expect(HAPTIC_MAP['duel.lose']).toBe('heavy');
    expect(HAPTIC_MAP['draft.take']).toBe('medium');
    expect(HAPTIC_MAP.unlock).toBe('success');
    expect(HAPTIC_MAP['order.pick']).toBe('light');
    expect(HAPTIC_MAP['order.drop']).toBe('light');
    expect(HAPTIC_MAP['choice.letBud']).toBe('light');
    expect(HAPTIC_MAP['choice.stake']).toBe('medium');
    expect(HAPTIC_MAP['choice.dontStake']).toBe('light');
    expect(HAPTIC_MAP['choice.aim']).toBe('medium');
  });

  it('reads the iOS version from the user agent', () => {
    expect(iosMajorFromUA(IOS18)).toBe(18);
    expect(iosMajorFromUA(IOS17_4)).toBe(17);
    expect(iosMajorFromUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.2 Safari/605.1.15')).toBe(18);
    expect(iosMajorFromUA('Mozilla/5.0 (X11; Linux x86_64) Safari/605.1.15')).toBeNull();
  });

  it('picks the iOS switch path on iOS 18+, vibration on Android, nothing elsewhere', () => {
    expect(hapticPath(detectHapticEnv({ userAgent: IOS18, maxTouchPoints: 5 }, true))).toBe('ios');
    expect(hapticPath(detectHapticEnv({ userAgent: IOS17_4, maxTouchPoints: 5 }, true))).toBe('none');
    expect(hapticPath(detectHapticEnv({ userAgent: IOS16, maxTouchPoints: 5 }, false))).toBe('none');
    expect(hapticPath(detectHapticEnv({ userAgent: ANDROID, vibrate: () => true }, false))).toBe('vibrate');
    // A desktop browser with the switch control is not an iPhone: no-op.
    expect(hapticPath(detectHapticEnv({ userAgent: DESKTOP_SAFARI, platform: 'MacIntel', maxTouchPoints: 0 }, true))).toBe(
      'none',
    );
    // iPadOS asks for the desktop site but has touch points: iOS, version from Version/.
    const ipad = detectHapticEnv({ userAgent: DESKTOP_SAFARI, platform: 'MacIntel', maxTouchPoints: 5 }, true);
    expect(ipad.ios).toBe(true);
    expect(hapticPath(ipad)).toBe('ios');
    // No readable version: trust the feature test.
    expect(hapticPath({ ios: true, iosMajor: null, switchControl: true, vibrate: false })).toBe('ios');
  });

  it('says "Haptics need iOS 18 or later" on an iPhone without the switch path, and nothing elsewhere', () => {
    expect(HAPTICS_IOS_NOTE).toBe('Haptics need iOS 18 or later');
    expect(hapticsNote(detectHapticEnv({ userAgent: IOS16, maxTouchPoints: 5 }, false))).toBe(HAPTICS_IOS_NOTE);
    expect(hapticsNote(detectHapticEnv({ userAgent: IOS17_4, maxTouchPoints: 5 }, true))).toBe(HAPTICS_IOS_NOTE);
    expect(hapticsNote(detectHapticEnv({ userAgent: IOS18, maxTouchPoints: 5 }, true))).toBeNull();
    expect(hapticsNote(detectHapticEnv({ userAgent: ANDROID, vibrate: () => true }, false))).toBeNull();
    expect(hapticsNote(detectHapticEnv({ userAgent: DESKTOP_SAFARI }, true))).toBeNull();
  });

  it('iOS: one tick inside the call (the gesture), two ticks 60 ms apart for success', () => {
    const { host, calls, later } = fakeHost({ ios: true, iosMajor: 18, switchControl: true, vibrate: false });
    const h = new Haptics(host);
    expect(h.buzz('medium')).toEqual({ path: 'ios', played: true });
    expect(calls).toEqual(['tick']);
    expect(later).toHaveLength(0);
    calls.length = 0;
    h.buzz('success');
    expect(calls).toEqual(['tick']); // the first tick is synchronous, inside the tap
    expect(later).toEqual([{ fn: expect.any(Function), ms: IOS_DOUBLE_TICK_MS }]);
    later[0].fn();
    expect(calls).toEqual(['tick', 'tick']);
    for (const n of HAPTIC_PATTERN_NAMES) expect(iosTicks(n)).toBe(n === 'success' ? 2 : 1);
  });

  it('Android: vibrates the pattern, only after the first user activation', () => {
    const env = { ios: false, iosMajor: null, switchControl: false, vibrate: true };
    const before = fakeHost(env, false);
    expect(new Haptics(before.host).buzz('success').played).toBe(false);
    expect(before.calls).toEqual([]);
    const after = fakeHost(env, true);
    const h = new Haptics(after.host);
    h.buzz('success');
    h.buzz('heavy');
    expect(after.calls).toEqual(['vibrate:[12,40,18]', 'vibrate:35']);
  });

  it('is silent when the setting is off (unless forced by the sound board) and a no-op without a path', () => {
    const ios = fakeHost({ ios: true, iosMajor: 18, switchControl: true, vibrate: false });
    const h = new Haptics(ios.host);
    h.setEnabled(false);
    expect(h.buzz('heavy').played).toBe(false);
    expect(ios.calls).toEqual([]);
    expect(h.buzz('heavy', { force: true }).played).toBe(true);
    const none = fakeHost({ ios: false, iosMajor: null, switchControl: true, vibrate: false });
    expect(new Haptics(none.host).buzz('light')).toEqual({ path: 'none', played: false });
    expect(none.calls).toEqual([]);
  });

  it('never throws out of a tap when the platform refuses', () => {
    const h = new Haptics({
      env: () => ({ ios: false, iosMajor: null, switchControl: false, vibrate: true }),
      tick: () => {},
      vibrate: () => {
        throw new Error('blocked');
      },
      activated: () => true,
      later: () => {},
    });
    expect(h.buzz('light').played).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Cues (6.10)
// ---------------------------------------------------------------------------

/** Every id of 6.10, with `<el>` for the element families. */
const PLAN_CUES = [
  'ui.tap',
  'ui.back',
  'ui.invalid',
  'ui.toggle',
  'card.lift',
  'card.flick',
  'card.land.<el>',
  'card.cast.<el>',
  'shrine.play',
  'energy.gain',
  'bud.close',
  'bud.slipin',
  'bud.unfurl',
  'bud.nip',
  'bud.drop',
  'bud.stake',
  'budding.alert',
  'spur.use',
  'bud.ability',
  'choice.open',
  'combat.attack',
  'combat.block',
  'combat.thicket',
  'combat.hit.spirit',
  'combat.hit.player',
  'spirit.fall.<el>',
  'heal',
  'buff',
  'debuff',
  'turn.mine',
  'turn.theirs',
  'window.rustle',
  'window.dusk',
  'duel.win',
  'duel.lose',
  'lethal.loop',
  'extraTurn',
  'wheel',
  'wilt',
  'draft.deal',
  'draft.take',
  'reseed',
  'reveal.rare',
  'reveal.mythic',
  'petals.count',
  'relic.take',
  'prune',
  'unlock',
  'tree.grow',
  'thorn.pick',
];

describe('cue recipes', () => {
  it('has a recipe for every cue id of 6.10, and nothing else', () => {
    const bases = PLAN_CUES.map((c) => c.replace(/\.<el>$/, ''));
    expect(Object.keys(CUE_SPECS).sort()).toEqual([...bases].sort());
    for (const c of PLAN_CUES) {
      if (c.endsWith('.<el>')) {
        for (const el of ELEMENT_VARIANTS) expect(resolveCue(c.replace('<el>', el))?.variant).toBe(el);
      } else expect(resolveCue(c)).not.toBeNull();
    }
  });

  it('element families and bud.ability render one buffer per element (and colorless)', () => {
    expect(ELEMENT_VARIANTS).toEqual(['bloom', 'tide', 'shade', 'ember', 'stone', 'none']);
    for (const f of [...ELEMENT_FAMILIES, 'bud.ability'] as const) {
      expect((CUE_SPECS[f] as { elements?: true }).elements).toBe(true);
    }
    const keys = allCueKeys().map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain('card.land.ember');
    expect(keys).toContain('bud.ability.tide');
    expect(keys.length).toBe(Object.keys(CUE_SPECS).length - 4 + 4 * ELEMENT_VARIANTS.length);
    expect(
      allCueIds()
        .filter((c) => c.id === 'bud.ability')
        .map((c) => c.el),
    ).toEqual([...ELEMENT_VARIANTS]);
  });

  it('resolves ids, element options and unknown ids', () => {
    expect(resolveCue('bud.ability', 'shade')?.key).toBe('bud.ability.shade');
    expect(resolveCue('bud.ability')?.key).toBe('bud.ability.none');
    expect(resolveCue('card.cast.stone')).toMatchObject({ base: 'card.cast', variant: 'stone', key: 'card.cast.stone' });
    expect(resolveCue('card.cast')?.key).toBe('card.cast.none');
    expect(resolveCue('ui.tap')).toMatchObject({ base: 'ui.tap', variant: null, key: 'ui.tap' });
    expect(resolveCue('card.land.lava')).toBeNull();
    expect(resolveCue('nope')).toBeNull();
    expect(resolveCue('ui.tap.ember')).toBeNull();
    // Compile-time: these are CueIds.
    const ids: CueId[] = ['card.land.ember', 'spirit.fall.none', 'bud.ability', 'combat.hit.player', 'choice.open'];
    expect(ids.every((id) => resolveCue(id))).toBe(true);
  });

  it('every recipe builds a small graph that stops inside its length', () => {
    for (const r of allCueKeys()) {
      const { ctx } = build(r);
      const sources = ctx.nodes.filter((n): n is FakeSource => n instanceof FakeSource);
      expect(sources.length, r.key).toBeGreaterThan(0);
      expect(ctx.nodes.length, r.key).toBeLessThanOrEqual(80);
      for (const src of sources) {
        expect(src.startAt, r.key).not.toBeNull();
        expect(src.startAt!, r.key).toBeGreaterThanOrEqual(0);
        expect(src.stopAt, r.key).not.toBeNull();
        expect(src.stopAt!, `${r.key} stops at ${src.stopAt} > ${r.spec.dur}`).toBeLessThanOrEqual(r.spec.dur + 0.011);
      }
      expect(r.spec.level).toBeGreaterThan(0);
      expect(r.spec.level).toBeLessThanOrEqual(0.8);
    }
  });

  it('pitched cues stay on D major pentatonic', () => {
    expect(note(0)).toBeCloseTo(293.66, 1);
    expect(note(5)).toBeCloseTo(587.33, 1);
    expect(note(-5)).toBeCloseTo(146.83, 1);
    expect(note(3)).toBeCloseTo(440, 0);
    expect(isPentatonic(440)).toBe(true);
    expect(isPentatonic(261.63)).toBe(false); // C
    for (let i = -10; i <= 15; i++) expect(isPentatonic(note(i))).toBe(true);
    let pitched = 0;
    for (const r of allCueKeys()) {
      const { s } = build(r);
      for (const f of s.notes) expect(isPentatonic(f), `${r.key}: ${f}`).toBe(true);
      pitched += s.notes.length;
    }
    expect(pitched).toBeGreaterThan(100);
  });

  it('all buffers fit in 3 MB', () => {
    const bytes = totalBufferBytes();
    expect(bytes).toBeLessThanOrEqual(BUFFER_BUDGET_BYTES);
    expect(bytes).toBe(allCueKeys().reduce((s, c) => s + cueFrames(c.spec) * 4, 0));
  });

  it('bigger hits are pitched down', () => {
    expect(hitRate(1)).toBe(1);
    expect(hitRate(5)).toBeLessThan(hitRate(2));
    expect(hitRate(50)).toBe(0.6);
  });

  it('noise is seeded, so renders are identical', () => {
    expect(whiteNoise(64)).toEqual(whiteNoise(64));
    const n = whiteNoise(4096);
    expect(Math.max(...n)).toBeLessThanOrEqual(1);
    expect(Math.min(...n)).toBeGreaterThanOrEqual(-1);
  });
});

// ---------------------------------------------------------------------------
// Mixer: voices, rate limits, batches (6.9)
// ---------------------------------------------------------------------------

const cueOf = (id: string, el?: Parameters<typeof resolveCue>[1]) => resolveCue(id, el)!;

describe('mixer', () => {
  it('rate-limits each cue to 1 per 40 ms', () => {
    const m = new Mixer();
    const tap = cueOf('ui.tap');
    expect(m.admit(tap, 0, { durMs: 70 })).not.toBeNull();
    expect(m.admit(tap, 39, { durMs: 70 })).toBeNull();
    expect(m.admit(tap, 40, { durMs: 70 })).not.toBeNull();
    // A different cue is not limited by it.
    expect(m.admit(cueOf('ui.back'), 41, { durMs: 70 })).not.toBeNull();
  });

  it('20 bud.ability calls in one batch play once', () => {
    const m = new Mixer();
    const c = cueOf('bud.ability', 'tide');
    let played = 0;
    for (let i = 0; i < 20; i++) if (m.admit(c, i * 30, { durMs: 220, batch: 7 })) played += 1;
    expect(played).toBe(1);
    // Without a batch key, a burst in one moment still plays once (its own rate limit).
    const m2 = new Mixer();
    let burst = 0;
    for (let i = 0; i < 20; i++) if (m2.admit(c, 1000, { durMs: 220 })) burst += 1;
    expect(burst).toBe(1);
    // The next batch plays again.
    expect(m.admit(c, 2000, { durMs: 220, batch: 8 })).not.toBeNull();
  });

  it('a batch of copies in another element is the same batch', () => {
    const m = new Mixer();
    expect(m.admit(cueOf('bud.ability', 'tide'), 0, { durMs: 220, batch: 'b1' })).not.toBeNull();
    expect(m.admit(cueOf('bud.ability', 'ember'), 300, { durMs: 220, batch: 'b1' })).toBeNull();
  });

  it('has 8 voices and steals the oldest voice of the same cue', () => {
    const m = new Mixer();
    expect(MAX_VOICES).toBe(8);
    const ids = ['ui.tap', 'ui.back', 'ui.toggle', 'card.lift', 'card.flick', 'heal', 'buff', 'debuff'];
    const voices = ids.map((id, i) => m.admit(cueOf(id), i, { durMs: 5000 })!.voice);
    expect(m.active(10)).toHaveLength(8);
    const again = m.admit(cueOf('heal'), 100, { durMs: 5000 })!;
    expect(again.steal?.id).toBe(voices[5].id);
    expect(m.active(100)).toHaveLength(8);
    // No voice of the same cue: the oldest goes.
    const other = m.admit(cueOf('prune'), 200, { durMs: 5000 })!;
    expect(other.steal?.id).toBe(voices[0].id);
    // Finished voices free their slot.
    expect(m.active(6000)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// The engine, on a fake platform
// ---------------------------------------------------------------------------

describe('audio engine', () => {
  it('renders 12 cues per chunk, one per channel, normalised to each level', async () => {
    const cues = allCueKeys().slice(0, MAX_CUES_PER_CHUNK);
    const made: FakeOffline[] = [];
    const bufs = await renderCues(cues, (ch, f, r) => {
      const o = new FakeOffline(ch, f, r);
      made.push(o);
      return o as unknown as OfflineAudioContext;
    });
    expect(made).toHaveLength(1);
    expect(made[0].channels).toBe(cues.length);
    expect(made[0].frames).toBe(Math.max(...cues.map((c) => cueFrames(c.spec))));
    for (const c of cues) {
      const b = bufs.get(c.key)!;
      expect(b.length).toBe(cueFrames(c.spec));
      expect(b.getChannelData(0)[0]).toBeCloseTo(c.spec.level, 5);
    }
    await expect(renderCues(allCueKeys(), () => made[0] as unknown as OfflineAudioContext)).rejects.toThrow();
  });

  it('drops cues before unlock (never queues them)', async () => {
    const p = new FakePlatform();
    const e = new AudioEngine(p);
    expect(e.play('ui.tap')).toBeNull();
    expect(p.contexts).toHaveLength(0);
    e.unlock();
    await p.drainIdle();
    expect(sourcesOf(p.contexts[0])).toHaveLength(0);
    expect(e.stats().dropped).toBe(1);
  });

  it('unlocks with an ambient session, a silent buffer and the full prerender', async () => {
    const { p, e, ctx } = await readyEngine();
    expect(p.ambient).toBe(1);
    const silent = ctx.nodes.find((n): n is FakeBufferSource => n instanceof FakeBufferSource && n.buffer?.length === 1);
    expect(silent?.startAt).toBe(0);
    const st = e.stats();
    expect(st.rendered).toBe(allCueKeys().length);
    expect(st.total).toBe(allCueKeys().length);
    expect(st.ready).toBe(true);
    expect(st.bufferBytes).toBe(totalBufferBytes());
    expect(st.bufferBytes).toBeLessThanOrEqual(BUFFER_BUDGET_BYTES);
    expect(p.offline.length).toBe(Math.ceil(allCueKeys().length / MAX_CUES_PER_CHUNK));
    await expect(e.whenReady()).resolves.toBeUndefined();
  });

  it('plays a rendered cue through the master gain, at its playback rate', async () => {
    const { e, ctx } = await readyEngine();
    expect(e.play('combat.hit.player', { rate: hitRate(6) })).not.toBeNull();
    const [src] = sourcesOf(ctx);
    expect(src.startAt).toBe(0);
    expect(src.playbackRate.value).toBeCloseTo(hitRate(6));
    expect(src.buffer!.length).toBe(cueFrames(CUE_SPECS['combat.hit.player']));
    expect(e.stats().played).toBe(1);
  });

  it('20 bud.ability calls of one batch play once through the engine', async () => {
    const { p, e, ctx } = await readyEngine();
    let handles = 0;
    for (let i = 0; i < 20; i++) {
      if (e.play('bud.ability', { el: 'ember', batch: 3 })) handles += 1;
      p.advance(5);
    }
    expect(handles).toBe(1);
    expect(sourcesOf(ctx)).toHaveLength(1);
  });

  it('volume sets the master gain; calm motion plays at 70%; zero volume drops cues', async () => {
    const { e, ctx } = await readyEngine();
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(1)).toBe(1);
    expect(masterGain(0.7, true)).toBeCloseTo(volumeToGain(0.7) * CALM_VOLUME);
    expect(CALM_VOLUME).toBe(0.7);
    const bus = ctx.nodes.find((n): n is FakeGain => n instanceof FakeGain && n.out.some((o) => o.node === ctx.destination))!;
    e.setVolume(1);
    e.setCalm(true);
    expect(bus.gain.events.at(-1)?.v).toBeCloseTo(0.7);
    e.setVolume(0);
    expect(e.play('ui.tap')).toBeNull();
  });

  it('ducks the music bus 6 dB under sound effects', async () => {
    const { e } = await readyEngine();
    const music = e.music() as unknown as FakeGain;
    e.play('duel.win');
    expect(MUSIC_DUCK_GAIN).toBeCloseTo(10 ** (-6 / 20), 2);
    const targets = music.gain.events.filter((ev) => ev.kind === 'target');
    expect(targets[0].v).toBe(MUSIC_DUCK_GAIN);
    expect(targets[1].v).toBe(1);
    expect(targets[1].t).toBeGreaterThan(1.3);
  });

  it('plays the ambient bed (SH-07) through the music bus, so it ducks under every cue', async () => {
    const { p, e, ctx } = await readyEngine();
    const bus = e.music() as unknown as FakeGain;
    const m = new MusicPlayer({
      context: () => e.context(),
      bus: () => e.music(),
      hidden: () => p.hidden(),
      later: (cb, ms) => p.later(cb, ms),
      cancel: (h) => p.cancel(h),
    });
    const before = ctx.nodes.length;
    m.setEnabled(true);
    p.advance(TICK_MS);
    const bed = ctx.nodes.slice(before);
    const out = bed.find((n): n is FakeGain => n instanceof FakeGain && n.out.some((o) => o.node === bus))!;
    expect(out).toBeDefined();
    expect(out.gain.events.at(-1)!.v).toBeCloseTo(MUSIC_LEVEL);
    // Every oscillator of the bed ends up on the music bus, never straight on the speakers.
    const reaches = (n: FakeNode, seen = new Set<FakeNode>()): boolean =>
      n === bus || (!seen.has(n) && (seen.add(n), n.out.some((o) => reaches(o.node, seen))));
    const oscs = bed.filter((n): n is FakeOsc => n instanceof FakeOsc);
    expect(oscs.length).toBeGreaterThan(0);
    for (const o of oscs) expect(reaches(o)).toBe(true);
    for (const o of oscs) expect(isPentatonic(o.frequency.events[0].v)).toBe(true);
    // A cue ducks the bus by 6 dB, and it comes back after.
    e.play('ui.tap');
    const targets = bus.gain.events.filter((ev) => ev.kind === 'target');
    expect(targets.at(-2)!.v).toBe(MUSIC_DUCK_GAIN);
    expect(targets.at(-1)!.v).toBe(1);
    m.setEnabled(false);
  });

  it('the Music setting turns the app’s bed on and off (off by default; the row ships with the module)', () => {
    expect(MUSIC_AVAILABLE).toBe(true);
    const root = { classList: { toggle: () => true }, style: { setProperty: () => {} } } as unknown as HTMLElement;
    const base = newMeta().settings;
    expect(base.music).toBe(false);
    applyFeelSettings(base, false, root);
    expect(music.stats().enabled).toBe(false);
    applyFeelSettings({ ...base, music: true }, false, root);
    expect(music.stats().enabled).toBe(true);
    // No context before the first tap: nothing plays yet.
    expect(music.stats().playing).toBe(false);
    applyFeelSettings(base, false, root);
    expect(music.stats().enabled).toBe(false);
  });

  it('suspends when hidden, resumes when visible, and rebuilds a context that hangs', async () => {
    const { p, e, ctx } = await readyEngine();
    p.setVisibility(true);
    expect(ctx.state).toBe('suspended');
    expect(e.play('ui.tap')).toBeNull();
    p.setVisibility(false);
    expect(ctx.state).toBe('running');
    // currentTime never advanced in the second after the resume: an iOS hang.
    p.advance(HANG_CHECK_MS + 1);
    expect(ctx.closed).toBe(true);
    expect(p.contexts).toHaveLength(2);
    expect(e.stats().rebuilds).toBe(1);
    // Buffers survive the rebuild.
    expect(e.play('ui.tap')).not.toBeNull();
    expect(sourcesOf(p.contexts[1])).toHaveLength(1);
  });

  it('never rebuilds a context the browser keeps suspended between gestures', async () => {
    const { p, e, ctx } = await readyEngine();
    ctx.suspend();
    ctx.resume = () => Promise.resolve(); // the browser refuses to resume outside a gesture
    for (let i = 0; i < 10; i++) {
      expect(e.play('ui.tap')).toBeNull();
      p.advance(HANG_CHECK_MS);
    }
    expect(p.contexts).toHaveLength(1);
    expect(e.stats().rebuilds).toBe(0);
  });

  it('does not rebuild a context whose clock moves', async () => {
    const { p, e, ctx } = await readyEngine();
    p.setVisibility(true);
    p.setVisibility(false);
    ctx.currentTime = 0.5;
    p.advance(HANG_CHECK_MS + 1);
    expect(p.contexts).toHaveLength(1);
    expect(e.stats().rebuilds).toBe(0);
  });

  it('lethal.loop loops until stopped', async () => {
    const { e, ctx } = await readyEngine();
    const h = e.play('lethal.loop')!;
    const [src] = sourcesOf(ctx);
    expect(src.loop).toBe(true);
    h.stop();
    expect(src.stopAt).not.toBeNull();
  });

  it('reports an unsupported platform instead of throwing', () => {
    const p = new FakePlatform();
    p.createContext = () => null as unknown as AudioContext;
    const e = new AudioEngine(p);
    e.unlock();
    expect(e.stats().supported).toBe(false);
    expect(e.play('ui.tap')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Settings (5.10) and how they reach the feel modules
// ---------------------------------------------------------------------------

describe('feel settings', () => {
  it('defaults per 5.10', () => {
    expect(newMeta().settings).toEqual({
      fastAnimations: false,
      sfxVolume: 0.7,
      music: false,
      haptics: true,
      calmMotion: 'system',
      wake: 'light',
      tips: true,
      autoEnd: true,
    });
    expect(newMeta().seenNotes).toEqual([]);
  });

  it('migrates v0.2 sound and normalises bad values', () => {
    const v02 = (settings: Record<string, unknown>) => normalizeMeta({ version: 1, petals: 3, settings })!.settings;
    expect(v02({ fastAnimations: true, sound: false })).toMatchObject({ fastAnimations: true, sfxVolume: 0 });
    expect(v02({ sound: true }).sfxVolume).toBe(0.7);
    expect(v02({}).sfxVolume).toBe(0.7);
    // A saved sfxVolume wins over a stale sound flag.
    expect(v02({ sound: false, sfxVolume: 0.4 }).sfxVolume).toBe(0.4);
    expect(v02({ sfxVolume: -2 }).sfxVolume).toBe(0);
    expect(v02({ sfxVolume: 9 }).sfxVolume).toBe(1);
    expect(v02({ sfxVolume: 'loud' }).sfxVolume).toBe(0.7);
    expect(v02({ calmMotion: 'sometimes', wake: 'deep', haptics: 'yes', music: 1 })).toMatchObject({
      calmMotion: 'system',
      wake: 'light',
      haptics: true,
      music: false,
    });
    expect(v02({ calmMotion: 'off', wake: 'wide', haptics: false, autoEnd: false, tips: false })).toMatchObject({
      calmMotion: 'off',
      wake: 'wide',
      haptics: false,
      autoEnd: false,
      tips: false,
    });
    expect('sound' in v02({ sound: true })).toBe(false);
    const m = normalizeMeta({ version: 1, seenNotes: ['bud', 2, 'bud', 'nip'] })!;
    expect(m.seenNotes).toEqual(['bud', 'nip']);
  });

  it('a settings round trip through JSON keeps every field', () => {
    const s = { ...newMeta().settings, sfxVolume: 0.35, calmMotion: 'on' as const, wake: 'wide' as const, haptics: false };
    const back = normalizeMeta(JSON.parse(JSON.stringify({ ...newMeta(), settings: s })))!;
    expect(back.settings).toEqual(s);
  });

  it('sets the calm-motion class, fast-anim, the --t-* tokens and --anim on the root', () => {
    const classes = new Set<string>();
    const props = new Map<string, string>();
    const root = {
      classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
      style: { setProperty: (k: string, v: string) => props.set(k, v) },
    } as unknown as HTMLElement;
    const base = newMeta().settings;
    expect(applyFeelSettings({ ...base, calmMotion: 'system' }, true, root)).toEqual({ calm: true, fast: false });
    expect(classes.has('calm-motion')).toBe(true);
    expect(props.get('--t-base')).toBe('250ms');
    expect(Number(props.get('--anim'))).toBeLessThan(0.05);
    applyFeelSettings({ ...base, calmMotion: 'off', fastAnimations: true }, true, root);
    expect(classes.has('calm-motion')).toBe(false);
    expect(classes.has('fast-anim')).toBe(true);
    expect(props.get('--t-base')).toBe('125ms');
    expect(props.get('--t-hold')).toBe('500ms');
    expect(props.get('--t-beat')).toBe('300ms');
    expect(props.get('--anim')).toBe('0.5');
    applyFeelSettings({ ...base, calmMotion: 'on' }, false, root);
    expect(classes.has('calm-motion')).toBe(true);
  });

  it('tells subscribers when calm motion or fast animations change, and only then', () => {
    const root = { classList: { toggle: () => true }, style: { setProperty: () => {} } } as unknown as HTMLElement;
    const base = newMeta().settings;
    applyFeelSettings({ ...base, calmMotion: 'off', fastAnimations: false }, false, root);
    const seen: Array<{ calm: boolean; fast: boolean }> = [];
    const off = onFeelChange((s) => seen.push(s));
    applyFeelSettings({ ...base, calmMotion: 'off', fastAnimations: false }, false, root);
    applyFeelSettings({ ...base, calmMotion: 'system', fastAnimations: false }, true, root);
    applyFeelSettings({ ...base, calmMotion: 'system', fastAnimations: true }, true, root);
    off();
    applyFeelSettings({ ...base, calmMotion: 'off', fastAnimations: false }, true, root);
    expect(seen).toEqual([
      { calm: true, fast: false },
      { calm: true, fast: true },
    ]);
    expect(feelState()).toEqual({ calm: false, fast: false });
  });
});
