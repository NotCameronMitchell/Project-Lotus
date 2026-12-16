/**
 * The enemy driver with the AI in the worker (PF-01, plan 5.3, K4). The AI now answers
 * asynchronously, at any time inside the beat; the driver still applies its action when the
 * beat ends, never earlier, so the screen's schedule is the one the uniform-pacing tests
 * (logic.test.ts, through `driverTiming`) pin: the same for a 5 ms worker answer, a 250 ms
 * one and an in-thread (synchronous) one, round-2 bud and Stake beats included. A reply for a
 * state that is no longer current is dropped.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action, DuelState } from '../../engine';
import { build, useTestDb } from '../../engine/testkit';
import { driverScript, EnemyDriver, lastApplied, pacingStats, resetPacingStats, safeFallback } from './driver';
import type { DriverSync, HostRef } from './driver';
import { driverTiming, enemyMoment } from './pacing';
import type { EnemyMoment } from './pacing';

beforeAll(useTestDb);

const T0 = 1_000_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  resetPacingStats();
  driverScript.hold = false;
  driverScript.script = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  driverScript.hold = false;
  driverScript.script = [];
});

const lots = ['shrine_ember', 'shrine_ember', 'shrine_bloom'];
/** The enemy's main phase: a free step. */
const stepState = (): DuelState => build({ active: 'enemy', phase: 'main1', turn: 2, enemy: { hand: ['pebble'], shrines: lots, deck: ['pebble', 'pebble'] }, player: { deck: ['pebble'] } });
/** The enemy holds the say (a decision point). */
const sayState = (): DuelState => ({ ...build({ active: 'player', phase: 'main1', turn: 2, player: { deck: ['pebble'] }, enemy: { deck: ['pebble'] } }), priority: 'enemy' });
/** The enemy's block step on your attack. */
const blockState = (): DuelState => build({ active: 'player', phase: 'declareBlockers', turn: 2, player: { deck: ['pebble'] }, enemy: { deck: ['pebble'] } });
/** An enemy choice (only `choices[0].player` matters to the driver's timing). */
const choiceState = (): DuelState => ({ ...sayState(), priority: null, choices: [{ player: 'enemy' } as unknown as DuelState['choices'][number]] });

const pass: Action = { type: 'pass', player: 'enemy' };
const endTurn: Action = { type: 'endTurn', player: 'enemy' };
const noBlocks: Action = { type: 'declareBlockers', player: 'enemy', blocks: {} };

type Compute = number | 'sync';

interface Harness {
  driver: EnemyDriver;
  sync: DriverSync;
  applied: Array<{ at: number; action: Action }>;
  asked: number[];
  setDuel: (s: DuelState) => void;
  duel: () => DuelState;
}

/**
 * The driver wired to a fake store and a fake AI that answers `answer` after `compute` ms
 * (asynchronously, as the worker does), or synchronously ('sync': the in-thread fallback).
 */
function harness(start: DuelState, o: { compute: Compute; answer: Action | null; busyMs?: number; host?: HostRef['current']; refuseFirst?: boolean }): Harness {
  let duel = start;
  const applied: Harness['applied'] = [];
  const asked: number[] = [];
  let refuse = !!o.refuseFirst;
  const driver = new EnemyDriver({
    getDuel: () => duel,
    apply: (a) => {
      if (refuse) {
        refuse = false;
        return null;
      }
      applied.push({ at: Date.now() - T0, action: a });
      duel = { ...duel };
      return duel;
    },
    decide: (_s, _style, _isCurrent) => {
      asked.push(Date.now() - T0);
      if (o.compute === 'sync') return o.answer;
      const ms = o.compute;
      return new Promise((res) => setTimeout(() => res(o.answer), ms));
    },
  });
  const sync: DriverSync = {
    duel,
    style: 'midrange',
    fast: false,
    fastForward: { current: false },
    busyUntil: { current: T0 + (o.busyMs ?? 0) },
    host: { current: o.host ?? null },
    paused: false,
  };
  return { driver, sync, applied, asked, setDuel: (s) => (duel = s), duel: () => duel };
}

/** When `driverTiming` (the uniform-pacing tests' clock) says the action is applied. */
function expected(moment: EnemyMoment, action: Action, computeMs: number, busyMs = 0, host: { start: number; end: number } | null = null): number {
  const from = host ? host.start : busyMs;
  const t = driverTiming(moment, action, {
    busyMs: host ? busyMs - from : 0,
    computeMs,
    fast: false,
    host: host ? { start: host.start - from, end: host.end - from } : null,
  });
  return from + t.applyAt;
}

describe('the enemy driver with the AI in the worker (PF-01, 5.3)', () => {
  const cases: Array<{ name: string; state: () => DuelState; moment: EnemyMoment; action: Action; beat: number }> = [
    { name: 'a say', state: sayState, moment: 'say', action: pass, beat: 300 },
    { name: 'a choice', state: choiceState, moment: 'choice', action: pass, beat: 300 },
    { name: 'its blocks', state: blockState, moment: 'blocks', action: noBlocks, beat: 450 },
    { name: 'a free step (end turn)', state: stepState, moment: 'step', action: endTurn, beat: 450 },
  ];

  for (const c of cases) {
    it(`${c.name}: applied when the beat ends, whenever the AI answers inside it`, async () => {
      expect(enemyMoment(c.state())).toBe(c.moment);
      const at: number[] = [];
      for (const compute of ['sync', 2, 5, 120, 250] as Compute[]) {
        vi.setSystemTime(T0);
        const h = harness(c.state(), { compute, answer: c.action });
        h.driver.sync(h.sync);
        await vi.advanceTimersByTimeAsync(2000);
        expect(h.asked, `asked at once (${compute})`).toEqual([0]);
        expect(h.applied.map((x) => x.action)).toEqual([c.action]);
        at.push(h.applied[0].at);
        expect(h.applied[0].at).toBe(expected(c.moment, c.action, compute === 'sync' ? 0 : compute));
        h.driver.stop();
      }
      // One schedule for every answer time: the beat, never shortened (K4).
      expect(at).toEqual(at.map(() => c.beat));
      expect(pacingStats.overruns).toBe(0);
      if (c.moment !== 'step') {
        expect(pacingStats.decisions).toBe(5);
        expect(pacingStats.beatMs).toEqual([0, 2, 5, 120, 250]);
      } else expect(pacingStats.stepMs).toEqual([0, 2, 5, 120, 250]);
    });
  }

  it('waits for the effects playing now before the beat starts', async () => {
    const h = harness(sayState(), { compute: 40, answer: pass, busyMs: 200 });
    h.driver.sync(h.sync);
    await vi.advanceTimersByTimeAsync(199);
    expect(h.asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.asked).toEqual([200]);
    expect(h.applied[0].at).toBe(500);
    expect(h.applied[0].at).toBe(expected('say', pass, 40, 200));
  });

  it('an answer that overruns the beat is applied when it comes, and counted (a perf bug)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = harness(sayState(), { compute: 320, answer: pass });
    h.driver.sync(h.sync);
    await vi.advanceTimersByTimeAsync(1000);
    // (A zero-delay timer fires a tick later under fake timers.)
    expect(h.applied[0].at).toBeGreaterThanOrEqual(320);
    expect(h.applied[0].at).toBeLessThanOrEqual(321);
    expect(pacingStats.overruns).toBe(1);
    expect(pacingStats.maxComputeMs).toBe(320);
    warn.mockRestore();
  });

  describe('round-2 beats: a decision hosted by a bud or Stake beat runs inside it', () => {
    for (const compute of ['sync', 5, 250] as Compute[]) {
      it(`a long bud beat (ask at its start, apply at its end; AI ${compute})`, async () => {
        const s = sayState();
        const host = { state: s, start: T0 + 100, end: T0 + 700 };
        const h = harness(s, { compute, answer: pass, busyMs: 700, host });
        h.driver.sync(h.sync);
        await vi.advanceTimersByTimeAsync(2000);
        expect(h.asked).toEqual([100]);
        expect(h.applied[0].at).toBe(700);
        expect(h.applied[0].at).toBe(expected('say', pass, compute === 'sync' ? 0 : compute, 700, { start: 100, end: 700 }));
        expect(lastApplied.driverBeat).toBe(true);
      });

      it(`a short Stake beat is held to the decision beat (AI ${compute})`, async () => {
        const s = choiceState();
        const host = { state: s, start: T0 + 100, end: T0 + 250 };
        const h = harness(s, { compute, answer: pass, busyMs: 250, host });
        h.driver.sync(h.sync);
        await vi.advanceTimersByTimeAsync(2000);
        expect(h.asked).toEqual([100]);
        expect(h.applied[0].at).toBe(400);
        expect(h.applied[0].at).toBe(expected('choice', pass, compute === 'sync' ? 0 : compute, 250, { start: 100, end: 250 }));
      });
    }

    it('a host beat for another state hosts nothing', async () => {
      const s = sayState();
      const h = harness(s, { compute: 5, answer: pass, busyMs: 0, host: { state: { ...s }, start: T0 + 100, end: T0 + 700 } });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.asked).toEqual([0]);
      expect(h.applied[0].at).toBe(300);
    });
  });

  describe('a reply for a state that is no longer current is dropped', () => {
    it('the duel moved on while the worker thought', async () => {
      const h = harness(sayState(), { compute: 100, answer: pass });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(50);
      h.setDuel({ ...h.duel() });
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.applied).toEqual([]);
      expect(pacingStats.dropped).toBe(1);
    });

    it('the duel moved on after the answer, before the beat ended', async () => {
      const h = harness(sayState(), { compute: 20, answer: pass });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(100);
      h.setDuel({ ...h.duel() });
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.applied).toEqual([]);
    });

    it('the screen paused for a sheet: nothing applied; unpaused, it asks again', async () => {
      const h = harness(sayState(), { compute: 100, answer: pass });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(50);
      h.driver.sync({ ...h.sync, paused: true });
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.applied).toEqual([]);
      expect(pacingStats.dropped).toBe(1);
      h.driver.sync({ ...h.sync, paused: false });
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.asked).toEqual([0, 2050]);
      expect(h.applied.map((x) => x.at)).toEqual([2350]);
    });

    it('stopped (the screen unmounted): nothing applied', async () => {
      const h = harness(stepState(), { compute: 100, answer: endTurn });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(200);
      h.driver.stop();
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.applied).toEqual([]);
    });

    it('paused from the start: the AI is not asked', async () => {
      const h = harness(sayState(), { compute: 5, answer: pass });
      h.driver.sync({ ...h.sync, paused: true });
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.asked).toEqual([]);
    });
  });

  describe('fallbacks', () => {
    it('no answer (the AI failed): the "nothing new" action plays at the same time', async () => {
      const s = stepState();
      const h = harness(s, { compute: 10, answer: null });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(2000);
      const fb = safeFallback(s)!;
      expect(fb.type).toBe('endTurn');
      expect(h.applied).toEqual([{ at: 450, action: fb }]);
    });

    it('a refused action: the fallback is applied instead', async () => {
      const s = stepState();
      const cast: Action = { type: 'cast', player: 'enemy', uid: s.players.enemy.hand[0].uid };
      const h = harness(s, { compute: 10, answer: cast, refuseFirst: true });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.applied.map((x) => x.action)).toEqual([safeFallback(s)]);
      expect(h.applied[0].at).toBe(700);
    });

    it('a rejected promise counts as no answer', async () => {
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      const s = stepState();
      const applied: Action[] = [];
      const driver = new EnemyDriver({
        getDuel: () => s,
        apply: (a) => {
          applied.push(a);
          return { ...s };
        },
        decide: () => Promise.reject(new Error('worker gone')),
      });
      driver.sync({ duel: s, style: 'midrange', fast: false, fastForward: { current: false }, busyUntil: { current: T0 }, paused: false });
      await vi.advanceTimersByTimeAsync(2000);
      expect(applied).toEqual([safeFallback(s)]);
      expect(err).toHaveBeenCalled();
    });
  });

  describe('smoke scripting (driverScript)', () => {
    it('a scripted action is used without asking the AI, on the same schedule', async () => {
      driverScript.script = [endTurn];
      const h = harness(stepState(), { compute: 5, answer: null });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.asked).toEqual([]);
      expect(h.applied).toEqual([{ at: 450, action: endTurn }]);
      expect(driverScript.script).toEqual([]);
    });

    it('hold: the driver waits until released', async () => {
      driverScript.hold = true;
      const h = harness(sayState(), { compute: 5, answer: pass });
      h.driver.sync(h.sync);
      await vi.advanceTimersByTimeAsync(1000);
      expect(h.asked).toEqual([]);
      driverScript.hold = false;
      await vi.advanceTimersByTimeAsync(1000);
      expect(h.asked).toHaveLength(1);
      expect(h.applied).toHaveLength(1);
    });
  });

  it('fast-forward shortens step pauses, never beats', async () => {
    for (const [state, action, beat] of [
      [sayState, pass, 300],
      [stepState, endTurn, 150],
    ] as const) {
      vi.setSystemTime(T0);
      const h = harness(state(), { compute: 5, answer: action });
      h.driver.sync({ ...h.sync, fastForward: { current: true } });
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.applied[0].at).toBe(beat);
      h.driver.stop();
    }
  });
});
