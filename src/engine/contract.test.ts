/**
 * The v0.3 contract (plan 8.3 WP-01), with WP-03's Bud in place of the WP-01 stubs:
 * `pass` is legal only for the player holding the say; Rake waits for WP-05; a choice
 * holds play until answered; and the testkit helpers answer any choice with the
 * engine's assumed answer.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneState } from './clone';
import { REASONS } from './duel';
import { applyAction, getLegalActions, IllegalActionError, MAX_BUD, TURN_CAP, validateAction, whoMustAct } from './index';
import type { Action, BudItem, Choice, DuelState, PlayerId } from './index';
import {
  abilitiesOf,
  answer,
  answerAll,
  assumedAnswerOf,
  budOf,
  build,
  castAndUnfurl,
  castCard,
  itemDefId,
  passAll,
  playerRef,
  spiritRef,
  uidIn,
  useTestDb,
} from './testkit';

beforeAll(useTestDb);

const card = (id: string, defId: string, controller: PlayerId = 'player'): BudItem => ({
  id,
  batch: id,
  controller,
  source: { kind: 'card', card: { uid: `h-${id}`, defId, owner: controller } },
});
const ability = (id: string, batch: string, defId: string, controller: PlayerId = 'player'): BudItem => ({
  id,
  batch,
  controller,
  source: { kind: 'trigger', on: 'arrive', uid: `u-${id}`, defId },
});

/** A main1 state with something budding: `bud` bottom -> top, the say with `priority`. */
function budding(bud: BudItem[], priority: PlayerId = 'enemy'): DuelState {
  const s = build({
    player: { hand: ['flare', 'moss_bear', 'shrine_bloom'], shrines: ['shrine_ember', 'shrine_bloom', 'shrine_bloom', 'shrine_bloom'] },
    enemy: { spirits: ['cinder_pup'] },
  });
  return { ...s, bud, priority, passedBy: priority === 'player' ? 'enemy' : 'player' };
}

/** An empty window: the given phase with combat as the phase needs, `priority` first. */
function windowState(phase: 'rustle' | 'brink' | 'dusk', priority: PlayerId, passedBy: PlayerId | null): DuelState {
  const s = build({
    phase,
    player: { spirits: ['moss_bear'], hand: ['flare'] },
    enemy: { spirits: ['cinder_pup'], deck: ['pebble', 'pebble'] },
  });
  const combat = phase === 'dusk' ? null : { attackers: [], blocks: {}, blocked: [], rake: {}, second: null };
  return { ...s, combat, priority, passedBy };
}

const expectIllegal = (s: DuelState, a: Action, reason: string) => {
  expect(validateAction(s, a)).toBe(reason);
  expect(() => applyAction(s, a)).toThrow(IllegalActionError);
};

describe('v0.3 contract constants', () => {
  it('exports the limits through the engine entry point', () => {
    expect(TURN_CAP).toBe(80);
    expect(MAX_BUD).toBe(12);
  });
});

describe('whoMustAct with the say and choices (R-P1)', () => {
  it('the player holding the say acts; a choice comes first', () => {
    const s = budding([card('b1', 'flare')], 'enemy');
    expect(whoMustAct(s)).toBe('enemy');
    const order: Choice = { kind: 'order', player: 'player', ids: ['b1'] };
    expect(whoMustAct({ ...s, choices: [order] })).toBe('player');
    // Mulligan and the end ignore the say.
    expect(whoMustAct({ ...s, phase: 'mulligan' })).toBe('player');
    expect(whoMustAct({ ...s, phase: 'ended', winner: 'player' })).toBeNull();
  });

  it('a free step without the say has its phase actor', () => {
    const s = build({ active: 'enemy' });
    expect(whoMustAct(s)).toBe('enemy');
    expect(whoMustAct({ ...s, phase: 'declareBlockers' })).toBe('player');
  });
});

describe('the say in v0.2-style flows (WP-03 replaces the WP-01 stubs)', () => {
  it('with no options anywhere, a cast buds and unfurls in one action; pass is never legal in a quiet main', () => {
    let s = build({
      player: { hand: ['flare', 'moss_bear'], shrines: ['shrine_ember', 'shrine_bloom', 'shrine_bloom', 'shrine_bloom'] },
      enemy: { spirits: ['cinder_pup'] },
    });
    expect(validateAction(s, { type: 'pass', player: 'player' })).toBe(REASONS.nothingToUnfurl);
    expect(getLegalActions(s, 'player').some((a) => a.type === 'pass')).toBe(false);
    s = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'flare'), target: spiritRef(uidIn(s, 'enemy', 'spirits', 'cinder_pup')) });
    s = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'moss_bear') });
    expect(s.bud).toEqual([]);
    expect(s.priority).toBeNull();
    expect(s.passedBy).toBeNull();
    expect(s.choices).toEqual([]);
    expect(s.resume).toBeNull();
    expect(s.players.enemy.spirits).toHaveLength(0);
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['moss_bear']);
  });

  it('with the say and no Windsown card or Spur, pass is the only legal action; everything else waits', () => {
    const s = budding([card('b1', 'flare', 'enemy')], 'player');
    expect(getLegalActions(s, 'player')).toEqual([{ type: 'pass', player: 'player' }]);
    expect(getLegalActions(s, 'enemy')).toEqual([]);
    expect(validateAction(s, { type: 'pass', player: 'player' })).toBeNull();
    expect(validateAction(s, { type: 'pass', player: 'enemy' })).toBe(REASONS.notYourSay);
    expectIllegal(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'flare'), target: playerRef('enemy') }, REASONS.handsown);
    expectIllegal(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'moss_bear') }, REASONS.mainOnly);
    expectIllegal(s, { type: 'playShrine', player: 'player', uid: uidIn(s, 'player', 'hand', 'shrine_bloom') }, REASONS.budFirst);
    expectIllegal(s, { type: 'endTurn', player: 'player' }, REASONS.budFirst);
    expectIllegal(s, { type: 'goToCombat', player: 'player' }, REASONS.budFirst);
  });

  it('rejects a Rake outside Brink, a Spur on a card without one, and answers with no choice open', () => {
    const s = build({ player: { spirits: ['moss_bear'] } });
    expectIllegal(s, { type: 'spur', player: 'player', uid: uidIn(s, 'player', 'spirits', 'moss_bear'), index: 0 }, 'It has no Spur.');
    expectIllegal(s, { type: 'rake', player: 'player', attacker: 'x', blockers: {}, toPlayer: 0 }, REASONS.rakeAtBrink);
    expectIllegal(s, { type: 'orderTriggers', player: 'player', ids: [] }, REASONS.nothingToChoose);
    expectIllegal(s, { type: 'aim', player: 'player', id: 'b1', target: playerRef('enemy') }, REASONS.nothingToChoose);
    expectIllegal(s, { type: 'stake', player: 'player', pay: true }, REASONS.nothingToChoose);
  });

  it('while a choice is open only its answer is legal ("Choose first."), and the answer applies', () => {
    const s: DuelState = {
      ...budding([ability('b1', 'b1', 'moss_bear'), ability('b2', 'b1', 'moss_bear')], 'player'),
      choices: [{ kind: 'order', player: 'player', ids: ['b2', 'b1'] }],
    };
    expect(getLegalActions(s, 'player')).toEqual([{ type: 'orderTriggers', player: 'player', ids: ['b2', 'b1'] }]);
    expectIllegal(s, { type: 'pass', player: 'player' }, REASONS.chooseFirst);
    expectIllegal(s, { type: 'endTurn', player: 'player' }, REASONS.chooseFirst);
    expectIllegal(s, { type: 'stake', player: 'player', pay: false }, REASONS.chooseFirst);
    expectIllegal(s, { type: 'orderTriggers', player: 'player', ids: ['b2', 'b2'] }, REASONS.chooseFirst);
    expect(validateAction(s, { type: 'orderTriggers', player: 'player', ids: ['b1', 'b2'] })).toBeNull();
    // The answer reorders the run (b1 now unfurls first, so it is on top) and play goes on.
    const t = applyAction(s, { type: 'orderTriggers', player: 'player', ids: ['b1', 'b2'] }, { assumePass: 'enemy' });
    expect(t.events).toContainEqual({ type: 'reordered', player: 'player', ids: ['b1', 'b2'] });
    expect(t.choices).toEqual([]);
  });

  it('an empty window closes after two passes in a row', () => {
    // Rustle opens with the defender's say and the attacker counted as passed (plan 1.2):
    // the defender's pass closes it, and attackers are declared.
    let s = windowState('rustle', 'enemy', 'player');
    expect(getLegalActions(s, 'enemy')).toEqual([{ type: 'pass', player: 'enemy' }]);
    s = applyAction(s, { type: 'pass', player: 'enemy' });
    expect(s.events).toContainEqual({ type: 'passed', player: 'enemy' });
    expect([s.phase, s.priority, s.passedBy, s.lastAdd]).toEqual(['declareAttackers', null, null, null]);
    expect(s.combat).not.toBeNull();

    // Brink: the attacker first, then (auto-passing, with no options) the defender; closing it
    // deals combat damage and goes to main2.
    s = windowState('brink', 'player', null);
    s = applyAction(s, { type: 'pass', player: 'player' });
    expect(s.events.filter((e) => e.type === 'passed')).toEqual([
      { type: 'passed', player: 'player' },
      { type: 'passed', player: 'enemy' },
    ]);
    expect([s.phase, s.priority, s.combat]).toEqual(['main2', null, null]);

    // Dusk: closing it ends the turn.
    s = windowState('dusk', 'enemy', 'player');
    s = passAll(s);
    expect(s.active).toBe('enemy');
    expect(s.phase).toBe('main1');
    expect(s.priority).toBeNull();
  });

  it('two passes with a non-empty Bud unfurl its top item', () => {
    const s = budding([card('b1', 'flare', 'enemy')], 'player');
    const t = applyAction({ ...s, bud: [{ ...s.bud[0], target: playerRef('player') }] }, { type: 'pass', player: 'player' });
    expect(t.events.map((e) => e.type)).toEqual(['passed', 'unfurled', 'damage']);
    expect(t.players.player.life).toBe(17);
    expect(t.players.enemy.graveyard.map((c) => c.uid)).toEqual(['h-b1']);
    expect([t.bud, t.priority, t.passedBy]).toEqual([[], null, null]);
  });
});

describe('clone covers the Bud, choices and combat', () => {
  it('a clone shares no mutable structure with the original', () => {
    const s: DuelState = {
      ...budding([{ ...card('b1', 'flare'), target: playerRef('enemy'), offeringPaid: ['u1'] }], 'enemy'),
      phase: 'brink',
      combat: { attackers: ['a'], blocks: { b: 'a' }, blocked: ['a'], rake: { a: { blockers: { b: 1 }, toPlayer: 2 } }, second: ['a'] },
      choices: [{ kind: 'order', player: 'player', ids: ['b1'] }],
    };
    const before = JSON.parse(JSON.stringify(s)) as DuelState;
    const c = cloneState(s);
    expect(c).toEqual({ ...s, events: [] });
    // Bud items and choices are immutable once made, so the lists are copied, not the items.
    expect(c.bud).not.toBe(s.bud);
    expect(c.choices).not.toBe(s.choices);
    c.bud.push(card('b2', 'flare'));
    c.choices.length = 0;
    c.combat!.blocked.push('x');
    c.combat!.rake.a.blockers.b = 9;
    c.combat!.second!.push('y');
    c.combat!.attackers.push('z');
    expect(JSON.parse(JSON.stringify(s))).toEqual(before);
  });
});

describe('testkit helpers', () => {
  it('budOf lists the Bud top first; abilitiesOf only abilities; itemDefId names the card', () => {
    const s = budding([card('b1', 'flare'), ability('b2', 'b2', 'moss_bear', 'enemy'), card('b3', 'peck', 'enemy')]);
    expect(budOf(s).map((b) => b.id)).toEqual(['b3', 'b2', 'b1']);
    expect(abilitiesOf(s).map((b) => b.id)).toEqual(['b2']);
    expect(budOf(s).map(itemDefId)).toEqual(['peck', 'moss_bear', 'flare']);
  });

  it('assumedAnswerOf: the pre-filled order, the first target, and Stake paid iff affordable', () => {
    const s = budding([ability('b1', 'b1', 'moss_bear'), ability('b2', 'b1', 'moss_bear')], 'player');
    expect(assumedAnswerOf(s, { kind: 'order', player: 'player', ids: ['b2', 'b1'] })).toEqual({
      type: 'orderTriggers', player: 'player', ids: ['b2', 'b1'],
    });
    expect(assumedAnswerOf(s, { kind: 'aim', player: 'player', id: 'b1', targets: [playerRef('enemy'), playerRef('player')] })).toEqual({
      type: 'aim', player: 'player', id: 'b1', target: playerRef('enemy'),
    });
    const stake = (amount: number): Choice => ({ kind: 'stake', player: 'player', id: 'b1', amount, by: 'enemy', nipUid: 'n', nipDefId: 'peck' });
    // Four ready shrines (and an empty pool): 4 can be staked, 5 can't.
    expect(assumedAnswerOf(s, stake(4))).toEqual({ type: 'stake', player: 'player', pay: true });
    expect(assumedAnswerOf(s, stake(5))).toEqual({ type: 'stake', player: 'player', pay: false });
  });

  it('answer needs an open choice; answerAll and passAll leave quiet states alone', () => {
    const s = build();
    expect(() => answer(s)).toThrow(/no choice/);
    expect(answerAll(s)).toBe(s);
    expect(passAll(s)).toBe(s);
  });

  it('castCard and castAndUnfurl cast as v0.2 did', () => {
    const s = build({
      player: { hand: ['flare', 'moss_bear'], shrines: ['shrine_ember', 'shrine_bloom', 'shrine_bloom', 'shrine_bloom'] },
      enemy: { spirits: ['cinder_pup'] },
    });
    const a = castCard(s, 'flare', spiritRef(uidIn(s, 'enemy', 'spirits', 'cinder_pup')));
    expect(a.players.enemy.spirits).toHaveLength(0);
    const b = castAndUnfurl(a, 'moss_bear');
    expect(b.players.player.spirits.map((x) => x.defId)).toEqual(['moss_bear']);
    expect([b.bud, b.priority, b.choices]).toEqual([[], null, []]);
  });
});
