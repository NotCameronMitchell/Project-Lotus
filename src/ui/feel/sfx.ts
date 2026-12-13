/**
 * Sound cue recipes (plan 6.9 and 6.10).
 *
 * Every cue is a small synth recipe (oscillators, noise, filters, envelopes)
 * that `audio.ts` renders once per element variant into an `AudioBuffer` with
 * an `OfflineAudioContext` at unlock time. There are no audio files.
 *
 * Timbres by element: Bloom kalimba and wood, Tide water drop and glass, Shade
 * low gong and breath, Ember crackle and taiko, Stone singing bowl and stone
 * clack. Pitched cues use D major pentatonic, so overlapping cues never clash.
 */
import { ELEMENTS } from '../../engine/types';

/** Element timbres, plus a neutral one for colorless cards. */
export const ELEMENT_VARIANTS = [...ELEMENTS, 'none'] as const;
export type ElementVariant = (typeof ELEMENT_VARIANTS)[number];

/** Cue families with one buffer per element variant, addressed as `<family>.<element>`. */
export const ELEMENT_FAMILIES = ['card.land', 'card.cast', 'spirit.fall'] as const;
export type ElementFamily = (typeof ELEMENT_FAMILIES)[number];

/** Rendering sample rate. 22 050 Hz keeps all buffers under 3 MB and is supported everywhere. */
export const SFX_SAMPLE_RATE = 22050;

// ---------------------------------------------------------------------------
// Pitch: D major pentatonic
// ---------------------------------------------------------------------------

const D4 = 293.66;
const PENTA = [0, 2, 4, 7, 9] as const;

/** Frequency of pentatonic degree `i` (0 = D4, 5 = D5, -5 = D3; D E F♯ A B). */
export function note(i: number): number {
  const oct = Math.floor(i / 5);
  const step = PENTA[((i % 5) + 5) % 5];
  return D4 * 2 ** ((12 * oct + step) / 12);
}

/** True when a frequency is (within a few cents) a D major pentatonic pitch. */
export function isPentatonic(f: number): boolean {
  const semis = 12 * Math.log2(f / D4);
  const r = Math.round(semis);
  if (Math.abs(semis - r) > 0.05) return false;
  return (PENTA as readonly number[]).includes(((r % 12) + 12) % 12);
}

// ---------------------------------------------------------------------------
// The synth helper used by recipes
// ---------------------------------------------------------------------------

const TINY = 0.0001;

export interface ToneOpts {
  f: number;
  /** End frequency of a glide. */
  f2?: number;
  /** Glide time (s); default the whole decay. */
  glide?: number;
  type?: OscillatorType;
  /** Start offset (s) from the cue start. */
  at?: number;
  /** Attack (s). */
  a?: number;
  /** Decay to silence (s). */
  d: number;
  /** Peak gain. */
  g: number;
  /** Optional lowpass cutoff (Hz). */
  lp?: number;
  /** Mark as a pitched note (checked against the pentatonic scale in tests). */
  pitched?: boolean;
  /** A custom periodic wave instead of `type`. */
  wave?: 'bell';
}

export interface NoiseOpts {
  at?: number;
  a?: number;
  d: number;
  g: number;
  filter?: BiquadFilterType;
  /** Filter frequency (Hz). */
  f: number;
  /** End filter frequency of a sweep. */
  f2?: number;
  q?: number;
}

/**
 * Builds one cue into a context at time `t`. Recipes only call these helpers,
 * so every cue stays a few lines and the graph stays small.
 */
export class Synth {
  /** Pitched notes scheduled so far (for the scale test). */
  readonly notes: number[] = [];

  constructor(
    readonly ctx: BaseAudioContext,
    readonly out: AudioNode,
    readonly t: number,
    readonly noiseBuf: AudioBuffer,
  ) {}

  private envelope(param: AudioParam, start: number, a: number, d: number, g: number): number {
    const peak = Math.max(TINY * 2, g);
    param.setValueAtTime(TINY, start);
    param.linearRampToValueAtTime(peak, start + a);
    param.exponentialRampToValueAtTime(TINY, start + a + d);
    return start + a + d;
  }

  tone({ f, f2, glide, type = 'sine', at = 0, a = 0.004, d, g, lp, pitched = false, wave }: ToneOpts): void {
    const { ctx } = this;
    const start = this.t + at;
    const osc = ctx.createOscillator();
    if (wave) osc.setPeriodicWave(this.waveFor(wave));
    else osc.type = type;
    osc.frequency.setValueAtTime(f, start);
    if (f2 !== undefined) osc.frequency.exponentialRampToValueAtTime(f2, start + (glide ?? a + d));
    if (pitched) this.notes.push(f);
    const amp = ctx.createGain();
    const end = this.envelope(amp.gain, start, a, d, g);
    let head: AudioNode = amp;
    osc.connect(amp);
    if (lp) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = lp;
      amp.connect(filt);
      head = filt;
    }
    head.connect(this.out);
    osc.start(start);
    osc.stop(end + 0.01);
  }

  /** A pentatonic note (degree `i`), marked as pitched. */
  note(i: number, opts: Omit<ToneOpts, 'f' | 'pitched'>): void {
    this.tone({ ...opts, f: note(i), pitched: true });
  }

  noise({ at = 0, a = 0.002, d, g, filter = 'bandpass', f, f2, q = 1 }: NoiseOpts): void {
    const { ctx } = this;
    const start = this.t + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = filter;
    filt.Q.value = q;
    filt.frequency.setValueAtTime(f, start);
    if (f2 !== undefined) filt.frequency.exponentialRampToValueAtTime(f2, start + a + d);
    const amp = ctx.createGain();
    const end = this.envelope(amp.gain, start, a, d, g);
    src.connect(filt);
    filt.connect(amp);
    amp.connect(this.out);
    // Start each burst at a different place in the shared noise loop.
    src.start(start, (at * 7.31) % 1);
    src.stop(end + 0.01);
  }

  /** A note in an element's timbre (6.9). */
  voice(el: ElementVariant, i: number, { at = 0, d = 0.3, g = 0.4 }: { at?: number; d?: number; g?: number } = {}): void {
    const f = note(i);
    switch (el) {
      case 'bloom': // kalimba and wood: a sine tine, a short bright overtone, a wooden click
        this.note(i, { at, d, g, a: 0.003 });
        this.tone({ f: f * 3, at, d: d * 0.25, g: g * 0.3 });
        this.noise({ at, d: 0.015, g: g * 0.5, f: 2800, q: 4 });
        break;
      case 'tide': // water drop and glass: a rising bloop, then a glassy ring
        this.tone({ f: f * 0.7, f2: f * 1.25, glide: 0.06, at, a: 0.002, d: 0.09, g: g * 0.8 });
        this.note(i + 5, { at: at + 0.02, d, g: g * 0.35, a: 0.004 });
        break;
      case 'shade': // low gong and breath
        this.note(i - 5, { at, d, g, a: 0.01 });
        this.tone({ f: note(i - 5) * 2.41, at, d: d * 0.6, g: g * 0.18 });
        this.noise({ at, a: d * 0.3, d: d * 0.65, g: g * 0.25, filter: 'lowpass', f: 700 });
        break;
      case 'ember': // crackle and taiko: a pitched-down thump, then sparks
        this.tone({ f: f, f2: f * 0.5, glide: 0.05, at, a: 0.002, d: d * 0.5, g });
        this.noise({ at: at + 0.01, d: 0.012, g: g * 0.5, filter: 'highpass', f: 2500 });
        this.noise({ at: at + 0.07, d: 0.01, g: g * 0.3, filter: 'highpass', f: 3200 });
        break;
      case 'stone': // singing bowl and stone clack
        this.noise({ at, d: 0.025, g: g * 0.7, f: 2300, q: 5 });
        this.note(i, { at, d, g: g * 0.8, a: 0.006 });
        this.tone({ f: f * 2.71, at, d: d * 0.8, g: g * 0.2 });
        break;
      default: // neutral: a soft triangle
        this.note(i, { at, d, g, type: 'triangle', a: 0.005 });
        break;
    }
  }

  /**
   * A small bell: one oscillator whose periodic wave carries the octave and
   * twelfth partials (2 nodes instead of 6, which keeps the prerender cheap).
   */
  bell(i: number, { at = 0, d = 0.5, g = 0.3 }: { at?: number; d?: number; g?: number } = {}): void {
    this.tone({ f: note(i), at, d, g, a: 0.003, wave: 'bell', pitched: true });
  }

  private bellWave: PeriodicWave | null = null;

  /** The bell's periodic wave (fundamental, octave, twelfth), made once per cue. */
  private waveFor(name: 'bell'): PeriodicWave {
    if (name === 'bell' && !this.bellWave) {
      this.bellWave = this.ctx.createPeriodicWave(new Float32Array([0, 1, 0.3, 0.14]), new Float32Array(4));
    }
    return this.bellWave!;
  }
}

// ---------------------------------------------------------------------------
// Cue specs
// ---------------------------------------------------------------------------

export interface CueSpec {
  /** Rendered length (s). */
  dur: number;
  /** Peak level the rendered buffer is normalised to (0..1). */
  level: number;
  /** One buffer per element variant. */
  elements?: true;
  /** Rate limit for this cue (ms between plays); default 40. */
  minGapMs?: number;
  /** A batch of copies plays once (pass the batch key when playing). */
  batchOnce?: true;
  /** Plays as a loop until stopped. */
  loop?: true;
  render(s: Synth, el: ElementVariant): void;
}

const fall = [4, 2, 0] as const;

/** Every cue of 6.10, keyed by its base id (element families without the element). */
export const CUE_SPECS = {
  // ---- UI ------------------------------------------------------------------
  'ui.tap': {
    dur: 0.07,
    level: 0.35,
    render: (s) => {
      s.noise({ d: 0.025, g: 0.5, f: 1800, q: 3 });
      s.note(10, { d: 0.035, g: 0.15 });
    },
  },
  'ui.back': {
    dur: 0.12,
    level: 0.35,
    render: (s) => {
      s.note(8, { d: 0.05, g: 0.3, type: 'triangle' });
      s.note(5, { at: 0.045, d: 0.06, g: 0.3, type: 'triangle' });
    },
  },
  'ui.invalid': {
    dur: 0.22,
    level: 0.45,
    render: (s) => {
      s.note(-3, { d: 0.07, g: 0.5, type: 'triangle', lp: 900 });
      s.note(-4, { at: 0.09, d: 0.1, g: 0.5, type: 'triangle', lp: 900 });
    },
  },
  'ui.toggle': {
    dur: 0.08,
    level: 0.3,
    render: (s) => {
      s.noise({ d: 0.018, g: 0.5, f: 2600, q: 4 });
      s.note(12, { at: 0.005, d: 0.04, g: 0.12 });
    },
  },

  // ---- Cards -----------------------------------------------------------------
  'card.lift': {
    dur: 0.12,
    level: 0.3,
    render: (s) => s.noise({ a: 0.03, d: 0.08, g: 0.4, f: 600, f2: 1700, q: 1.2 }),
  },
  'card.flick': {
    dur: 0.16,
    level: 0.35,
    render: (s) => s.noise({ a: 0.01, d: 0.13, g: 0.5, f: 2000, f2: 650, q: 1.1 }),
  },
  'card.land': {
    dur: 0.26,
    level: 0.55,
    elements: true,
    render: (s, el) => {
      s.noise({ d: 0.05, g: 0.5, filter: 'lowpass', f: 450 });
      s.voice(el, 0, { at: 0.01, d: 0.2, g: 0.45 });
    },
  },
  'card.cast': {
    dur: 0.42,
    level: 0.55,
    elements: true,
    render: (s, el) => {
      s.voice(el, 0, { d: 0.22, g: 0.35 });
      s.voice(el, 2, { at: 0.06, d: 0.22, g: 0.35 });
      s.voice(el, 3, { at: 0.12, d: 0.25, g: 0.4 });
    },
  },
  'shrine.play': {
    dur: 0.53,
    level: 0.5,
    render: (s) => {
      s.bell(-5, { d: 0.5, g: 0.35 });
      s.bell(0, { at: 0.03, d: 0.45, g: 0.25 });
    },
  },
  'energy.gain': {
    dur: 0.3,
    level: 0.35,
    render: (s) => {
      s.note(8, { d: 0.12, g: 0.3 });
      s.note(9, { at: 0.07, d: 0.18, g: 0.3 });
    },
  },

  // ---- The Bud ---------------------------------------------------------------
  'bud.close': {
    dur: 0.23,
    level: 0.45,
    render: (s) => {
      s.tone({ f: note(4), f2: note(0), glide: 0.15, d: 0.2, g: 0.35, type: 'triangle' });
      s.noise({ d: 0.08, g: 0.15, filter: 'lowpass', f: 800 });
    },
  },
  'bud.slipin': {
    dur: 0.45,
    level: 0.55,
    render: (s) => {
      s.noise({ a: 0.05, d: 0.15, g: 0.35, f: 1000, f2: 2600, q: 1.5 });
      s.note(2, { at: 0.1, d: 0.15, g: 0.35, type: 'triangle' });
      s.note(4, { at: 0.2, d: 0.22, g: 0.4, type: 'triangle' });
    },
  },
  'bud.unfurl': {
    dur: 0.48,
    level: 0.5,
    render: (s) => {
      [0, 2, 3, 5].forEach((i, k) => s.note(i, { at: k * 0.05, d: 0.3, g: 0.25, type: 'triangle' }));
      s.noise({ a: 0.1, d: 0.3, g: 0.06, filter: 'highpass', f: 4500 });
    },
  },
  'bud.nip': {
    dur: 0.26,
    level: 0.5,
    render: (s) => {
      s.noise({ d: 0.012, g: 0.6, filter: 'highpass', f: 3000 });
      s.noise({ at: 0.05, d: 0.012, g: 0.6, filter: 'highpass', f: 3500 });
      s.tone({ f: note(7), f2: note(2), glide: 0.12, at: 0.05, d: 0.18, g: 0.3 });
    },
  },
  'bud.drop': {
    dur: 0.45,
    level: 0.45,
    render: (s) => s.tone({ f: note(4), f2: note(-3), glide: 0.35, d: 0.42, g: 0.4, lp: 1400 }),
  },
  'bud.stake': {
    dur: 0.45,
    level: 0.5,
    render: (s) => {
      s.noise({ d: 0.04, g: 0.5, f: 900, q: 5 });
      s.noise({ at: 0.09, d: 0.04, g: 0.5, f: 900, q: 5 });
      s.bell(4, { at: 0.12, d: 0.3, g: 0.3 });
    },
  },
  'budding.alert': {
    dur: 0.5,
    level: 0.55,
    render: (s) => {
      s.bell(5, { d: 0.3, g: 0.35 });
      s.bell(8, { at: 0.12, d: 0.35, g: 0.35 });
    },
  },
  'spur.use': {
    dur: 0.37,
    level: 0.5,
    render: (s) => {
      s.tone({ f: note(4), f2: note(9), glide: 0.06, d: 0.08, g: 0.3 });
      s.noise({ d: 0.06, g: 0.25, filter: 'highpass', f: 3000 });
      s.note(9, { at: 0.06, d: 0.28, g: 0.3 });
    },
  },
  'bud.ability': {
    dur: 0.16,
    level: 0.35,
    elements: true,
    minGapMs: 250,
    batchOnce: true,
    render: (s, el) => {
      s.noise({ d: 0.015, g: 0.25, f: 3000, q: 3 });
      s.voice(el, 7, { at: 0.005, d: 0.1, g: 0.3 });
    },
  },
  'choice.open': {
    dur: 0.35,
    level: 0.4,
    render: (s) => {
      s.note(4, { d: 0.15, g: 0.3, type: 'triangle', a: 0.01 });
      s.note(7, { at: 0.1, d: 0.22, g: 0.3, type: 'triangle', a: 0.01 });
    },
  },

  // ---- Combat and effects ------------------------------------------------------
  'combat.attack': {
    dur: 0.24,
    level: 0.55,
    render: (s) => {
      s.noise({ a: 0.04, d: 0.16, g: 0.4, f: 500, f2: 1500, q: 1 });
      s.tone({ f: 140, f2: 70, glide: 0.12, at: 0.06, d: 0.15, g: 0.45 });
    },
  },
  'combat.block': {
    dur: 0.15,
    level: 0.5,
    render: (s) => {
      s.tone({ f: 110, f2: 80, glide: 0.1, d: 0.12, g: 0.5 });
      s.noise({ d: 0.06, g: 0.35, f: 700, q: 2 });
    },
  },
  'combat.thicket': {
    dur: 0.38,
    level: 0.5,
    render: (s) => {
      [2000, 3200, 2500, 3500].forEach((f, k) => s.noise({ at: k * 0.06, d: 0.05, g: 0.3, f, q: 2 }));
      s.tone({ f: 100, f2: 70, glide: 0.1, at: 0.2, d: 0.15, g: 0.4 });
    },
  },
  'combat.hit.spirit': {
    dur: 0.18,
    level: 0.6,
    render: (s) => {
      s.noise({ d: 0.12, g: 0.5, filter: 'lowpass', f: 1200 });
      s.tone({ f: 180, f2: 60, glide: 0.12, d: 0.15, g: 0.5 });
    },
  },
  'combat.hit.player': {
    dur: 0.33,
    level: 0.7,
    render: (s) => {
      s.noise({ d: 0.2, g: 0.55, filter: 'lowpass', f: 900 });
      s.tone({ f: 120, f2: 45, glide: 0.25, d: 0.3, g: 0.6 });
    },
  },
  'spirit.fall': {
    dur: 0.46,
    level: 0.5,
    elements: true,
    render: (s, el) => {
      fall.forEach((i, k) => s.voice(el, i, { at: k * 0.09, d: 0.25, g: 0.3 }));
      s.noise({ a: 0.05, d: 0.3, g: 0.1, filter: 'lowpass', f: 900 });
    },
  },
  heal: {
    dur: 0.51,
    level: 0.4,
    render: (s) => {
      [5, 7, 9].forEach((i, k) => s.note(i, { at: k * 0.08, d: 0.3, g: 0.2, a: 0.02 }));
      s.noise({ a: 0.08, d: 0.25, g: 0.04, filter: 'highpass', f: 5000 });
    },
  },
  buff: {
    dur: 0.28,
    level: 0.4,
    render: (s) => s.tone({ f: note(2), f2: note(7), glide: 0.15, d: 0.25, g: 0.3, type: 'triangle' }),
  },
  debuff: {
    dur: 0.33,
    level: 0.4,
    render: (s) => s.tone({ f: note(4), f2: note(-1), glide: 0.25, d: 0.3, g: 0.35, type: 'triangle', lp: 1200 }),
  },

  // ---- Turn flow ---------------------------------------------------------------
  'turn.mine': {
    dur: 0.6,
    level: 0.5,
    render: (s) => [0, 2, 3, 5].forEach((i, k) => s.bell(i, { at: k * 0.04, d: 0.45, g: 0.22 })),
  },
  'turn.theirs': {
    dur: 0.55,
    level: 0.45,
    render: (s) => {
      s.note(-5, { d: 0.5, g: 0.4, a: 0.01 });
      s.tone({ f: note(-5) * 2.41, d: 0.3, g: 0.08 });
      s.note(-2, { at: 0.06, d: 0.45, g: 0.25, a: 0.01 });
    },
  },
  'window.rustle': {
    dur: 0.43,
    level: 0.35,
    render: (s) => {
      [3000, 4200, 2600, 3800, 3300].forEach((f, k) => s.noise({ at: k * 0.05, a: 0.02, d: 0.12, g: 0.25, f, q: 0.8 }));
      s.note(3, { at: 0.1, d: 0.3, g: 0.12, type: 'triangle' });
    },
  },
  'window.dusk': {
    dur: 0.55,
    level: 0.35,
    render: (s) => {
      s.note(-2, { d: 0.5, g: 0.3, a: 0.02 });
      s.tone({ f: note(-2) * 2.41, d: 0.25, g: 0.05 });
      s.noise({ a: 0.15, d: 0.35, g: 0.08, filter: 'lowpass', f: 500 });
    },
  },

  // ---- Duel end and big moments ----------------------------------------------------
  'duel.win': {
    dur: 1.38,
    level: 0.6,
    render: (s) => {
      [0, 2, 3, 5, 7, 8].forEach((i, k) => s.bell(i, { at: k * 0.09, d: 0.35, g: 0.25 }));
      [5, 7, 8, 10].forEach((i) => s.bell(i, { at: 0.6, d: 0.75, g: 0.2 }));
    },
  },
  'duel.lose': {
    dur: 1.17,
    level: 0.55,
    render: (s) => [3, 2, 0, -2, -5].forEach((i, k) => s.note(i, { at: k * 0.16, d: 0.5, g: 0.3, type: 'triangle', lp: 1000 })),
  },
  'lethal.loop': {
    dur: 0.8,
    level: 0.4,
    loop: true,
    render: (s) => {
      s.tone({ f: 70, f2: 50, glide: 0.1, d: 0.14, g: 0.5 });
      s.tone({ f: 65, f2: 48, glide: 0.1, at: 0.22, d: 0.14, g: 0.35 });
    },
  },
  extraTurn: {
    dur: 0.8,
    level: 0.5,
    render: (s) => {
      s.noise({ a: 0.08, d: 0.2, g: 0.2, f: 800, f2: 2400, q: 1 });
      s.bell(5, { at: 0.15, d: 0.4, g: 0.3 });
      s.bell(10, { at: 0.3, d: 0.45, g: 0.25 });
    },
  },
  wheel: {
    dur: 0.7,
    level: 0.45,
    render: (s) => {
      [0, 0.12, 0.22, 0.3, 0.36, 0.41].forEach((at) => s.noise({ at, d: 0.015, g: 0.4, f: 2200, q: 4 }));
      s.bell(7, { at: 0.45, d: 0.22, g: 0.3 });
    },
  },
  wilt: {
    dur: 0.83,
    level: 0.45,
    render: (s) => {
      s.tone({ f: note(3), f2: note(-2), glide: 0.7, d: 0.8, g: 0.3, type: 'triangle', lp: 1100 });
      s.noise({ a: 0.2, d: 0.5, g: 0.06, filter: 'lowpass', f: 600 });
    },
  },

  // ---- Meta (wired by WP-12/WP-16) ------------------------------------------------
  'draft.deal': {
    dur: 0.1,
    level: 0.3,
    render: (s) => {
      s.noise({ a: 0.01, d: 0.06, g: 0.4, f: 2000, q: 1.2 });
      s.noise({ at: 0.06, d: 0.015, g: 0.3, f: 2600, q: 4 });
    },
  },
  'draft.take': {
    dur: 0.28,
    level: 0.45,
    render: (s) => {
      s.noise({ a: 0.01, d: 0.08, g: 0.3, f: 1600, f2: 900, q: 1 });
      s.voice('bloom', 5, { at: 0.05, d: 0.2, g: 0.4 });
    },
  },
  reseed: {
    dur: 0.45,
    level: 0.4,
    render: (s) => {
      [0, 0.05, 0.1, 0.15, 0.2].forEach((at, k) => s.noise({ at, d: 0.03, g: 0.3, f: 1800 + 300 * k, q: 2 }));
      s.note(3, { at: 0.22, d: 0.2, g: 0.25, type: 'triangle' });
    },
  },
  'reveal.rare': {
    dur: 0.62,
    level: 0.5,
    render: (s) => {
      [10, 12, 13].forEach((i, k) => s.bell(i, { at: k * 0.07, d: 0.45, g: 0.18 }));
      s.noise({ a: 0.05, d: 0.4, g: 0.05, filter: 'highpass', f: 6000 });
    },
  },
  'reveal.mythic': {
    dur: 0.93,
    level: 0.55,
    render: (s) => {
      [5, 7, 8, 10, 12, 13].forEach((i, k) => s.bell(i, { at: k * 0.06, d: 0.6, g: 0.16 }));
      s.noise({ a: 0.1, d: 0.7, g: 0.06, filter: 'highpass', f: 5500 });
    },
  },
  'petals.count': {
    dur: 0.07,
    level: 0.25,
    render: (s) => s.note(12, { d: 0.035, g: 0.3 }),
  },
  'relic.take': {
    dur: 0.6,
    level: 0.5,
    render: (s) => {
      s.tone({ f: 120, f2: 90, glide: 0.08, d: 0.1, g: 0.4 });
      s.bell(5, { at: 0.08, d: 0.4, g: 0.25 });
      s.bell(8, { at: 0.14, d: 0.4, g: 0.2 });
    },
  },
  prune: {
    dur: 0.17,
    level: 0.4,
    render: (s) => {
      s.noise({ d: 0.03, g: 0.5, filter: 'highpass', f: 3500 });
      s.noise({ at: 0.1, d: 0.04, g: 0.5, filter: 'highpass', f: 3000 });
    },
  },
  unlock: {
    dur: 0.85,
    level: 0.55,
    render: (s) => {
      [0, 3, 5].forEach((i, k) => s.bell(i, { at: k * 0.1, d: 0.3, g: 0.25 }));
      [5, 7, 8].forEach((i) => s.bell(i, { at: 0.32, d: 0.5, g: 0.18 }));
    },
  },
  'tree.grow': {
    dur: 0.88,
    level: 0.5,
    render: (s) => {
      s.tone({ f: note(0), f2: note(5), glide: 0.5, a: 0.1, d: 0.6, g: 0.25, type: 'triangle' });
      [5, 7, 8].forEach((i, k) => s.bell(i, { at: 0.4 + k * 0.05, d: 0.35, g: 0.18 }));
    },
  },
  'thorn.pick': {
    dur: 0.38,
    level: 0.45,
    render: (s) => {
      s.note(-2, { d: 0.35, g: 0.4, type: 'triangle', lp: 1200 });
      s.noise({ d: 0.02, g: 0.3, filter: 'highpass', f: 4000 });
    },
  },
} as const satisfies Record<string, CueSpec>;

export type CueBase = keyof typeof CUE_SPECS;

type FixedCue = { [K in CueBase]: (typeof CUE_SPECS)[K] extends { elements: true } ? never : K }[CueBase];

/**
 * Every playable cue id: the fixed cues, `<family>.<element>` for the element
 * families (`card.land.ember`), and `bud.ability`, which takes its element as
 * an option (its source card's timbre).
 */
export type CueId = FixedCue | `${ElementFamily}.${ElementVariant}` | 'bud.ability';

/** The spec of a base id (typed loosely for the engine). */
export function cueSpec(base: string): CueSpec | undefined {
  return (CUE_SPECS as Record<string, CueSpec>)[base];
}

/** A cue resolved to its spec and the buffer that plays it. */
export interface ResolvedCue {
  base: CueBase;
  variant: ElementVariant | null;
  /** Buffer key: the base id, or `<base>.<element>` for element cues. */
  key: string;
  spec: CueSpec;
}

/** Resolve an id (plus an optional element for `bud.ability`) to its buffer. Unknown ids give null. */
export function resolveCue(id: string, el?: ElementVariant): ResolvedCue | null {
  const direct = cueSpec(id);
  if (direct) {
    if (!direct.elements) return { base: id as CueBase, variant: null, key: id, spec: direct };
    const v: ElementVariant = el && (ELEMENT_VARIANTS as readonly string[]).includes(el) ? el : 'none';
    return { base: id as CueBase, variant: v, key: `${id}.${v}`, spec: direct };
  }
  const dot = id.lastIndexOf('.');
  if (dot < 0) return null;
  const base = id.slice(0, dot);
  const v = id.slice(dot + 1);
  const spec = cueSpec(base);
  if (!spec?.elements || !(ELEMENT_VARIANTS as readonly string[]).includes(v)) return null;
  return { base: base as CueBase, variant: v as ElementVariant, key: id, spec };
}

/** Every buffer the engine renders, in render order (UI cues first, so early taps find them). */
export function allCueKeys(): ResolvedCue[] {
  const out: ResolvedCue[] = [];
  for (const base of Object.keys(CUE_SPECS) as CueBase[]) {
    const spec = cueSpec(base)!;
    if (!spec.elements) out.push({ base, variant: null, key: base, spec });
    else for (const v of ELEMENT_VARIANTS) out.push({ base, variant: v, key: `${base}.${v}`, spec });
  }
  return out;
}

/** The ids a sound board lists: fixed cues, every element variant, and `bud.ability` per element. */
export function allCueIds(): Array<{ id: CueId; el?: ElementVariant; key: string }> {
  return allCueKeys().map((c) =>
    c.base === 'bud.ability' ? { id: 'bud.ability' as CueId, el: c.variant!, key: c.key } : { id: c.key as CueId, key: c.key },
  );
}

/** Frames a cue renders to at the engine's sample rate. */
export function cueFrames(spec: CueSpec, sampleRate = SFX_SAMPLE_RATE): number {
  return Math.ceil(spec.dur * sampleRate);
}

/** Bytes all prerendered buffers take (mono float32). */
export function totalBufferBytes(sampleRate = SFX_SAMPLE_RATE): number {
  return allCueKeys().reduce((sum, c) => sum + cueFrames(c.spec, sampleRate) * 4, 0);
}

/** Playback rate for a hit: bigger hits are pitched down (1 at 1 damage, down to 0.6). */
export function hitRate(damage: number): number {
  if (!(damage > 1)) return 1;
  return Math.max(0.6, 1 - 0.04 * (damage - 1));
}

// ---------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------

/** Seeded white noise (mulberry32), so every render is identical. */
export function whiteNoise(frames: number, seed = 0x10705): Float32Array {
  const out = new Float32Array(frames);
  let s = seed >>> 0;
  for (let i = 0; i < frames; i++) {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out[i] = (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  }
  return out;
}
