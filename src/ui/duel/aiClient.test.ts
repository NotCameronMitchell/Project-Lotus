/**
 * PF-01: the AI worker client. A fake worker stands in for the module worker: it answers with
 * the worker's own handler (`answerAiRequest`) on a structured clone of the state, a turn of
 * the event loop later, as the real one does. A duel played through it, through the in-thread
 * fallback, and through a worker that fails halfway, is the same duel.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { chooseAiAction } from '../../ai';
import { applyAction, createDuel, getOpponentDef, validateAction, whoMustAct } from '../../engine';
import type { Action, AiStyle, DuelState, PlayerId } from '../../engine';
import { initGameDb, OPPONENTS } from '../../data';
import { AiClient, WORKER_TIMEOUT_MS } from './aiClient';
import type { WorkerLike } from './aiClient';
import { answerAiRequest, isAiReply } from './aiProtocol';
import type { AiReply, AiRequest } from './aiProtocol';

beforeAll(() => initGameDb());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

interface FakeWorkerOptions {
  /** Answer the n-th request (1-based) with this instead (an error reply, silence, a throw). */
  misbehave?: (n: number, req: AiRequest) => AiReply | 'silent' | 'throw' | null;
  /** Answer synchronously-late: after this many ms (fake timers) instead of a macrotask. */
  delayMs?: number;
}

class FakeWorker implements WorkerLike {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onmessageerror: ((e: unknown) => void) | null = null;
  terminated = false;
  received: AiRequest[] = [];
  constructor(private readonly o: FakeWorkerOptions = {}) {}
  postMessage(msg: unknown): void {
    // A structured clone, as postMessage makes: the worker never shares the page's objects.
    const req = structuredClone(msg) as AiRequest;
    this.received.push(req);
    const n = this.received.length;
    const odd = this.o.misbehave?.(n, req) ?? null;
    if (odd === 'throw') throw new Error('could not clone');
    if (odd === 'silent') return;
    const reply = odd ?? answerAiRequest(req);
    setTimeout(() => {
      if (!this.terminated) this.onmessage?.({ data: structuredClone(reply) });
    }, this.o.delayMs ?? 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

function fakeFactory(o: FakeWorkerOptions = {}): { make: () => FakeWorker; made: FakeWorker[] } {
  const made: FakeWorker[] = [];
  return {
    made,
    make: () => {
      const w = new FakeWorker(o);
      made.push(w);
      return w;
    },
  };
}

/** A real duel, played by the AI to the enemy's first main-phase step of turn 2. */
function enemyMain(): DuelState {
  const p = getOpponentDef(OPPONENTS[0].id);
  const e = getOpponentDef(OPPONENTS[1].id);
  let s = createDuel({ seed: 11, playerDeck: p.deck, enemyDeck: e.deck, playerLife: p.life, enemyLife: e.life, playerRelics: [], enemyRelics: [], first: 'player', freeMulligans: 1 });
  for (let guard = 0; guard < 400; guard++) {
    const who = whoMustAct(s);
    if (who === 'enemy' && s.turn >= 2 && s.phase === 'main1' && s.priority === null && s.choices.length === 0) return s;
    s = applyAction(s, chooseAiAction(s, who!, 'midrange'));
  }
  throw new Error('no enemy main phase reached');
}

describe('AiClient (PF-01)', () => {
  it('asks the worker with a structured clone of the state and resolves with its action', async () => {
    const f = fakeFactory();
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    expect(whoMustAct(s)).toBe('enemy');
    const d = await client.decide(s, 'enemy', 'midrange');
    expect(d?.via).toBe('worker');
    expect(d?.action).toEqual(chooseAiAction(s, 'enemy', 'midrange'));
    expect(f.made).toHaveLength(1);
    expect(f.made[0].received).toHaveLength(1);
    // The worker got a copy, not the page's object.
    expect(f.made[0].received[0].state).not.toBe(s);
    expect(JSON.stringify(f.made[0].received[0].state)).toBe(JSON.stringify(s));
    expect(client.stats).toEqual({ worker: 1, thread: 0, dropped: 0, failures: 0 });
  });

  it('starts one worker and keeps it for later decisions (warm starts it early)', async () => {
    const f = fakeFactory();
    const client = new AiClient({ factory: f.make });
    client.warm();
    expect(f.made).toHaveLength(1);
    const s = enemyMain();
    await client.decide(s, 'enemy', 'midrange');
    await client.decide(s, 'enemy', 'aggro');
    expect(f.made).toHaveLength(1);
    expect(f.made[0].received).toHaveLength(2);
    expect(client.stats.worker).toBe(2);
  });

  it('decides in-thread where there are no workers', async () => {
    const client = new AiClient({ factory: null });
    expect(client.usesWorker).toBe(false);
    const s = enemyMain();
    const d = await client.decide(s, 'enemy', 'midrange');
    expect(d?.via).toBe('thread');
    expect(d?.action).toEqual(chooseAiAction(s, 'enemy', 'midrange'));
    expect(client.stats).toEqual({ worker: 0, thread: 1, dropped: 0, failures: 0 });
  });

  it('decides in-thread when the worker cannot start, and does not try it again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let tries = 0;
    const client = new AiClient({
      factory: () => {
        tries++;
        throw new Error('blocked by policy');
      },
    });
    const s = enemyMain();
    expect((await client.decide(s, 'enemy', 'midrange'))?.via).toBe('thread');
    expect((await client.decide(s, 'enemy', 'midrange'))?.via).toBe('thread');
    expect(tries).toBe(1);
    expect(client.usesWorker).toBe(false);
    expect(client.stats.failures).toBe(1);
  });

  it('an error reply is answered in-thread, and the worker is not used again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = fakeFactory({ misbehave: (n, req) => (n === 1 ? { id: req.id, error: 'boom' } : null) });
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    const d = await client.decide(s, 'enemy', 'midrange');
    expect(d?.via).toBe('thread');
    expect(d?.action).toEqual(chooseAiAction(s, 'enemy', 'midrange'));
    expect(f.made[0].terminated).toBe(true);
    expect((await client.decide(s, 'enemy', 'midrange'))?.via).toBe('thread');
    expect(f.made).toHaveLength(1);
    expect(client.stats).toMatchObject({ worker: 0, thread: 2, failures: 1 });
  });

  it('a worker that throws on postMessage falls back in-thread', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = fakeFactory({ misbehave: () => 'throw' });
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    const d = await client.decide(s, 'enemy', 'midrange');
    expect(d?.via).toBe('thread');
    expect(client.usesWorker).toBe(false);
  });

  it('a worker error event answers what waits in-thread', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = fakeFactory({ misbehave: () => 'silent' });
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    const p = client.decide(s, 'enemy', 'midrange');
    f.made[0].onerror?.({ message: 'script error' });
    const d = await p;
    expect(d?.via).toBe('thread');
    expect(d?.action).toEqual(chooseAiAction(s, 'enemy', 'midrange'));
    expect(client.stats.failures).toBe(1);
  });

  it('a worker that never answers is given up on after the timeout', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = fakeFactory({ misbehave: () => 'silent' });
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    let got: unknown = 'pending';
    void client.decide(s, 'enemy', 'midrange').then((d) => (got = d));
    await vi.advanceTimersByTimeAsync(WORKER_TIMEOUT_MS - 1);
    expect(got).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect((got as { via: string }).via).toBe('thread');
    expect(f.made[0].terminated).toBe(true);
    expect(client.stats.failures).toBe(1);
  });

  it('drops a reply for a state that is no longer current', async () => {
    const f = fakeFactory();
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    let current: DuelState = s;
    const p = client.decide(s, 'enemy', 'midrange', { isCurrent: (st) => st === current });
    // The duel moves on (the human acted, a reload, a fixture) before the worker answers.
    current = { ...s };
    expect(await p).toBeNull();
    expect(client.stats).toMatchObject({ worker: 1, dropped: 1 });
    // In-thread, the same check applies.
    const t = new AiClient({ factory: null });
    expect(await t.decide(s, 'enemy', 'midrange', { isCurrent: () => false })).toBeNull();
    expect(t.stats.dropped).toBe(1);
  });

  it('ignores replies it did not ask for (unknown ids, foreign messages)', async () => {
    const f = fakeFactory({ misbehave: () => 'silent' });
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    let got: unknown = 'pending';
    void client.decide(s, 'enemy', 'midrange').then((d) => (got = d));
    const w = f.made[0];
    const id = w.received[0].id;
    w.onmessage?.({ data: { id: id + 99, action: { type: 'pass', player: 'enemy' } } });
    w.onmessage?.({ data: 'hello' });
    w.onmessage?.({ data: { id } });
    await Promise.resolve();
    expect(got).toBe('pending');
    // Its own reply still lands.
    const action = chooseAiAction(s, 'enemy', 'midrange');
    w.onmessage?.({ data: { id, action } });
    await Promise.resolve();
    expect((got as { action: Action }).action).toEqual(action);
  });

  it('dispose drops what waits (resolves null) and stops the worker; the next decision starts a new one', async () => {
    const f = fakeFactory({ delayMs: 5 });
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    const p = client.decide(s, 'enemy', 'midrange');
    client.dispose();
    expect(await p).toBeNull();
    expect(f.made[0].terminated).toBe(true);
    expect(client.stats.dropped).toBe(1);
    const d = await client.decide(s, 'enemy', 'midrange');
    expect(d?.via).toBe('worker');
    expect(f.made).toHaveLength(2);
  });

  it('turning workers off answers in-thread (what waits too); turning them back on uses a worker again', async () => {
    const f = fakeFactory({ delayMs: 5 });
    const client = new AiClient({ factory: f.make });
    const s = enemyMain();
    const p = client.decide(s, 'enemy', 'midrange');
    client.setWorkerEnabled(false);
    expect((await p)?.via).toBe('thread');
    expect((await client.decide(s, 'enemy', 'midrange'))?.via).toBe('thread');
    client.setWorkerEnabled(true);
    expect((await client.decide(s, 'enemy', 'midrange'))?.via).toBe('worker');
    expect(client.stats.failures).toBe(0);
  });

  it('isAiReply accepts replies only', () => {
    expect(isAiReply({ id: 1, action: { type: 'pass', player: 'enemy' } })).toBe(true);
    expect(isAiReply({ id: 1, error: 'x' })).toBe(true);
    expect(isAiReply({ id: 1 })).toBe(false);
    expect(isAiReply({ action: {} })).toBe(false);
    expect(isAiReply(null)).toBe(false);
  });

  it('answerAiRequest never throws', () => {
    const r = answerAiRequest({ id: 3, state: enemyMain(), player: 'enemy', style: 'midrange' }, () => {
      throw new Error('bad state');
    });
    expect(r).toEqual({ id: 3, error: 'bad state' });
  });
});

describe('the same duel with the AI in the worker or in-thread (PF-01)', () => {
  /** An AI-vs-AI duel where every decision goes through `client` (both seats). */
  async function playThrough(client: AiClient, seed: number, a: string, b: string): Promise<{ actions: string[]; final: DuelState }> {
    const p = getOpponentDef(a);
    const e = getOpponentDef(b);
    let s = createDuel({
      seed,
      playerDeck: p.deck,
      enemyDeck: e.deck,
      playerLife: p.life,
      enemyLife: e.life,
      playerRelics: p.relics ?? [],
      enemyRelics: e.relics ?? [],
      first: seed % 2 ? 'player' : 'enemy',
      freeMulligans: 1,
    });
    const styles: Record<PlayerId, AiStyle> = { player: p.aiStyle, enemy: e.aiStyle };
    const actions: string[] = [];
    for (let i = 0; i < 4000 && s.phase !== 'ended'; i++) {
      const who = whoMustAct(s)!;
      const d = await client.decide(s, who, styles[who], { isCurrent: (st) => st === s });
      if (!d) throw new Error('a decision was dropped');
      expect(validateAction(s, d.action)).toBeNull();
      actions.push(JSON.stringify(d.action));
      s = applyAction(s, d.action);
    }
    return { actions, final: s };
  }

  it('worker, in-thread, and a worker that fails halfway play the same duel', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = OPPONENTS[0].id;
    const b = OPPONENTS[2].id;
    const viaWorker = new AiClient({ factory: fakeFactory().make });
    const inThread = new AiClient({ factory: null });
    const failing = new AiClient({ factory: fakeFactory({ misbehave: (n, req) => (n === 40 ? { id: req.id, error: 'out of memory' } : null) }).make });
    // The test picks its own seed: the first from 4242 whose duel (played in-thread) takes more
    // than 40 decisions, so the worker fails halfway. No opponent's life or deck is held for it.
    let seed = 4242;
    let t = await playThrough(inThread, seed, a, b);
    while (t.actions.length <= 40 && seed < 4242 + 20) t = await playThrough(inThread, ++seed, a, b);
    expect(t.actions.length, `no duel of more than 40 decisions in seeds 4242..${seed}`).toBeGreaterThan(40);
    const w = await playThrough(viaWorker, seed, a, b);
    const f = await playThrough(failing, seed, a, b);
    expect(w.final.phase).toBe('ended');
    expect(w.actions.length).toBeGreaterThan(40);
    expect(viaWorker.stats.thread).toBe(0);
    expect(inThread.stats.worker).toBe(0);
    expect(failing.stats.worker).toBe(39);
    expect(failing.stats.failures).toBe(1);
    expect(t.actions).toEqual(w.actions);
    expect(f.actions).toEqual(w.actions);
    expect(JSON.stringify(t.final)).toBe(JSON.stringify(w.final));
    expect(JSON.stringify(f.final)).toBe(JSON.stringify(w.final));
  });
});
