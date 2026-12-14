/**
 * WP-05 (plan 1.7, 2.2's triggers.test.ts list): abilities bud. The worked sequences of 1.3,
 * APNAP (R-G6), the default order and the skip rule (R-G7, R-G8), aiming (R-G9), unfurling
 * (R-G10), the trigger-only says (R-P11, every `resume` value), the valve (R-G12), Till dawn
 * (R-P8), the stop filter's ability rows and Wide awake's copy rule (R-A3), the AI's
 * pass-at-once rule (R-A1) and Nettle pricks (R-K4, R-K5). Test card data; the live-data items
 * (the order oracle, the named cards, The Bell Left Unrung) are in triggers.live.test.ts.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aiPassesAtOnce,
  glimpseCombat,
  applyAction,
  copyKey,
  defaultTriggerOrder,
  harmsLife,
  harmsSide,
  MAX_TRIGGERS_PER_TURN,
  orderFree,
  RESUME_PHASE,
  shouldWake,
  whoMustAct,
} from './index';
import type { Ability, ApplyOptions, BudItem, CardDef, DuelState, Effect, GameEvent, PlayerId, StopPolicy, TargetRef, TriggerKind } from './index';
import { answer, build, passAll, playerRef, spiritRef, TEST_DB, uidIn, useTestDb, type BuildSpec, type SpiritSpec } from './testkit';

// ---------------------------------------------------------------------------
// Synthetic cards for the skip rule and the valve (this file only: vitest isolates files)
// ---------------------------------------------------------------------------

const trig = (on: TriggerKind, effects: Effect[]): Ability => ({ kind: 'trigger', on, effects });
function xSpirit(id: string, on: TriggerKind, effects: Effect[], extra: Partial<CardDef> = {}): CardDef {
  return {
    id,
    name: id.replace(/^x_/, 'X ').replace(/_/g, ' '),
    type: 'spirit',
    elements: ['shade'],
    cost: { generic: 1, pips: [] },
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [trig(on, effects)],
    glyph: '✿',
    ...extra,
  };
}
const X: CardDef[] = [
  xSpirit('x_heal', 'fall', [{ kind: 'heal', amount: 1, to: 'you' }]),
  xSpirit('x_drain', 'fall', [{ kind: 'drain', amount: 1 }]),
  xSpirit('x_bolt', 'fall', [{ kind: 'damage', amount: 1, to: 'opponent' }]),
  xSpirit('x_self_buff', 'fall', [{ kind: 'buff', power: 1, toughness: 1, to: 'self', duration: 'turn' }]),
  xSpirit('x_all_buff', 'fall', [{ kind: 'buff', power: 1, toughness: 1, to: 'allFriendlySpirits', duration: 'turn' }]),
  xSpirit('x_other_heal', 'fall', [{ kind: 'heal', amount: 1, to: 'otherFriendlySpirits' }]),
  xSpirit('x_grant', 'fall', [{ kind: 'grantKeyword', keyword: 'drift', to: 'allFriendlySpirits', duration: 'turn' }]),
  xSpirit('x_draw2', 'fall', [{ kind: 'draw', amount: 2 }]),
  xSpirit('x_tide', 'fall', [{ kind: 'addEnergy', amount: 1, element: 'tide' }]),
  xSpirit('x_bloom', 'fall', [{ kind: 'addEnergy', amount: 1, element: 'bloom' }]),
  xSpirit('x_sprout', 'fall', [{ kind: 'summon', token: 'sprout', count: 1 }]),
  xSpirit('x_mote', 'fall', [{ kind: 'summon', token: 'ember_mote', count: 1 }]),
  xSpirit('x_random', 'fall', [{ kind: 'damage', amount: 1, to: 'randomEnemySpirit' }]),
  xSpirit('x_random2', 'fall', [{ kind: 'damage', amount: 1, to: 'randomEnemySpirit' }]),
  xSpirit('x_offer', 'fall', [{ kind: 'sacrifice', count: 1 }]),
  xSpirit('x_pay', 'fall', [{ kind: 'loseLife', amount: 1 }]),
  xSpirit('x_sweep', 'fall', [{ kind: 'damage', amount: 1, to: 'allSpirits' }]),
  xSpirit('x_self_hurt', 'allyFall', [{ kind: 'damage', amount: 1, to: 'self' }], { toughness: 9 }),
  xSpirit('x_other_hurt', 'allyFall', [{ kind: 'buff', power: 0, toughness: -1, to: 'otherFriendlySpirits', duration: 'turn' }], {
    toughness: 9,
  }),
  // An aiming arrival (R-G9): target enemy spirit, deal 1.
  xSpirit('x_aimer', 'arrive', [{ kind: 'damage', amount: 1, to: 'target' }], { target: { side: 'enemy', kinds: ['spirit'] } }),
  // The valve (R-G12): a synthetic card that feeds itself. No real card can (data tests, R-C3).
  xSpirit('x_feeder', 'allyArrive', [{ kind: 'summon', token: 'sprout', count: 1 }], { toughness: 5 }),
  // A dawn ability that matters for stops: deal 1 damage to a random enemy spirit.
  xSpirit('x_dawn_bolt', 'dawn', [{ kind: 'damage', amount: 1, to: 'randomEnemySpirit' }], { toughness: 3 }),
  // A talisman watcher: heal 1 for each friendly spirit that falls (20 copies from one source).
  {
    id: 'x_vigil',
    name: 'X vigil',
    type: 'talisman',
    elements: [],
    cost: { generic: 1, pips: [] },
    rarity: 'rare',
    abilities: [trig('allyFall', [{ kind: 'heal', amount: 1, to: 'you' }])],
    glyph: '🧿',
  },
  // An ability Nip in the test DB (the live one is The Bell Left Unrung).
  {
    id: 'x_bell',
    name: 'X bell',
    type: 'rite',
    speed: 'windsown',
    elements: ['tide'],
    cost: { generic: 0, pips: ['tide'] },
    rarity: 'rare',
    effects: [{ kind: 'nip', to: 'target' }],
    target: { side: 'enemy', kinds: ['bud'], budTypes: ['spur', 'trigger'] },
    glyph: '✦',
  },
];

beforeAll(() => {
  for (const c of X) TEST_DB.cards[c.id] = c;
  useTestDb();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const LIGHT: StopPolicy = { wake: 'light', slipIn: false, tillDawn: false };
const WIDE: StopPolicy = { wake: 'wide', slipIn: false, tillDawn: false };
const TILL_DAWN_WIDE: StopPolicy = { wake: 'wide', slipIn: false, tillDawn: true };
const SLIP_IN: StopPolicy = { wake: 'light', slipIn: true, tillDawn: false };

const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const hand = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'hand', defId, n);
const logs = (s: DuelState) => s.log.map((l) => l.text);
const ofType = <T extends GameEvent['type']>(s: DuelState, t: T) => s.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === t);
const top = (s: DuelState): BudItem => s.bud[s.bud.length - 1];
const src = (b: BudItem) => b.source as Extract<BudItem['source'], { kind: 'trigger' }>;
const abilityDefs = (s: DuelState) => s.bud.filter((b) => b.source.kind === 'trigger').map((b) => src(b).defId);
const lots = (n = 10) => Array.from({ length: n }, (_, i) => ['shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_stone'][i % 5]);
const DECK = ['pebble', 'pebble', 'pebble', 'pebble', 'pebble', 'pebble'];

/** Both sides get energy and a deck; `spec` adds the rest. */
function duel(spec: BuildSpec = {}): DuelState {
  return build({
    ...spec,
    player: { shrines: lots(), deck: DECK, ...spec.player },
    enemy: { shrines: lots(), deck: DECK, ...spec.enemy },
  });
}
function cast(s: DuelState, p: PlayerId, defId: string, target?: TargetRef, opts?: ApplyOptions): DuelState {
  return applyAction(s, { type: 'cast', player: p, uid: hand(s, p, defId), ...(target ? { target } : {}) }, opts);
}
function pass(s: DuelState, opts?: ApplyOptions): DuelState {
  return applyAction(s, { type: 'pass', player: whoMustAct(s)! }, opts);
}
/** `passAll`, keeping every action's events (a state's `events` are its last action's only). */
function passAllE(s: DuelState, opts?: ApplyOptions): { s: DuelState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  for (let i = 0; i < 1000 && s.phase !== 'ended'; i++) {
    if (s.choices.length > 0) s = answer(s, undefined, opts);
    else if (s.priority !== null) s = applyAction(s, { type: 'pass', player: s.priority }, opts);
    else break;
    events.push(...s.events);
  }
  return { s, events };
}
const unfurledIn = (events: GameEvent[]) => events.filter((e): e is Extract<GameEvent, { type: 'unfurled' }> => e.type === 'unfurled');
function attack(s: DuelState, attackers: string[], blocks: Record<string, string> = {}, opts?: ApplyOptions): DuelState {
  s = applyAction(s, { type: 'goToCombat', player: s.active }, opts);
  s = passAll(s, opts);
  s = applyAction(s, { type: 'declareAttackers', player: s.active, attackers }, opts);
  if (s.phase === 'declareBlockers') s = applyAction(s, { type: 'declareBlockers', player: whoMustAct(s)!, blocks }, opts);
  return s;
}
/** A spirit whose toughness ends at cleanup (its +1 lasts this turn only). */
const fading = (defId: string): SpiritSpec => ({ defId, permToughness: -1, tempToughness: 1 });

let nextId = 5000;
/** A hand-built ability item. */
function ability(defId: string, on: TriggerKind | 'prick', uid: string, controller: PlayerId, extra: Partial<Extract<BudItem['source'], { kind: 'trigger' }>> = {}, target?: TargetRef): BudItem {
  const id = `b${nextId++}`;
  return { id, batch: 'b1', controller, source: { kind: 'trigger', on, uid, defId, ...extra }, ...(target ? { target } : {}) };
}

// ---------------------------------------------------------------------------
// 1.3 worked sequences (round 2)
// ---------------------------------------------------------------------------

describe('1.3 worked sequences with abilities', () => {
  it('Arrival ability: it buds aimed at the cast target; Veiled granted in answer makes it drop', () => {
    let s = duel({ player: { hand: ['ember_imp'] }, enemy: { hand: ['veil'], spirits: ['moss_bear'] } });
    const bear = sp(s, 'enemy', 'moss_bear');
    s = cast(s, 'player', 'ember_imp', spiritRef(bear));
    // The enemy holds Veil (an option) and the top is a card: it gets the say and passes.
    expect(s.priority).toBe('enemy');
    s = pass(s);
    // 1–2. The Imp unfurls with a fresh uid; its ability buds aimed at the bear: Bud [ability → bear], AP's say.
    const item = top(s);
    expect(item.source).toMatchObject({ kind: 'trigger', on: 'arrive', defId: 'ember_imp' });
    expect(src(item).uid).toBe(sp(s, 'player', 'ember_imp'));
    expect(item.target).toEqual(spiritRef(bear));
    expect(logs(s)).toContain("Ember Imp's ability buds: deal 2 damage to Enemy's Moss Bear.");
    // The player had nothing to add (auto-pass); the enemy is asked: a harmful human ability (R-A1).
    expect(s.priority).toBe('enemy');
    // 3. The enemy slips in Veil; both pass: Veil unfurls, then the ability drops (R-D1).
    s = cast(s, 'enemy', 'veil', spiritRef(bear));
    s = passAll(s);
    expect(logs(s)).toContain("Ember Imp's ability drops: its target is gone.");
    expect(s.players.enemy.spirits[0].damage).toBe(0);
    expect([s.phase, s.priority, s.bud]).toEqual(['main1', null, []]);
  });

  it('APNAP in a damage step: the defender’s fall ability unfurls before the attacker’s strike (R-G6)', () => {
    let s = duel({ player: { spirits: ['raid_fox', 'cinder_pup'], hand: ['zap'] }, enemy: { spirits: ['dusk_leech'] } });
    const [fox, pup] = [sp(s, 'player', 'raid_fox'), sp(s, 'player', 'cinder_pup')];
    s = attack(s, [fox, pup], { [sp(s, 'enemy', 'dusk_leech')]: pup });
    s = pass(s); // Brink: the player (holding Zap) passes; the enemy auto-passes: damage
    // 1. AP's strike buds first, NAP's fall on top.
    expect(abilityDefs(s)).toEqual(['raid_fox', 'dusk_leech']);
    expect(s.bud[0].batch).toBe(s.bud[1].batch);
    // 2. resume = 'main2', priority = AP.
    expect([s.phase, s.resume, s.priority, s.passedBy]).toEqual(['brink', 'main2', 'player', null]);
    // 3. Each unfurls after two passes; the Bud empties: main2.
    s = pass(s);
    expect(abilityDefs(s)).toEqual(['raid_fox']);
    expect(ofType(s, 'unfurled').map((e) => e.defId)).toEqual(['dusk_leech']);
    s = pass(s);
    expect(ofType(s, 'unfurled').map((e) => e.defId)).toEqual(['raid_fox']);
    expect([s.phase, s.resume, s.combat]).toEqual(['main2', null, null]);
  });

  it('Ordering sheet: Perennial beside a recall opens `order`, pre-filled Perennial first; the answer reorders', () => {
    let s = duel({ player: { hand: ['doom'], spirits: ['seed_keeper'] } });
    s = cast(s, 'player', 'doom', spiritRef(sp(s, 'player', 'seed_keeper')));
    const choice = s.choices[0];
    expect(choice?.kind).toBe('order');
    if (choice?.kind !== 'order') return;
    const items = choice.ids.map((id) => s.bud.find((b) => b.id === id)!);
    expect(items.map((b) => src(b).builtin ?? src(b).on)).toEqual(['perennial', 'fall']);
    // Pre-filled order = R-G7: the first id is on top (unfurls first).
    expect(top(s).id).toBe(choice.ids[0]);
    expect(whoMustAct(s)).toBe('player');
    s = applyAction(s, { type: 'orderTriggers', player: 'player', ids: [choice.ids[1], choice.ids[0]] });
    expect(ofType(s, 'reordered')).toEqual([{ type: 'reordered', player: 'player', ids: [choice.ids[1], choice.ids[0]] }]);
    // Nobody has anything to add: the recall unfurls first and takes the card; Perennial finds nothing.
    expect(s.players.player.hand.map((c) => c.defId)).toEqual(['seed_keeper']);
    expect(ofType(s, 'returned')).toEqual([]);
  });

  it('Dawn: a dawn ability buds (resume draw, AP first); once it unfurls, the draw and main1 follow in the same action', () => {
    let t = duel({ active: 'enemy', player: { spirits: ['dawn_lily'], hand: ['zap'] } });
    t = applyAction(t, { type: 'endTurn', player: 'enemy' });
    while (t.resume === null) t = pass(t);
    expect([t.active, t.phase, t.resume, t.priority, t.passedBy]).toEqual(['player', 'main1', 'draw', 'player', null]);
    expect(abilityDefs(t)).toEqual(['dawn_lily']);
    expect(ofType(t, 'draw')).toEqual([]);
    const handBefore = t.players.player.hand.length;
    t = pass(t);
    expect(ofType(t, 'unfurled').map((e) => e.defId)).toEqual(['dawn_lily']);
    expect(ofType(t, 'draw')).toHaveLength(1);
    expect(t.players.player.hand).toHaveLength(handBefore + 1);
    expect([t.phase, t.resume, t.priority]).toEqual(['main1', null, null]);
  });
});

// ---------------------------------------------------------------------------
// R-G6 APNAP
// ---------------------------------------------------------------------------

describe('R-G6: both sides’ abilities from one moment, NAP’s unfurl first', () => {
  it('one damage step: pricks, strike and falls of both sides', () => {
    let s = duel({ player: { spirits: ['raid_fox', 'cinder_pup', 'big_oak'], hand: ['zap'] }, enemy: { spirits: ['thorn_hedge', 'dusk_leech'] } });
    const [fox, pup, oak] = [sp(s, 'player', 'raid_fox'), sp(s, 'player', 'cinder_pup'), sp(s, 'player', 'big_oak')];
    s = attack(s, [fox, pup, oak], { [sp(s, 'enemy', 'thorn_hedge')]: pup, [sp(s, 'enemy', 'dusk_leech')]: oak });
    s = pass(s);
    // AP's strike at the bottom; NAP's prick (hit order) then fall on top: the prick unfurls first.
    expect(s.bud.map((b) => [b.controller, src(b).builtin ?? src(b).on])).toEqual([
      ['player', 'strike'],
      ['enemy', 'fall'],
      ['enemy', 'thorns'],
    ]);
    expect(ofType(s, 'budAdded').map((e) => e.item.id)).toEqual(s.bud.map((b) => b.id));
    expect(new Set(s.bud.map((b) => b.batch)).size).toBe(1);
    expect(s.freshEnemyBud).toBe(true);
    const r = passAllE(s);
    s = r.s;
    expect(unfurledIn(r.events).map((e) => e.player)).toEqual(['enemy', 'enemy', 'player']);
    const lines = logs(s);
    expect(lines.indexOf("Enemy's Thorn Hedge pricks your Cinder Pup for 1 damage (Nettle).")).toBeLessThan(lines.indexOf("Dusk Leech's ability unfurls."));
    expect(lines.indexOf("Dusk Leech's ability unfurls.")).toBeLessThan(lines.indexOf("Raid Fox's ability unfurls."));
  });

  it("one sweeper rite's unfurl: the falls of both sides", () => {
    let s = duel({ player: { hand: ['ripple', 'zap'], spirits: ['dusk_leech'] }, enemy: { spirits: ['fall_burner'] } });
    s = cast(s, 'player', 'ripple');
    expect(s.bud.map((b) => [b.controller, src(b).defId])).toEqual([
      ['player', 'dusk_leech'],
      ['enemy', 'fall_burner'],
    ]);
    // The enemy's Fall Burner (1 damage to the player) before the player's Dusk Leech drain.
    const r = passAllE(s);
    expect(unfurledIn(r.events).map((e) => e.defId)).toEqual(['fall_burner', 'dusk_leech']);
    expect(r.s.players.player.life).toBe(20 - 1 + 1);
    expect(r.s.players.enemy.life).toBe(20 - 1);
  });

  it('one cleanup: the falls of both sides (resume cleanup), then cleanup runs again', () => {
    let s = duel({ player: { spirits: [fading('dusk_leech')], hand: ['zap'] }, enemy: { spirits: [fading('fall_burner')] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    while (s.resume === null) s = pass(s);
    expect([s.phase, s.resume, s.active, s.priority]).toEqual(['dusk', 'cleanup', 'player', 'player']);
    expect(s.bud.map((b) => [b.controller, src(b).defId])).toEqual([
      ['player', 'dusk_leech'],
      ['enemy', 'fall_burner'],
    ]);
    const r = passAllE(s, { assumePass: 'enemy' });
    s = r.s;
    expect(unfurledIn(r.events).map((e) => e.defId)).toEqual(['fall_burner', 'dusk_leech']);
    expect([s.active, s.phase]).toEqual(['enemy', 'main1']);
  });
});

// ---------------------------------------------------------------------------
// R-G7 default order, R-G8 the skip rule
// ---------------------------------------------------------------------------

describe('R-G7: the default order', () => {
  it('Perennial, summons, group pumps, everything else (collection order), offerings', () => {
    const s = duel();
    const items = [
      ability('x_offer', 'fall', 'c1', 'player'),
      ability('x_drain', 'fall', 'c2', 'player'),
      ability('x_all_buff', 'fall', 'c3', 'player'),
      ability('x_sprout', 'fall', 'c4', 'player'),
      ability('seed_moth', 'fall', 'c5', 'player', { builtin: 'perennial' }),
      ability('x_heal', 'fall', 'c6', 'player'),
    ];
    expect(defaultTriggerOrder(s, items).map((b) => src(b).defId)).toEqual(['seed_moth', 'x_sprout', 'x_all_buff', 'x_drain', 'x_heal', 'x_offer']);
  });
});

describe('R-G8: the skip rule', () => {
  const state = (spec: BuildSpec = {}) => duel({ ...spec, player: { spirits: ['moss_bear', 'pebble'], ...spec.player }, enemy: { spirits: ['moss_bear'], ...spec.enemy } });

  it('(a) copies: one source with any effect, or several sources with no self/otherFriendly effect: no sheet', () => {
    const s = state();
    // Random effects are allowed in (a).
    expect(orderFree(s, [ability('x_random', 'fall', 'c1', 'player'), ability('x_random', 'fall', 'c2', 'player'), ability('x_random', 'fall', 'c3', 'player')])).toBe(true);
    // A self effect from one source.
    expect(orderFree(s, [ability('x_self_hurt', 'allyFall', 'c1', 'player'), ability('x_self_hurt', 'allyFall', 'c1', 'player')])).toBe(true);
    // An otherFriendly effect from one source.
    expect(orderFree(s, [ability('x_other_hurt', 'allyFall', 'c1', 'player'), ability('x_other_hurt', 'allyFall', 'c1', 'player')])).toBe(true);
    // Through the flush: three Dusk Rats (fall: 1 damage to each spirit) fall together: no sheet.
    let t = duel({ player: { hand: ['kill_self_spirits'], spirits: ['dusk_rat', 'dusk_rat', 'dusk_rat'] } });
    t = cast(t, 'player', 'kill_self_spirits');
    expect(ofType(t, 'choice')).toEqual([]);
    expect(ofType(t, 'unfurled').filter((e) => e.defId === 'dusk_rat')).toHaveLength(3);
  });

  it('(a) counter-cases open the sheet: a target, an offering, a self or otherFriendly effect from two sources, a different defId', () => {
    const s = state();
    const bear = spiritRef(s.players.enemy.spirits[0].uid);
    expect(orderFree(s, [ability('x_aimer', 'arrive', 'c1', 'player', {}, bear), ability('x_aimer', 'arrive', 'c2', 'player', {}, bear)])).toBe(false);
    expect(orderFree(s, [ability('x_offer', 'fall', 'c1', 'player'), ability('x_offer', 'fall', 'c1', 'player')])).toBe(false);
    expect(orderFree(s, [ability('x_self_hurt', 'allyFall', 'c1', 'player'), ability('x_self_hurt', 'allyFall', 'c2', 'player')])).toBe(false);
    expect(orderFree(s, [ability('x_other_hurt', 'allyFall', 'c1', 'player'), ability('x_other_hurt', 'allyFall', 'c2', 'player')])).toBe(false);
    // Different defIds (randomness also fails (b)).
    expect(orderFree(s, [ability('x_random', 'fall', 'c1', 'player'), ability('x_random2', 'fall', 'c2', 'player')])).toBe(false);
    // Through the flush: two different cards with random effects fall together: the sheet opens.
    let t = duel({ player: { hand: ['kill_self_spirits'], spirits: ['x_random', 'x_random2'] }, enemy: { spirits: ['moss_bear'] } });
    t = cast(t, 'player', 'kill_self_spirits');
    expect(t.choices).toEqual([expect.objectContaining({ kind: 'order', player: 'player' })]);
  });

  it('(b) independent: every listed effect, Riteflare, Perennial and harmless pricks: no sheet', () => {
    const s = state();
    const bear = s.players.enemy.spirits[0].uid; // 3/3
    const items = [
      ability('x_heal', 'fall', 'c1', 'player'),
      ability('x_drain', 'fall', 'c2', 'player'),
      ability('x_bolt', 'fall', 'c3', 'player'),
      ability('x_self_buff', 'fall', 'c4', 'player'),
      ability('x_all_buff', 'fall', 'c5', 'player'),
      ability('x_other_heal', 'fall', 'c6', 'player'),
      ability('x_grant', 'fall', 'c7', 'player'),
      ability('x_draw2', 'fall', 'c8', 'player'),
      ability('x_tide', 'fall', 'c9', 'player'),
      ability('kindle_imp', 'riteCast', 'c10', 'player', { builtin: 'kindle' }),
      ability('seed_moth', 'fall', 'c11', 'player', { builtin: 'perennial' }),
      ability('thorn_hedge', 'prick', 'c12', 'player', { builtin: 'thorns', prick: { hit: bear, venom: false, heartsap: true } }),
    ];
    expect(orderFree(s, items)).toBe(true);
    // Summons of one token, with no group buff or grant and no allyArrive watcher.
    expect(orderFree(s, [ability('x_sprout', 'fall', 'c1', 'player'), ability('x_sprout', 'fall', 'c2', 'player'), ability('x_draw2', 'fall', 'c3', 'player')])).toBe(true);
    // Through the flush: a fall batch of draw + drain + Perennial (seed_moth beside Mourner): no sheet.
    let t = duel({ player: { hand: ['doom'], spirits: ['mourner', 'seed_moth'] } });
    t = cast(t, 'player', 'doom', spiritRef(sp(t, 'player', 'seed_moth')));
    expect(ofType(t, 'choice')).toEqual([]);
  });

  it('(b) counter-cases open the sheet, one per condition', () => {
    const s = state();
    const bear = s.players.enemy.spirits[0].uid; // 3/3
    const draws = (n: number) => Array.from({ length: n }, (_, i) => ability('x_draw2', 'fall', `c${i + 1}`, 'player'));
    expect(orderFree(s, [...draws(3), ability('x_heal', 'fall', 'c9', 'player')])).toBe(true); // 6 draws, 6 cards
    expect(orderFree(s, [...draws(4), ability('x_heal', 'fall', 'c9', 'player')])).toBe(false); // more draws than the deck holds
    expect(orderFree(s, [ability('x_tide', 'fall', 'c1', 'player'), ability('x_bloom', 'fall', 'c2', 'player')])).toBe(false); // two elements
    expect(orderFree(s, [ability('x_sprout', 'fall', 'c1', 'player'), ability('x_mote', 'fall', 'c2', 'player')])).toBe(false); // two tokens
    expect(orderFree(s, [ability('x_sprout', 'fall', 'c1', 'player'), ability('x_all_buff', 'fall', 'c2', 'player')])).toBe(false); // summon + group buff
    expect(orderFree(s, [ability('x_sprout', 'fall', 'c1', 'player'), ability('x_grant', 'fall', 'c2', 'player')])).toBe(false); // summon + group grant
    const watcher = state({ player: { spirits: ['arrival_scout'] } });
    expect(orderFree(watcher, [ability('x_sprout', 'fall', 'c1', 'player'), ability('x_heal', 'fall', 'c2', 'player')])).toBe(false); // an allyArrive watcher
    const prick = (n: number, venom = false) =>
      Array.from({ length: n }, (_, i) => ability('thorn_hedge', 'prick', `c${i + 1}`, 'player', { builtin: 'thorns', prick: { hit: bear, venom, heartsap: false } }));
    expect(orderFree(s, [...prick(1), ability('x_heal', 'fall', 'c9', 'player')])).toBe(true);
    expect(orderFree(s, [...prick(2), ability('x_heal', 'fall', 'c9', 'player')])).toBe(true); // two can't kill a 3/3
    expect(orderFree(s, [...prick(3), ability('x_heal', 'fall', 'c9', 'player')])).toBe(false); // three pricks can
    expect(orderFree(s, [...prick(1, true), ability('x_heal', 'fall', 'c9', 'player')])).toBe(false); // Blightsting
    expect(orderFree(s, [ability('x_random', 'fall', 'c1', 'player'), ability('x_heal', 'fall', 'c2', 'player')])).toBe(false); // randomness
    expect(orderFree(s, [ability('x_offer', 'fall', 'c1', 'player'), ability('x_heal', 'fall', 'c2', 'player')])).toBe(false); // an offering
    expect(orderFree(s, [ability('x_pay', 'fall', 'c1', 'player'), ability('x_heal', 'fall', 'c2', 'player')])).toBe(false); // life loss
    expect(orderFree(s, [ability('x_sweep', 'fall', 'c1', 'player'), ability('x_heal', 'fall', 'c2', 'player')])).toBe(false); // harm to your side
    expect(orderFree(s, [ability('x_self_hurt', 'allyFall', 'c1', 'player'), ability('x_heal', 'fall', 'c2', 'player')])).toBe(false); // self harm
    const moss = spiritRef(s.players.enemy.spirits[0].uid);
    expect(orderFree(s, [ability('x_aimer', 'arrive', 'c1', 'player', {}, moss), ability('x_heal', 'fall', 'c2', 'player')])).toBe(false); // a target
  });

  it('a summon beside an allyArrive watcher opens the sheet through the flush; without the watcher it does not', () => {
    const run = (spirits: string[]) => {
      let t = duel({ player: { hand: ['kill_self_spirits'], spirits } });
      return cast(t, 'player', 'kill_self_spirits');
    };
    // The watcher must survive the sweeper to watch the summons: a talisman watcher (Arrival Charm).
    let t = duel({ player: { hand: ['kill_self_spirits'], spirits: ['x_sprout', 'x_heal'], talismans: ['arrival_charm'] } });
    t = cast(t, 'player', 'kill_self_spirits');
    expect(t.choices).toEqual([expect.objectContaining({ kind: 'order', player: 'player' })]);
    expect(ofType(run(['x_sprout', 'x_heal']), 'choice')).toEqual([]);
  });

  it('a one-item batch and every assumed player never get a sheet', () => {
    let t = duel({ player: { hand: ['kill_self_spirits'], spirits: ['x_random', 'x_random2'] }, enemy: { spirits: ['moss_bear'] } });
    t = cast(t, 'player', 'kill_self_spirits', undefined, { assumePass: 'player' });
    expect(ofType(t, 'choice')).toEqual([]);
    expect(orderFree(t, [ability('x_offer', 'fall', 'c1', 'player')])).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// R-G9 aiming, R-G10 unfurling
// ---------------------------------------------------------------------------

describe('R-G9: aiming an ability as it buds', () => {
  /** The ambush_imp (arrival: 1 damage to target enemy spirit, draw) cast at `aim`, which then leaves. */
  function reaim(enemySpirits: string[], opts?: ApplyOptions): DuelState {
    let s = duel({ player: { hand: ['ambush_imp'] }, enemy: { hand: ['zap'], spirits: ['pebble', ...enemySpirits] } });
    const peb = sp(s, 'enemy', 'pebble');
    s = cast(s, 'player', 'ambush_imp', spiritRef(peb), opts);
    return cast(s, 'enemy', 'zap', spiritRef(peb), opts);
  }

  it('the cast aim binds while legal', () => {
    let s = duel({ player: { hand: ['ambush_imp'] }, enemy: { spirits: ['moss_bear', 'pebble'] } });
    s = cast(s, 'player', 'ambush_imp', spiritRef(sp(s, 'enemy', 'pebble')));
    expect(ofType(s, 'aimed')).toEqual([]);
    expect(s.players.enemy.spirits.map((x) => x.defId)).toEqual(['moss_bear']);
  });

  it('zero legal targets: it finds no target and does not bud', () => {
    const s = passAll(reaim([]));
    expect(ofType(s, 'noTarget')).toEqual([{ type: 'noTarget', player: 'player', defId: 'ambush_imp' }]);
    expect(logs(s)).toContain("Ambush Imp's ability finds no target.");
    expect(ofType(s, 'budAdded').filter((e) => e.item.source.kind === 'trigger')).toEqual([]);
  });

  it('one legal target: aimed automatically (`aimed`)', () => {
    const s = passAll(reaim(['moss_bear']));
    const item = ofType(s, 'budAdded').find((e) => e.item.source.kind === 'trigger')!.item;
    expect(ofType(s, 'aimed')).toEqual([{ type: 'aimed', id: item.id, target: spiritRef(sp(s, 'enemy', 'moss_bear')) }]);
    expect(s.players.enemy.spirits[0].damage).toBe(1);
  });

  it('two legal targets: the human gets an `aim` choice and the item buds unaimed; an assumed player takes the first', () => {
    let t = reaim(['moss_bear', 'stone_wall']);
    while (t.choices.length === 0) t = pass(t);
    const choice = t.choices[0];
    expect(choice).toEqual({
      kind: 'aim',
      player: 'player',
      id: top(t).id,
      targets: [spiritRef(sp(t, 'enemy', 'moss_bear')), spiritRef(sp(t, 'enemy', 'stone_wall'))],
    });
    expect(top(t).target).toBeUndefined();
    t = applyAction(t, { type: 'aim', player: 'player', id: top(t).id, target: spiritRef(sp(t, 'enemy', 'stone_wall')) });
    expect(ofType(t, 'aimed')).toHaveLength(1);
    t = passAll(t);
    expect(t.players.enemy.spirits.map((x) => [x.defId, x.damage])).toEqual([
      ['moss_bear', 0],
      ['stone_wall', 1],
    ]);
    // Assumed: L[0], no choice.
    const s = passAll(reaim(['moss_bear', 'stone_wall'], { assumePass: 'player' }), { assumePass: 'player' });
    expect(ofType(s, 'choice')).toEqual([]);
    expect(s.players.enemy.spirits.map((x) => x.damage)).toEqual([1, 0]);
  });
});

describe('R-G10: unfurling an ability', () => {
  it('an ability whose source left still unfurls; `self` selects nothing', () => {
    // Grave Moth's fall ability: +5/+5 to self (selects nothing: it fell), and draw 1 (happens).
    let s = duel({ player: { hand: ['doom'], spirits: ['grave_moth'] } });
    s = cast(s, 'player', 'doom', spiritRef(sp(s, 'player', 'grave_moth')));
    expect(ofType(s, 'unfurled').map((e) => e.defId)).toContain('grave_moth');
    expect(ofType(s, 'buff')).toEqual([]);
    expect(s.players.player.hand).toHaveLength(1);
  });

  it('an arrival ability whose spirit was destroyed in answer still deals its damage', () => {
    let s = duel({ player: { hand: ['ember_imp'] }, enemy: { hand: ['zap'] } });
    s = cast(s, 'player', 'ember_imp', playerRef('enemy'));
    s = pass(s); // the enemy (holding Zap) passes on the Imp; it unfurls; its ability buds at the enemy
    expect(abilityDefs(s)).toEqual(['ember_imp']);
    // A harmful human ability: the AI is asked (R-A1). It zaps the Imp.
    expect(s.priority).toBe('enemy');
    s = cast(s, 'enemy', 'zap', spiritRef(sp(s, 'player', 'ember_imp')));
    s = passAll(s);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.life).toBe(18);
  });
});

// ---------------------------------------------------------------------------
// R-P11: every trigger-only say
// ---------------------------------------------------------------------------

describe('R-P11: trigger-only says, every `resume` value', () => {
  const expectSay = (s: DuelState, resume: DuelState['resume']) => {
    expect(s.resume).toBe(resume);
    expect(s.phase).toBe(RESUME_PHASE[resume!]);
    expect([s.priority, s.passedBy, s.bud.length > 0]).toEqual([s.active, null, true]);
  };

  it("'draw' (Dawn)", () => {
    let s = duel({ active: 'enemy', player: { spirits: ['dawn_lily'], hand: ['zap'] } });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    while (s.resume === null) s = pass(s);
    expectSay(s, 'draw');
    s = pass(s);
    expect([s.phase, s.resume]).toEqual(['main1', null]);
  });

  it("'blocks' (attack abilities), then R-T5", () => {
    let s = duel({ player: { spirits: ['war_drum'], hand: ['zap'] }, enemy: { spirits: ['moss_bear'] } });
    s = attack(s, [sp(s, 'player', 'war_drum')]);
    expectSay(s, 'blocks');
    expect(s.phase).toBe('declareAttackers');
    s = pass(s);
    expect([s.phase, s.resume]).toEqual(['declareBlockers', null]);
  });

  it("'blocks' with every attacker gone: main2", () => {
    let s = duel({ player: { spirits: [{ defId: 'war_drum', damage: 1 }], hand: ['zap'] }, enemy: { spirits: ['moss_bear'] } });
    s = attack(s, [sp(s, 'player', 'war_drum')]);
    expectSay(s, 'blocks');
    // The attacker leaves while its ability waits (here its own player's Zap).
    s = cast(s, 'player', 'zap', spiritRef(sp(s, 'player', 'war_drum')));
    s = passAll(s);
    expect([s.phase, s.combat]).toEqual(['main2', null]);
  });

  it("'damage2' between the two steps, then 'main2' after the last", () => {
    let s = duel({ player: { spirits: ['twin_raider'], hand: ['zap'] } });
    s = attack(s, [sp(s, 'player', 'twin_raider')]);
    s = pass(s);
    expectSay(s, 'damage2');
    expect(s.combat!.second).toEqual([sp(s, 'player', 'twin_raider')]);
    s = pass(s);
    expectSay(s, 'main2');
    s = pass(s);
    expect([s.phase, s.resume, s.combat]).toEqual(['main2', null, null]);
  });

  it("'cleanup' repeats until a cleanup buds nothing (energy gained in the say empties too)", () => {
    let s = duel({ player: { spirits: [fading('x_tide')], hand: ['zap'] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    while (s.resume === null) s = pass(s);
    expectSay(s, 'cleanup');
    s = pass(s);
    // The energy was added during the say and emptied by the repeated cleanup.
    expect(ofType(s, 'energyAdded')).toHaveLength(1);
    expect(s.players.player.pool).toEqual([]);
    expect([s.active, s.phase, s.resume]).toEqual(['enemy', 'main1', null]);
  });
});

// ---------------------------------------------------------------------------
// R-G12 the valve
// ---------------------------------------------------------------------------

describe('R-G12: the valve', () => {
  it('a self-feeding synthetic card is stopped at 200 abilities a turn with `triggerFaded`', () => {
    // Two feeders: each summon wakes the other's allyArrive, which summons again, forever.
    let s = duel({ player: { hand: ['gather'], spirits: ['x_feeder', 'x_feeder'] } });
    s = cast(s, 'player', 'gather', undefined, { assumePass: 'both' });
    expect(s.turnTriggers).toBe(MAX_TRIGGERS_PER_TURN);
    expect(ofType(s, 'triggerFaded').length).toBeGreaterThan(0);
    expect(logs(s)).toContain("The Bud can hold no more: X feeder's ability fades.");
    expect(s.bud).toEqual([]);
    // Dawn resets the count.
    s = applyAction(s, { type: 'endTurn', player: 'player' }, { assumePass: 'both' });
    expect(s.turnTriggers).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Stops: R-A1 aiPassesAtOnce, R-A3 the ability rows, Wide awake, Slip in, Till dawn
// ---------------------------------------------------------------------------

describe('R-A1: the AI passes at once on its own and harmless abilities', () => {
  it('aiPassesAtOnce: own ability; harmless human ability; a harmful human ability does not', () => {
    const s = duel({ player: { spirits: ['moss_bear'] }, enemy: { spirits: ['moss_bear'] } });
    const enemyBear = spiritRef(s.players.enemy.spirits[0].uid);
    const at = (item: BudItem) => ({ ...s, bud: [item], priority: 'enemy' as const });
    expect(aiPassesAtOnce(at(ability('x_sweep', 'fall', 'c1', 'enemy')))).toBe(true);
    expect(aiPassesAtOnce(at(ability('x_draw2', 'fall', 'c1', 'player')))).toBe(true);
    expect(aiPassesAtOnce(at(ability('x_aimer', 'arrive', 'c1', 'player', {}, enemyBear)))).toBe(false);
    expect(aiPassesAtOnce(at(ability('x_bolt', 'fall', 'c1', 'player')))).toBe(false); // damage to the AI
    expect(aiPassesAtOnce(at(ability('x_sweep', 'fall', 'c1', 'player')))).toBe(false); // harms its spirits
    expect(harmsSide(s, ability('x_sweep', 'fall', 'c1', 'player'), 'enemy')).toBe(true);
    expect(harmsLife(s, ability('x_drain', 'fall', 'c1', 'player'), 'enemy')).toBe(true);
    expect(harmsLife(s, ability('x_pay', 'fall', 'c1', 'enemy'), 'enemy')).toBe(true);
    expect(aiPassesAtOnce({ ...s, bud: [] })).toBe(false);
  });

  it('a harmful human ability stops for the AI when it holds options; a harmless one never does', () => {
    // Harmful: x_bolt falls (1 damage to the enemy). The enemy holds Zap.
    let s = duel({ player: { hand: ['doom'], spirits: ['x_bolt'] }, enemy: { hand: ['zap'] } });
    s = cast(s, 'player', 'doom', spiritRef(sp(s, 'player', 'x_bolt')));
    expect(s.priority).toBe('enemy'); // asked about Doom (a card)
    s = pass(s);
    expect(abilityDefs(s)).toEqual(['x_bolt']);
    expect(s.priority).toBe('enemy');
    // Harmless: x_heal falls: the enemy is never asked; it unfurls inside the enemy's pass on Doom.
    let t = duel({ player: { hand: ['doom'], spirits: ['x_heal'] }, enemy: { hand: ['zap'] } });
    t = cast(t, 'player', 'doom', spiritRef(sp(t, 'player', 'x_heal')));
    t = pass(t);
    expect(ofType(t, 'unfurled').map((e) => e.defId)).toEqual(['doom', 'x_heal']);
    expect([t.bud, t.priority]).toEqual([[], null]);
  });
});

describe('R-A3: freshEnemyBud, the ability rows, Wide awake’s copy rule, Slip in', () => {
  it('freshEnemyBud is set by a flush with an enemy ability; the enemy’s pass keeps it; the human’s pass clears it', () => {
    let s = duel({ active: 'enemy', player: { spirits: ['moss_bear'], hand: ['pump'] }, enemy: { hand: ['ripple'], spirits: ['x_sweep', 'x_sweep', 'x_sweep'] } });
    s = cast(s, 'enemy', 'ripple', undefined, { stops: LIGHT });
    // The human (holding Pump) is woken for Ripple; they pass; Ripple unfurls: the enemy's three
    // x_sweep fall abilities (1 damage to every spirit) bud: a harmful 3-item enemy batch.
    while (!s.bud.some((b) => b.source.kind === 'trigger')) s = pass(s, { stops: LIGHT });
    expect(s.freshEnemyBud).toBe(true);
    // The enemy (AP) passes at once on its own abilities; the human is woken once (row 3).
    expect(s.priority).toBe('player');
    expect(shouldWake(s, LIGHT)).toBe(true);
    const enemyPass = s.events.filter((e) => e.type === 'passed' && e.player === 'enemy').length;
    expect(enemyPass).toBeGreaterThan(0);
    // The human passes: freshEnemyBud clears; the rest of the batch unfurls without another stop.
    s = pass(s, { stops: LIGHT });
    expect(s.freshEnemyBud).toBe(false);
    expect(s.bud).toEqual([]);
  });

  it('an addition or an unfurl clears it', () => {
    let s = duel({ active: 'enemy', player: { hand: ['pump', 'pump'], spirits: ['moss_bear'] }, enemy: { hand: ['ripple'], spirits: ['x_sweep'] } });
    s = cast(s, 'enemy', 'ripple', undefined, { stops: LIGHT });
    while (!s.bud.some((b) => b.source.kind === 'trigger')) s = pass(s, { stops: LIGHT });
    expect(s.freshEnemyBud).toBe(true);
    const t = cast(s, 'player', 'pump', spiritRef(sp(s, 'player', 'moss_bear')), { stops: LIGHT });
    expect(t.freshEnemyBud).toBe(false);
  });

  it('row 2: an enemy ability and a play that can target an ability wakes Light sleep', () => {
    const s = duel({ player: { hand: ['x_bell'] } });
    const item = ability('x_heal', 'fall', 'c1', 'enemy');
    const st: DuelState = { ...s, active: 'enemy', bud: [item], priority: 'player', passedBy: 'enemy', freshEnemyBud: true };
    expect(shouldWake(st, LIGHT)).toBe(true);
    expect(shouldWake({ ...st, freshEnemyBud: false }, LIGHT)).toBe(false);
  });

  it('own ability on top, or a harmless enemy ability, sleeps under Light sleep', () => {
    const s = duel({ player: { hand: ['pump'], spirits: ['moss_bear'] } });
    const mine: DuelState = { ...s, bud: [ability('x_heal', 'fall', 'c1', 'player')], priority: 'player', passedBy: null };
    expect(shouldWake(mine, LIGHT)).toBe(false);
    const theirs: DuelState = { ...s, active: 'enemy', bud: [ability('x_heal', 'fall', 'c1', 'enemy')], priority: 'player', passedBy: 'enemy', freshEnemyBud: true };
    expect(shouldWake(theirs, LIGHT)).toBe(false);
  });

  it('Wide awake: a 20-copy batch stops once (copy key = lastUnfurled sleeps)', () => {
    const spirits = Array.from({ length: 20 }, () => 'pebble');
    let s = duel({ player: { hand: ['kill_self_spirits', 'zap'], spirits, talismans: ['x_vigil'] } });
    s = cast(s, 'player', 'kill_self_spirits', undefined, { stops: WIDE });
    let abilityStops = 0;
    for (let i = 0; i < 100 && whoMustAct(s) !== null && (s.bud.length > 0 || s.resume !== null); i++) {
      if (top(s)?.source.kind === 'trigger') abilityStops++;
      s = pass(s, { stops: WIDE });
    }
    expect(ofType(s, 'choice')).toEqual([]);
    expect(s.bud).toEqual([]);
    expect(abilityStops).toBe(1);
    // The stop came as the batch budded; all 20 unfurled inside the human's one pass.
    expect(ofType(s, 'unfurled').filter((e) => e.defId === 'x_vigil')).toHaveLength(20);
  });

  it('copyKey: batch, source card, kind and target', () => {
    const a = ability('mourner', 'allyFall', 'c1', 'player');
    const b = ability('mourner', 'allyFall', 'c2', 'player');
    expect(copyKey(a)).toBe(copyKey(b));
    expect(copyKey({ ...b, batch: 'b2' })).not.toBe(copyKey(a));
    expect(copyKey({ ...a, target: spiritRef('c7') })).not.toBe(copyKey(a));
  });

  it('Slip in applies only on the enemy’s turn', () => {
    const s = duel({ player: { hand: ['pump'], spirits: ['moss_bear'] } });
    const mine: DuelState = { ...s, bud: [ability('x_heal', 'fall', 'c1', 'player')], priority: 'player', passedBy: null };
    expect(shouldWake(mine, SLIP_IN)).toBe(false);
    expect(shouldWake({ ...mine, active: 'enemy' }, SLIP_IN)).toBe(true);
  });
});

describe('R-P8: Till dawn', () => {
  it('still stops for the human’s choices on the enemy’s turn', () => {
    let s = duel({ active: 'enemy', player: { spirits: ['x_random', 'x_random2', 'moss_bear'] }, enemy: { hand: ['purge'], spirits: ['moss_bear'] } });
    s = cast(s, 'enemy', 'purge', undefined, { stops: { ...LIGHT, tillDawn: true } });
    expect(s.choices).toEqual([expect.objectContaining({ kind: 'order', player: 'player' })]);
  });

  it('is ignored once the human’s turn begins: a Wide awake human with a dawn ability stops at their Dawn say', () => {
    let s = duel({ active: 'enemy', player: { spirits: ['dawn_lily'], hand: ['zap'] } });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' }, { stops: TILL_DAWN_WIDE });
    // The enemy's Dusk and the human's Dawn share one action; the human is stopped at the Dawn say.
    expect([s.active, s.resume, s.priority]).toEqual(['player', 'draw', 'player']);
  });
});

// ---------------------------------------------------------------------------
// Nettle (R-K4, R-K5)
// ---------------------------------------------------------------------------

describe('Nettle pricks bud', () => {
  it('one prick item per hit, after the step; pricks bud before strikes and falls', () => {
    let s = duel({
      player: { spirits: ['big_oak', 'cinder_pup', 'raid_fox'], hand: ['zap'] },
      enemy: { spirits: ['thorn_hedge', 'thorn_hedge', 'dusk_leech'] },
    });
    const [oak, pup, fox] = [sp(s, 'player', 'big_oak'), sp(s, 'player', 'cinder_pup'), sp(s, 'player', 'raid_fox')];
    // The Oak (5) is held by a Hedge (1/4) and the Leech (1/1): 4 + 1, one Nettle hit. The Pup hits
    // the other Hedge. The Fox is unblocked (its strike). Two pricks, one fall, one strike.
    const blocks = { [sp(s, 'enemy', 'thorn_hedge', 0)]: oak, [sp(s, 'enemy', 'dusk_leech')]: oak, [sp(s, 'enemy', 'thorn_hedge', 1)]: pup };
    s = attack(s, [oak, pup, fox], blocks);
    s = pass(s);
    // Top first: the enemy's pricks (hit order), then its fall; the player's strike at the bottom.
    const topFirst = s.bud.slice().reverse();
    expect(topFirst.map((b) => [b.controller, src(b).builtin ?? src(b).on])).toEqual([
      ['enemy', 'thorns'],
      ['enemy', 'thorns'],
      ['enemy', 'fall'],
      ['player', 'strike'],
    ]);
    expect(topFirst.slice(0, 2).map((b) => src(b).prick)).toEqual([
      { hit: oak, venom: false, heartsap: false },
      { hit: pup, venom: false, heartsap: false },
    ]);
    // Combat damage is dealt; the pricks are not yet.
    expect(s.players.player.spirits.find((x) => x.uid === oak)!.damage).toBe(2);
    expect(s.players.player.spirits.find((x) => x.uid === pup)!.damage).toBe(1);
    expect(s.resume).toBe('main2');
    s = passAll(s);
    expect(s.players.player.spirits.find((x) => x.uid === oak)!.damage).toBe(3);
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['big_oak', 'raid_fox']);
    expect(logs(s).filter((l) => l.endsWith('(Nettle).'))).toHaveLength(2);
  });

  it('Heartsap heals for an unfurled prick; Blightsting is recorded at the blow', () => {
    let s = duel({ active: 'enemy', player: { spirits: ['bond_bramble'], life: 10, hand: ['zap'] }, enemy: { spirits: ['moss_bear'] } });
    s = attack(s, [sp(s, 'enemy', 'moss_bear')], { [sp(s, 'player', 'bond_bramble')]: sp(s, 'enemy', 'moss_bear') });
    while (!s.bud.some((b) => src(b).builtin === 'thorns')) s = pass(s);
    expect(src(top(s)).prick).toMatchObject({ heartsap: true, venom: false });
    const life = s.players.player.life;
    s = passAll(s);
    expect(s.players.player.life).toBe(life + 1);
  });

  it('a Nettle spirit dealt lethal damage still pricks; Blightsting and Heartsap are recorded at the blow', () => {
    // The Hedge dies in the blow; its prick still buds and unfurls (R-G10: its source left).
    let s = duel({ player: { spirits: ['big_oak'], hand: ['zap'] }, enemy: { spirits: ['thorn_hedge'] } });
    const oak = sp(s, 'player', 'big_oak');
    s = attack(s, [oak], { [sp(s, 'enemy', 'thorn_hedge')]: oak });
    s = pass(s);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(abilityDefs(s)).toEqual(['thorn_hedge']);
    s = passAll(s);
    expect(s.players.player.spirits[0].damage).toBe(2);
    // Blightsting: the Bramble (0/3) dies in the blow; its prick still destroys the Oak.
    let t = duel({ player: { spirits: ['big_oak'], hand: ['zap'] }, enemy: { spirits: ['venom_bramble'] } });
    const oak2 = sp(t, 'player', 'big_oak');
    t = attack(t, [oak2], { [sp(t, 'enemy', 'venom_bramble')]: oak2 });
    t = pass(t);
    expect(src(top(t)).prick).toEqual({ hit: oak2, venom: true, heartsap: false });
    t = passAll(t);
    expect(t.players.player.spirits).toEqual([]);
    // Heartsap: the Bond Bramble (1/3) dies in the blow; its prick still heals its player.
    let u = duel({ player: { spirits: ['big_oak'], hand: ['zap'] }, enemy: { spirits: ['bond_bramble'], life: 15 } });
    const oak3 = sp(u, 'player', 'big_oak');
    u = attack(u, [oak3], { [sp(u, 'enemy', 'bond_bramble')]: oak3 });
    u = pass(u);
    const life = u.players.enemy.life;
    u = passAll(u);
    expect(u.players.enemy.life).toBe(life + 1);
  });

  it('a prick whose spirit left does nothing', () => {
    let s = duel({ player: { spirits: ['cinder_pup'], hand: ['zap'] }, enemy: { spirits: ['thorn_hedge'] } });
    const pup = sp(s, 'player', 'cinder_pup');
    s = attack(s, [pup], { [sp(s, 'enemy', 'thorn_hedge')]: pup });
    s = pass(s);
    expect(abilityDefs(s)).toEqual(['thorn_hedge']);
    // In the after-blows say the player zaps their own Pup (2/2, 1 damage): it falls.
    s = cast(s, 'player', 'zap', spiritRef(pup));
    const r = passAllE(s);
    const events = [...s.events, ...r.events];
    expect(r.s.players.player.spirits).toEqual([]);
    expect(events.filter((e) => e.type === 'prick')).toEqual([]);
    expect(unfurledIn(events).map((e) => e.defId)).toEqual(['zap', 'thorn_hedge']);
    expect(logs(r.s).filter((l) => l.endsWith('(Nettle).'))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The Stake prompt for each side, assumed and quiet (R-N3 step 6 now buds riteCast abilities)
// ---------------------------------------------------------------------------

describe('the Stake prompt for each side, assumed and quiet', () => {
  /** `by` casts Heron Asks (Stake 2) at the other side's Moss Bear while it buds; `by` has a Rite Charm. */
  function staked(by: PlayerId, opts?: ApplyOptions, payerShrines = lots()): DuelState {
    const x: PlayerId = by === 'player' ? 'enemy' : 'player';
    let s = duel({
      active: x,
      [x]: { hand: ['moss_bear'], shrines: payerShrines },
      [by]: { hand: ['heron'], talismans: ['rite_charm'] },
    } as BuildSpec);
    s = cast(s, x, 'moss_bear', undefined, opts);
    const bear = s.bud.find((b) => b.source.kind === 'card' && b.source.card.defId === 'moss_bear')!;
    if (s.priority === by) s = cast(s, by, 'heron', { kind: 'bud', id: bear.id }, opts);
    return s;
  }

  for (const x of ['player', 'enemy'] as const) {
    const by: PlayerId = x === 'player' ? 'enemy' : 'player';
    it(`a Stake put to the ${x === 'player' ? 'human' : 'enemy'}: the choice opens; once answered, ${by}'s riteCast ability buds`, () => {
      let s = staked(by);
      while (s.choices.length === 0) s = pass(s);
      expect(s.choices).toEqual([expect.objectContaining({ kind: 'stake', player: x, amount: 2, by })]);
      s = applyAction(s, { type: 'stake', player: x, pay: false });
      expect(ofType(s, 'stakeDeclined')).toHaveLength(1);
      const r = passAllE(s);
      expect(unfurledIn(r.events).map((e) => e.defId).concat(ofType(s, 'unfurled').map((e) => e.defId))).toContain('rite_charm');
      expect(r.s.players[x].life).toBe(19);
      expect(r.s.players[x].spirits).toEqual([]);
    });
  }

  it('assumed: no choice; paid iff affordable, then the riteCast ability unfurls', () => {
    const both: ApplyOptions = { assumePass: 'both' };
    const paid = passAll(staked('player'), both);
    expect(ofType(paid, 'choice')).toEqual([]);
    expect(paid.players.enemy.spirits.map((x) => x.defId)).toEqual(['moss_bear']);
    expect(paid.players.enemy.life).toBe(19);
    // The enemy has just enough energy for the bear: the Stake can't be paid.
    const broke = passAll(staked('player', undefined, ['shrine_bloom', 'shrine_ember', 'shrine_tide']), both);
    expect(broke.players.enemy.spirits).toEqual([]);
    expect(broke.players.enemy.life).toBe(19);
  });

  it('quiet: the Glimpse answers a Stake with its assumed answer (pay iff affordable) and touches nothing', () => {
    // The player attacks with a Cinder Pup into a Moss Bear; at Brink the player pumps the Pup and the
    // enemy asks Heron Asks of the pump. The Glimpse pays when the player can (the Pup survives).
    const make = (shrines: string[]) => {
      let s = duel({
        player: { spirits: ['cinder_pup'], hand: ['pump', 'zap'], shrines, talismans: ['ember_charm'] },
        enemy: { spirits: ['moss_bear'], hand: ['heron'] },
      });
      const pup = sp(s, 'player', 'cinder_pup');
      s = attack(s, [pup], { [sp(s, 'enemy', 'moss_bear')]: pup });
      s = cast(s, 'player', 'pump', spiritRef(pup));
      return cast(s, 'enemy', 'heron', { kind: 'bud', id: top(s).id });
    };
    const rich = make(lots());
    expect([rich.phase, rich.priority]).toEqual(['brink', 'player']);
    const frozen = JSON.stringify(rich);
    const g = glimpseCombat(rich);
    expect(JSON.stringify(rich)).toBe(frozen);
    expect(g.falls).toEqual([sp(rich, 'enemy', 'moss_bear')]);
    // One shrine (spent on Pump) and an Ember Charm: the Stake can't be paid, the pump is nipped, the Pup falls.
    const poor = make(['shrine_bloom']);
    expect([poor.phase, poor.priority]).toEqual(['brink', 'player']);
    expect(glimpseCombat(poor).falls).toEqual([sp(poor, 'player', 'cinder_pup')]);
  });
});

// ---------------------------------------------------------------------------
// R-P3 step 3 and R-G12: an offering's fall ability buds above the cast, ignoring the Bud cap
// ---------------------------------------------------------------------------

describe('R-P3 and R-G12: abilities caused while paying bud above the item; abilities ignore the Bud cap', () => {
  it('an offered spirit’s fall ability buds above the rite, even as the 12th card', () => {
    const base = duel({ player: { hand: ['gust_offering'], spirits: ['dusk_leech'] }, enemy: { hand: [...Array.from({ length: 11 }, () => 'free_draw'), 'zap'] } });
    // Eleven enemy cards already wait on the Bud; the player holds the say. The enemy keeps Zap (so it is asked).
    const eh = base.players.enemy.hand;
    const cards: BudItem[] = eh.slice(0, 11).map((c, i) => ({ id: `q${i}`, batch: `q${i}`, controller: 'enemy', source: { kind: 'card', card: c } }));
    let s: DuelState = { ...base, players: { ...base.players, enemy: { ...base.players.enemy, hand: eh.slice(11) } }, bud: cards, priority: 'player', passedBy: 'enemy', lastAdd: 'enemy' };
    s = cast(s, 'player', 'gust_offering', { kind: 'player', player: 'enemy' });
    // The rite buds as the 12th card; the offered Leech falls and its ability buds above it (a 13th item).
    const added = ofType(s, 'budAdded').map((e) => (e.item.source.kind === 'card' ? e.item.source.card.defId : e.item.source.defId));
    expect(added).toEqual(['gust_offering', 'dusk_leech']);
    const types = s.events.map((e) => e.type);
    expect(types.indexOf('offered')).toBeLessThan(types.lastIndexOf('budAdded'));
    // The full Bud leaves the enemy no option (it can add no card): both unfurl inside the action, the ability first.
    expect(ofType(s, 'unfurled').map((e) => e.defId)).toEqual(['dusk_leech', 'gust_offering']);
    expect(s.bud).toHaveLength(11);
    expect(s.players.enemy.life).toBe(20 - 1 - 3);
  });
});

// ---------------------------------------------------------------------------
// R-G13: relic effects stay off the Bud
// ---------------------------------------------------------------------------

describe('R-G13: relic effects never bud', () => {
  it('the dawn-heal relic alone opens no Dawn say; beside a dawn ability it heals after the say', () => {
    let s = duel({ active: 'enemy', player: { relics: ['dawn_heal'], life: 10, hand: ['zap'] } });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    while (s.active !== 'player') s = pass(s);
    expect([s.resume, s.bud, s.players.player.life]).toEqual([null, [], 11]);
    let t = duel({ active: 'enemy', player: { relics: ['dawn_heal'], life: 10, spirits: ['dawn_lily'], hand: ['zap'] } });
    t = applyAction(t, { type: 'endTurn', player: 'enemy' });
    while (t.resume === null) t = pass(t);
    expect(t.players.player.life).toBe(10);
    t = pass(t);
    expect(t.players.player.life).toBe(12);
    const order = t.events.filter((e) => e.type === 'unfurled' || e.type === 'heal' || e.type === 'draw').map((e) => e.type);
    expect(order[0]).toBe('unfurled');
    expect(order.indexOf('draw')).toBeGreaterThan(order.lastIndexOf('unfurled'));
  });
});
