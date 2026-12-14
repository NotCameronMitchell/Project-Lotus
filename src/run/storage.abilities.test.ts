/**
 * WP-05 (plan 2.4, 8.3): a duel saved at every trigger-only say (`resume` 'draw', 'blocks',
 * 'damage2', 'main2', 'cleanup') and with each ability choice open (`order`, `aim`) round-trips
 * through storage and plays on exactly like the duel that was never saved. Live card data.
 * (The `stake` choice has its own file, storage.stake.test.ts.)
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { GAME_DB, initGameDb } from '../data';
import { applyAction, whoMustAct } from '../engine';
import type { Action, DuelState, PlayerId, RunState } from '../engine';
import { answer, build, passAll, uidIn, type BuildSpec } from '../engine/testkit';
import { draftPick, loadRun, newMeta, saveRun, startDuel, startRun } from './index';
import { validDuel } from './storage';

beforeAll(initGameDb);
afterEach(() => saveRun(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const ALL_SHRINES = ['shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_ember', 'shrine_stone'];

/** A run saved mid-duel, whose duel the tests replace. */
function duelRun(): RunState {
  const meta = newMeta();
  let run = startRun(meta, 77, 0).run;
  while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer[0]);
  return startDuel(run, meta);
}

/** An untargeted Windsown rite from live data: holding it (with energy) gives the human an option, so play stops at each say. */
function windsownRite(): string {
  const def = Object.values(GAME_DB.cards).find(
    (d) => d.type === 'rite' && d.speed === 'windsown' && !d.target && !(d.effects ?? []).some((e) => e.kind === 'sacrifice'),
  );
  if (!def) throw new Error('no untargeted Windsown rite in live data');
  return def.id;
}

function duel(spec: BuildSpec): DuelState {
  const deck = Array.from({ length: 8 }, () => 'shrine_bloom');
  return build({
    ...spec,
    player: { shrines: [...ALL_SHRINES, ...ALL_SHRINES], hand: [windsownRite()], deck, ...spec.player },
    enemy: { deck, ...spec.enemy },
  });
}

/** Saves `s` in a run, loads it back, and checks it is the same duel. */
function roundTrip(s: DuelState): DuelState {
  expect(validDuel(clone(s))).toBe(true);
  saveRun({ ...duelRun(), duel: s });
  const loaded = loadRun()!;
  expect(loaded.stage).toBe('duel');
  expect(loaded.duel).toEqual(s);
  return loaded.duel!;
}

/** Plays on from `s`: every choice takes its assumed answer, and both sides pass until play rests. */
const playOn = (s: DuelState): string => JSON.stringify(passAll(s));

function attack(s: DuelState, attackers: string[]): DuelState {
  s = applyAction(s, { type: 'goToCombat', player: s.active });
  s = passAll(s);
  return applyAction(s, { type: 'declareAttackers', player: s.active, attackers });
}

const spirit = (s: DuelState, p: PlayerId, defId: string) => uidIn(s, p, 'spirits', defId);

describe('saves at trigger-only says and open ability choices (live data)', () => {
  it("resume 'draw': a dawn ability waits at the human's Dawn", () => {
    let t = duel({ active: 'enemy', player: { spirits: ['pillar_sage'] } });
    t = applyAction(t, { type: 'endTurn', player: 'enemy' });
    while (t.resume === null && t.phase !== 'ended') t = applyAction(t, { type: 'pass', player: whoMustAct(t)! });
    expect([t.resume, t.phase, t.active, t.priority]).toEqual(['draw', 'main1', 'player', 'player']);
    expect(playOn(roundTrip(t))).toBe(playOn(t));
  });

  it("resume 'blocks': an attack ability waits before blocks", () => {
    let s = duel({ player: { spirits: ['kilnforged_sentinel', 'pillar_sage'] }, enemy: { spirits: ['pillar_sage'] } });
    s = attack(s, [spirit(s, 'player', 'kilnforged_sentinel')]);
    expect([s.resume, s.phase, s.priority]).toEqual(['blocks', 'declareAttackers', 'player']);
    expect(playOn(roundTrip(s))).toBe(playOn(s));
  });

  it("resume 'main2' and 'damage2': strike abilities wait after a damage step", () => {
    let s = duel({ player: { spirits: ['sh_gloamfen_leech'] } });
    s = attack(s, [spirit(s, 'player', 'sh_gloamfen_leech')]);
    s = applyAction(s, { type: 'pass', player: 'player' });
    expect([s.resume, s.phase, s.priority]).toEqual(['main2', 'brink', 'player']);
    expect(playOn(roundTrip(s))).toBe(playOn(s));

    let t = duel({ player: { spirits: ['em_cinderjaw_tyrant', 'pillar_sage'] } });
    t = attack(t, [spirit(t, 'player', 'em_cinderjaw_tyrant'), spirit(t, 'player', 'pillar_sage')]);
    t = applyAction(t, { type: 'pass', player: 'player' });
    expect([t.resume, t.phase, t.priority]).toEqual(['damage2', 'brink', 'player']);
    expect(t.combat!.second).toEqual([spirit(t, 'player', 'pillar_sage')]);
    expect(playOn(roundTrip(t))).toBe(playOn(t));
  });

  it("resume 'cleanup': a fall at cleanup waits after Dusk, then cleanup runs again", () => {
    let s = duel({ player: { spirits: [{ defId: 'duskwing_bat', permToughness: -1, tempToughness: 1 }] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    while (s.resume === null && s.phase !== 'ended') s = applyAction(s, { type: 'pass', player: whoMustAct(s)! });
    expect([s.resume, s.phase, s.active, s.priority]).toEqual(['cleanup', 'dusk', 'player', 'player']);
    expect(playOn(roundTrip(s))).toBe(playOn(s));
  });

  it('an open order choice (Perennial beside a recall) round-trips', () => {
    let s = duel({
      player: {
        spirits: ['ec_sh_barrowlight_necromancer', { defId: 'ec_bl_hedgerow_rose', permToughness: -1, tempToughness: 1 }],
      },
    });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    while (s.choices.length === 0 && s.phase !== 'ended') s = applyAction(s, { type: 'pass', player: whoMustAct(s)! });
    expect(s.choices[0]).toMatchObject({ kind: 'order', player: 'player' });
    expect(s.resume).toBe('cleanup');
    const loaded = roundTrip(s);
    const ids = (s.choices[0] as { ids: string[] }).ids;
    const reversed: Action = { type: 'orderTriggers', player: 'player', ids: ids.slice().reverse() };
    expect(playOn(answer(loaded, reversed))).toBe(playOn(answer(s, reversed)));
  });

  it('an open aim choice (a re-aim with two targets) round-trips', () => {
    let s = duel({ player: { spirits: ['pillar_sage', 'sh_gloamfen_leech'], hand: [windsownRite(), 'petalwing_moth'] } });
    const moth = s.players.player.hand.find((c) => c.defId === 'petalwing_moth')!;
    // The Moth buds aimed at a spirit that has left since (its uid is gone).
    s = {
      ...s,
      players: { ...s.players, player: { ...s.players.player, hand: s.players.player.hand.filter((c) => c !== moth) } },
      bud: [{ id: `b${s.nextUid}`, batch: `b${s.nextUid}`, controller: 'player', source: { kind: 'card', card: moth }, target: { kind: 'spirit', uid: 'c999' } }],
      nextUid: s.nextUid + 1,
      priority: 'enemy',
      passedBy: 'player',
      lastAdd: 'player',
    };
    s = applyAction(s, { type: 'pass', player: 'enemy' });
    expect(s.choices[0]).toMatchObject({ kind: 'aim', player: 'player' });
    const loaded = roundTrip(s);
    const choice = s.choices[0] as { id: string; targets: Array<{ kind: 'spirit'; uid: string }> };
    const pick: Action = { type: 'aim', player: 'player', id: choice.id, target: choice.targets[1] };
    expect(playOn(answer(loaded, pick))).toBe(playOn(answer(s, pick)));
  });
});
