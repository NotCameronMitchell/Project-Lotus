/**
 * WP-03: the Bud, priority, windows, Spurs, Nips and the Stake (plan 1.2–1.6, 1.8–1.12).
 * One block per rule id in scope; the worked sequences of 1.3 that have no ability; and the
 * Stake (D3) acceptance items. Abilities still resolve inline (v0.2 timing) until WP-05.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  assumedAnswer,
  blockStepWakes,
  budView,
  canCastNow,
  choiceView,
  couldAct,
  EngineError,
  getCardDef,
  getCastableCards,
  getLegalActions,
  hasOptions,
  hasSay,
  IllegalActionError,
  isSick,
  MAX_BUD,
  planCostPayment,
  planSpurPayment,
  planStakePayment,
  REASONS,
  shouldWake,
  spurOptions,
  spurUsable,
  targetLegal,
  validateAction,
  whoMustAct,
} from './index';
import type { Action, ApplyOptions, BudItem, DuelState, GameEvent, PlayerId, StopPolicy, TargetRef } from './index';
import { resolveTop } from './bud';
import { cloneState } from './clone';
import { Ctx } from './resolve';
import { budOf, build, passAll, playerRef, spiritRef, uidIn, useTestDb, type BuildSpec } from './testkit';

beforeAll(useTestDb);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const LIGHT: StopPolicy = { wake: 'light', slipIn: false, tillDawn: false };
const WIDE: StopPolicy = { wake: 'wide', slipIn: false, tillDawn: false };
const TILL_DAWN: StopPolicy = { wake: 'light', slipIn: false, tillDawn: true };
const SLIP_IN: StopPolicy = { wake: 'light', slipIn: true, tillDawn: false };

const hand = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'hand', defId, n);
const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const tl = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'talismans', defId, n);
const types = (s: DuelState) => s.events.map((e) => e.type);
const logs = (s: DuelState) => s.log.map((l) => l.text);
const ofType = <T extends GameEvent['type']>(s: DuelState, t: T) => s.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === t);
const budRef = (id: string): TargetRef => ({ kind: 'bud', id });
const top = (s: DuelState): BudItem => s.bud[s.bud.length - 1];

function cast(s: DuelState, p: PlayerId, defId: string, target?: TargetRef, opts?: ApplyOptions): DuelState {
  return applyAction(s, { type: 'cast', player: p, uid: hand(s, p, defId), ...(target ? { target } : {}) }, opts);
}
function pass(s: DuelState, opts?: ApplyOptions): DuelState {
  const p = whoMustAct(s)!;
  return applyAction(s, { type: 'pass', player: p }, opts);
}
function spur(s: DuelState, p: PlayerId, uid: string, target?: TargetRef, opts?: ApplyOptions): DuelState {
  return applyAction(s, { type: 'spur', player: p, uid, index: 0, ...(target ? { target } : {}) }, opts);
}
const expectIllegal = (s: DuelState, a: Action, reason: string) => {
  expect(validateAction(s, a)).toBe(reason);
  expect(() => applyAction(s, a)).toThrow(IllegalActionError);
};

/** Ready shrines that pay `n` of anything (any test card's pips). */
const lots = (n = 6) => Array.from({ length: n }, (_, i) => ['shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_stone'][i % 5]);

/** Both sides get plenty of energy; `spec` adds the rest. */
function duel(spec: BuildSpec = {}): DuelState {
  return build({
    ...spec,
    player: { shrines: lots(10), deck: ['pebble', 'pebble', 'pebble', 'pebble'], ...spec.player },
    enemy: { shrines: lots(10), deck: ['pebble', 'pebble', 'pebble', 'pebble'], ...spec.enemy },
  });
}

/** A state with `bud` (bottom -> top) and `priority` holding the say, the other player counted as passed. */
function budding(s: DuelState, bud: BudItem[], priority: PlayerId): DuelState {
  return { ...s, bud, priority, passedBy: priority === 'player' ? 'enemy' : 'player' };
}
let nextItem = 900;
function cardItem(controller: PlayerId, defId: string, target?: TargetRef): BudItem {
  const id = `b${nextItem++}`;
  return { id, batch: id, controller, source: { kind: 'card', card: { uid: `c${nextItem++}`, defId, owner: controller } }, ...(target ? { target } : {}) };
}

// ---------------------------------------------------------------------------
// 1.3 Worked sequences (the ones without abilities)
// ---------------------------------------------------------------------------

describe('1.3 worked sequences', () => {
  it('Main phase, no answer: one action buds, auto-passes and unfurls; play rests in main1', () => {
    let s = duel({ player: { hand: ['zap'] }, enemy: { spirits: ['moss_bear'] } });
    s = cast(s, 'player', 'zap', spiritRef(sp(s, 'enemy', 'moss_bear')));
    expect(types(s)).toEqual(['cast', 'budAdded', 'passed', 'unfurled', 'damage']);
    expect(s.events[2]).toEqual({ type: 'passed', player: 'enemy' });
    expect([s.phase, s.priority, s.passedBy, s.lastAdd, s.bud]).toEqual(['main1', null, null, null, []]);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
    expect(logs(s)).toContain('Zap unfurls.');
  });

  it('Answer and counter-answer', () => {
    // Both sides hold a Windsown answer, so each is woken (no stop settings: R-A1 wakes on options).
    let s = duel({ player: { hand: ['zap', 'zap'], spirits: ['big_oak'] }, enemy: { hand: ['zap', 'zap'], spirits: ['big_oak'] } });
    // 1. AP casts A; NAP casts B on top: priority = AP, passedBy = NAP.
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    expect([s.priority, s.passedBy, s.lastAdd]).toEqual(['enemy', 'player', 'player']);
    expect(getLegalActions(s, 'player')).toEqual([]);
    s = cast(s, 'enemy', 'zap', playerRef('player'));
    expect([s.priority, s.passedBy, s.lastAdd]).toEqual(['player', 'enemy', 'enemy']);
    expect(budOf(s).map((b) => b.controller)).toEqual(['enemy', 'player']);
    // 2. AP passes: B unfurls, then priority = AP with Bud [A].
    s = pass(s);
    expect(s.players.player.life).toBe(18);
    expect(s.bud.map((b) => b.controller)).toEqual(['player']);
    expect([s.priority, s.passedBy, s.lastAdd]).toEqual(['player', null, null]);
    // 3. AP passes, then NAP passes: A unfurls, then priority = null.
    s = pass(s);
    expect([s.priority, s.passedBy]).toEqual(['enemy', 'player']);
    s = pass(s);
    expect(s.players.enemy.life).toBe(18);
    expect([s.phase, s.priority, s.passedBy, s.bud]).toEqual(['main1', null, null, []]);
  });

  it('Dusk', () => {
    let s = duel({ player: { hand: ['zap'], spirits: ['big_oak'] }, enemy: { hand: ['zap', 'zap'], spirits: ['big_oak'] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    // Dusk opens with NAP's say (the enemy holds a Windsown card, so it is woken).
    expect([s.phase, s.priority, s.passedBy]).toEqual(['dusk', 'enemy', 'player']);
    expect(ofType(s, 'windowOpened')).toEqual([{ type: 'windowOpened', phase: 'dusk', player: 'enemy' }]);
    // 1. NAP casts C at Dusk: priority = AP.
    s = cast(s, 'enemy', 'zap', playerRef('player'));
    expect([s.priority, s.passedBy]).toEqual(['player', 'enemy']);
    // 2. AP passes: C unfurls, then priority = AP (the window stays open).
    s = pass(s);
    expect(s.players.player.life).toBe(18);
    expect([s.phase, s.priority, s.passedBy, s.bud]).toEqual(['dusk', 'player', null, []]);
    // 3. AP passes, then NAP passes: cleanup, and the next turn.
    s = pass(s);
    expect([s.phase, s.priority]).toEqual(['dusk', 'enemy']);
    s = pass(s);
    expect(ofType(s, 'turnStart')).toEqual([{ type: 'turnStart', player: 'enemy', turn: 4 }]);
    expect([s.phase, s.active, s.priority]).toEqual(['main1', 'enemy', null]);
  });

  it('Stake prompt', () => {
    let s = duel({
      player: { hand: ['zap', 'zap'] },
      enemy: { hand: ['heron'], spirits: ['moss_bear', 'rite_scribe'] },
    });
    // 1. The human casts Zap; the enemy slips in Heron Asks (stake 2): priority = player, passedBy = enemy.
    s = cast(s, 'player', 'zap', spiritRef(sp(s, 'enemy', 'moss_bear')));
    const zap = top(s).id;
    s = cast(s, 'enemy', 'heron', budRef(zap));
    expect([s.priority, s.passedBy]).toEqual(['player', 'enemy']);
    // 2. The human passes, completing the double pass: Heron unfurls; the human can pay, so the engine stops.
    const handBefore = s.players.enemy.hand.length;
    s = pass(s);
    expect(s.choices).toEqual([
      { kind: 'stake', player: 'player', id: zap, amount: 2, by: 'enemy', nipUid: expect.any(String), nipDefId: 'heron' },
    ]);
    expect(whoMustAct(s)).toBe('player');
    expect(hasSay(s, 'player')).toBe(false);
    // Heron is already in the enemy's Fallen pile; its riteCast hasn't happened yet.
    expect(s.players.enemy.graveyard.map((c) => c.defId)).toEqual(['heron']);
    expect(s.players.enemy.hand).toHaveLength(handBefore);
    // 3. stake{pay: true}: Zap keeps budding; the enemy's riteCast ability (the scribe's draw) buds
    //    above it (round 2, R-G2), then R-P5.
    const ready = s.players.player.shrines.filter((x) => !x.exhausted).length;
    s = applyAction(s, { type: 'stake', player: 'player', pay: true });
    expect(s.players.player.shrines.filter((x) => !x.exhausted)).toHaveLength(ready - 2);
    expect(ofType(s, 'staked')).toEqual([{ type: 'staked', id: zap, player: 'player', amount: 2 }]);
    expect(logs(s)).toContain('You stake 2: Zap keeps budding.');
    expect(s.players.enemy.hand).toHaveLength(handBefore);
    const draw = top(s);
    expect([draw.controller, draw.source.kind, draw.source.kind === 'trigger' && draw.source.on]).toEqual(['enemy', 'trigger', 'riteCast']);
    // R-P5 with Bud [Zap, the scribe's ability]: AP's say. The player still holds a Zap, so play stops there.
    expect([s.priority, s.passedBy, s.bud.map((b) => b.id)]).toEqual(['player', null, [zap, draw.id]]);
    // The player passes and the enemy has nothing to add: the scribe draws; Zap still buds, the player's say.
    s = pass(s);
    expect(s.players.enemy.hand).toHaveLength(handBefore + 1);
    expect(s.bud.map((b) => b.id)).toEqual([zap]);
  });
});

// ---------------------------------------------------------------------------
// 1.2 Turn structure
// ---------------------------------------------------------------------------

describe('1.2 turn structure', () => {
  it('R-T1: with no dawn ability nobody gets a say at Dawn; ready, draw, then main1 as a free step', () => {
    let s = duel({ player: { spirits: [{ defId: 'moss_bear', exhausted: true }] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect([s.turn, s.active, s.phase, s.priority, s.resume, s.bud]).toEqual([5, 'player', 'main1', null, null, []]);
    expect(s.players.player.spirits[0].exhausted).toBe(false);
    expect(ofType(s, 'draw').filter((e) => e.player === 'player')).toHaveLength(1);
  });

  it('R-T2: cleanup runs when Dusk closes: energy floats through Dusk, then both pools empty', () => {
    let s = duel({ player: { pool: ['ember'], spirits: [{ defId: 'moss_bear', damage: 2 }] }, enemy: { pool: ['any'] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.players.player.pool).toEqual([]);
    expect(s.players.enemy.pool).toEqual([]);
    expect(s.players.player.spirits[0].damage).toBe(0);
    expect(s.turn).toBe(4);
  });

  it('R-T2: the turn cap is checked at cleanup', () => {
    const s = applyAction(duel({ turn: 80 }), { type: 'endTurn', player: 'player' });
    expect([s.phase, s.winner]).toEqual(['ended', 'enemy']);
  });

  it('R-T3: combat exists exactly from Rustle to Brink; goToCombat creates an empty one', () => {
    let s = duel({ player: { spirits: ['moss_bear'] }, enemy: { hand: ['zap'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    // The enemy holds a Windsown card, so Rustle stops for it.
    expect(s.phase).toBe('rustle');
    expect(s.combat).toEqual({ attackers: [], blocks: {}, blocked: [], rake: {}, second: null });
    s = pass(s);
    expect([s.phase, s.priority]).toEqual(['declareAttackers', null]);
    expect(s.combat).not.toBeNull();
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [] });
    expect([s.phase, s.combat]).toEqual(['main2', null]);
  });

  it('R-T4: attacking exhausts unless Unbowed; an empty attack goes to main2', () => {
    let s = duel({ player: { spirits: ['moss_bear', 'watch_owl'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    expect(s.phase).toBe('declareAttackers');
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'moss_bear'), sp(s, 'player', 'watch_owl')] });
    expect(s.phase).toBe('main2');
    expect(s.players.player.spirits.map((x) => x.exhausted)).toEqual([true, false]);
    expect(s.players.enemy.life).toBe(15);
  });

  describe('R-T5: the block step is skipped only when there is no legal block and no reason to stop', () => {
    const attackState = (enemyHand: string[], enemySpirits: string[] = []) => {
      let s = duel({ player: { spirits: ['moss_bear'] }, enemy: { hand: enemyHand, spirits: enemySpirits } });
      s = applyAction(s, { type: 'goToCombat', player: 'player' }, { assumePass: 'both' });
      return s;
    };
    const attack = (s: DuelState, opts?: ApplyOptions) =>
      applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'moss_bear')] }, opts);

    it('a legal block: the block step', () => {
      const s = attack(attackState([], ['pebble']));
      expect([s.phase, s.priority]).toEqual(['declareBlockers', null]);
      expect(whoMustAct(s)).toBe('enemy');
    });

    it('no legal block and a defender without options: straight to Brink (and through it)', () => {
      const s = attack(attackState(['flare']));
      expect(s.phase).toBe('main2');
      expect(ofType(s, 'windowOpened')).toEqual([{ type: 'windowOpened', phase: 'brink', player: 'player' }]);
      expect(s.players.enemy.life).toBe(17);
    });

    it('no legal block, but the enemy defender holds an option: the block step', () => {
      const s = attack(attackState(['zap']));
      expect(s.phase).toBe('declareBlockers');
    });

    it('the human defender: Till dawn skips; Light sleep stops only for a castable Windsown spirit; Wide awake for any option', () => {
      const humanDefends = (h: string[]) => {
        let s = duel({ active: 'enemy', enemy: { spirits: ['moss_bear'] }, player: { hand: h } });
        s = applyAction(s, { type: 'goToCombat', player: 'enemy' }, { assumePass: 'both' });
        return (stops?: StopPolicy) => applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'moss_bear')] }, { stops, assumePass: 'enemy' });
      };
      const withSpirit = humanDefends(['ambusher']);
      expect(withSpirit(LIGHT).phase).toBe('declareBlockers');
      expect(withSpirit(TILL_DAWN).phase).toBe('main2');
      expect(withSpirit().phase).toBe('declareBlockers');
      const withRite = humanDefends(['pump']);
      // Pump has no target (no friendly spirit): no option at all.
      expect(withRite(WIDE).phase).toBe('main2');
      const withZap = humanDefends(['zap']);
      expect(withZap(LIGHT).phase).not.toBe('declareBlockers');
      expect(withZap(WIDE).phase).toBe('declareBlockers');
      expect(withZap(SLIP_IN).phase).toBe('declareBlockers');
      expect(withZap(TILL_DAWN).phase).toBe('main2');
    });

    it('an assumed defender is never evaluated: skipped, and the options hook is not called', () => {
      const s = attackState(['zap']);
      const checked: PlayerId[] = [];
      const t = attack(s, { assumePass: 'both', onOptionsCheck: (p) => checked.push(p) });
      expect(t.phase).toBe('main2');
      expect(checked).toEqual([]);
    });

    it('blockStepWakes (exported) follows the same table', () => {
      const s = duel({ active: 'enemy', player: { hand: ['ambusher', 'zap'] } });
      expect(blockStepWakes(s, 'player')).toBe(true);
      expect(blockStepWakes(s, 'player', TILL_DAWN)).toBe(false);
      expect(blockStepWakes(s, 'player', LIGHT)).toBe(true);
      const t = duel({ active: 'enemy', player: { hand: ['zap'] } });
      expect(blockStepWakes(t, 'player', LIGHT)).toBe(false);
      expect(blockStepWakes(t, 'player', WIDE)).toBe(true);
      expect(blockStepWakes(t, 'enemy', LIGHT)).toBe(false);
    });
  });

  it('R-T6: declareBlockers records blocked and opens Brink even with no blocks (AP first)', () => {
    let s = duel({ player: { spirits: ['moss_bear'], hand: ['pump'] }, enemy: { spirits: ['pebble'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'moss_bear')] });
    expect(s.phase).toBe('declareBlockers');
    const bear = sp(s, 'player', 'moss_bear');
    let t = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'pebble')]: bear } });
    expect([t.phase, t.priority, t.passedBy]).toEqual(['brink', 'player', null]);
    expect(t.combat!.blocked).toEqual([bear]);
    t = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: {} });
    // The attacker can still pump an unblocked attacker at Brink.
    expect([t.phase, t.priority]).toEqual(['brink', 'player']);
    t = cast(t, 'player', 'pump', spiritRef(bear));
    t = passAll(t);
    expect(t.players.enemy.life).toBe(15);
  });

  it('R-T7: extra turns come only from Handsown rites, in your own main phase; they follow Dusk', () => {
    let s = duel({ player: { hand: ['time_skip', 'time_skip'] }, enemy: { hand: ['zap'] } });
    const answering = budding(s, [cardItem('enemy', 'zap', playerRef('player'))], 'player');
    expect(validateAction(answering, { type: 'cast', player: 'player', uid: hand(s, 'player', 'time_skip') })).toBe(REASONS.handsown);
    s = applyAction(s, { type: 'cast', player: 'player', uid: hand(s, 'player', 'time_skip') });
    s = passAll(s);
    expect(s.players.player.extraTurns).toBe(1);
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    s = passAll(s);
    expect([s.active, s.turn, s.phase]).toEqual(['player', 4, 'main1']);
  });

  it('R-T8: floating energy persists through every step and window of the turn', () => {
    let s = duel({ player: { spirits: ['moss_bear'], pool: ['ember'], shrines: [] }, enemy: { hand: ['zap'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    expect(s.phase).toBe('rustle');
    expect(s.players.player.pool).toEqual(['ember']);
    s = pass(s);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'moss_bear')] });
    expect(s.players.player.pool).toEqual(['ember']);
  });
});

// ---------------------------------------------------------------------------
// 1.3 Priority and passing
// ---------------------------------------------------------------------------

describe('1.3 priority', () => {
  it('R-P1: exactly one actor: the choice, else the say, else the phase actor', () => {
    const s = duel();
    expect(whoMustAct(s)).toBe('player');
    expect(whoMustAct({ ...s, phase: 'declareBlockers' })).toBe('enemy');
    expect(whoMustAct({ ...s, phase: 'dusk', priority: 'enemy', passedBy: 'player' })).toBe('enemy');
    expect(whoMustAct({ ...s, phase: 'brink', priority: 'player', passedBy: null })).toBe('player');
  });

  it('R-P2: a free step has no pass; a declaration step allows Windsown casts and Spurs only', () => {
    let s = duel({ player: { spirits: ['moss_bear', 'standing_guard'], hand: ['zap', 'flare'] } });
    expect(getLegalActions(s, 'player').some((a) => a.type === 'pass')).toBe(false);
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    expect(s.phase).toBe('declareAttackers');
    const acts = getLegalActions(s, 'player');
    expect(acts.some((a) => a.type === 'pass')).toBe(false);
    expect(new Set(acts.map((a) => a.type))).toEqual(new Set(['cast', 'spur', 'declareAttackers']));
    expect(acts.filter((a) => a.type === 'cast').every((a) => a.type === 'cast' && a.uid === hand(s, 'player', 'zap'))).toBe(true);
    expect(acts.at(-1)).toEqual({ type: 'declareAttackers', player: 'player', attackers: [] });
    expectIllegal(s, { type: 'cast', player: 'player', uid: hand(s, 'player', 'flare'), target: playerRef('enemy') }, REASONS.handsown);
  });

  it('R-P3: adding pays, pushes, and hands the say to the opponent; the adder never keeps it', () => {
    let s = duel({ player: { hand: ['zap', 'zap'] }, enemy: { hand: ['zap'] } });
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    expect(s.bud).toHaveLength(1);
    expect(top(s)).toMatchObject({ controller: 'player', batch: top(s).id, target: playerRef('enemy') });
    expect(top(s).id).toMatch(/^b\d+$/);
    expect([s.priority, s.passedBy, s.lastAdd]).toEqual(['enemy', 'player', 'player']);
    expectIllegal(s, { type: 'cast', player: 'player', uid: hand(s, 'player', 'zap'), target: playerRef('enemy') }, REASONS.notYourSay);
  });

  it('R-P4: every pass clears lastAdd; a pass after the opponent passed unfurls or closes', () => {
    let s = duel({ player: { hand: ['zap', 'zap'] }, enemy: { hand: ['zap'] } });
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    s = pass(s); // the enemy passes: passedBy was 'player', so the top unfurls
    expect(ofType(s, 'passed')).toEqual([{ type: 'passed', player: 'enemy' }]);
    expect([s.bud, s.lastAdd, s.priority]).toEqual([[], null, null]);
  });

  it('R-P5: after an unfurl: non-empty Bud -> AP; empty in a window -> AP; empty in a free step -> nobody', () => {
    let s = duel({ active: 'enemy', player: { hand: ['zap', 'zap', 'zap'] }, enemy: { hand: ['zap', 'zap'] } });
    // Enemy (AP) adds, player answers, enemy passes: the player's item unfurls; Bud [enemy's]; AP (enemy) gets the say.
    s = cast(s, 'enemy', 'zap', playerRef('player'));
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    s = pass(s);
    expect([s.bud.length, s.priority, s.passedBy]).toEqual([1, 'enemy', null]);
    // Both pass: the last item unfurls in main1 -> nobody holds the say.
    s = pass(s);
    s = pass(s);
    expect([s.phase, s.bud, s.priority, s.passedBy]).toEqual(['main1', [], null, null]);
    // In a window the say goes back to AP and the window stays open.
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect([s.phase, s.priority]).toEqual(['dusk', 'player']);
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    s = pass(s);
    expect([s.phase, s.bud, s.priority, s.passedBy]).toEqual(['dusk', [], 'enemy', null]);
  });

  it('R-P6: Rustle closes into declareAttackers; Brink into damage and main2; Dusk into cleanup and the next Dawn', () => {
    let s = duel({ player: { spirits: ['moss_bear'], hand: ['zap'] }, enemy: { hand: ['zap'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    expect([s.phase, s.priority, s.passedBy]).toEqual(['rustle', 'enemy', 'player']);
    s = pass(s);
    expect([s.phase, s.priority]).toEqual(['declareAttackers', null]);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'moss_bear')] });
    // The enemy holds a Windsown card, so the block step stops for it.
    expect(s.phase).toBe('declareBlockers');
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: {} });
    expect([s.phase, s.priority, s.passedBy]).toEqual(['brink', 'player', null]);
    s = pass(s);
    expect([s.phase, s.priority, s.passedBy]).toEqual(['brink', 'enemy', 'player']);
    s = pass(s);
    expect([s.phase, s.combat]).toEqual(['main2', null]);
    expect(s.players.enemy.life).toBe(17);
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect([s.phase, s.priority, s.passedBy]).toEqual(['dusk', 'enemy', 'player']);
    s = pass(s);
    expect([s.phase, s.active, s.turn]).toEqual(['main1', 'enemy', 4]);
  });

  it('R-P7: step actions need a quiet Bud; windows have none; a choice allows only its answer', () => {
    const base = duel({ player: { hand: ['shrine_bloom', 'moss_bear'], spirits: ['moss_bear'] } });
    const s = budding(base, [cardItem('enemy', 'zap', playerRef('player'))], 'player');
    expectIllegal(s, { type: 'playShrine', player: 'player', uid: hand(s, 'player', 'shrine_bloom') }, REASONS.budFirst);
    expectIllegal(s, { type: 'goToCombat', player: 'player' }, REASONS.budFirst);
    expectIllegal(s, { type: 'endTurn', player: 'player' }, REASONS.budFirst);
    expectIllegal(s, { type: 'cast', player: 'player', uid: hand(s, 'player', 'moss_bear') }, REASONS.mainOnly);
    const dusk: DuelState = { ...base, phase: 'dusk', priority: 'player', passedBy: null };
    expectIllegal(dusk, { type: 'endTurn', player: 'player' }, 'You can only end the turn in a main phase.');
    expectIllegal(dusk, { type: 'playShrine', player: 'player', uid: hand(s, 'player', 'shrine_bloom') }, 'Shrines can only be played in your main phase.');
    const attackers: DuelState = { ...budding(base, [cardItem('enemy', 'zap', playerRef('player'))], 'player'), phase: 'declareAttackers', combat: { attackers: [], blocks: {}, blocked: [], rake: {}, second: null } };
    expectIllegal(attackers, { type: 'declareAttackers', player: 'player', attackers: [] }, REASONS.budFirst);
  });

  it('R-P8: Till dawn auto-passes the human only while it is the enemy\'s turn', () => {
    // Enemy's turn: the enemy casts, the human holds an answer but sleeps under Till dawn.
    let s = duel({ active: 'enemy', player: { hand: ['zap'] }, enemy: { hand: ['zap'] } });
    let t = cast(s, 'enemy', 'zap', playerRef('player'), { stops: TILL_DAWN });
    expect([t.bud, t.priority]).toEqual([[], null]);
    // Without it (Light sleep), the enemy's addition wakes the human.
    t = cast(s, 'enemy', 'zap', playerRef('player'), { stops: LIGHT });
    expect(t.priority).toBe('player');
    // On the human's own turn Till dawn is ignored: Light sleep's own Brink row wakes them.
    s = duel({ player: { hand: ['zap'], spirits: ['moss_bear'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' }, { stops: TILL_DAWN });
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'moss_bear')] }, { stops: TILL_DAWN });
    expect([s.phase, s.priority]).toEqual(['brink', 'player']);
  });

  it('R-P9: more than 12 cards and Spurs in the Bud is illegal; abilities do not count', () => {
    const base = duel({ player: { hand: ['zap'], spirits: ['standing_guard'] } });
    const items = Array.from({ length: MAX_BUD }, () => cardItem('enemy', 'free_draw'));
    const full = budding(base, items, 'player');
    expectIllegal(full, { type: 'cast', player: 'player', uid: hand(full, 'player', 'zap'), target: playerRef('enemy') }, REASONS.budFull);
    expectIllegal(full, { type: 'spur', player: 'player', uid: sp(full, 'player', 'standing_guard'), index: 0, target: spiritRef(sp(full, 'player', 'standing_guard')) }, REASONS.budFull);
    expect(hasOptions(full, 'player')).toBe(false);
    expect(getLegalActions(full, 'player')).toEqual([{ type: 'pass', player: 'player' }]);
    // Eleven cards plus abilities: one more card still fits.
    const ability: BudItem = { id: 'b1', batch: 'b1', controller: 'enemy', source: { kind: 'trigger', on: 'dawn', uid: 'x', defId: 'dawn_lily' } };
    const roomy = budding(base, [ability, ...items.slice(1)], 'player');
    expect(validateAction(roomy, { type: 'cast', player: 'player', uid: hand(roomy, 'player', 'zap'), target: playerRef('enemy') })).toBeNull();
  });

  it('R-P10: a choice holds play; only its answers are legal, the "nothing new" one last', () => {
    let s = duel({ player: { hand: ['zap', 'zap'] }, enemy: { hand: ['heron'], spirits: ['moss_bear'] } });
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    s = cast(s, 'enemy', 'heron', budRef(top(s).id));
    s = pass(s);
    expect(s.choices).toHaveLength(1);
    expect(getLegalActions(s, 'player')).toEqual([
      { type: 'stake', player: 'player', pay: true },
      { type: 'stake', player: 'player', pay: false },
    ]);
    expect(getLegalActions(s, 'enemy')).toEqual([]);
    expectIllegal(s, { type: 'pass', player: 'player' }, REASONS.chooseFirst);
    expectIllegal(s, { type: 'cast', player: 'player', uid: hand(s, 'player', 'zap'), target: playerRef('enemy') }, REASONS.chooseFirst);
    expectIllegal(s, { type: 'orderTriggers', player: 'player', ids: [] }, REASONS.chooseFirst);
    expectIllegal(s, { type: 'pass', player: 'enemy' }, REASONS.notYourSay);
    // canCastNow, hasOptions and every Spur are false for both while it is open.
    expect(canCastNow(s, 'player', getCardDef('zap'))).toBe(false);
    expect(hasOptions(s, 'player')).toBe(false);
    expect(hasOptions(s, 'enemy')).toBe(false);
    expect(hasSay(s, 'player')).toBe(false);
  });

  it('R-P10: hand-built order and aim choices: answers, validation and the assumed answer', () => {
    const base = duel({ player: { spirits: ['moss_bear'] }, enemy: { spirits: ['cinder_pup', 'pebble'] } });
    const a1: BudItem = { id: 'b1', batch: 'b1', controller: 'player', source: { kind: 'trigger', on: 'dawn', uid: 'x1', defId: 'dawn_lily' } };
    const a2: BudItem = { id: 'b2', batch: 'b1', controller: 'player', source: { kind: 'trigger', on: 'dawn', uid: 'x2', defId: 'dawn_lily' } };
    const order: DuelState = { ...budding(base, [a1, a2], 'player'), choices: [{ kind: 'order', player: 'player', ids: ['b2', 'b1'] }] };
    expect(getLegalActions(order, 'player')).toEqual([{ type: 'orderTriggers', player: 'player', ids: ['b2', 'b1'] }]);
    expect(validateAction(order, { type: 'orderTriggers', player: 'player', ids: ['b1', 'b2'] })).toBeNull();
    expect(validateAction(order, { type: 'orderTriggers', player: 'player', ids: ['b1'] })).toBe(REASONS.chooseFirst);
    const reordered = applyAction(order, { type: 'orderTriggers', player: 'player', ids: ['b1', 'b2'] }, { assumePass: 'both' });
    expect(ofType(reordered, 'reordered')).toEqual([{ type: 'reordered', player: 'player', ids: ['b1', 'b2'] }]);
    // b1 unfurled first (on top after the answer), then b2: two dawn heals.
    expect(ofType(reordered, 'unfurled').map((e) => e.id)).toEqual(['b1', 'b2']);

    const unaimed: BudItem = { id: 'b3', batch: 'b3', controller: 'player', source: { kind: 'trigger', on: 'arrive', uid: 'x3', defId: 'crown_reaper' } };
    const targets = [spiritRef(sp(base, 'enemy', 'cinder_pup')), spiritRef(sp(base, 'enemy', 'pebble'))];
    const aim: DuelState = { ...budding(base, [unaimed], 'player'), choices: [{ kind: 'aim', player: 'player', id: 'b3', targets }] };
    const answers = getLegalActions(aim, 'player');
    expect(answers.at(-1)).toEqual({ type: 'aim', player: 'player', id: 'b3', target: targets[0] });
    expect(answers).toHaveLength(2);
    expect(assumedAnswer(aim, aim.choices[0])).toEqual(answers.at(-1));
    expect(validateAction(aim, { type: 'aim', player: 'player', id: 'b3', target: playerRef('enemy') })).toBe(REASONS.chooseFirst);
    const aimed = applyAction(aim, { type: 'aim', player: 'player', id: 'b3', target: targets[1] });
    expect(ofType(aimed, 'aimed')).toEqual([{ type: 'aimed', id: 'b3', target: targets[1] }]);
    // Items are immutable: the original state's item is untouched.
    expect(aim.bud[0].target).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 1.4 The Bud and unfurling
// ---------------------------------------------------------------------------

describe('1.4 the Bud', () => {
  it('R-B1/R-B6: cards and Spurs bud; the cast event fires when the item buds', () => {
    let s = duel({ player: { hand: ['zap'], spirits: ['standing_guard'] }, enemy: { hand: ['zap'] } });
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    expect(types(s)).toEqual(['cast', 'budAdded']);
    expect(ofType(s, 'budAdded')[0]).toEqual({ type: 'budAdded', item: top(s), player: 'player' });
    s = pass(s);
    let t = duel({ player: { spirits: ['standing_guard'] }, enemy: { hand: ['zap'] } });
    t = spur(t, 'player', sp(t, 'player', 'standing_guard'), spiritRef(sp(t, 'player', 'standing_guard')));
    expect(types(t)).toEqual(['budAdded']);
    expect(top(t).source).toEqual({ kind: 'spur', uid: sp(t, 'player', 'standing_guard'), defId: 'standing_guard', index: 0 });
  });

  it('R-B2: shrine plays never bud', () => {
    let s = duel({ player: { hand: ['shrine_bloom'] }, enemy: { hand: ['zap'] } });
    s = applyAction(s, { type: 'playShrine', player: 'player', uid: hand(s, 'player', 'shrine_bloom') });
    expect([s.bud, s.priority, types(s)]).toEqual([[], null, ['shrinePlayed']]);
  });

  it('R-B3: energy is paid at cast and never refunded, even when the item is nipped', () => {
    let s = duel({ player: { hand: ['moss_bear'], shrines: ['shrine_bloom', 'shrine_bloom', 'shrine_bloom'] }, enemy: { hand: ['snip'] } });
    s = cast(s, 'player', 'moss_bear');
    expect(s.players.player.shrines.filter((x) => x.exhausted)).toHaveLength(3);
    s = cast(s, 'enemy', 'snip', budRef(top(s).id));
    s = passAll(s);
    expect(s.players.player.shrines.filter((x) => x.exhausted)).toHaveLength(3);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.player.graveyard.map((c) => c.defId)).toEqual(['moss_bear']);
  });

  it('R-B3: offerings are paid at cast (tokens first, never the target); a nipped offering rite still cost them', () => {
    let s = duel({
      player: { hand: ['gust_offering'], spirits: ['big_oak', { defId: 'sprout', isToken: true }, 'pebble'] },
      enemy: { hand: ['snip'], spirits: ['moss_bear'] },
    });
    s = cast(s, 'player', 'gust_offering', spiritRef(sp(s, 'enemy', 'moss_bear')));
    // The token was offered at cast; the rite records it.
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['big_oak', 'pebble']);
    expect(top(s).offeringPaid).toHaveLength(1);
    expect(ofType(s, 'offered')).toEqual([{ type: 'offered', uid: top(s).offeringPaid![0], defId: 'sprout', owner: 'player' }]);
    expect(types(s).slice(0, 3)).toEqual(['cast', 'budAdded', 'offered']);
    expect(logs(s)).toContain('You offer up Greenling.');
    // Nipped: the offering stays paid.
    s = cast(s, 'enemy', 'snip', budRef(top(s).id));
    s = passAll(s);
    expect(s.players.enemy.spirits.map((x) => x.defId)).toEqual(['moss_bear']);
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['big_oak', 'pebble']);
  });

  it('R-B3: the unfurl skips the paid offering; the offering never takes the rite\'s target', () => {
    let s = duel({ player: { hand: ['gust_offering'], spirits: ['pebble', 'big_oak'] }, enemy: { spirits: ['moss_bear'] } });
    s = cast(s, 'player', 'gust_offering', playerRef('enemy'));
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['big_oak']);
    expect(s.players.enemy.life).toBe(17);
    // A friendly-target offering rite needs a spirit besides the target.
    const t = duel({ player: { hand: ['offering'], spirits: ['pebble'] } });
    expect(validateAction(t, { type: 'cast', player: 'player', uid: hand(t, 'player', 'offering') })).toBeNull();
    const u = duel({ player: { hand: ['offering'] } });
    expect(validateAction(u, { type: 'cast', player: 'player', uid: hand(u, 'player', 'offering') })).toBe('You have no spirit to offer up.');
  });

  it('R-B4: a spirit arrives with a fresh uid (fromUid maps it), the first-spirit relic and arrivedThisTurn', () => {
    let s = duel({ player: { hand: ['moss_bear'], relics: ['first_buff'] } });
    const handUid = hand(s, 'player', 'moss_bear');
    s = cast(s, 'player', 'moss_bear');
    const bear = s.players.player.spirits[0];
    expect(bear.uid).not.toBe(handUid);
    expect(ofType(s, 'spiritArrived')).toEqual([{ type: 'spiritArrived', player: 'player', uid: bear.uid, defId: 'moss_bear', fromUid: handUid, offMain: false }]);
    expect(bear).toMatchObject({ permPower: 1, permToughness: 1, arrivedThisTurn: true });
    expect(types(s).indexOf('unfurled')).toBeLessThan(types(s).indexOf('spiritArrived'));
  });

  it('R-B4: a spirit that leaves and returns is a new object, so what still aims at it drops', () => {
    let s = duel({ player: { hand: ['ebb', 'ambusher'], spirits: ['ambusher'] }, enemy: { hand: ['zap'] } });
    // Enemy's turn would be the natural place; here the enemy answers in the human's main phase.
    const first = sp(s, 'player', 'ambusher');
    s = cast(s, 'player', 'ebb', spiritRef(first)); // bounce it (the enemy holds Zap, so it is woken)
    s = cast(s, 'enemy', 'zap', spiritRef(first)); // the enemy aims at it in answer
    s = pass(s); // zap unfurls first: 2 damage to the 2/3 ambusher
    s = passAll(s);
    // Re-cast the returned card: a new uid.
    s = cast(s, 'player', 'ambusher');
    s = passAll(s);
    const again = sp(s, 'player', 'ambusher');
    expect(again).not.toBe(first);
    expect(targetLegal(s, 'enemy', getCardDef('zap').target!, spiritRef(first))).toBe(false);
  });

  it('R-B4: a talisman arrives ready, with a fresh uid', () => {
    let s = duel({ player: { hand: ['clock_charm'] } });
    const handUid = hand(s, 'player', 'clock_charm');
    s = cast(s, 'player', 'clock_charm');
    const charm = s.players.player.talismans[0];
    expect(charm).toMatchObject({ defId: 'clock_charm', exhausted: false });
    expect(charm.uid).not.toBe(handUid);
    expect(ofType(s, 'talismanArrived')[0]).toMatchObject({ uid: charm.uid, fromUid: handUid });
  });

  it('R-B5: random picks are made at unfurl', () => {
    let s = duel({ player: { hand: ['scatter'] }, enemy: { hand: ['ambusher'], spirits: [] } });
    s = { ...s, phase: 'main1' };
    // Scatter (Handsown) buds with no enemy spirit; the enemy flashes in a spirit; at unfurl it is hit.
    s = applyAction(s, { type: 'cast', player: 'player', uid: hand(s, 'player', 'scatter') });
    s = cast(s, 'enemy', 'ambusher');
    s = passAll(s);
    expect(s.players.enemy.spirits[0]).toMatchObject({ defId: 'ambusher', damage: 2 });
  });

  it('R-B7: the duel ending clears the Bud, the say and choices; budding cards vanish with it', () => {
    let s = duel({ player: { hand: ['zap'] }, enemy: { life: 2, hand: ['zap'] } });
    const item = cardItem('enemy', 'free_draw');
    s = budding(s, [item], 'player');
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    s = passAll(s);
    expect([s.phase, s.winner, s.bud, s.priority, s.passedBy, s.choices, s.resume, s.combat]).toEqual(['ended', 'player', [], null, null, [], null, null]);
    const budCard = item.source.kind === 'card' ? item.source.card.uid : '';
    expect(s.players.enemy.graveyard.some((c) => c.uid === budCard)).toBe(false);
    expect(s.players.enemy.hand.some((c) => c.uid === budCard)).toBe(false);
  });

  describe('R-B8: payment look-ahead', () => {
    const paidWith = (s: DuelState) => s.players.player.shrines.filter((x) => x.exhausted).map((x) => x.defId);
    const twoShrines = ['shrine_bloom', 'shrine_ember'];
    it('on your own turn it keeps the other hand cards castable, Handsown ones included', () => {
      expect(paidWith(cast(duel({ player: { hand: ['whiff', 'flare'], shrines: twoShrines } }), 'player', 'whiff'))).toEqual(['shrine_bloom']);
      expect(paidWith(cast(duel({ player: { hand: ['whiff', 'pump'], shrines: twoShrines } }), 'player', 'whiff'))).toEqual(['shrine_ember']);
    });
    it('on the opponent\'s turn only Windsown cards and Spurs count', () => {
      let s = duel({ active: 'enemy', player: { hand: ['whiff', 'flare', 'pump'], shrines: twoShrines }, enemy: { hand: ['zap'] } });
      s = cast(s, 'enemy', 'zap', playerRef('player'));
      s = cast(s, 'player', 'whiff');
      // Pump (Windsown, bloom) is kept; the Handsown Flare doesn't count on their turn.
      expect(paidWith(s)).toEqual(['shrine_ember']);
      let t = duel({ active: 'enemy', player: { hand: ['whiff', 'flare'], spirits: ['pinger'], shrines: twoShrines }, enemy: { hand: ['zap'] } });
      t = cast(t, 'enemy', 'zap', playerRef('player'));
      t = cast(t, 'player', 'whiff');
      // Pinger's Spur (1 + ember) keeps the ember shrine.
      expect(paidWith(t)).toEqual(['shrine_bloom']);
    });
  });
});

// ---------------------------------------------------------------------------
// 1.5 Drops
// ---------------------------------------------------------------------------

describe('1.5 drops', () => {
  it('R-D1/R-D2: Veiled granted in answer makes a targeted rite drop entirely; no riteCast; it falls', () => {
    let s = duel({
      player: { hand: ['zap_draw'], spirits: ['rite_scribe'] },
      enemy: { hand: ['veil'], spirits: ['moss_bear'] },
    });
    const bear = sp(s, 'enemy', 'moss_bear');
    const handSize = s.players.player.hand.length;
    s = cast(s, 'player', 'zap_draw', spiritRef(bear));
    const id = top(s).id;
    s = cast(s, 'enemy', 'veil', spiritRef(bear));
    s = passAll(s);
    expect(s.players.enemy.spirits[0].damage).toBe(0);
    // Its untargeted draw rider didn't happen either, and the scribe's riteCast didn't fire.
    expect(s.players.player.hand).toHaveLength(handSize - 1);
    expect(s.players.player.graveyard.map((c) => c.defId)).toEqual(['zap_draw']);
    expect(ofType(s, 'dropped')).toEqual([{ type: 'dropped', id, player: 'player', defId: 'zap_draw' }]);
    expect(logs(s)).toContain('Zap and Draw drops: its target is gone.');
  });

  it('R-D1: maxPower is re-checked at unfurl', () => {
    let s = duel({ player: { hand: ['peck'] }, enemy: { hand: ['pump'], spirits: ['cinder_pup'] } });
    const pup = sp(s, 'enemy', 'cinder_pup');
    s = cast(s, 'player', 'peck', spiritRef(pup));
    s = cast(s, 'enemy', 'pump', spiritRef(pup));
    s = passAll(s);
    expect(ofType(s, 'dropped')).toHaveLength(1);
    expect(s.players.enemy.spirits[0].damage).toBe(0);
  });

  it('R-D1: a target that left play is gone', () => {
    let s = duel({ player: { hand: ['zap'] }, enemy: { hand: ['zap'], spirits: ['pebble'] } });
    const peb = sp(s, 'enemy', 'pebble');
    s = cast(s, 'player', 'zap', spiritRef(peb));
    s = cast(s, 'enemy', 'zap', spiritRef(peb)); // the enemy kills its own pebble in answer
    s = passAll(s);
    expect(ofType(s, 'dropped').map((e) => e.player)).toEqual(['player']);
  });

  it('R-D2: a Spur whose target is gone drops; its exhaust and costs stay spent', () => {
    let s = duel({ player: { spirits: ['pinger'], shrines: ['shrine_ember', 'shrine_ember'] }, enemy: { hand: ['veil'], spirits: ['pebble'] } });
    const pinger = sp(s, 'player', 'pinger');
    s = spur(s, 'player', pinger, spiritRef(sp(s, 'enemy', 'pebble')));
    s = cast(s, 'enemy', 'veil', spiritRef(sp(s, 'enemy', 'pebble')));
    s = passAll(s);
    expect(logs(s)).toContain("Pinger's Spur drops: its target is gone.");
    expect(s.players.enemy.spirits[0].damage).toBe(0);
    expect(s.players.player.spirits[0].exhausted).toBe(true);
    expect(s.players.player.shrines.every((x) => x.exhausted)).toBe(true);
  });

  it('R-D3: an untargeted rite never drops; a spirit never drops (only its arrival ability can)', () => {
    let s = duel({ player: { hand: ['quick_study', 'ambush_imp'] }, enemy: { hand: ['zap'], spirits: ['pebble'] } });
    s = cast(s, 'player', 'quick_study');
    s = passAll(s);
    expect(ofType(s, 'dropped')).toEqual([]);
    const peb = sp(s, 'enemy', 'pebble');
    s = cast(s, 'player', 'ambush_imp', spiritRef(peb));
    s = cast(s, 'enemy', 'zap', spiritRef(peb));
    s = passAll(s);
    // The spirit arrives; its ability's aim is gone and nothing else is legal: it finds no target (R-G9).
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['ambush_imp']);
    expect(logs(s)).toContain("Ambush Imp's ability finds no target.");
    expect(ofType(s, 'noTarget')).toEqual([{ type: 'noTarget', player: 'player', defId: 'ambush_imp' }]);
  });

  it('R-D1 for an ability: its target leaves while it buds, so the whole ability drops (riders too)', () => {
    let s = duel({ player: { hand: ['ambush_imp'] }, enemy: { hand: ['zap'], spirits: ['pebble'] } });
    const peb = sp(s, 'enemy', 'pebble');
    s = cast(s, 'player', 'ambush_imp', spiritRef(peb));
    s = pass(s); // the enemy passes: the Imp unfurls and its ability buds, aimed at the pebble
    const ability = top(s);
    expect([ability.source.kind, ability.target]).toEqual(['trigger', spiritRef(peb)]);
    s = cast(s, 'enemy', 'zap', spiritRef(peb));
    s = passAll(s);
    expect(logs(s)).toContain("Ambush Imp's ability drops: its target is gone.");
    expect(ofType(s, 'dropped').map((e) => e.id)).toContain(ability.id);
    expect(s.players.player.hand).toHaveLength(0); // its draw rider never happened
  });
});

// ---------------------------------------------------------------------------
// 1.6 Nip and Stake
// ---------------------------------------------------------------------------

describe('1.6 Nip', () => {
  it('R-N1: Nips target enemy items matching budTypes, maxCost and budAimedAtYours; never your own', () => {
    const base = duel({ player: { hand: ['snip', 'small_snip', 'rite_snip', 'spur_snip', 'guard_snip'], spirits: ['moss_bear'] } });
    const big = cardItem('enemy', 'big_oak');
    const zapAtBear = cardItem('enemy', 'zap', spiritRef(sp(base, 'player', 'moss_bear')));
    const zapAtMe = cardItem('enemy', 'zap', playerRef('player'));
    const mine = cardItem('player', 'zap', playerRef('enemy'));
    const spurItem: BudItem = { id: 'b77', batch: 'b77', controller: 'enemy', source: { kind: 'spur', uid: 'zz', defId: 'standing_guard', index: 0 } };
    const s = budding(base, [mine, big, zapAtBear, zapAtMe, spurItem], 'player');
    const targetsOf = (defId: string) =>
      getLegalActions(s, 'player')
        .filter((a): a is Extract<Action, { type: 'cast' }> => a.type === 'cast' && a.uid === hand(s, 'player', defId))
        .map((a) => (a.target as { id: string }).id);
    // Top first; the player's own item is never a target; the Spur isn't a card.
    expect(targetsOf('snip')).toEqual([zapAtMe.id, zapAtBear.id, big.id]);
    expect(targetsOf('small_snip')).toEqual([zapAtMe.id, zapAtBear.id]);
    expect(targetsOf('rite_snip')).toEqual([zapAtMe.id, zapAtBear.id]);
    expect(targetsOf('spur_snip')).toEqual(['b77']);
    expect(targetsOf('guard_snip')).toEqual([zapAtBear.id]);
  });

  it('R-N2: a nipped card goes to its owner\'s Fallen pile without effect, no riteCast; costs stay paid', () => {
    let s = duel({ player: { hand: ['zap_draw'], spirits: ['rite_scribe'] }, enemy: { hand: ['snip'], spirits: ['moss_bear'] } });
    const handSize = s.players.player.hand.length;
    s = cast(s, 'player', 'zap_draw', spiritRef(sp(s, 'enemy', 'moss_bear')));
    const id = top(s).id;
    s = cast(s, 'enemy', 'snip', budRef(id));
    s = passAll(s);
    expect(ofType(s, 'nipped')).toEqual([{ type: 'nipped', id, by: 'enemy', defId: 'zap_draw' }]);
    expect(logs(s)).toContain('Enemy nips Zap and Draw.');
    expect(s.players.player.graveyard.map((c) => c.defId)).toEqual(['zap_draw']);
    expect(s.players.player.hand).toHaveLength(handSize - 1);
    expect(s.players.enemy.spirits[0].damage).toBe(0);
  });

  it('R-N2: a nipped spirit never arrived (no allyArrive); a nipped Spur vanishes, its source stays exhausted', () => {
    let s = duel({ player: { hand: ['moss_bear'], spirits: ['pack_wolf'] }, enemy: { hand: ['snip', 'spur_snip'] } });
    s = cast(s, 'player', 'moss_bear');
    s = cast(s, 'enemy', 'snip', budRef(top(s).id));
    s = passAll(s);
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['pack_wolf']);
    expect(s.players.player.spirits[0].permPower).toBe(0);
    let t = duel({ player: { spirits: ['life_sage'] }, enemy: { hand: ['spur_snip'] } });
    t = spur(t, 'player', sp(t, 'player', 'life_sage'));
    t = cast(t, 'enemy', 'spur_snip', budRef(top(t).id));
    t = passAll(t);
    expect(logs(t)).toContain("Enemy nips Life Sage's Spur.");
    expect(t.players.player.life).toBe(18);
    expect(t.players.player.spirits[0].exhausted).toBe(true);
    expect(t.players.player.graveyard).toEqual([]);
  });

  it('R-N4/R-N5: Veiled and Everlasting don\'t stop a Nip on a budding spirit', () => {
    for (const defId of ['ward_owl', 'ever_golem']) {
      let s = duel({ player: { hand: [defId] }, enemy: { hand: ['snip'] } });
      s = cast(s, 'player', defId);
      expect(getLegalActions(s, 'enemy').some((a) => a.type === 'cast')).toBe(true);
      s = cast(s, 'enemy', 'snip', budRef(top(s).id));
      s = passAll(s);
      expect(s.players.player.spirits).toEqual([]);
      expect(s.players.player.graveyard.map((c) => c.defId)).toEqual([defId]);
    }
  });
});

describe('1.6 Stake (R-N3, D3)', () => {
  /**
   * The enemy's Zap buds; the human answers with Heron Asks (stake 2) against it. The enemy
   * has nothing else to play, so its pass is automatic and Heron unfurls within the cast.
   */
  function enemyFacesStake(enemy: BuildSpec['enemy'] = {}, opts?: ApplyOptions) {
    let s = duel({ active: 'enemy', player: { hand: ['heron', 'zap'] }, enemy: { hand: ['zap'], ...enemy } });
    s = cast(s, 'enemy', 'zap', playerRef('player'), opts);
    s = cast(s, 'player', 'heron', budRef(top(s).id), opts);
    return s;
  }
  /** The human's Zap buds; the enemy answers with Heron Asks against it. */
  function humanFacesStake(player: BuildSpec['player'] = {}) {
    let s = duel({ player: { hand: ['zap', 'zap'], ...player }, enemy: { hand: ['heron'], spirits: ['moss_bear'] } });
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    s = cast(s, 'enemy', 'heron', budRef(top(s).id));
    return s;
  }

  it('opens for the human when they can pay; the pause sits after the Nip reaches the Fallen pile, before its riteCast', () => {
    let s = humanFacesStake();
    s = pass(s);
    expect(s.choices.map((c) => c.kind)).toEqual(['stake']);
    expect(ofType(s, 'choice')).toHaveLength(1);
    expect(s.players.enemy.graveyard.map((c) => c.defId)).toEqual(['heron']);
    expect(choiceView(s)).toMatchObject({ kind: 'stake', player: 'player', amount: 2, by: 'enemy', nipDefId: 'heron', nipName: 'Heron Asks', canPay: true, item: { name: 'Zap', defId: 'zap' } });
    // Declining: the item is nipped, then the Nip's unfurl finishes.
    const t = applyAction(s, { type: 'stake', player: 'player', pay: false });
    expect(logs(t)).toContain("You don't stake 2: Enemy nips Zap.");
    expect(ofType(t, 'stakeDeclined')).toEqual([{ type: 'stakeDeclined', id: expect.any(String), player: 'player', amount: 2 }]);
    expect(ofType(t, 'nipped')).toHaveLength(1);
    expect(t.players.player.graveyard.map((c) => c.defId)).toEqual(['zap']);
    expect([t.bud, t.choices, t.priority]).toEqual([[], [], null]);
  });

  it('opens for the enemy (the AI) too; its answers log from its side', () => {
    const s = enemyFacesStake();
    expect(s.choices).toEqual([expect.objectContaining({ kind: 'stake', player: 'enemy', by: 'player', amount: 2 })]);
    expect(whoMustAct(s)).toBe('enemy');
    const paid = applyAction(s, { type: 'stake', player: 'enemy', pay: true });
    expect(logs(paid)).toContain('Enemy stakes 2: Zap keeps budding.');
    const declined = applyAction(s, { type: 'stake', player: 'enemy', pay: false });
    expect(logs(declined)).toContain("Enemy doesn't stake 2: you nip Zap.");
  });

  it('a controller who can\'t pay gets no choice: the item is nipped with stakeDeclined', () => {
    let s = humanFacesStake({ shrines: ['shrine_ember', 'shrine_ember'] });
    // The human spent one shrine on Zap: one ready shrine left, which can't pay 2.
    expect(s.players.player.shrines.filter((x) => !x.exhausted)).toHaveLength(1);
    s = pass(s);
    expect(s.choices).toEqual([]);
    expect(logs(s)).toContain("You can't stake 2: Enemy nips Zap.");
    expect(ofType(s, 'stakeDeclined')).toHaveLength(1);
    expect(ofType(s, 'choice')).toEqual([]);
    const t = enemyFacesStake({ shrines: ['shrine_ember'] });
    expect(t.choices).toEqual([]);
    expect(logs(t)).toContain("Enemy doesn't stake 2: you nip Zap.");
  });

  it('an assumed controller pays iff it can, with no prompt', () => {
    const s = pass(humanFacesStake(), { assumePass: 'player' });
    expect(s.choices).toEqual([]);
    expect(logs(s)).toContain('You stake 2: Zap keeps budding.');
    expect(ofType(s, 'staked')).toHaveLength(1);
    const t = enemyFacesStake({}, { assumePass: 'enemy' });
    expect(t.choices).toEqual([]);
    expect(logs(t)).toContain('Enemy stakes 2: Zap keeps budding.');
  });

  it('while the choice is open every other action fails with "Choose first."', () => {
    const s = pass(humanFacesStake());
    for (const a of [
      { type: 'pass', player: 'player' },
      { type: 'cast', player: 'player', uid: hand(s, 'player', 'zap'), target: playerRef('enemy') },
      { type: 'endTurn', player: 'player' },
      { type: 'orderTriggers', player: 'player', ids: [] },
    ] as Action[]) {
      expectIllegal(s, a, REASONS.chooseFirst);
    }
  });

  it('the stops never skip it: Till dawn still asks (on the enemy\'s turn)', () => {
    // The enemy's Zap buds on its own turn; the human sleeps through it under Till dawn...
    let t = duel({ active: 'enemy', player: { hand: ['zap'] }, enemy: { hand: ['zap'] } });
    t = cast(t, 'enemy', 'zap', playerRef('player'), { stops: TILL_DAWN });
    expect(t.bud).toEqual([]);
    // ...but a Stake the enemy puts to the human is still asked.
    let s = duel({ active: 'enemy', player: { hand: ['zap', 'zap'] }, enemy: { hand: ['heron', 'pump'], spirits: ['moss_bear'] } });
    s = cast(s, 'enemy', 'pump', spiritRef(sp(s, 'enemy', 'moss_bear')), { stops: WIDE });
    s = cast(s, 'player', 'zap', playerRef('enemy'), { stops: TILL_DAWN });
    s = cast(s, 'enemy', 'heron', budRef(top(s).id), { stops: TILL_DAWN });
    expect(s.choices).toEqual([expect.objectContaining({ kind: 'stake', player: 'player' })]);
  });

  it('the assumed answer pays iff affordable (canPayCost, pool included)', () => {
    const s = pass(humanFacesStake());
    expect(assumedAnswer(s, s.choices[0])).toEqual({ type: 'stake', player: 'player', pay: true });
    const poor: DuelState = { ...s, players: { ...s.players, player: { ...s.players.player, shrines: [], pool: ['any'] } } };
    expect(assumedAnswer(poor, s.choices[0])).toEqual({ type: 'stake', player: 'player', pay: false });
    expect(validateAction(poor, { type: 'stake', player: 'player', pay: true })).toBe(REASONS.energy);
  });

  describe('the quiet Glimpse (R-P10, R-N3 step 3): nobody is asked; the controller pays iff it can', () => {
    /** The state with the Nip still on top of the Bud, before it unfurls, and its target's controller. */
    function nipOnTop(controller: PlayerId): DuelState {
      if (controller === 'player') {
        // humanFacesStake: the enemy's Heron sits on the human's Zap (the human holds a second Zap, so holds the say).
        const s = humanFacesStake();
        expect(top(s).source).toMatchObject({ kind: 'card', card: { defId: 'heron' } });
        return s;
      }
      // The mirror: the human's Heron sits on the enemy's Zap; the enemy holds a second Zap, so its say stops.
      let s = duel({ active: 'enemy', player: { hand: ['heron'] }, enemy: { hand: ['zap', 'zap'] } });
      s = cast(s, 'enemy', 'zap', playerRef('player'));
      s = cast(s, 'player', 'heron', budRef(top(s).id));
      expect(top(s).source).toMatchObject({ kind: 'card', card: { defId: 'heron' } });
      return s;
    }
    const broke = (s: DuelState, p: PlayerId): DuelState => ({ ...s, players: { ...s.players, [p]: { ...s.players[p], shrines: [], pool: [] } } });
    function glimpseUnfurl(s: DuelState): DuelState {
      const ctx = new Ctx(cloneState(s));
      ctx.quiet = true;
      resolveTop(ctx);
      return ctx.state;
    }

    for (const p of ['player', 'enemy'] as const) {
      it(`a Stake put to the ${p === 'player' ? 'human' : 'enemy'}: pays when affordable, is nipped when not, and never opens a choice`, () => {
        const s = nipOnTop(p);
        const zapId = s.bud[s.bud.length - 2].id;
        expect(s.bud[s.bud.length - 2]).toMatchObject({ controller: p, source: { kind: 'card', card: { defId: 'zap' } } });

        const before = JSON.stringify(s);
        const paid = glimpseUnfurl(s);
        expect(paid.choices).toEqual([]);
        expect(ofType(paid, 'choice')).toEqual([]);
        expect(ofType(paid, 'staked')).toEqual([{ type: 'staked', id: zapId, player: p, amount: 2 }]);
        expect(ofType(paid, 'stakeDeclined')).toEqual([]);
        expect(paid.bud.map((b) => b.id)).toEqual([zapId]);
        expect(JSON.stringify(s)).toBe(before);

        const poor = broke(s, p);
        const poorBefore = JSON.stringify(poor);
        const nipped = glimpseUnfurl(poor);
        expect(nipped.choices).toEqual([]);
        expect(ofType(nipped, 'choice')).toEqual([]);
        expect(ofType(nipped, 'staked')).toEqual([]);
        expect(ofType(nipped, 'stakeDeclined')).toEqual([{ type: 'stakeDeclined', id: zapId, player: p, amount: 2 }]);
        expect(ofType(nipped, 'nipped')).toEqual([expect.objectContaining({ id: zapId })]);
        expect(nipped.bud).toEqual([]);
        expect(nipped.players[p].graveyard.map((c) => c.defId)).toContain('zap');
        expect(JSON.stringify(poor)).toBe(poorBefore);
      });
    }

    it('without the quiet flag the same unfurl opens the choice (the flag is what skips it)', () => {
      const s = nipOnTop('player');
      const ctx = new Ctx(cloneState(s));
      resolveTop(ctx);
      expect(ctx.state.choices).toEqual([expect.objectContaining({ kind: 'stake', player: 'player', amount: 2 })]);
    });
  });

  it('pays pool first, then the planner', () => {
    let s = humanFacesStake({ pool: ['tide'] });
    s = pass(s);
    const ready = s.players.player.shrines.filter((x) => !x.exhausted).length;
    s = applyAction(s, { type: 'stake', player: 'player', pay: true });
    expect(s.players.player.pool).toEqual([]);
    expect(s.players.player.shrines.filter((x) => !x.exhausted)).toHaveLength(ready - 1);
  });
});

// ---------------------------------------------------------------------------
// 1.8 Limits
// ---------------------------------------------------------------------------

describe('1.8 state checks and game over', () => {
  it('R-C1/R-C2: state checks after every unfurl; game over after each effect ends the duel mid-Bud', () => {
    let s = duel({ player: { hand: ['zap', 'zap'] }, enemy: { life: 2, hand: ['pump'], spirits: ['pebble'] } });
    s = cast(s, 'player', 'zap', spiritRef(sp(s, 'enemy', 'pebble')));
    s = cast(s, 'enemy', 'pump', spiritRef(sp(s, 'enemy', 'pebble')));
    s = cast(s, 'player', 'zap', playerRef('enemy'));
    s = passAll(s);
    expect([s.phase, s.winner]).toEqual(['ended', 'player']);
  });

  it('R-C3: the auto-pass guard is an EngineError (never reached in play; see fuzz.test.ts)', () => {
    expect(new EngineError('x')).toBeInstanceOf(Error);
    expect(new EngineError('x').name).toBe('EngineError');
  });
});

// ---------------------------------------------------------------------------
// 1.9 Auto-pass, stops
// ---------------------------------------------------------------------------

describe('1.9 auto-pass and stops', () => {
  it('R-A1: a player without options is passed for; one with options is woken; assumePass passes anyway', () => {
    const s = duel({ player: { hand: ['zap'] }, enemy: { hand: ['zap'] } });
    expect(cast(s, 'player', 'zap', playerRef('enemy')).priority).toBe('enemy');
    expect(cast(s, 'player', 'zap', playerRef('enemy'), { assumePass: 'enemy' }).bud).toEqual([]);
    expect(cast(s, 'player', 'zap', playerRef('enemy'), { assumePass: 'both' }).bud).toEqual([]);
    const t = duel({ player: { hand: ['zap'] } });
    expect(cast(t, 'player', 'zap', playerRef('enemy')).bud).toEqual([]);
  });

  it('R-A1: the human with stops wakes by shouldWake (Light sleep sleeps through an own item on top)', () => {
    // The enemy adds on the human's turn: lastAdd === enemy wakes.
    let s = duel({ player: { hand: ['zap', 'zap'] }, enemy: { hand: ['zap', 'zap'] } });
    s = cast(s, 'player', 'zap', playerRef('enemy'), { stops: LIGHT });
    s = cast(s, 'enemy', 'zap', playerRef('player'), { stops: LIGHT });
    expect([s.priority, s.lastAdd]).toEqual(['player', 'enemy']);
    // After that unfurls, the human's own item is on top: Light sleep sleeps, the enemy is woken.
    s = pass(s, { stops: LIGHT });
    expect([s.priority, s.bud.length]).toEqual(['enemy', 1]);
  });

  it('R-A2: hasOptions is exact: a castable Windsown card or usable Spur, and nothing else', () => {
    const none = duel({ player: { hand: ['flare', 'moss_bear'] } });
    expect(hasOptions(none, 'player')).toBe(false);
    expect(hasOptions(duel({ player: { hand: ['zap'] } }), 'player')).toBe(true);
    // Pump needs a friendly spirit; the offering rite needs a spirit to offer.
    expect(hasOptions(duel({ player: { hand: ['pump'] } }), 'player')).toBe(false);
    expect(hasOptions(duel({ player: { hand: ['pump'], spirits: ['pebble'] } }), 'player')).toBe(true);
    expect(hasOptions(duel({ player: { hand: ['gust_offering'] } }), 'player')).toBe(false);
    // Unaffordable.
    expect(hasOptions(duel({ player: { hand: ['zap'], shrines: ['shrine_bloom'] } }), 'player')).toBe(false);
    // A Spur: ready, not sick, payable, life above its life cost.
    expect(hasOptions(duel({ player: { spirits: ['life_sage'] } }), 'player')).toBe(true);
    expect(hasOptions(duel({ player: { spirits: ['life_sage'], life: 2 } }), 'player')).toBe(false);
    expect(hasOptions(duel({ player: { spirits: [{ defId: 'life_sage', exhausted: true }] } }), 'player')).toBe(false);
    expect(hasOptions(duel({ player: { spirits: [{ defId: 'life_sage', arrivedThisTurn: true }] } }), 'player')).toBe(false);
  });

  it('R-A2: exactness against getLegalActions, and the public fast path couldAct', () => {
    const states = [
      duel({ player: { hand: ['zap', 'pump', 'ambusher'], spirits: ['pinger'] } }),
      duel({ player: { hand: ['flare'], spirits: ['standing_guard'], shrines: [] } }),
      duel({ player: { hand: ['quick_study'], shrines: ['shrine_tide'] } }),
      duel({ player: { hand: ['heron', 'snip'] } }),
    ];
    for (const base of states) {
      const s = budding(base, [cardItem('enemy', 'zap', playerRef('player'))], 'player');
      const legal = getLegalActions(s, 'player').some((a) => a.type === 'cast' || a.type === 'spur');
      expect(hasOptions(s, 'player')).toBe(legal);
      if (hasOptions(s, 'player')) expect(couldAct(s, 'player')).toBe(true);
    }
    // couldAct: no energy anywhere, but a free Spur.
    const free = duel({ player: { shrines: [], spirits: ['standing_guard'] } });
    expect(couldAct(free, 'player')).toBe(true);
    expect(couldAct(duel({ player: { shrines: [{ defId: 'shrine_ember', exhausted: true }] } }), 'player')).toBe(false);
  });

  describe('R-A3: Light sleep card rows (empty Bud, no resume)', () => {
    const at = (phase: 'rustle' | 'brink' | 'dusk', active: PlayerId, playerSpec: BuildSpec['player'], enemySpirits: string[] = ['moss_bear']) => {
      const s = duel({ phase, active, player: playerSpec, enemy: { spirits: enemySpirits } });
      return { ...s, combat: phase === 'dusk' ? null : { attackers: [], blocks: {}, blocked: [], rake: {}, second: null }, priority: 'player' as const, passedBy: null };
    };
    it('the enemy just added: wake (any moment)', () => {
      const s = { ...budding(duel(), [cardItem('enemy', 'zap', playerRef('player'))], 'player'), lastAdd: 'enemy' as const };
      expect(shouldWake(s, LIGHT)).toBe(true);
      expect(shouldWake({ ...s, lastAdd: null }, LIGHT)).toBe(false);
    });
    it('Rustle: own turn sleeps; their turn wakes only for a play that targets an enemy spirit', () => {
      expect(shouldWake(at('rustle', 'player', { hand: ['zap'] }), LIGHT)).toBe(false);
      expect(shouldWake(at('rustle', 'enemy', { hand: ['zap'] }), LIGHT)).toBe(true);
      expect(shouldWake(at('rustle', 'enemy', { hand: ['ambush_imp'] }), LIGHT)).toBe(true);
      expect(shouldWake(at('rustle', 'enemy', { hand: ['quick_study'] }), LIGHT)).toBe(false);
      expect(shouldWake(at('rustle', 'enemy', { hand: ['zap'] }, []), LIGHT)).toBe(false);
      expect(shouldWake(at('rustle', 'enemy', { spirits: ['pinger'] }), LIGHT)).toBe(true);
    });
    it('Brink wakes on both turns', () => {
      expect(shouldWake(at('brink', 'player', { hand: ['quick_study'] }), LIGHT)).toBe(true);
      expect(shouldWake(at('brink', 'enemy', { hand: ['quick_study'] }), LIGHT)).toBe(true);
    });
    it('Dusk: own turn sleeps; their turn wakes for a Windsown spirit, an untargeted Windsown rite or a usable Spur', () => {
      expect(shouldWake(at('dusk', 'player', { hand: ['ambusher'] }), LIGHT)).toBe(false);
      expect(shouldWake(at('dusk', 'enemy', { hand: ['ambusher'] }), LIGHT)).toBe(true);
      expect(shouldWake(at('dusk', 'enemy', { hand: ['quick_study'] }), LIGHT)).toBe(true);
      expect(shouldWake(at('dusk', 'enemy', { spirits: ['life_sage'] }), LIGHT)).toBe(true);
      expect(shouldWake(at('dusk', 'enemy', { hand: ['zap'] }), LIGHT)).toBe(false);
    });
    it('Wide awake wakes; Slip in wakes only on the enemy\'s turn; window rows need an empty Bud', () => {
      expect(shouldWake(at('dusk', 'player', { hand: ['zap'] }), WIDE)).toBe(true);
      expect(shouldWake(at('dusk', 'enemy', { hand: ['zap'] }), SLIP_IN)).toBe(true);
      expect(shouldWake(at('rustle', 'player', { hand: ['zap'] }), SLIP_IN)).toBe(false);
      const busy = { ...at('brink', 'enemy', { hand: ['zap'] }), bud: [cardItem('player', 'zap', playerRef('enemy'))] };
      expect(shouldWake(busy, LIGHT)).toBe(false);
    });
  });

  it('R-A5: assumePass both plays one action out to a quiet state without evaluating anyone\'s options', () => {
    const checked: PlayerId[] = [];
    let s = duel({ player: { hand: ['zap'], spirits: ['moss_bear'] }, enemy: { hand: ['zap', 'heron'], spirits: ['pebble'] } });
    const opts: ApplyOptions = { assumePass: 'both', onOptionsCheck: (p) => checked.push(p) };
    s = applyAction(s, { type: 'goToCombat', player: 'player' }, opts);
    expect([s.phase, s.priority, s.bud]).toEqual(['declareAttackers', null, []]);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'moss_bear')] }, opts);
    expect(s.phase).toBe('declareBlockers');
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: {} }, opts);
    expect([s.phase, s.priority]).toEqual(['main2', null]);
    s = applyAction(s, { type: 'endTurn', player: 'player' }, opts);
    expect([s.phase, s.active, s.priority]).toEqual(['main1', 'enemy', null]);
    expect(checked).toEqual([]);
    // Without assumed passes, the options hook sees every evaluation.
    const t = duel({ player: { hand: ['zap'] }, enemy: { hand: ['zap'] } });
    cast(t, 'player', 'zap', playerRef('enemy'), { onOptionsCheck: (p) => checked.push(p) });
    expect(checked).toEqual(['enemy']);
  });

  it('onSay (P3 fix, 5.3): called at every say of a player not assumed, before the engine decides; changes nothing', () => {
    const seen: Array<{ who: PlayerId | null; at: number }> = [];
    const start = duel({ player: { hand: ['pebble'], spirits: ['moss_bear'] }, enemy: { hand: ['pebble'], spirits: ['pebble'] } });
    const action = { type: 'endTurn', player: 'player' } as const;
    const s = applyAction(start, action, { stops: LIGHT, onSay: (st) => seen.push({ who: st.priority, at: st.events.length }) });
    // Your Dusk opens with the enemy's say (your End turn is your pass); it holds no option.
    expect(seen.map((x) => x.who)).toEqual(['enemy']);
    // Same outcome without the hook (2.3).
    expect(JSON.stringify(s)).toBe(JSON.stringify(applyAction(start, action, { stops: LIGHT })));
    // Each say the engine passed for leads to the `passed` event at the index it was noted at.
    expect(seen.length).toBeGreaterThan(0);
    for (const x of seen) expect(s.events[x.at]).toEqual({ type: 'passed', player: x.who });
    expect(s.events.filter((e) => e.type === 'passed').length).toBe(seen.length);
    // A say the engine stops at is noted too: the hook runs before the decision.
    const woke: PlayerId[] = [];
    const held = duel({ player: { hand: ['zap'] }, enemy: { hand: ['zap'] } });
    const stopped = cast(held, 'player', 'zap', playerRef('enemy'), { stops: LIGHT, onSay: (st) => woke.push(st.priority!) });
    expect([stopped.priority, woke]).toEqual(['enemy', ['enemy']]);
    // Assumed players are never asked, so never noted (R-A5).
    const quiet: PlayerId[] = [];
    applyAction(start, action, { stops: LIGHT, assumePass: 'both', onSay: (st) => quiet.push(st.priority!) });
    expect(quiet).toEqual([]);
    const half: PlayerId[] = [];
    applyAction(start, action, { stops: LIGHT, assumePass: 'enemy', onSay: (st) => half.push(st.priority!) });
    expect(half).toEqual([]);
    applyAction(start, action, { stops: LIGHT, assumePass: 'player', onSay: (st) => half.push(st.priority!) });
    expect(half).toEqual(['enemy']);
  });
});

// ---------------------------------------------------------------------------
// 1.10–1.12 Timing, Windsown, Spurs
// ---------------------------------------------------------------------------

describe('1.10 rite speed (R-S1)', () => {
  it('Windsown cards whenever you act; anything else only in your own quiet main phase', () => {
    const s = duel({ player: { hand: ['zap', 'flare', 'ambusher', 'moss_bear', 'clock_charm'] } });
    const castable = (t: DuelState) => getCastableCards(t, 'player').map((u) => t.players.player.hand.find((c) => c.uid === u)!.defId).sort();
    expect(castable(s)).toEqual(['ambusher', 'clock_charm', 'flare', 'moss_bear', 'zap']);
    const answer = budding(s, [cardItem('enemy', 'zap', playerRef('player'))], 'player');
    expect(castable(answer)).toEqual(['ambusher', 'zap']);
    expect(canCastNow(answer, 'player', getCardDef('clock_charm'))).toBe(false);
    expect(canCastNow(answer, 'enemy', getCardDef('zap'))).toBe(false);
    expect(validateAction(answer, { type: 'cast', player: 'player', uid: hand(s, 'player', 'flare'), target: playerRef('enemy') })).toBe(REASONS.handsown);
    expect(validateAction(answer, { type: 'cast', player: 'player', uid: hand(s, 'player', 'clock_charm') })).toBe(REASONS.mainOnly);
    // A rite without `speed` is Handsown; the enemy's main phase is not yours.
    expect(canCastNow({ ...s, active: 'enemy', phase: 'main1' }, 'player', getCardDef('flare'))).toBe(false);
  });
});

describe('1.11 Windsown spirits (R-W1, R-W3)', () => {
  it('a Windsown spirit cast in the block step blocks at once, and keeps arrivedThisTurn until its owner\'s Dawn', () => {
    let s = duel({ active: 'enemy', enemy: { spirits: ['pebble'] }, player: { hand: ['ambusher'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' }, { assumePass: 'both' });
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'pebble')] }, { assumePass: 'enemy' });
    expect(s.phase).toBe('declareBlockers');
    s = cast(s, 'player', 'ambusher', undefined, { assumePass: 'enemy' });
    const amb = sp(s, 'player', 'ambusher');
    expect([s.phase, s.priority, s.bud]).toEqual(['declareBlockers', null, []]);
    expect(s.players.player.spirits[0].arrivedThisTurn).toBe(true);
    s = applyAction(s, { type: 'declareBlockers', player: 'player', blocks: { [amb]: sp(s, 'enemy', 'pebble') } }, { assumePass: 'both' });
    expect(s.phase).toBe('main2');
    expect(s.players.player.life).toBe(20);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.player.spirits[0]).toMatchObject({ defId: 'ambusher', arrivedThisTurn: true });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' }, { assumePass: 'both' });
    expect(s.players.player.spirits[0].arrivedThisTurn).toBe(false);
  });

  // WP-14 (WP14-RBH-1): the arrival carries R-W3's exact test, so the UI's "Blown in!" needs no guess.
  const arrival = (s: DuelState) => ofType(s, 'spiritArrived').map((e) => [e.defId, e.offMain]);

  it("stamps an arrival in its owner's main phase as on-main", () => {
    const s = cast(duel({ active: 'player', phase: 'main1', player: { hand: ['ambusher'] } }), 'player', 'ambusher', undefined, { assumePass: 'both' });
    expect(arrival(s)).toEqual([['ambusher', false]]);
  });

  it("stamps an arrival on the opponent's turn as off-main", () => {
    let s = duel({ active: 'enemy', enemy: { spirits: ['pebble'] }, player: { hand: ['ambusher'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' }, { assumePass: 'both' });
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'pebble')] }, { assumePass: 'enemy' });
    s = cast(s, 'player', 'ambusher', undefined, { assumePass: 'enemy' });
    expect(arrival(s)).toEqual([['ambusher', true]]);
  });

  it("stamps an arrival in its owner's Dawn say (phase main1, resume 'draw') as off-main", () => {
    // The human's Dawn Lily gives a Dawn say; Wide awake wakes them in it, before the draw.
    let s = duel({ active: 'enemy', turn: 4, player: { spirits: ['dawn_lily'], hand: ['ambusher'] } });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' }, { stops: { ...WIDE, tillDawn: true } });
    expect([s.active, s.phase, s.resume]).toEqual(['player', 'main1', 'draw']);
    s = cast(s, 'player', 'ambusher', undefined, { stops: WIDE });
    expect(arrival(s)).toEqual([['ambusher', true]]);
  });
});

describe('1.12 Spurs', () => {
  it('R-S5/R-S6: using a Spur exhausts its card and pays energy and life (life must stay above the cost)', () => {
    let s = duel({ player: { spirits: ['pinger', 'life_sage'], shrines: ['shrine_ember', 'shrine_bloom'] }, enemy: { spirits: ['moss_bear'] } });
    s = spur(s, 'player', sp(s, 'player', 'pinger'), spiritRef(sp(s, 'enemy', 'moss_bear')));
    expect(s.players.player.spirits[0].exhausted).toBe(true);
    expect(s.players.player.shrines.every((x) => x.exhausted)).toBe(true);
    expect(s.players.enemy.spirits[0].damage).toBe(1);
    expect(logs(s)).toEqual(expect.arrayContaining(["You use Pinger's Spur targeting Enemy's Moss Bear.", "Pinger's Spur unfurls."]));
    s = spur(s, 'player', sp(s, 'player', 'life_sage'));
    expect(s.players.player.life).toBe(18);
    expect(s.players.player.hand).toHaveLength(1);
    const low = duel({ player: { spirits: ['life_sage'], life: 2 } });
    expectIllegal(low, { type: 'spur', player: 'player', uid: sp(low, 'player', 'life_sage'), index: 0 }, REASONS.life);
  });

  it('R-S7: a Spur can be used whenever its controller acts, even on the enemy\'s turn and on top of the Bud', () => {
    let s = duel({ active: 'enemy', player: { spirits: ['standing_guard', 'pebble'] }, enemy: { hand: ['zap'] } });
    s = cast(s, 'enemy', 'zap', spiritRef(sp(s, 'player', 'pebble')));
    expect(s.priority).toBe('player');
    expect(spurOptions(s, 'player')).toEqual([{ uid: sp(s, 'player', 'standing_guard'), index: 0, targets: [spiritRef(sp(s, 'player', 'standing_guard')), spiritRef(sp(s, 'player', 'pebble'))] }]);
    s = spur(s, 'player', sp(s, 'player', 'standing_guard'), spiritRef(sp(s, 'player', 'pebble')));
    s = passAll(s);
    // +0/+2 landed first: the 1/1 pebble survives 2 damage.
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['standing_guard', 'pebble']);
  });

  it('R-S9: a spirit can\'t Spur the turn it arrives unless Swift; talismans can', () => {
    let s = duel({ player: { hand: ['standing_guard', 'swift_spurrer', 'clock_charm'] } });
    s = cast(s, 'player', 'standing_guard');
    const guard = sp(s, 'player', 'standing_guard');
    expect(isSick(s, guard)).toBe(true);
    expect(spurUsable(s, guard)).toBe(false);
    expectIllegal(s, { type: 'spur', player: 'player', uid: guard, index: 0, target: spiritRef(guard) }, REASONS.sick);
    s = cast(s, 'player', 'swift_spurrer');
    expect(spurUsable(s, sp(s, 'player', 'swift_spurrer'))).toBe(true);
    s = cast(s, 'player', 'clock_charm');
    expect(spurUsable(s, tl(s, 'player', 'clock_charm'))).toBe(true);
    s = spur(s, 'player', sp(s, 'player', 'swift_spurrer'));
    expectIllegal(s, { type: 'spur', player: 'player', uid: sp(s, 'player', 'swift_spurrer'), index: 0 }, REASONS.exhausted);
  });

  it('R-S10: an attacker without Unbowed can\'t Spur; a blocker can at Brink and still deals damage', () => {
    let s = duel({ player: { spirits: ['pinger'] }, enemy: { spirits: ['standing_guard'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' }, { assumePass: 'both' });
    const pinger = sp(s, 'player', 'pinger');
    expect(spurUsable(s, pinger)).toBe(true);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [pinger] });
    expect(spurUsable(s, pinger)).toBe(false);
    expect(spurOptions(s, 'player')).toEqual([]);
    const guard = sp(s, 'enemy', 'standing_guard');
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [guard]: pinger } });
    // Brink opens with AP; the attacker has nothing to do, so it passes and the blocker gets the say.
    expect([s.phase, s.priority, s.passedBy]).toEqual(['brink', 'enemy', 'player']);
    s = spur(s, 'enemy', guard, spiritRef(guard));
    s = passAll(s);
    // The blocking Guard (1/3, +0/+2 now) used its Spur and still deals its damage.
    expect(s.players.enemy.spirits[0]).toMatchObject({ defId: 'standing_guard', exhausted: true, damage: 1 });
    expect(s.players.player.spirits[0]).toMatchObject({ defId: 'pinger', damage: 1 });
    expect(s.phase).toBe('main2');
  });

  it('R-S11: the Spur unfurls even if its source left play; self selects nothing', () => {
    let s = duel({ player: { spirits: ['swift_spurrer'] }, enemy: { hand: ['zap'] } });
    const src = sp(s, 'player', 'swift_spurrer');
    s = spur(s, 'player', src);
    s = cast(s, 'enemy', 'zap', spiritRef(src));
    s = passAll(s);
    expect(s.players.player.spirits).toEqual([]);
    expect(logs(s)).toContain("Swift Spurrer's Spur unfurls.");
  });
});

// ---------------------------------------------------------------------------
// Payment previews (plan 2.2)
// ---------------------------------------------------------------------------

describe('payment previews equal what is exhausted', () => {
  const exhaustedBy = (before: DuelState, after: DuelState, p: PlayerId) => {
    const was = new Set(before.players[p].shrines.filter((x) => !x.exhausted).map((x) => x.uid));
    return after.players[p].shrines.filter((x) => x.exhausted && was.has(x.uid)).map((x) => x.uid).sort();
  };
  const planned = (plan: ReturnType<typeof planCostPayment>) => plan!.sources.map((x) => x.uid).sort();
  const shrines = ['shrine_bloom', 'shrine_ember', 'shrine_ember', 'shrine_tide', 'shrine_tide'];

  it('a cast in each window', () => {
    for (const phase of ['rustle', 'brink', 'dusk'] as const) {
      const s0 = duel({ phase, active: 'enemy', player: { hand: ['whiff', 'flare', 'peck', 'pump', 'quick_study'], shrines } });
      const s: DuelState = { ...s0, combat: phase === 'dusk' ? null : { attackers: [], blocks: {}, blocked: [], rake: {}, second: null }, priority: 'player', passedBy: phase === 'brink' ? 'enemy' : null };
      for (const defId of ['whiff', 'quick_study']) {
        const uid = hand(s, 'player', defId);
        const plan = planCostPayment(s, 'player', getCardDef(defId).cost, uid);
        const after = applyAction(s, { type: 'cast', player: 'player', uid }, { assumePass: 'enemy' });
        expect(exhaustedBy(s, after, 'player'), `${phase} ${defId}`).toEqual(planned(plan));
      }
    }
  });

  it('a Spur and a Stake', () => {
    const s = duel({ active: 'enemy', player: { spirits: ['pinger'], hand: ['pump', 'zap'], shrines }, enemy: { hand: ['zap'], spirits: ['moss_bear'] } });
    const t = cast(s, 'enemy', 'zap', playerRef('player'));
    const pinger = sp(t, 'player', 'pinger');
    const plan = planSpurPayment(t, 'player', pinger, 0);
    const after = spur(t, 'player', pinger, spiritRef(sp(t, 'enemy', 'moss_bear')), { assumePass: 'enemy' });
    expect(exhaustedBy(t, after, 'player')).toEqual(planned(plan));
    expect(planSpurPayment(t, 'player', pinger, 1)).toBeNull();

    let u = duel({ player: { hand: ['zap', 'pump', 'whiff'], shrines }, enemy: { hand: ['heron'], spirits: ['moss_bear'] } });
    u = cast(u, 'player', 'zap', playerRef('enemy'));
    u = cast(u, 'enemy', 'heron', budRef(top(u).id));
    u = pass(u);
    const stakePlan = planStakePayment(u, 'player', 2);
    const paid = applyAction(u, { type: 'stake', player: 'player', pay: true });
    expect(exhaustedBy(u, paid, 'player')).toEqual(planned(stakePlan));
  });
});

// ---------------------------------------------------------------------------
// Views (plan 2.2)
// ---------------------------------------------------------------------------

describe('views', () => {
  it('budView lists rows top first with names, costs and target labels', () => {
    let s = duel({ player: { hand: ['zap', 'zap'], spirits: ['moss_bear'] }, enemy: { hand: ['snip'], spirits: ['pinger'] } });
    s = cast(s, 'player', 'zap', spiritRef(sp(s, 'enemy', 'pinger')));
    s = cast(s, 'enemy', 'snip', budRef(top(s).id));
    expect(budView(s)).toEqual([
      expect.objectContaining({ kind: 'rite', defId: 'snip', name: 'Snip', controller: 'enemy', targetLabel: 'your Zap', cost: { generic: 1, pips: ['tide'] } }),
      expect.objectContaining({ kind: 'rite', defId: 'zap', name: 'Zap', controller: 'player', targetLabel: "Enemy's Pinger" }),
    ]);
    expect(choiceView(s)).toBeNull();
    expect(hasSay(s, 'player')).toBe(true);
    expect(hasSay(s, 'enemy')).toBe(false);
  });
});

describe('purity', () => {
  it('applyAction never changes its input, Stake answers included', () => {
    let s = duel({ player: { hand: ['zap', 'zap'] }, enemy: { hand: ['heron'], spirits: ['moss_bear'] } });
    const steps: Array<(t: DuelState) => DuelState> = [
      (t) => cast(t, 'player', 'zap', playerRef('enemy')),
      (t) => cast(t, 'enemy', 'heron', budRef(top(t).id)),
      (t) => pass(t),
      (t) => applyAction(t, { type: 'stake', player: 'player', pay: true }),
    ];
    for (const f of steps) {
      const before = JSON.stringify(s);
      const next = f(s);
      expect(JSON.stringify(s)).toBe(before);
      expect(JSON.stringify(f(JSON.parse(before) as DuelState))).toBe(JSON.stringify(next));
      s = next;
    }
  });
});

describe('AI-facing guard', () => {
  it('EngineError is exported and distinct from IllegalActionError', () => {
    expect(new EngineError('x')).not.toBeInstanceOf(IllegalActionError);
  });
});
