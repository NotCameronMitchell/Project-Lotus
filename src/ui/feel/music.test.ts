/**
 * SH-07: the ambient bed. Off by default; when on, it plays D major pentatonic notes
 * over a drone through the engine's music bus (which ducks under sound effects), one
 * mood per screen; off fades it out and lets go of its nodes.
 */
import { describe, expect, it } from 'vitest';
import { newMeta } from '../../run/meta';
import { CALM_VOLUME } from './motion';
import {
  DRONE_XFADE_S,
  FADE_OUT_S,
  LOOKAHEAD_S,
  makeRng,
  moodFor,
  MOODS,
  MUSIC_LEVEL,
  MusicPlayer,
  musicLevel,
  planNotes,
  POLL_MS,
  TICK_MS,
} from './music';
import type { MusicHost, MusicMood } from './music';
import { isPentatonic, note } from './sfx';

// ---- a small fake of the Web Audio nodes the bed uses ----

class Param {
  value = 0;
  events: Array<{ kind: string; v: number; t: number }> = [];
  private push(kind: string, v: number, t: number) {
    if (!Number.isFinite(v) || !Number.isFinite(t)) throw new Error(`${kind}: non-finite ${v} @ ${t}`);
    if (kind === 'exp' && v <= 0) throw new Error('exponential ramp to a value ≤ 0');
    this.events.push({ kind, v, t });
    this.value = v;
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
  setTargetAtTime(v: number, t: number) {
    return this.push('target', v, t);
  }
  cancelScheduledValues(t: number) {
    this.events.push({ kind: 'cancel', v: 0, t });
    return this;
  }
}

class Node {
  out: Node[] = [];
  disconnected = false;
  constructor(readonly ctx: Ctx) {
    ctx.nodes.push(this);
  }
  connect(n: Node) {
    this.out.push(n);
    return n;
  }
  disconnect() {
    this.disconnected = true;
  }
}

class Osc extends Node {
  type = 'sine';
  frequency = new Param();
  startAt: number | null = null;
  stopAt: number | null = null;
  onended: (() => void) | null = null;
  start(t: number) {
    this.startAt = t;
  }
  stop(t: number) {
    this.stopAt = t;
  }
}

class Gain extends Node {
  gain = new Param();
}

class Filter extends Node {
  type = 'lowpass';
  frequency = new Param();
  Q = new Param();
}

class Ctx {
  nodes: Node[] = [];
  currentTime = 0;
  state = 'running';
  createOscillator() {
    return new Osc(this);
  }
  createGain() {
    const g = new Gain(this);
    g.gain.value = 1;
    return g;
  }
  createBiquadFilter() {
    return new Filter(this);
  }
}

class Host implements MusicHost {
  ctx: Ctx | null = null;
  busNode: Gain | null = null;
  isHidden = false;
  t = 0;
  timers: Array<{ at: number; cb: () => void; id: number }> = [];
  private nextId = 1;
  unlock() {
    this.ctx = new Ctx();
    this.busNode = this.ctx.createGain();
    return this.ctx;
  }
  context() {
    return this.ctx as unknown as AudioContext | null;
  }
  bus() {
    return this.busNode as unknown as GainNode | null;
  }
  hidden() {
    return this.isHidden;
  }
  later(cb: () => void, ms: number) {
    const id = this.nextId++;
    this.timers.push({ at: this.t + ms, cb, id });
    return id;
  }
  cancel(h: unknown) {
    this.timers = this.timers.filter((x) => x.id !== h);
  }
  /** Advance the page clock (and the context's, when it runs). */
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const due = this.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      if (this.ctx && this.ctx.state === 'running' && !this.isHidden) this.ctx.currentTime += (due.at - this.t) / 1000;
      this.t = due.at;
      due.cb();
    }
    if (this.ctx && this.ctx.state === 'running' && !this.isHidden) this.ctx.currentTime += (end - this.t) / 1000;
    this.t = end;
  }
}

const oscs = (ctx: Ctx) => ctx.nodes.filter((n): n is Osc => n instanceof Osc);
/** Does a node's output reach `target`? */
function reaches(n: Node, target: Node, seen = new Set<Node>()): boolean {
  if (n === target) return true;
  if (seen.has(n)) return false;
  seen.add(n);
  return n.out.some((o) => reaches(o, target, seen));
}

describe('the ambient bed (SH-07)', () => {
  it('is off by default (5.10)', () => {
    expect(newMeta().settings.music).toBe(false);
    const host = new Host();
    host.unlock();
    const m = new MusicPlayer(host);
    host.advance(5000);
    expect(m.stats()).toMatchObject({ enabled: false, playing: false, notes: 0, drones: 0 });
    expect(host.ctx!.nodes.length).toBe(1); // only the bus
  });

  it('plans a pentatonic walk inside each mood’s range, with its pace and rests, the same for the same seed', () => {
    for (const [name, mood] of Object.entries(MOODS)) {
      const a = planNotes(mood, { step: 2, next: 0 }, 120, makeRng(7));
      const b = planNotes(mood, { step: 2, next: 0 }, 120, makeRng(7));
      expect(a, name).toEqual(b);
      expect(a.notes.length, name).toBeGreaterThan(10);
      for (const n of a.notes) {
        expect(isPentatonic(note(n.degree)), `${name} ${n.degree}`).toBe(true);
        expect(n.degree).toBeGreaterThanOrEqual(mood.low);
        expect(n.degree).toBeLessThanOrEqual(mood.low + mood.span);
        expect(n.dur * 1000).toBeGreaterThanOrEqual(mood.len[0] - 1e-6);
        expect(n.dur * 1000).toBeLessThanOrEqual(mood.len[1] + 1e-6);
      }
      // Steps fall at the mood's pace; some of them rest.
      const steps = Math.ceil(120_000 / mood.gap[1]);
      expect(a.notes.length).toBeLessThanOrEqual(Math.ceil(120_000 / mood.gap[0]) + 1);
      expect(a.notes.length).toBeLessThan(Math.ceil(120_000 / mood.gap[0]));
      expect(a.notes.length + 1).toBeGreaterThan(steps * (1 - mood.rest) * 0.6);
      for (let i = 1; i < a.notes.length; i++) {
        const d = a.notes[i].at - a.notes[i - 1].at;
        expect(d * 1000).toBeGreaterThanOrEqual(mood.gap[0] - 1e-6);
        // A melody moves by one or two degrees per step (a rest can carry it further).
        if (d * 1000 <= mood.gap[1]) expect(Math.abs(a.notes[i].degree - a.notes[i - 1].degree)).toBeLessThanOrEqual(2);
      }
      expect(a.walk.next).toBeGreaterThanOrEqual(120);
      for (const d of mood.drone) expect(isPentatonic(note(d)), `${name} drone ${d}`).toBe(true);
      expect(mood.cutoff).toBeGreaterThan(200);
    }
  });

  it('picks a bed per screen (the deck overlay keeps its run screen’s)', () => {
    const cases: Array<[string, string | null, MusicMood]> = [
      ['home', null, 'home'],
      ['run', 'draft', 'sowing'],
      ['deck', 'draft', 'sowing'],
      ['run', 'ladder', 'moonpath'],
      ['run', 'duel', 'duel'],
      ['run', 'reward', 'harvest'],
      ['run', 'victory', 'home'],
      ['run', 'defeat', 'home'],
      ['tree', null, 'tree'],
      ['codex', null, 'herbarium'],
      ['settings', null, 'home'],
    ];
    for (const [screen, stage, mood] of cases) expect(moodFor(screen, stage), `${screen}/${stage}`).toBe(mood);
  });

  it('waits for the first tap, then plays notes and a drone through the music bus only', () => {
    const host = new Host();
    const m = new MusicPlayer(host);
    m.setEnabled(true);
    host.advance(POLL_MS * 3);
    expect(m.stats()).toMatchObject({ enabled: true, playing: false, notes: 0 });
    const ctx = host.unlock();
    host.advance(POLL_MS + 4000);
    const st = m.stats();
    expect(st.playing).toBe(true);
    expect(st.drones).toBe(1);
    expect(st.notes).toBeGreaterThan(0);
    const all = oscs(ctx);
    expect(all.length).toBeGreaterThan(MOODS.home.drone.length);
    for (const o of all) {
      expect(reaches(o, host.busNode!), 'every oscillator reaches the music bus').toBe(true);
      expect(isPentatonic(o.frequency.events[0].v)).toBe(true);
      expect(o.startAt).not.toBeNull();
    }
    // Melody notes are scheduled at most a lookahead ahead of the clock, and stop by themselves.
    const melody = all.slice(MOODS.home.drone.length);
    for (const o of melody) {
      expect(o.startAt!).toBeLessThanOrEqual(ctx.currentTime + LOOKAHEAD_S + 1e-9);
      expect(o.stopAt!).toBeGreaterThan(o.startAt!);
    }
    // The bed is quiet: it fades in to its level, and its notes peak well under 1.
    const out = ctx.nodes.find((n): n is Gain => n instanceof Gain && n.out.includes(host.busNode!))!;
    expect(out.gain.events.at(-1)!.v).toBeCloseTo(MUSIC_LEVEL);
    expect(MUSIC_LEVEL).toBeLessThanOrEqual(0.3);
  });

  it('crossfades the drone and the brightness when the screen changes, and keeps the walk going', () => {
    const host = new Host();
    const ctx = host.unlock();
    const m = new MusicPlayer(host);
    m.setEnabled(true);
    host.advance(3000);
    const before = oscs(ctx).length;
    m.setMood('duel');
    expect(m.stats()).toMatchObject({ mood: 'duel', drones: 2 });
    const drones = oscs(ctx).slice(before);
    expect(drones.map((o) => o.frequency.events[0].v)).toEqual(MOODS.duel.drone.map(note));
    // The old drone fades out and stops once faded.
    const oldDrone = oscs(ctx).slice(0, MOODS.home.drone.length);
    for (const o of oldDrone) expect(o.stopAt!).toBeCloseTo(ctx.currentTime + DRONE_XFADE_S + 0.05);
    const filter = ctx.nodes.find((n): n is Filter => n instanceof Filter)!;
    expect(filter.frequency.events.at(-1)!.v).toBe(MOODS.duel.cutoff);
    m.setMood('duel');
    expect(m.stats().drones).toBe(2);
    const n0 = m.stats().notes;
    host.advance(10_000);
    expect(m.stats().notes).toBeGreaterThan(n0);
    // The melody walks on in the duel's register.
    const lo = note(MOODS.duel.low);
    const hi = note(MOODS.duel.low + MOODS.duel.span);
    const later = oscs(ctx).slice(before + MOODS.duel.drone.length);
    expect(later.length).toBeGreaterThan(0);
    for (const o of later) {
      const f = o.frequency.events[0].v;
      expect(isPentatonic(f)).toBe(true);
      expect(f).toBeGreaterThanOrEqual(lo - 1e-6);
      expect(f).toBeLessThanOrEqual(hi + 1e-6);
    }
  });

  it('plays at 70% under calm motion', () => {
    const host = new Host();
    const ctx = host.unlock();
    const m = new MusicPlayer(host);
    m.setEnabled(true);
    host.advance(1000);
    m.setCalm(true);
    const out = ctx.nodes.find((n): n is Gain => n instanceof Gain && n.out.includes(host.busNode!))!;
    expect(out.gain.events.at(-1)!.v).toBeCloseTo(MUSIC_LEVEL * CALM_VOLUME);
    expect(musicLevel(true)).toBeCloseTo(MUSIC_LEVEL * CALM_VOLUME);
  });

  it('turning it off fades out, stops the drone, lets go of the bus and schedules nothing more', () => {
    const host = new Host();
    const ctx = host.unlock();
    const m = new MusicPlayer(host);
    m.setEnabled(true);
    host.advance(4000);
    const out = ctx.nodes.find((n): n is Gain => n instanceof Gain && n.out.includes(host.busNode!))!;
    m.setEnabled(false);
    expect(out.gain.events.at(-1)).toMatchObject({ kind: 'lin', v: 0 });
    expect(out.gain.events.at(-1)!.t).toBeCloseTo(ctx.currentTime + FADE_OUT_S);
    for (const o of oscs(ctx).slice(0, MOODS.home.drone.length)) expect(o.stopAt).not.toBeNull();
    const n = m.stats().notes;
    const count = ctx.nodes.length;
    host.advance(10_000);
    expect(m.stats()).toMatchObject({ enabled: false, playing: false, notes: n });
    expect(ctx.nodes.length).toBe(count);
    expect(out.disconnected).toBe(true);
    expect(host.timers.length).toBe(0);
  });

  it('schedules nothing while the page is hidden or the context is suspended, and does not catch up after', () => {
    const host = new Host();
    const ctx = host.unlock();
    const m = new MusicPlayer(host);
    m.setEnabled(true);
    host.advance(2000);
    host.isHidden = true;
    const n = m.stats().notes;
    host.advance(20_000);
    expect(m.stats().notes).toBe(n);
    host.isHidden = false;
    ctx.state = 'suspended';
    host.advance(5_000);
    expect(m.stats().notes).toBe(n);
    // The context's clock ran on meanwhile (30 s): the walk restarts from now, without
    // a burst of the 30 s of steps it missed.
    ctx.state = 'running';
    ctx.currentTime += 30;
    const t0 = ctx.currentTime;
    const before = oscs(ctx).length;
    host.advance(TICK_MS);
    const fresh = oscs(ctx).slice(before);
    expect(fresh.length).toBeLessThanOrEqual(2);
    for (const o of fresh) expect(o.startAt!).toBeGreaterThanOrEqual(t0);
    host.advance(4000);
    expect(m.stats().notes).toBeGreaterThan(n);
  });

  it('starts over on a rebuilt context (the engine replaces one that hangs)', () => {
    const host = new Host();
    const first = host.unlock();
    const m = new MusicPlayer(host);
    m.setEnabled(true);
    host.advance(2000);
    const second = host.unlock();
    host.advance(3000);
    expect(m.stats().playing).toBe(true);
    expect(oscs(second).length).toBeGreaterThan(0);
    expect(oscs(second).every((o) => reaches(o, host.busNode!))).toBe(true);
    expect(oscs(first).length).toBeGreaterThan(0);
  });
});
