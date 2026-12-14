/**
 * WP-03 acceptance (D3): a duel saved with a Stake choice open round-trips through
 * storage, and the loaded duel reaches the same final state as the one never saved.
 *
 * Live data has no Nip card until WP-04 lands, so this file adds one synthetic Windsown
 * Nip with a Stake to the live card table for its own run (vitest isolates test files).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { chooseAiAction } from '../ai';
import { GAME_DB, initGameDb } from '../data';
import { applyAction, whoMustAct } from '../engine';
import type { CardDef, CardInstance, DuelState, PlayerId, RunState } from '../engine';
import { draftPick, loadRun, newMeta, saveRun, startDuel, startRun } from './index';
import { validDuel } from './storage';

const NIP_ID = 'wp03_stake_nip';
const NIP: CardDef = {
  id: NIP_ID,
  name: 'Test Heron',
  type: 'rite',
  speed: 'windsown',
  elements: ['tide'],
  cost: { generic: 0, pips: ['tide'] },
  rarity: 'common',
  effects: [{ kind: 'nip', to: 'target', stake: 2 }],
  target: { side: 'enemy', kinds: ['bud'] },
  glyph: '✦',
};

beforeAll(() => {
  GAME_DB.cards[NIP_ID] = NIP;
  initGameDb();
});
afterAll(() => {
  delete GAME_DB.cards[NIP_ID];
});
afterEach(() => saveRun(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function duelRun(seed: number): RunState {
  const meta = newMeta();
  let run = startRun(meta, seed, 0).run;
  while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer[0]);
  return startDuel(run, meta);
}

/** One AI move for whoever must act (both seats midrange), or null once the duel is over. */
function step(s: DuelState): DuelState | null {
  const who = whoMustAct(s);
  if (!who || s.winner !== null) return null;
  return applyAction(s, chooseAiAction(s, who, 'midrange'));
}

function playOut(duel: DuelState): DuelState {
  let s = duel;
  for (let i = 0; i < 20000; i++) {
    const next = step(s);
    if (!next) return s;
    s = next;
  }
  throw new Error('duel did not end');
}

/** The human's quiet main1 of a real duel, with a Cinder Arrow to cast and the enemy holding the Nip. */
function setUp(seed: number): DuelState {
  let s: DuelState | null = duelRun(seed).duel!;
  while (s && !(s.phase === 'main1' && s.active === 'player' && s.bud.length === 0)) s = step(s);
  if (!s) throw new Error('no main1');
  const d = clone(s);
  const card = (owner: PlayerId, defId: string): CardInstance => ({ uid: `c${d.nextUid++}`, defId, owner });
  const shrines = (owner: PlayerId, defId: string, n: number) =>
    Array.from({ length: n }, () => ({ ...card(owner, defId), exhausted: false }));
  d.players.player.hand.push(card('player', 'cinder_arrow'));
  d.players.player.shrines.push(...shrines('player', 'shrine_ember', 5));
  d.players.enemy.hand.push(card('enemy', NIP_ID));
  d.players.enemy.shrines.push(...shrines('enemy', 'shrine_tide', 1));
  return d;
}

describe('a Stake choice saved mid-duel', () => {
  it('round-trips and reaches the same final state', () => {
    let s = setUp(4242);
    const arrow = s.players.player.hand.find((c) => c.defId === 'cinder_arrow')!.uid;
    s = applyAction(s, { type: 'cast', player: 'player', uid: arrow, target: { kind: 'player', player: 'enemy' } });
    // The AI holds the Nip, so it gets the say; it slips the Nip in against the Arrow.
    expect(s.priority).toBe('enemy');
    const nip = s.players.enemy.hand.find((c) => c.defId === NIP_ID)!.uid;
    s = applyAction(s, { type: 'cast', player: 'enemy', uid: nip, target: { kind: 'bud', id: s.bud[s.bud.length - 1].id } });
    while (s.choices.length === 0) s = applyAction(s, { type: 'pass', player: whoMustAct(s)! });
    expect(s.choices).toEqual([expect.objectContaining({ kind: 'stake', player: 'player', amount: 2, by: 'enemy', nipDefId: NIP_ID })]);

    expect(validDuel(clone(s))).toBe(true);
    saveRun({ ...duelRun(4242), duel: s });
    const loaded = loadRun()!;
    expect(loaded.stage).toBe('duel');
    expect(loaded.duel).toEqual(s);

    for (const pay of [true, false]) {
      const a = playOut(applyAction(s, { type: 'stake', player: 'player', pay }));
      const b = playOut(applyAction(loaded.duel!, { type: 'stake', player: 'player', pay }));
      expect(a.phase).toBe('ended');
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    }
  });
});
