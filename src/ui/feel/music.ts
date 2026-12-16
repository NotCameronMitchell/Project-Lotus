/**
 * Music (plan SH-07, 6.9, 5.10): an optional generative ambient bed per screen,
 * off by default, on the audio engine's music bus, which ducks 6 dB under sound
 * effects (`AudioEngine.duck`).
 *
 * - No audio files: each note is one soft oscillator with a slow swell and a long
 *   tail, through a lowpass, over a quiet two-note drone.
 * - Every pitch is D major pentatonic, the cues' own scale (6.9), so the bed never
 *   clashes with a cue.
 * - Each screen has a mood (`MOODS`): register, pace, brightness and drone. A screen
 *   change crossfades the drone and lets the melody walk on in the new register.
 * - Notes are planned by a seeded random walk (`planNotes`, pure) and scheduled a
 *   little ahead of the context's clock from a slow timer, so the main thread does a
 *   few microseconds of work every quarter second and nothing at all while hidden.
 * - Plays at 70% under calm motion, like the cues.
 */
import { CALM_VOLUME } from './motion';
import { note } from './sfx';

export type MusicMood = 'home' | 'sowing' | 'moonpath' | 'duel' | 'harvest' | 'tree' | 'herbarium';

export interface MoodSpec {
  /** Lowest melody degree (pentatonic degrees: 0 = D4, -5 = D3, 5 = D5). */
  low: number;
  /** How many degrees the melody may climb above `low`. */
  span: number;
  /** Gap from one note to the next, ms (min, max). */
  gap: readonly [number, number];
  /** Note length including its tail, ms (min, max). */
  len: readonly [number, number];
  /** Chance that a step rests instead of sounding. */
  rest: number;
  /** Drone degrees (held under the melody). */
  drone: readonly number[];
  /** Lowpass cutoff over the whole bed, Hz. */
  cutoff: number;
  wave: OscillatorType;
}

/** The bed of each screen. */
export const MOODS: Record<MusicMood, MoodSpec> = {
  /** Home and the run's end: open, unhurried. */
  home: { low: -3, span: 8, gap: [1400, 2600], len: [2600, 4200], rest: 0.2, drone: [-10, -6], cutoff: 1600, wave: 'triangle' },
  /** The Sowing: a little brighter and quicker, a garden being planned. */
  sowing: { low: -1, span: 8, gap: [1100, 2000], len: [2000, 3400], rest: 0.15, drone: [-8, -5], cutoff: 2000, wave: 'triangle' },
  /** The Moonpath: low and spacious. */
  moonpath: { low: -5, span: 7, gap: [1600, 3000], len: [3000, 4800], rest: 0.25, drone: [-10, -7], cutoff: 1300, wave: 'sine' },
  /** A duel: low, sparse and dark, so it never covers the duel's cues. */
  duel: { low: -6, span: 6, gap: [1900, 3400], len: [2400, 4000], rest: 0.35, drone: [-12, -8], cutoff: 1000, wave: 'sine' },
  /** The Harvest: warm and bright. */
  harvest: { low: 0, span: 8, gap: [1000, 1900], len: [2000, 3200], rest: 0.15, drone: [-5, -3], cutoff: 2200, wave: 'triangle' },
  /** The Lotus Tree: slow and high. */
  tree: { low: 1, span: 7, gap: [1500, 2800], len: [3000, 4600], rest: 0.2, drone: [-5, -1], cutoff: 1800, wave: 'sine' },
  /** The Herbarium: quiet, like a library. */
  herbarium: { low: -2, span: 6, gap: [1800, 3200], len: [2600, 4200], rest: 0.3, drone: [-10, -5], cutoff: 1200, wave: 'sine' },
};

/** The bed's level on the music bus (before calm motion). */
export const MUSIC_LEVEL = 0.2;
/** Peak of one melody note and of each drone note (relative to the bed's level). */
export const NOTE_PEAK = 0.45;
export const DRONE_PEAK = 0.16;
/** How far ahead of the context's clock notes are scheduled, s. */
export const LOOKAHEAD_S = 1.2;
/** The scheduling timer while playing, and the poll before the context is ready, ms. */
export const TICK_MS = 250;
export const POLL_MS = 500;
/** Fades: in when the bed starts, out when it stops, the drone across a mood change; s. */
export const FADE_IN_S = 1.5;
export const FADE_OUT_S = 0.6;
export const DRONE_XFADE_S = 1.6;

/** A small seeded random source (mulberry32), so a bed is reproducible in tests. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PlannedNote {
  /** Start, s on the context's clock. */
  at: number;
  /** Pentatonic degree. */
  degree: number;
  /** Length including the tail, s. */
  dur: number;
}

/** The melody's walk: where it stands and when the next step falls. */
export interface Walk {
  /** Offset above the mood's `low` (0..span). */
  step: number;
  /** When the next step falls, s on the context's clock. */
  next: number;
}

const between = (rng: () => number, [lo, hi]: readonly [number, number]) => lo + (hi - lo) * rng();

/**
 * The melody notes from `walk.next` up to `until` (s), for a mood: a random walk of
 * one or two degrees at a time inside the mood's range (it turns back at the edges),
 * with rests. Pure: the same rng state, walk and mood give the same notes.
 */
export function planNotes(mood: MoodSpec, walk: Walk, until: number, rng: () => number): { notes: PlannedNote[]; walk: Walk } {
  const notes: PlannedNote[] = [];
  let { step, next } = walk;
  step = Math.max(0, Math.min(mood.span, step));
  while (next < until) {
    const r = rng();
    const move = r < 0.35 ? -1 : r < 0.7 ? 1 : r < 0.85 ? -2 : 2;
    step += move;
    if (step < 0) step = -step;
    if (step > mood.span) step = 2 * mood.span - step;
    step = Math.max(0, Math.min(mood.span, step));
    if (rng() >= mood.rest) notes.push({ at: next, degree: mood.low + step, dur: between(rng, mood.len) / 1000 });
    next += between(rng, mood.gap) / 1000;
  }
  return { notes, walk: { step, next } };
}

/** The bed's level for calm motion. */
export function musicLevel(calm: boolean): number {
  return MUSIC_LEVEL * (calm ? CALM_VOLUME : 1);
}

/** What the music player needs from the audio engine and the page. */
export interface MusicHost {
  /** The live context (null before the first tap unlocks it). */
  context(): AudioContext | null;
  /** The engine's music bus (ducked under sound effects). */
  bus(): GainNode | null;
  hidden(): boolean;
  later(cb: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
}

export interface MusicStats {
  enabled: boolean;
  mood: MusicMood;
  /** The bed is connected and scheduling. */
  playing: boolean;
  /** Melody notes scheduled since the page loaded. */
  notes: number;
  /** Drones started (one per start and per mood change while playing). */
  drones: number;
  /** The music bus's gain right now (1, or 0.5 while ducked under a cue). */
  busGain: number | null;
}

interface Drone {
  oscs: OscillatorNode[];
  gain: GainNode;
}

interface Graph {
  ctx: AudioContext;
  out: GainNode;
  filter: BiquadFilterNode;
  drone: Drone | null;
}

export class MusicPlayer {
  private enabled = false;
  private mood: MusicMood = 'home';
  private calm = false;
  private timer: unknown = null;
  private graph: Graph | null = null;
  private walk: Walk = { step: 3, next: 0 };
  private rng: () => number;
  private s = { notes: 0, drones: 0 };

  constructor(
    private readonly host: MusicHost,
    seed = 0x10705,
  ) {
    this.rng = makeRng(seed);
  }

  /** Turn the bed on or off (the Music setting). Off fades out and lets go of every node. */
  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) this.tick();
    else this.stop();
  }

  /** The screen's mood. While playing, the drone crossfades and the melody moves register. */
  setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    const g = this.graph;
    if (!g) return;
    const t = g.ctx.currentTime;
    this.setParam(g.filter.frequency, MOODS[mood].cutoff, t, 0.6);
    this.startDrone(g, t, DRONE_XFADE_S);
  }

  /** Calm motion: the bed plays at 70%, like the cues. */
  setCalm(calm: boolean): void {
    this.calm = calm;
    const g = this.graph;
    if (g) this.setParam(g.out.gain, musicLevel(calm), g.ctx.currentTime, 0.2);
  }

  stats(): MusicStats {
    const bus = this.host.bus();
    return {
      enabled: this.enabled,
      mood: this.mood,
      playing: this.graph !== null,
      notes: this.s.notes,
      drones: this.s.drones,
      busGain: bus ? bus.gain.value : null,
    };
  }

  // ---- scheduling --------------------------------------------------------------

  private schedule(ms: number): void {
    if (this.timer !== null) this.host.cancel(this.timer);
    this.timer = this.host.later(() => {
      this.timer = null;
      this.tick();
    }, ms);
  }

  private tick(): void {
    if (!this.enabled) return;
    const ctx = this.host.context();
    const bus = this.host.bus();
    if (!ctx || !bus || ctx.state !== 'running' || this.host.hidden()) {
      this.schedule(POLL_MS);
      return;
    }
    // A rebuilt context (the engine replaces one that hangs): start over on the new one.
    if (this.graph && this.graph.ctx !== ctx) this.graph = null;
    if (!this.graph) this.graph = this.build(ctx, bus);
    const g = this.graph;
    const now = ctx.currentTime;
    // After a pause (hidden, suspended), don't catch up on missed steps.
    if (this.walk.next < now) this.walk = { ...this.walk, next: now + 0.05 };
    const plan = planNotes(MOODS[this.mood], this.walk, now + LOOKAHEAD_S, this.rng);
    this.walk = plan.walk;
    for (const n of plan.notes) this.playNote(g, n);
    this.schedule(TICK_MS);
  }

  private build(ctx: AudioContext, bus: GainNode): Graph {
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(musicLevel(this.calm), t + FADE_IN_S);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(MOODS[this.mood].cutoff, t);
    filter.Q.setValueAtTime(0.5, t);
    filter.connect(out);
    out.connect(bus);
    const g: Graph = { ctx, out, filter, drone: null };
    this.walk = { step: this.walk.step, next: t + 0.4 };
    this.startDrone(g, t, FADE_IN_S);
    return g;
  }

  private playNote(g: Graph, n: PlannedNote): void {
    const { ctx } = g;
    const osc = ctx.createOscillator();
    osc.type = MOODS[this.mood].wave;
    osc.frequency.setValueAtTime(note(n.degree), n.at);
    const env = ctx.createGain();
    const attack = Math.min(0.5, n.dur * 0.2);
    env.gain.setValueAtTime(0, n.at);
    env.gain.linearRampToValueAtTime(NOTE_PEAK, n.at + attack);
    // A long, natural tail: an exponential decay to near silence, then a short fade to 0.
    env.gain.exponentialRampToValueAtTime(0.001, n.at + Math.max(attack + 0.05, n.dur - 0.05));
    env.gain.linearRampToValueAtTime(0, n.at + n.dur);
    osc.connect(env);
    env.connect(g.filter);
    osc.onended = () => {
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        /* already gone */
      }
    };
    osc.start(n.at);
    osc.stop(n.at + n.dur + 0.05);
    this.s.notes += 1;
  }

  private startDrone(g: Graph, t: number, fade: number): void {
    const old = g.drone;
    if (old) this.endDrone(old, t, fade);
    const gain = g.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(DRONE_PEAK, t + fade);
    gain.connect(g.filter);
    const oscs = MOODS[this.mood].drone.map((d) => {
      const osc = g.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note(d), t);
      osc.connect(gain);
      osc.start(t);
      return osc;
    });
    g.drone = { oscs, gain };
    this.s.drones += 1;
  }

  private endDrone(d: Drone, t: number, fade: number): void {
    try {
      d.gain.gain.cancelScheduledValues(t);
      d.gain.gain.setValueAtTime(d.gain.gain.value, t);
      d.gain.gain.linearRampToValueAtTime(0, t + fade);
      for (const o of d.oscs) {
        o.onended = () => {
          try {
            o.disconnect();
            d.gain.disconnect();
          } catch {
            /* already gone */
          }
        };
        o.stop(t + fade + 0.05);
      }
    } catch {
      /* a closed context: nothing to stop */
    }
  }

  private stop(): void {
    if (this.timer !== null) this.host.cancel(this.timer);
    this.timer = null;
    const g = this.graph;
    this.graph = null;
    if (!g) return;
    const t = g.ctx.currentTime;
    try {
      g.out.gain.cancelScheduledValues(t);
      g.out.gain.setValueAtTime(g.out.gain.value, t);
      g.out.gain.linearRampToValueAtTime(0, t + FADE_OUT_S);
    } catch {
      /* a closed context */
    }
    if (g.drone) this.endDrone(g.drone, t, FADE_OUT_S);
    // Notes already scheduled end by themselves; the bed lets go of the bus once faded.
    this.host.later(() => {
      try {
        g.out.disconnect();
        g.filter.disconnect();
      } catch {
        /* already gone */
      }
    }, (FADE_OUT_S + 0.1) * 1000);
  }

  private setParam(p: AudioParam, v: number, t: number, ramp: number): void {
    try {
      p.cancelScheduledValues(t);
      p.setValueAtTime(p.value, t);
      p.linearRampToValueAtTime(v, t + ramp);
    } catch {
      /* a closed context */
    }
  }
}

/** Which bed a place in the app plays (the deck overlay keeps its run screen's). */
export function moodFor(screen: string, stage: string | null): MusicMood {
  switch (screen) {
    case 'run':
    case 'deck':
      switch (stage) {
        case 'draft':
          return 'sowing';
        case 'ladder':
          return 'moonpath';
        case 'duel':
          return 'duel';
        case 'reward':
          return 'harvest';
        default:
          return 'home';
      }
    case 'tree':
      return 'tree';
    case 'codex':
      return 'herbarium';
    default:
      return 'home';
  }
}
