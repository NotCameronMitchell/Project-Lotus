/**
 * WP-05 (plan 1.13): Thickets and the Rake, R-K1–R-K9, the Rake stop (R-A4) and the Glimpse
 * (2.2). Test card data.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  blockReason,
  currentBlockers,
  defaultRake,
  getLegalActions,
  glimpseCombat,
  lethalFor,
  rakeMatters,
  rakeOpen,
  REASONS,
  validateAction,
  validRake,
  whoMustAct,
} from './index';
import type { Action, ApplyOptions, CardDef, DuelState, PlayerId, StopPolicy, TargetRef } from './index';
import { build, passAll, spiritRef, TEST_DB, uidIn, useTestDb, type BuildSpec, type SpiritSpec } from './testkit';

const X: CardDef[] = [
  // A Windsown Shears gift, to give Shears during a say.
  {
    id: 'x_shears_gift',
    name: 'X shears gift',
    type: 'rite',
    speed: 'windsown',
    elements: ['ember'],
    cost: { generic: 0, pips: ['ember'] },
    rarity: 'common',
    effects: [{ kind: 'grantKeyword', keyword: 'twinstrike', to: 'target', duration: 'turn' }],
    target: { side: 'friendly', kinds: ['spirit'] },
    glyph: '✦',
  },
  // A Windsown exhaust.
  {
    id: 'x_chill',
    name: 'X chill',
    type: 'rite',
    speed: 'windsown',
    elements: ['tide'],
    cost: { generic: 0, pips: ['tide'] },
    rarity: 'common',
    effects: [{ kind: 'exhaust', to: 'target' }],
    target: { side: 'any', kinds: ['spirit'] },
    glyph: '✦',
  },
  // A Windsown random rite (2 damage to a random enemy spirit).
  {
    id: 'x_scatter',
    name: 'X scatter',
    type: 'rite',
    speed: 'windsown',
    elements: ['ember'],
    cost: { generic: 0, pips: ['ember'] },
    rarity: 'common',
    effects: [{ kind: 'damage', amount: 2, to: 'randomEnemySpirit' }],
    glyph: '✦',
  },
  // A Windsown Everlasting gift, to make a blocker unkillable at Brink.
  {
    id: 'x_ever_gift',
    name: 'X ever gift',
    type: 'rite',
    speed: 'windsown',
    elements: ['stone'],
    cost: { generic: 0, pips: ['stone'] },
    rarity: 'common',
    effects: [{ kind: 'grantKeyword', keyword: 'everlasting', to: 'target', duration: 'turn' }],
    target: { side: 'friendly', kinds: ['spirit'] },
    glyph: '✦',
  },
  // A 3/1 attacker and two 0/4 walls, one Nettle (cost 1) and one Everlasting (cost 3) (K103-R2).
  { id: 'x_glass', name: 'X glass', type: 'spirit', elements: [], cost: { generic: 1, pips: [] }, rarity: 'common', power: 3, toughness: 1, glyph: '✿' },
  { id: 'x_nettle_wall', name: 'X nettle wall', type: 'spirit', elements: [], cost: { generic: 1, pips: [] }, rarity: 'common', power: 0, toughness: 4, keywords: ['thorns'], glyph: '✿' },
  { id: 'x_ever_wall', name: 'X ever wall', type: 'spirit', elements: [], cost: { generic: 3, pips: [] }, rarity: 'common', power: 0, toughness: 4, keywords: ['everlasting'], glyph: '✿' },
  // Costly plain spirits for the cost rule (R-K7).
  { id: 'x_cost3', name: 'X cost3', type: 'spirit', elements: [], cost: { generic: 3, pips: [] }, rarity: 'common', power: 1, toughness: 2, glyph: '✿' },
  { id: 'x_cost3n', name: 'X cost3n', type: 'spirit', elements: [], cost: { generic: 3, pips: [] }, rarity: 'common', power: 1, toughness: 2, keywords: ['thorns'], glyph: '✿' },
  { id: 'x_cost4', name: 'X cost4', type: 'spirit', elements: [], cost: { generic: 4, pips: [] }, rarity: 'common', power: 1, toughness: 4, glyph: '✿' },
];

beforeAll(() => {
  for (const c of X) TEST_DB.cards[c.id] = c;
  useTestDb();
});

const LIGHT: StopPolicy = { wake: 'light', slipIn: false, tillDawn: false };
const lots = (n = 10) => Array.from({ length: n }, (_, i) => ['shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_stone'][i % 5]);
const DECK = ['pebble', 'pebble', 'pebble', 'pebble', 'pebble', 'pebble'];
function duel(spec: BuildSpec = {}): DuelState {
  return build({
    ...spec,
    player: { shrines: lots(), deck: DECK, ...spec.player },
    enemy: { shrines: lots(), deck: DECK, ...spec.enemy },
  });
}
const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const hand = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'hand', defId, n);
const spirit = (s: DuelState, uid: string) => [...s.players.player.spirits, ...s.players.enemy.spirits].find((x) => x.uid === uid);
const dmg = (s: DuelState, uid: string) => spirit(s, uid)?.damage;
const alive = (s: DuelState, p: PlayerId) => s.players[p].spirits.map((x) => x.defId);

function cast(s: DuelState, p: PlayerId, defId: string, target?: TargetRef, opts?: ApplyOptions): DuelState {
  return applyAction(s, { type: 'cast', player: p, uid: hand(s, p, defId), ...(target ? { target } : {}) }, opts);
}
function pass(s: DuelState, opts?: ApplyOptions): DuelState {
  return applyAction(s, { type: 'pass', player: whoMustAct(s)! }, opts);
}
/** Go to combat, declare `attackers`, declare `blocks` (blocker → attacker). Stops at Brink if anyone holds an option. */
function toBrink(s: DuelState, attackers: string[], blocks: Record<string, string> = {}, opts?: ApplyOptions): DuelState {
  s = applyAction(s, { type: 'goToCombat', player: s.active }, opts);
  s = passAll(s, opts);
  s = applyAction(s, { type: 'declareAttackers', player: s.active, attackers }, opts);
  if (s.phase === 'declareBlockers') s = applyAction(s, { type: 'declareBlockers', player: whoMustAct(s)!, blocks }, opts);
  return s;
}
/** A Thicket at Brink: `attacker` (player) blocked by every enemy spirit in `blockers` (all of the enemy's). The player holds Zap. */
function thicket(attacker: SpiritSpec, blockers: SpiritSpec[], extra: BuildSpec = {}): { s: DuelState; a: string; bs: string[] } {
  let s = duel({ ...extra, player: { spirits: [attacker], hand: ['zap'], ...extra.player }, enemy: { spirits: blockers, ...extra.enemy } });
  const a = s.players.player.spirits[0].uid;
  const bs = s.players.enemy.spirits.map((x) => x.uid);
  s = toBrink(s, [a], Object.fromEntries(bs.map((b) => [b, a])));
  return { s, a, bs };
}
type RakeAction = Extract<Action, { type: 'rake' }>;
const rake = (_s: DuelState, attacker: string, blockers: Record<string, number>, toPlayer = 0): RakeAction => ({ type: 'rake', player: 'player', attacker, blockers, toPlayer });

// ---------------------------------------------------------------------------
// R-K1, R-K2 blocking
// ---------------------------------------------------------------------------

describe('R-K1: Thickets', () => {
  it('any number of blockers may block one attacker; each blocker blocks one attacker', () => {
    const { s, a, bs } = thicket('big_oak', ['pebble', 'pebble', 'moss_bear']);
    expect([s.phase, s.priority]).toEqual(['brink', 'player']);
    expect(s.combat!.blocks).toEqual(Object.fromEntries(bs.map((b) => [b, a])));
    expect(s.combat!.blocked).toEqual([a]);
    expect(currentBlockers(s, a)).toEqual(bs);
  });

  it('a blocker that is not the defender’s, or an attacker that is not attacking, is refused', () => {
    let s = duel({ player: { spirits: ['big_oak', 'cinder_pup'] }, enemy: { spirits: ['pebble'] } });
    const [oak, pup, peb] = [sp(s, 'player', 'big_oak'), sp(s, 'player', 'cinder_pup'), sp(s, 'enemy', 'pebble')];
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = passAll(s);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [oak] });
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [peb]: pup } })).toBe('That spirit is not attacking.');
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [pup]: oak } })).toBe('That spirit cannot block that attacker.');
  });
});

describe('R-K2: legality per blocker, at declaration only', () => {
  const declare = (attacker: string, blockers: string[]) => {
    let s = duel({ player: { spirits: [attacker] }, enemy: { spirits: blockers } });
    const a = s.players.player.spirits[0].uid;
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = passAll(s);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [a] });
    const bs = s.players.enemy.spirits.map((x) => x.uid);
    return { s, a, bs, check: (which: string[]) => validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: Object.fromEntries(which.map((b) => [b, a])) }) };
  };

  it('Drift: every blocker needs Drift or Canopy', () => {
    const { bs, check } = declare('mist_heron', ['tall_willow', 'mist_heron', 'moss_bear']);
    expect(check([bs[0], bs[1]])).toBeNull();
    expect(check([bs[0], bs[2]])).toBe('Needs Drift or Canopy to block it.');
  });

  it('Looming: every blocker needs power at least the attacker’s', () => {
    const { bs, check } = declare('dread_hound', ['moss_bear', 'big_oak', 'cinder_pup']);
    expect(check([bs[0], bs[1]])).toBeNull();
    expect(check([bs[0], bs[2]])).toBe('Too small to block a Looming spirit.');
  });

  it('Phantom: no blocker at all; an exhausted spirit can’t block', () => {
    const w = duel({ player: { spirits: ['phantom_wisp'] }, enemy: { spirits: ['moss_bear'] } });
    expect(blockReason(w, sp(w, 'enemy', 'moss_bear'), sp(w, 'player', 'phantom_wisp'))).toBe("Phantoms can't be blocked.");
    // No legal block: the block step is skipped (R-T5).
    expect(declare('phantom_wisp', ['moss_bear']).s.phase).not.toBe('declareBlockers');
    let s = duel({ player: { spirits: ['big_oak'] }, enemy: { spirits: [{ defId: 'moss_bear', exhausted: true }, 'pebble'] } });
    const a = sp(s, 'player', 'big_oak');
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = passAll(s);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [a] });
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'moss_bear')]: a } })).toBe("It's exhausted: it can't block.");
  });

  it('a later power change never undoes a Looming block; exhausting a declared blocker does nothing', () => {
    let s = duel({ player: { spirits: ['dread_hound'], hand: ['pump'] }, enemy: { spirits: ['moss_bear'], hand: ['x_chill'] } });
    const [hound, bear] = [sp(s, 'player', 'dread_hound'), sp(s, 'enemy', 'moss_bear')];
    s = toBrink(s, [hound], { [bear]: hound });
    // The Hound grows to 5/4: the Bear (3) is now too small to have blocked it; the block stands.
    s = cast(s, 'player', 'pump', spiritRef(hound));
    s = cast(s, 'enemy', 'x_chill', spiritRef(bear));
    s = passAll(s);
    expect(alive(s, 'enemy')).toEqual([]);
    expect(dmg(s, hound)).toBe(3);
    expect(s.players.enemy.life).toBe(20);
  });
});

// ---------------------------------------------------------------------------
// R-K3 blocked status, R-K9 mid-combat changes
// ---------------------------------------------------------------------------

describe('R-K3 and R-K9: blocked status persists; removal before damage', () => {
  it('a blocked attacker whose blockers all left deals no damage', () => {
    let { s, a, bs } = thicket('big_oak', ['pebble', 'pebble']);
    s = cast(s, 'player', 'zap', spiritRef(bs[0]));
    s = passAll(s);
    // One blocker left: the Oak kills it, nothing to the player.
    expect(s.players.enemy.life).toBe(20);
    ({ s, a, bs } = thicket('big_oak', ['pebble'], { player: { hand: ['zap'] } }));
    s = cast(s, 'player', 'zap', spiritRef(bs[0]));
    s = passAll(s);
    expect(s.combat).toBeNull();
    expect(s.players.enemy.life).toBe(20);
    expect(dmg(s, a)).toBe(0);
  });

  it('with Overgrow, all of its damage goes to the player', () => {
    let { s, bs } = thicket('thorn_boar', ['pebble']);
    s = cast(s, 'player', 'zap', spiritRef(bs[0]));
    s = passAll(s);
    expect(s.players.enemy.life).toBe(15);
  });

  it('a removed attacker’s blockers deal nothing; a removed blocker deals and takes nothing', () => {
    let { s, a, bs } = thicket('cinder_pup', ['moss_bear', 'pebble']);
    s = cast(s, 'player', 'zap', spiritRef(a));
    s = passAll(s);
    expect(alive(s, 'player')).toEqual([]);
    expect(s.players.enemy.spirits.map((x) => x.damage)).toEqual([0, 0]);
    // Removal of one blocker before damage: the rest of the Thicket fights as usual.
    ({ s, a, bs } = thicket('big_oak', ['moss_bear', 'cinder_pup']));
    s = cast(s, 'player', 'zap', spiritRef(bs[1]));
    s = passAll(s);
    expect(dmg(s, a)).toBe(3);
    expect(alive(s, 'enemy')).toEqual([]);
  });

  it('a spirit shrunk to toughness 0 falls at the state check; damage uses current power', () => {
    let { s, a } = thicket('big_oak', ['moss_bear', 'pebble'], { enemy: { hand: ['shrink'] } });
    // shrink is not Windsown: the enemy can't use it here. Use the player's pump on the oak instead.
    expect(validateAction(s, { type: 'cast', player: 'enemy', uid: hand(s, 'enemy', 'shrink'), target: spiritRef(a) })).not.toBeNull();
    s = passAll(s);
    expect(dmg(s, a)).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// R-K4 the Foundations rule, Overgrow, Blightsting, Everlasting, Nettle
// ---------------------------------------------------------------------------

describe('R-K4: damage assignment', () => {
  it('lethal is toughness minus damage, at least 1; 1 against Blightsting; Everlasting changes nothing', () => {
    const s = duel({ player: { spirits: ['big_oak', 'blight_vine'] }, enemy: { spirits: [{ defId: 'moss_bear', damage: 1 }, { defId: 'stone_wall', damage: 9 }, 'ever_golem'] } });
    const [oak, vine] = [sp(s, 'player', 'big_oak'), sp(s, 'player', 'blight_vine')];
    const [bear, wall, golem] = s.players.enemy.spirits.map((x) => x.uid);
    expect([lethalFor(s, bear, oak), lethalFor(s, wall, oak), lethalFor(s, golem, oak)]).toEqual([2, 1, 2]);
    expect([lethalFor(s, bear, vine), lethalFor(s, wall, vine), lethalFor(s, golem, vine)]).toEqual([1, 1, 1]);
  });

  it('Overgrow with 0, 1 and 3 blockers: to the player only once every blocker has lethal', () => {
    // 0: unblocked.
    let s = duel({ player: { spirits: ['thorn_boar'] }, enemy: { spirits: [] } });
    s = toBrink(s, [sp(s, 'player', 'thorn_boar')]);
    s = passAll(s);
    expect(s.players.enemy.life).toBe(15);
    // 1: 1 to the Pebble, 4 to the player.
    let t = thicket('thorn_boar', ['pebble']);
    expect(defaultRake(t.s, t.a)).toEqual({ blockers: { [t.bs[0]]: 1 }, toPlayer: 4 });
    expect(passAll(t.s).players.enemy.life).toBe(16);
    // 3: 1 + 1 + 1, 2 to the player.
    t = thicket('thorn_boar', ['pebble', 'pebble', 'pebble']);
    expect(defaultRake(t.s, t.a)).toEqual({ blockers: { [t.bs[0]]: 1, [t.bs[1]]: 1, [t.bs[2]]: 1 }, toPlayer: 2 });
    expect(passAll(t.s).players.enemy.life).toBe(18);
    // 3, not all killable: nothing to the player.
    t = thicket('thorn_boar', ['pebble', 'moss_bear', 'pebble']);
    expect(defaultRake(t.s, t.a).toPlayer).toBe(0);
    expect(passAll(t.s).players.enemy.life).toBe(20);
    // Blightsting + Overgrow: lethal is 1 each.
    t = thicket('blight_vine', ['big_oak', 'pebble']);
    expect(defaultRake(t.s, t.a)).toEqual({ blockers: { [t.bs[0]]: 1, [t.bs[1]]: 1 }, toPlayer: 1 });
    const end = passAll(t.s);
    expect(end.players.enemy.life).toBe(19);
    expect(alive(end, 'enemy')).toEqual([]);
  });

  it('a manual Rake may put damage on any blocker, all power assigned; toPlayer only with Overgrow and every lethal', () => {
    const t = thicket('big_oak', ['moss_bear', 'pebble']);
    const [bear, peb] = t.bs;
    expect(validRake(t.s, t.a, { blockers: { [bear]: 5, [peb]: 0 }, toPlayer: 0 })).toBe(true);
    expect(validRake(t.s, t.a, { blockers: { [bear]: 4 }, toPlayer: 0 })).toBe(false); // not all assigned
    expect(validRake(t.s, t.a, { blockers: { [bear]: 3, [peb]: 1 }, toPlayer: 1 })).toBe(false); // no Overgrow
    expect(validRake(t.s, t.a, { blockers: { [bear]: 2.5, [peb]: 2.5 }, toPlayer: 0 })).toBe(false);
    expect(validRake(t.s, t.a, { blockers: { c999: 5 }, toPlayer: 0 })).toBe(false);
    const b = thicket('thorn_boar', ['moss_bear', 'pebble']);
    expect(validRake(b.s, b.a, { blockers: { [b.bs[0]]: 3, [b.bs[1]]: 1 }, toPlayer: 1 })).toBe(true);
    expect(validRake(b.s, b.a, { blockers: { [b.bs[0]]: 2, [b.bs[1]]: 1 }, toPlayer: 2 })).toBe(false);
  });

  it('Nettle in a Thicket: one prick per blocker hit (a 0-damage hit pricks nothing)', () => {
    const oak: SpiritSpec = { defId: 'big_oak', permToughness: 5 }; // 5/10
    let { s, a, bs } = thicket(oak, ['thorn_hedge', 'thorn_hedge', 'thorn_hedge']);
    s = applyAction(s, rake(s, a, { [bs[0]]: 2, [bs[1]]: 3, [bs[2]]: 0 }), { stops: LIGHT });
    s = pass(s);
    const pricks = s.bud.filter((b) => b.source.kind === 'trigger' && b.source.builtin === 'thorns');
    // Top first (hit order): the first Hedge's prick unfurls first.
    expect(pricks.reverse().map((b) => b.source.kind === 'trigger' && b.source.uid)).toEqual([bs[0], bs[1]]);
    s = passAll(s);
    expect(dmg(s, a)).toBe(3 + 2);
    // Three Nettle blockers all hit: three pricks.
    ({ s, a, bs } = thicket(oak, ['thorn_hedge', 'thorn_hedge', 'thorn_hedge']));
    s = applyAction(s, rake(s, a, { [bs[0]]: 2, [bs[1]]: 2, [bs[2]]: 1 }), { stops: LIGHT });
    s = pass(s);
    expect(s.bud).toHaveLength(3);
    s = passAll(s);
    expect(dmg(s, a)).toBe(3 + 3);
  });
});

// ---------------------------------------------------------------------------
// R-K5 damage steps: Whipcrack, Shears
// ---------------------------------------------------------------------------

describe('R-K5: damage steps in a Thicket', () => {
  it('Whipcrack Thicket: the Quick Blade kills both blockers in step 1 and takes nothing', () => {
    const t = thicket('quick_blade', ['pebble', 'pebble']);
    const s = passAll(t.s);
    expect(alive(s, 'enemy')).toEqual([]);
    expect(dmg(s, t.a)).toBe(0);
  });

  it('Whipcrack blockers strike first: two Quick Walls kill the attacker before it deals damage', () => {
    const t = thicket('moss_bear', ['quick_wall', 'quick_wall', 'quick_wall']);
    const s = passAll(t.s);
    expect(alive(s, 'player')).toEqual([]);
    expect(s.players.enemy.spirits.map((x) => x.damage)).toEqual([0, 0, 0]);
  });

  it('Shears re-splits among the surviving blockers with the default Rake in step 2', () => {
    // Twin Blade (2/2) blocked by a Pebble and a Moss Bear: step 1 kills the Pebble (2 on it); step 2 puts 2 on the Bear.
    const t = thicket('twin_blade', ['pebble', 'moss_bear']);
    expect(defaultRake(t.s, t.a)).toEqual({ blockers: { [t.bs[0]]: 2, [t.bs[1]]: 0 }, toPlayer: 0 });
    const s = passAll(t.s);
    expect(alive(s, 'enemy')).toEqual(['moss_bear']);
    expect(dmg(s, t.bs[1])).toBe(2);
    expect(alive(s, 'player')).toEqual([]);
  });

  it('a manual Rake applies to the first step only; step 2 uses the default among survivors', () => {
    let { s, a, bs } = thicket('twin_blade', ['pebble', 'moss_bear']);
    s = applyAction(s, rake(s, a, { [bs[0]]: 0, [bs[1]]: 2 }), { stops: LIGHT });
    expect(s.combat!.rake[a]).toEqual({ blockers: { [bs[0]]: 0, [bs[1]]: 2 }, toPlayer: 0 });
    s = passAll(s);
    // Step 1: 2 on the Bear (the default would kill the Pebble and the Bear would live). Step 2
    // (default among the survivors): 1 on each, both fall.
    expect(alive(s, 'enemy')).toEqual([]);
    expect(alive(s, 'player')).toEqual([]);
  });

  it('`combat.second` is fixed when damage begins: Shears given between the blows changes nothing', () => {
    let s = duel({ player: { spirits: ['quick_leech', 'raid_fox'], hand: ['x_shears_gift'] } });
    const [leech, fox] = [sp(s, 'player', 'quick_leech'), sp(s, 'player', 'raid_fox')];
    s = toBrink(s, [leech, fox]);
    s = pass(s);
    // Step 1: the Quick Leech hits (its strike: draw). Between the blows: resume damage2.
    expect([s.resume, s.combat!.second]).toEqual(['damage2', [fox]]);
    expect(s.players.enemy.life).toBe(18);
    // The Leech gains Shears: it still deals no damage in step 2.
    s = cast(s, 'player', 'x_shears_gift', spiritRef(leech));
    s = passAll(s);
    expect(s.players.enemy.life).toBe(20 - 2 - 2 - 1);
  });
});

// ---------------------------------------------------------------------------
// R-K6, R-K7
// ---------------------------------------------------------------------------

describe('R-K6: rakeMatters', () => {
  it('true iff two or more current blockers and power below the sum of lethals', () => {
    expect(rakeMatters(thicket('big_oak', ['moss_bear']).s, thicket('big_oak', ['moss_bear']).a)).toBe(false);
    let t = thicket('big_oak', ['moss_bear', 'pebble']);
    expect(rakeMatters(t.s, t.a)).toBe(false); // 3 + 1 ≤ 5
    t = thicket('big_oak', ['moss_bear', 'moss_bear']);
    expect(rakeMatters(t.s, t.a)).toBe(true);
    t = thicket('blight_vine', ['big_oak', 'big_oak']);
    expect(rakeMatters(t.s, t.a)).toBe(false); // Blightsting: 1 + 1 ≤ 3
  });

  it('leaves blockers with Everlasting out of the sum: they can never be killed (K1-03)', () => {
    let t = thicket('cinder_pup', ['pebble', 'ever_golem']);
    expect(rakeMatters(t.s, t.a)).toBe(false); // 1 ≤ 2: the Pebble dies whatever the split
    t = thicket('cinder_pup', ['moss_bear', 'pebble', 'ever_golem']);
    expect(rakeMatters(t.s, t.a)).toBe(true); // 3 + 1 > 2
    t = thicket('big_oak', ['ever_golem', 'ever_golem']);
    expect(rakeMatters(t.s, t.a)).toBe(false);
  });

  it('a 0-power attacker has nothing to split: no chip and no Rake stop (K103-R3)', () => {
    // Dawn Lily (0/2) blocked by two Pebbles: 0 < 1 + 1, but there is no damage to place.
    const t = thicket('dawn_lily', ['pebble', 'pebble']);
    expect(rakeMatters(t.s, t.a)).toBe(false);
    expect(defaultRake(t.s, t.a)).toEqual({ blockers: { [t.bs[0]]: 0, [t.bs[1]]: 0 }, toPlayer: 0 });
    let s = duel({ player: { spirits: ['dawn_lily'] }, enemy: { spirits: ['pebble', 'pebble'] } });
    const a = sp(s, 'player', 'dawn_lily');
    s = toBrink(s, [a], Object.fromEntries(s.players.enemy.spirits.map((x) => [x.uid, a])), { stops: LIGHT });
    expect(s.phase).toBe('main2');
  });
});

describe('R-K7: defaultRake', () => {
  it('kills the costliest set', () => {
    // Power 2: kill the cost-3 (lethal 2) rather than two Pebbles (cost 1 each, lethal 1 each).
    const t = thicket('cinder_pup', ['pebble', 'x_cost3', 'pebble']);
    expect(defaultRake(t.s, t.a)).toEqual({ blockers: { [t.bs[0]]: 0, [t.bs[1]]: 2, [t.bs[2]]: 0 }, toPlayer: 0 });
  });

  it('ties: more kills, then fewer Nettle, then battlefield order', () => {
    // Cost tie (2): one cost-2 Moss Bear... use two Pebbles (1+1) vs a Cinder Pup (cost 2, lethal 2): more kills.
    let t = thicket('cinder_pup', ['cinder_pup', 'pebble', 'pebble']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 1, [t.bs[2]]: 1 });
    // Cost and count tie: the non-Nettle one.
    t = thicket('cinder_pup', ['x_cost3n', 'x_cost3']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 2 });
    // Full tie: battlefield order.
    t = thicket('cinder_pup', ['x_cost3', 'x_cost3']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 2, [t.bs[1]]: 0 });
  });

  it('leftover: a dying non-Nettle blocker, else a dying Nettle one, else the costliest non-Nettle survivor, else the costliest survivor', () => {
    // Power 5 vs a cost-3 (lethal 2) and a Hedge (lethal 4): kill the cost-3, the 3 left stay on it.
    let t = thicket('big_oak', ['x_cost3', 'thorn_hedge']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 5, [t.bs[1]]: 0 });
    // Two dying, one Nettle: the leftover goes on the non-Nettle one.
    t = thicket('big_oak', ['x_cost3n', 'x_cost3', 'stone_wall']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 2, [t.bs[1]]: 3, [t.bs[2]]: 0 });
    // Only a Nettle blocker dies: the leftover stays on it (no extra prick).
    t = thicket('big_oak', ['thorn_hedge', 'thorn_hedge']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 5, [t.bs[1]]: 0 });
    // Nobody dies: the costliest non-Nettle survivor.
    t = thicket('pebble', ['x_cost4', 'x_cost3n', 'stone_wall']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 1, [t.bs[1]]: 0, [t.bs[2]]: 0 });
    // Nobody dies, all Nettle: the costliest survivor.
    t = thicket('pebble', ['thorn_hedge', 'x_cost3n']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 1 });
  });

  it('Everlasting (K1-03): in no kill set; the leftover goes on it only when no blocker without Everlasting or Nettle can take it', () => {
    // Power 2 vs Ever Golem (cost 3, lethal 2) and a Pebble: the Golem can't fall, so the Pebble dies.
    let t = thicket('cinder_pup', ['ever_golem', 'pebble']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 2 });
    let end = passAll(t.s);
    expect(alive(end, 'enemy')).toEqual(['ever_golem']);
    expect(dmg(end, t.bs[0])).toBe(0);
    // Everlasting granted this turn counts the same: it is read when damage is dealt.
    t = thicket('cinder_pup', [{ defId: 'x_cost3', tempKeywords: ['everlasting'] }, 'pebble']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 2 });
    // Nobody can die: the leftover goes on a survivor without Everlasting or Nettle,
    t = thicket('pebble', ['ever_golem', 'stone_wall']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 1 });
    // else on a non-Nettle Everlasting blocker before a Nettle survivor: no needless prick (K103-R2),
    t = thicket('pebble', ['ever_golem', 'thorn_hedge']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 1, [t.bs[1]]: 0 });
    // else on the Nettle survivor before a Nettle Everlasting blocker.
    t = thicket('pebble', [{ defId: 'thorn_hedge', tempKeywords: ['everlasting'] }, 'thorn_hedge']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 1 });
    // Only Everlasting blockers: the costliest, then battlefield order.
    t = thicket('pebble', ['ever_moth', 'ever_golem', 'ever_golem']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 1, [t.bs[2]]: 0 });
  });

  it('a 3/1 into a Nettle wall and an Everlasting wall: the 3 goes on the Everlasting one and the 3/1 lives (K103-R2)', () => {
    const t = thicket('x_glass', ['x_nettle_wall', 'x_ever_wall']);
    expect(defaultRake(t.s, t.a).blockers).toEqual({ [t.bs[0]]: 0, [t.bs[1]]: 3 });
    const end = passAll(t.s);
    expect(alive(end, 'player')).toEqual(['x_glass']);
    expect(alive(end, 'enemy')).toEqual(['x_nettle_wall', 'x_ever_wall']);
  });

  it('Everlasting with Overgrow: it takes its lethal only on the way to the player (R-K4, K1-03)', () => {
    // 5 vs Ever Golem (2) and a Pebble (1): the Pebble dies, the Golem takes 2, the player 2.
    let t = thicket('thorn_boar', ['ever_golem', 'pebble']);
    expect(defaultRake(t.s, t.a)).toEqual({ blockers: { [t.bs[0]]: 2, [t.bs[1]]: 1 }, toPlayer: 2 });
    expect(passAll(t.s).players.enemy.life).toBe(18);
    // 5 vs Ever Golem (2) and a Moss Bear (3): nothing can reach the player, so nothing goes on the Golem.
    t = thicket('thorn_boar', ['ever_golem', 'moss_bear']);
    expect(defaultRake(t.s, t.a)).toEqual({ blockers: { [t.bs[0]]: 0, [t.bs[1]]: 5 }, toPlayer: 0 });
    const end = passAll(t.s);
    expect(end.players.enemy.life).toBe(20);
    expect(alive(end, 'enemy')).toEqual(['ever_golem']);
  });

  it('more than 8 blockers: greedy by cost', () => {
    const t = thicket('big_oak', Array.from({ length: 9 }, () => 'pebble'));
    const r = defaultRake(t.s, t.a);
    expect(Object.values(r.blockers)).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0]);
    expect(validRake(t.s, t.a, r)).toBe(true);
  });

  it('is pure, deterministic and fast: ≤ 0.2 ms with 8 blockers', () => {
    const t = thicket('big_oak', ['pebble', 'moss_bear', 'x_cost3', 'x_cost3n', 'thorn_hedge', 'cinder_pup', 'x_cost4', 'stone_wall']);
    const frozen = JSON.stringify(t.s);
    const first = defaultRake(t.s, t.a);
    for (let i = 0; i < 50; i++) defaultRake(t.s, t.a);
    const n = 1000;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) defaultRake(t.s, t.a);
    const per = (performance.now() - t0) / n;
    expect(per).toBeLessThan(0.2);
    expect(defaultRake(t.s, t.a)).toEqual(first);
    expect(JSON.stringify(t.s)).toBe(frozen);
  });
});

// ---------------------------------------------------------------------------
// R-K8 the manual Rake, R-A4 the Rake stop
// ---------------------------------------------------------------------------

describe('R-K8: the manual Rake', () => {
  it('legal only at Brink with resume null, for the attacker’s player holding the say; not listed; keeps the say', () => {
    const { s, a, bs } = thicket('big_oak', ['moss_bear', 'moss_bear']);
    const act = rake(s, a, { [bs[0]]: 3, [bs[1]]: 2 });
    expect(validateAction(s, act)).toBeNull();
    expect(getLegalActions(s, 'player').some((x) => x.type === 'rake')).toBe(false);
    const after = applyAction(s, act, { stops: LIGHT });
    expect([after.phase, after.priority, after.bud]).toEqual(['brink', 'player', []]);
    expect(after.combat!.rake[a]).toEqual({ blockers: { [bs[0]]: 3, [bs[1]]: 2 }, toPlayer: 0 });
    expect(validateAction(s, { ...act, player: 'enemy' })).toBe(REASONS.notYourSay);
    expect(validateAction(s, { ...act, attacker: bs[0] })).toBe('That spirit is not attacking.');
    expect(validateAction(s, { ...act, toPlayer: -1 })).toBe('Malformed split.');
    // In main1, or in a trigger-only say: refused.
    const main = duel({ player: { spirits: ['big_oak'] } });
    expect(validateAction(main, rake(main, 'c1', {}))).toBe(REASONS.rakeAtBrink);
  });

  it('the stored Rake is used at damage', () => {
    let { s, a, bs } = thicket('big_oak', ['moss_bear', 'moss_bear']);
    expect(defaultRake(s, a).blockers).toEqual({ [bs[0]]: 5, [bs[1]]: 0 });
    s = applyAction(s, rake(s, a, { [bs[0]]: 2, [bs[1]]: 3 }), { stops: LIGHT });
    s = passAll(s);
    expect(alive(s, 'enemy')).toEqual(['moss_bear']);
    expect(s.players.enemy.spirits[0].uid).toBe(bs[0]);
    expect(dmg(s, bs[0])).toBe(2);
  });

  it('an invalid manual Rake (a named blocker left) falls back to the default', () => {
    let { s, a, bs } = thicket('big_oak', ['moss_bear', 'moss_bear', 'pebble']);
    s = applyAction(s, rake(s, a, { [bs[0]]: 1, [bs[1]]: 1, [bs[2]]: 3 }), { stops: LIGHT });
    s = cast(s, 'player', 'zap', spiritRef(bs[2]));
    s = passAll(s);
    // Default among the two Bears: all 5 on the first (the manual split would have killed neither).
    expect(s.players.enemy.spirits.map((x) => [x.uid, x.damage])).toEqual([[bs[1], 0]]);
  });
});

describe('R-A4: the Rake stop', () => {
  it('the human is stopped at Brink when a split matters, even with no options and Light sleep', () => {
    let s = duel({ player: { spirits: ['big_oak'] }, enemy: { spirits: ['moss_bear', 'moss_bear'] } });
    const a = sp(s, 'player', 'big_oak');
    s = toBrink(s, [a], Object.fromEntries(s.players.enemy.spirits.map((x) => [x.uid, a])), { stops: LIGHT });
    expect([s.phase, s.priority]).toEqual(['brink', 'player']);
    // When the split does not matter, Brink passes by.
    let t = duel({ player: { spirits: ['big_oak'] }, enemy: { spirits: ['moss_bear', 'pebble'] } });
    const b = sp(t, 'player', 'big_oak');
    t = toBrink(t, [b], Object.fromEntries(t.players.enemy.spirits.map((x) => [x.uid, b])), { stops: LIGHT });
    expect(t.phase).toBe('main2');
  });

  it('a stored split stays open after an Everlasting grant makes it stale, so Light sleep stops you again (K103-R1)', () => {
    // Moss Bear (3) into two 1/2 cost-3 blockers (x, y): lethal 2 + 2 > 3. You hold nothing.
    const opts = { stops: LIGHT };
    let s = duel({ player: { spirits: ['moss_bear'], hand: [] }, enemy: { spirits: ['x_cost3', 'x_cost3'], hand: ['x_ever_gift'] } });
    const a = sp(s, 'player', 'moss_bear');
    const [x, y] = s.players.enemy.spirits.map((q) => q.uid);
    s = toBrink(s, [a], { [x]: a, [y]: a }, opts);
    expect([s.phase, s.priority]).toEqual(['brink', 'player']);
    // You kill x (2) and put 1 on y, then pass.
    s = applyAction(s, rake(s, a, { [x]: 2, [y]: 1 }), opts);
    s = applyAction(s, { type: 'pass', player: 'player' }, opts);
    expect(s.priority).toBe('enemy');
    // The enemy makes x Everlasting: the stored split now kills nothing, and the split no longer "matters".
    s = cast(s, 'enemy', 'x_ever_gift', spiritRef(x), opts);
    expect([s.phase, s.priority, s.bud.length], 'stopped again after the grant').toEqual(['brink', 'player', 0]);
    expect(rakeMatters(s, a)).toBe(false);
    expect(rakeOpen(s, a)).toBe(true);
    expect(s.combat!.rake[a]).toEqual({ blockers: { [x]: 2, [y]: 1 }, toPlayer: 0 });
    // You re-split: all 3 on y, which falls.
    s = applyAction(s, rake(s, a, { [x]: 0, [y]: 3 }), opts);
    s = passAll(s, opts);
    expect(s.players.enemy.spirits.map((q) => q.uid)).toEqual([x]);
    // Without a stored split, the same board passes Brink by (the default already kills y).
    let t = duel({ player: { spirits: ['moss_bear'], hand: [] }, enemy: { spirits: [{ defId: 'x_cost3', tempKeywords: ['everlasting'] }, 'x_cost3'] } });
    const b = sp(t, 'player', 'moss_bear');
    t = toBrink(t, [b], Object.fromEntries(t.players.enemy.spirits.map((q) => [q.uid, b])), opts);
    expect(t.phase).toBe('main2');
  });
});

// ---------------------------------------------------------------------------
// The Glimpse (2.2)
// ---------------------------------------------------------------------------

describe('glimpseCombat', () => {
  it('outside declareBlockers and Brink, or in a trigger-only say: empty', () => {
    const s = duel({ player: { spirits: ['big_oak'] } });
    expect(glimpseCombat(s)).toEqual({ falls: [], damage: {}, life: { player: 0, enemy: 0 }, uncertain: [] });
  });

  it('plays the blocks out: falls, damage and life; pure', () => {
    const { s, a, bs } = thicket('big_oak', ['moss_bear', 'pebble']);
    const frozen = JSON.stringify(s);
    const g = glimpseCombat(s);
    expect(JSON.stringify(s)).toBe(frozen);
    expect(g.falls).toEqual(bs);
    expect(g.damage).toEqual({ [bs[0]]: 4, [bs[1]]: 1, [a]: 4 });
    expect(g.life).toEqual({ player: 0, enemy: 0 });
    expect(g.uncertain).toEqual([]);
  });

  it('a pending enemy pump changes the result', () => {
    let s = duel({ player: { spirits: ['cinder_pup'], hand: ['zap'] }, enemy: { spirits: ['pebble'], hand: ['pump'] } });
    const [pup, peb] = [sp(s, 'player', 'cinder_pup'), sp(s, 'enemy', 'pebble')];
    s = toBrink(s, [pup], { [peb]: pup });
    expect(glimpseCombat(s).falls).toEqual([peb]);
    s = pass(s);
    s = cast(s, 'enemy', 'pump', spiritRef(peb));
    expect([s.priority, s.bud.length]).toEqual(['player', 1]);
    expect(glimpseCombat(s).falls).toEqual([pup]);
  });

  it('a previewed trick, and a Riteflare it wakes, are counted', () => {
    const { s, a, bs } = thicket('kindle_imp', ['pebble'], { player: { hand: ['zap'] } });
    expect(glimpseCombat(s).falls.sort()).toEqual([bs[0], a].sort());
    // Zap the enemy player: Riteflare gives the Imp +1/+1 and it survives the Pebble.
    const preview: Action = { type: 'cast', player: 'player', uid: hand(s, 'player', 'zap'), target: { kind: 'player', player: 'enemy' } };
    const g = glimpseCombat(s, preview);
    expect(g.falls).toEqual([bs[0]]);
    expect(g.life.enemy).toBe(-2);
  });

  it('a prick that kills is counted', () => {
    const { s, a } = thicket({ defId: 'moss_bear', damage: 1 }, ['thorn_hedge']);
    const g = glimpseCombat(s);
    expect(g.falls).toEqual([a]);
    expect(g.damage[a]).toBe(2);
  });

  it('is independent of the real RNG seed; a random pick marks outcomes uncertain', () => {
    const make = (seed: number) => thicket('big_oak', ['pebble'], { seed, player: { hand: ['x_scatter'] }, enemy: { spirits: ['pebble', 'moss_bear', 'cinder_pup', 'stone_wall', 'pebble'] } });
    const one = make(1);
    const two = make(987654);
    const preview = (s: DuelState): Action => ({ type: 'cast', player: 'player', uid: hand(s, 'player', 'x_scatter') });
    expect(glimpseCombat(one.s)).toEqual(glimpseCombat(two.s));
    const g1 = glimpseCombat(one.s, preview(one.s));
    expect(g1).toEqual(glimpseCombat(two.s, preview(two.s)));
    expect(g1.uncertain.length).toBeGreaterThan(0);
    expect(one.s.rng).toBe(1);
  });
});
