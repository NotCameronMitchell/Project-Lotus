/**
 * The combat surfaces of 5.6 as pure models (FC-02, FC-05, LR-22): Thicket block planning and
 * its chip, the Glimpse (markers, life deltas, `?`, the Brink summary, when it hides), the Rake
 * sheet's model, and attack pre-selection.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, defaultRake, validateAction, whoMustAct } from '../../engine';
import type { CardDef, DuelState } from '../../engine';
import { build, TEST_DB, uidIn, useTestDb } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import {
  EMPTY_BLOCK_PLAN,
  ableAttackers,
  autoDeclare,
  blockersOf,
  glimpseFor,
  glimpseLifeText,
  glimpseMarkText,
  glimpseShown,
  glimpseSummary,
  lethalToYou,
  nextRustleBudded,
  plannedAttackers,
  rakeAction,
  rakeAdd,
  rakeAttackers,
  rakeClear,
  rakeModel,
  rakeStart,
  shownBlocks,
  tapForBlock,
  dragForBlock,
  thicketChip,
  toggleAttacker,
} from './thicket';
import { barModel } from './logic';

/** A Windsown random rite (2 damage to a random enemy spirit), for the Glimpse's `?`. */
const SCATTER: CardDef = {
  id: 'x_ui_scatter',
  name: 'Wind Scatter',
  type: 'rite',
  speed: 'windsown',
  elements: ['ember'],
  cost: { generic: 0, pips: ['ember'] },
  rarity: 'common',
  effects: [{ kind: 'damage', amount: 2, to: 'randomEnemySpirit' }],
  glyph: '✦',
};

/** A 1/1 spirit whose name is too long to name in the Glimpse's hint. */
const LONG_NAME: CardDef = {
  id: 'x_ui_long_name',
  name: 'Keeper of the Very Long Name',
  type: 'spirit',
  elements: ['bloom'],
  cost: { generic: 1, pips: [] },
  rarity: 'common',
  power: 1,
  toughness: 1,
  glyph: '✦',
};

beforeAll(() => {
  TEST_DB.cards[SCATTER.id] = SCATTER;
  TEST_DB.cards[LONG_NAME.id] = LONG_NAME;
  useTestDb();
});

const lots = ['shrine_ember', 'shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_stone', 'shrine_shade'];
const deck = Array.from({ length: 10 }, () => 'pebble');
const ENEMY = 'Old Ruo';

function setup(spec: BuildSpec): DuelState {
  return build({ ...spec, player: { deck, shrines: lots, ...spec.player }, enemy: { deck, shrines: lots, ...spec.enemy } });
}

/** The enemy attacks with these spirits (by defId, in order) from its main phase. */
function enemyAttacks(spec: BuildSpec, attackers: string[]): DuelState {
  let s = setup({ ...spec, active: 'enemy' });
  s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
  // Rustle: you let it be when it stops for you.
  for (let i = 0; i < 4 && s.priority !== null; i++) s = applyAction(s, { type: 'pass', player: s.priority });
  const uids = attackers.map((id, i) => uidIn(s, 'enemy', 'spirits', id, attackers.slice(0, i).filter((x) => x === id).length));
  return applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: uids });
}

/** You attack with these spirits; he declares `blocks` (blocker defId → attacker defId, first copies). */
function youAttack(spec: BuildSpec, attackers: string[], blocks: Array<[string, number, string]>): DuelState {
  let s = setup(spec);
  s = applyAction(s, { type: 'goToCombat', player: 'player' });
  const uids = attackers.map((id) => uidIn(s, 'player', 'spirits', id));
  s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: uids });
  const b: Record<string, string> = {};
  for (const [blocker, n, attacker] of blocks) b[uidIn(s, 'enemy', 'spirits', blocker, n)] = uidIn(s, 'player', 'spirits', attacker);
  if (s.phase !== 'declareBlockers' || whoMustAct(s) !== 'enemy') return s;
  return applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: b });
}

describe('Thickets (5.6, R-K1/R-K2)', () => {
  it('a second blocker tapped onto the same attacker joins its Thicket; the chip reads "Thicket ×2 · 5 vs 7"', () => {
    // His Big Oak (5/5) attacks; your Moss Bear (3/3) and Tall Willow (1/4) both block it.
    const s = enemyAttacks({ player: { spirits: ['moss_bear', 'tall_willow'] }, enemy: { spirits: ['big_oak', 'mist_heron'] } }, ['big_oak', 'mist_heron']);
    const [bear, willow] = [uidIn(s, 'player', 'spirits', 'moss_bear'), uidIn(s, 'player', 'spirits', 'tall_willow')];
    const oak = uidIn(s, 'enemy', 'spirits', 'big_oak');
    let p = tapForBlock(s, EMPTY_BLOCK_PLAN, bear, true).plan;
    p = tapForBlock(s, p, oak, false).plan;
    p = tapForBlock(s, p, willow, true).plan;
    p = tapForBlock(s, p, oak, false).plan;
    expect(p.blocks).toEqual({ [bear]: oak, [willow]: oak });
    expect(blockersOf(s, p.blocks, oak)).toEqual([bear, willow]);
    // 5 power against 3 + 4 toughness.
    expect(thicketChip(s, p.blocks, oak)?.text).toBe('Thicket ×2 · 5 vs 7');
    // One blocker is no Thicket: no chip.
    expect(thicketChip(s, { [bear]: oak }, oak)).toBeNull();
    // The engine accepts the Thicket.
    expect(validateAction(s, { type: 'declareBlockers', player: 'player', blocks: p.blocks })).toBeNull();
  });

  it('illegal joins refuse with the 5.9 reason: Drift, Looming and Phantom', () => {
    const s = enemyAttacks(
      { player: { spirits: ['cinder_pup', 'tall_willow'] }, enemy: { spirits: ['mist_heron', 'dread_hound', 'phantom_wisp'] } },
      ['mist_heron', 'dread_hound', 'phantom_wisp'],
    );
    const pup = uidIn(s, 'player', 'spirits', 'cinder_pup');
    const willow = uidIn(s, 'player', 'spirits', 'tall_willow');
    const heron = uidIn(s, 'enemy', 'spirits', 'mist_heron');
    const hound = uidIn(s, 'enemy', 'spirits', 'dread_hound');
    const wisp = uidIn(s, 'enemy', 'spirits', 'phantom_wisp');
    // Attacker first, then the blocker: the join is refused with its reason.
    const pick = (blocker: string, attacker: string) => tapForBlock(s, tapForBlock(s, EMPTY_BLOCK_PLAN, attacker, false).plan, blocker, true);
    expect(pick(pup, heron).error).toBe('Needs Drift or Canopy to block it.');
    // The 2-power pup is too small for the 3-power Looming hound.
    expect(pick(pup, hound).error).toBe('Too small to block a Looming spirit.');
    expect(pick(willow, wisp).error).toBe("Phantoms can't be blocked.");
    // A refused join leaves the plan as it was.
    const ok = pick(willow, heron);
    expect(ok.error).toBeUndefined();
    const bad = tapForBlock(s, tapForBlock(s, ok.plan, pup, true).plan, heron, false);
    expect(bad.plan.blocks).toEqual(ok.plan.blocks);
  });

  it('drag-to-join (P4-PROD-07): a spirit dragged onto an attacker pairs, joins its Thicket, moves, or refuses with the reason', () => {
    const s = enemyAttacks(
      { player: { spirits: ['moss_bear', 'tall_willow', 'cinder_pup'] }, enemy: { spirits: ['big_oak', 'mist_heron'] } },
      ['big_oak', 'mist_heron'],
    );
    const [bear, willow, pup] = ['moss_bear', 'tall_willow', 'cinder_pup'].map((d) => uidIn(s, 'player', 'spirits', d));
    const [oak, heron] = ['big_oak', 'mist_heron'].map((d) => uidIn(s, 'enemy', 'spirits', d));
    let p = dragForBlock(s, EMPTY_BLOCK_PLAN, bear, oak).plan;
    expect(p.blocks).toEqual({ [bear]: oak });
    // A second spirit dragged onto the same attacker joins the Thicket (as two taps would).
    p = dragForBlock(s, p, willow, oak).plan;
    expect(p.blocks).toEqual({ [bear]: oak, [willow]: oak });
    expect(thicketChip(s, p.blocks, oak)?.text).toBe('Thicket ×2 · 5 vs 7');
    // Dropped on the attacker it already blocks: no change (a tap would unassign it).
    expect(dragForBlock(s, p, bear, oak).plan.blocks).toEqual(p.blocks);
    // Dragged onto another attacker: it moves there.
    p = dragForBlock(s, p, willow, heron).plan;
    expect(p.blocks).toEqual({ [bear]: oak, [willow]: heron });
    // An illegal pairing keeps the plan and gives the reason.
    const bad = dragForBlock(s, p, pup, heron);
    expect(bad.error).toBe('Needs Drift or Canopy to block it.');
    expect(bad.plan).toBe(p);
  });

  it('tapping an assigned blocker unassigns it; the declared blocks show at Brink for either side', () => {
    // (You hold a Zap, so the Brink say stops for you.)
    const s = enemyAttacks({ player: { hand: ['zap'], spirits: ['moss_bear', 'tall_willow'] }, enemy: { spirits: ['big_oak'] } }, ['big_oak']);
    const bear = uidIn(s, 'player', 'spirits', 'moss_bear');
    const oak = uidIn(s, 'enemy', 'spirits', 'big_oak');
    // A single attacker pairs at once.
    let p = tapForBlock(s, EMPTY_BLOCK_PLAN, bear, true).plan;
    expect(p.blocks).toEqual({ [bear]: oak });
    p = tapForBlock(s, p, bear, true).plan;
    expect(p.blocks).toEqual({});
    expect(shownBlocks(s, { [bear]: oak })).toEqual({ [bear]: oak });
    const brink = applyAction(s, { type: 'declareBlockers', player: 'player', blocks: { [bear]: oak } });
    expect(shownBlocks(brink, null)).toEqual({ [bear]: oak });
  });
});

describe('the Glimpse (5.6, FC-02)', () => {
  it('during your blocks it reads the planned blocks: 🥀 for a fall, −N for damage, and the life deltas', () => {
    const s = enemyAttacks({ player: { spirits: ['moss_bear', 'tall_willow'] }, enemy: { spirits: ['big_oak', 'cinder_pup'] } }, ['big_oak', 'cinder_pup']);
    const bear = uidIn(s, 'player', 'spirits', 'moss_bear');
    const willow = uidIn(s, 'player', 'spirits', 'tall_willow');
    const oak = uidIn(s, 'enemy', 'spirits', 'big_oak');
    const pup = uidIn(s, 'enemy', 'spirits', 'cinder_pup');
    expect(glimpseShown(s)).toBe(true);
    // No blocks: you take 5 + 2.
    const none = glimpseFor(s, {})!;
    expect(glimpseLifeText(none.life.player)).toBe('−7');
    expect(lethalToYou(s, none)).toBe(false);
    // The bear blocks the oak (falls), the willow the pup (takes 2).
    const g = glimpseFor(s, { [bear]: oak, [willow]: pup })!;
    expect(glimpseMarkText(g.marks[bear])).toBe('🥀');
    expect(glimpseMarkText(g.marks[willow])).toBe('−2');
    expect(glimpseMarkText(g.marks[oak])).toBe('−3');
    expect(glimpseLifeText(g.life.player)).toBe('');
    expect(glimpseSummary(s, g, ENEMY)).toBe('Moss Bear falls 🥀 · if nothing changes');
  });

  it('names one faller only if its name keeps the hint whole; two or more are counted (LR-22)', () => {
    // Two fall: counted, the tiles mark each 🥀.
    const two = enemyAttacks({ player: { spirits: ['moss_bear', 'pebble'] }, enemy: { spirits: ['big_oak', 'big_oak'] } }, ['big_oak', 'big_oak']);
    const bear = uidIn(two, 'player', 'spirits', 'moss_bear');
    const pebble = uidIn(two, 'player', 'spirits', 'pebble');
    const g2 = glimpseFor(two, { [bear]: uidIn(two, 'enemy', 'spirits', 'big_oak', 0), [pebble]: uidIn(two, 'enemy', 'spirits', 'big_oak', 1) })!;
    expect(glimpseSummary(two, g2, ENEMY)).toBe('2 spirits fall 🥀 · if nothing changes');
    // One faller with a long name: "A spirit falls".
    const s = enemyAttacks({ player: { spirits: ['x_ui_long_name'] }, enemy: { spirits: ['big_oak'] } }, ['big_oak']);
    const long = uidIn(s, 'player', 'spirits', 'x_ui_long_name');
    const g = glimpseFor(s, { [long]: uidIn(s, 'enemy', 'spirits', 'big_oak') })!;
    expect(glimpseSummary(s, g, ENEMY)).toBe('A spirit falls 🥀 · if nothing changes');
  });

  it('"Lethal!" when the Glimpse\'s loss reaches your life (LR-22)', () => {
    const s = enemyAttacks({ player: { life: 4, spirits: ['tall_willow'] }, enemy: { spirits: ['big_oak'] } }, ['big_oak']);
    expect(lethalToYou(s, glimpseFor(s, {}))).toBe(true);
    const willow = uidIn(s, 'player', 'spirits', 'tall_willow');
    expect(lethalToYou(s, glimpseFor(s, { [willow]: uidIn(s, 'enemy', 'spirits', 'big_oak') }))).toBe(false);
  });

  it('at your Brink it reads the declared blocks and the hint is its summary; a random pick shows `?`', () => {
    // Your Big Oak and Moss Bear attack; his Moss Bear blocks your bear.
    const s = youAttack(
      { player: { hand: ['zap'], spirits: ['big_oak', 'moss_bear'] }, enemy: { spirits: ['moss_bear', 'pebble'] } },
      ['big_oak', 'moss_bear'],
      [['moss_bear', 0, 'moss_bear']],
    );
    expect([s.phase, s.priority]).toEqual(['brink', 'player']);
    const g = glimpseFor(s)!;
    const theirBear = uidIn(s, 'enemy', 'spirits', 'moss_bear');
    expect(glimpseMarkText(g.marks[theirBear])).toBe('🥀');
    expect(glimpseLifeText(g.life.enemy)).toBe('−5');
    const summary = glimpseSummary(s, g, ENEMY);
    // Both bears fall (3/3 into 3/3): counted, each tile marked 🥀.
    expect(summary).toBe('2 spirits fall 🥀 · Old Ruo −5 · if nothing changes');
    expect(barModel({ state: s, enemyName: ENEMY, slipIn: false, glimpse: summary }).hint).toBe(summary);
    // A previewed Wind Scatter (random) on top: the pebble or the pup may take it, so they show `?`.
    const scatterState = setup({ player: { hand: ['x_ui_scatter'], spirits: ['big_oak'] }, enemy: { spirits: ['pebble', 'cinder_pup', 'moss_bear', 'stone_wall', 'pebble'] } });
    let t = applyAction(scatterState, { type: 'goToCombat', player: 'player' });
    t = applyAction(t, { type: 'declareAttackers', player: 'player', attackers: [uidIn(t, 'player', 'spirits', 'big_oak')] });
    if (t.phase === 'declareBlockers') t = applyAction(t, { type: 'declareBlockers', player: 'enemy', blocks: {} });
    expect(t.phase).toBe('brink');
    const preview = { type: 'cast', player: 'player', uid: uidIn(t, 'player', 'hand', 'x_ui_scatter') } as const;
    const gs = glimpseFor(t, null, preview)!;
    const unsure = Object.values(gs.marks).filter((m) => m.uncertain);
    expect(unsure.length).toBeGreaterThan(0);
    for (const m of unsure) expect(glimpseMarkText(m)).toBe('?');
  });

  it('is hidden outside declareBlockers and Brink and in the trigger-only says between and after blows', () => {
    const main = setup({ player: { spirits: ['moss_bear'] } });
    expect(glimpseFor(main)).toBeNull();
    // A Raid Fox's strike ability buds after the blows: the say there has `resume` set.
    const s = youAttack({ player: { hand: ['zap'], spirits: ['raid_fox'] }, enemy: { spirits: [] } }, ['raid_fox'], []);
    let t = s;
    for (let i = 0; i < 6 && t.resume === null && t.priority !== null; i++) t = applyAction(t, { type: 'pass', player: t.priority });
    expect(t.resume).toBe('main2');
    expect(glimpseShown(t)).toBe(false);
    expect(glimpseFor(t)).toBeNull();
  });
});

describe('the Rake sheet (5.6, R-K6–R-K8)', () => {
  /** Your Big Oak (5) is blocked by his Moss Bear (3) and Tall Willow (4): 5 < 3 + 4, so the Rake matters. */
  const rakeSpec: BuildSpec = { player: { hand: ['zap'], spirits: ['big_oak'] }, enemy: { spirits: ['moss_bear', 'tall_willow', 'thorn_hedge'] } };
  const thicket = () => youAttack(rakeSpec, ['big_oak'], [['moss_bear', 0, 'big_oak'], ['tall_willow', 0, 'big_oak'], ['thorn_hedge', 0, 'big_oak']]);

  it('the `Rake` chip shows at your Brink only when it matters; rows say "needs N" and warn of Nettle', () => {
    const s = thicket();
    const oak = uidIn(s, 'player', 'spirits', 'big_oak');
    expect(rakeAttackers(s)).toEqual([oak]);
    const m = rakeModel(s, oak, rakeStart(s, oak));
    expect(m.rows.map((r) => [r.name, r.needs, r.nettle])).toEqual([
      ['Moss Bear', 3, false],
      ['Tall Willow', 4, false],
      ['Thorn Hedge', 4, true],
    ]);
    expect(m.overgrow).toBe(false);
    // The sheet starts from `defaultRake`, all of the power split.
    expect(rakeStart(s, oak)).toEqual(defaultRake(s, oak));
    expect(m.left).toBe(0);
    expect(m.valid).toBe(true);
  });

  it('tap +1 while power is left; long-press clears; Auto restores the default; Confirm sends `rake`', () => {
    const s = thicket();
    const oak = uidIn(s, 'player', 'spirits', 'big_oak');
    const bear = uidIn(s, 'enemy', 'spirits', 'moss_bear');
    const willow = uidIn(s, 'enemy', 'spirits', 'tall_willow');
    let split = { blockers: {}, toPlayer: 0 };
    for (let i = 0; i < 4; i++) split = rakeAdd(s, oak, split, willow);
    split = rakeAdd(s, oak, split, bear);
    expect(split.blockers).toEqual({ [willow]: 4, [bear]: 1 });
    // Nothing left: a sixth tap does nothing.
    expect(rakeAdd(s, oak, split, bear)).toEqual(split);
    expect(rakeModel(s, oak, split)).toMatchObject({ left: 0, valid: true });
    split = rakeClear(split, bear);
    expect(rakeModel(s, oak, split)).toMatchObject({ left: 1, valid: false });
    const action = rakeAction(oak, rakeAdd(s, oak, split, bear));
    expect(action).toEqual({ type: 'rake', player: 'player', attacker: oak, blockers: { [willow]: 4, [bear]: 1 }, toPlayer: 0 });
    const t = applyAction(s, action);
    expect(t.combat?.rake[oak]).toEqual({ blockers: { [willow]: 4, [bear]: 1 }, toPlayer: 0 });
    // The sheet reopens on the chosen split.
    expect(rakeStart(t, oak)).toEqual({ blockers: { [willow]: 4, [bear]: 1 }, toPlayer: 0 });
  });

  it('with Overgrow, the `→ Old Ruo` row is enabled only once every blocker has lethal', () => {
    // Thorn Boar (5/5, Overgrow) blocked by Cinder Pup (2) and Pebble (1): 2 left over for him.
    const s = youAttack({ player: { hand: ['zap'], spirits: ['thorn_boar'] }, enemy: { spirits: ['cinder_pup', 'pebble'] } }, ['thorn_boar'], [
      ['cinder_pup', 0, 'thorn_boar'],
      ['pebble', 0, 'thorn_boar'],
    ]);
    const boar = uidIn(s, 'player', 'spirits', 'thorn_boar');
    const pup = uidIn(s, 'enemy', 'spirits', 'cinder_pup');
    const pebble = uidIn(s, 'enemy', 'spirits', 'pebble');
    // 5 ≥ 2 + 1: the Rake doesn't matter (R-K6), so no chip; the sheet's model still works.
    expect(rakeAttackers(s)).toEqual([]);
    let split = { blockers: { [pup]: 1 }, toPlayer: 0 };
    let m = rakeModel(s, boar, split);
    expect([m.overgrow, m.playerEnabled]).toEqual([true, false]);
    expect(rakeAdd(s, boar, split, 'player')).toEqual(split);
    split = rakeAdd(s, boar, rakeAdd(s, boar, split, pup), pebble);
    m = rakeModel(s, boar, split);
    expect(m.playerEnabled).toBe(true);
    split = rakeAdd(s, boar, rakeAdd(s, boar, split, 'player'), 'player');
    expect(rakeModel(s, boar, split)).toMatchObject({ toPlayer: 2, left: 0, valid: true });
    // Clearing a blocker below lethal clears the player row too.
    expect(rakeClear(split, pebble)).toEqual({ blockers: { [pup]: 2 }, toPlayer: 0 });
  });

  it('a split you stored keeps the chip while it is still valid, even when the Rake no longer matters (K103-R1)', () => {
    const s = youAttack({ player: { hand: ['zap'], spirits: ['thorn_boar'] }, enemy: { spirits: ['cinder_pup', 'pebble'] } }, ['thorn_boar'], [
      ['cinder_pup', 0, 'thorn_boar'],
      ['pebble', 0, 'thorn_boar'],
    ]);
    const boar = uidIn(s, 'player', 'spirits', 'thorn_boar');
    const pup = uidIn(s, 'enemy', 'spirits', 'cinder_pup');
    const pebble = uidIn(s, 'enemy', 'spirits', 'pebble');
    expect(rakeAttackers(s)).toEqual([]);
    // Pup 1 and Pebble 4 (only the Pebble falls): stored, so the chip stays to see and change it.
    const t = applyAction(s, rakeAction(boar, { blockers: { [pup]: 1, [pebble]: 4 }, toPlayer: 0 }));
    expect(rakeAttackers(t)).toEqual([boar]);
    expect(rakeStart(t, boar)).toEqual({ blockers: { [pup]: 1, [pebble]: 4 }, toPlayer: 0 });
  });

  it('Everlasting blockers (K1-03): Auto and the Glimpse kill what can fall, and the chip reads R-K6 without them', () => {
    // Your Big Oak (5) into his Ever Golem (Everlasting, cost 3), Moss Bear (3), Cinder Pup (2) and Pebble (1).
    const s = youAttack(
      { player: { hand: ['zap'], spirits: ['big_oak'] }, enemy: { spirits: ['ever_golem', 'moss_bear', 'cinder_pup', 'pebble'] } },
      ['big_oak'],
      [
        ['ever_golem', 0, 'big_oak'],
        ['moss_bear', 0, 'big_oak'],
        ['cinder_pup', 0, 'big_oak'],
        ['pebble', 0, 'big_oak'],
      ],
    );
    const oak = uidIn(s, 'player', 'spirits', 'big_oak');
    const [golem, bear, pup, pebble] = ['ever_golem', 'moss_bear', 'cinder_pup', 'pebble'].map((id) => uidIn(s, 'enemy', 'spirits', id));
    expect([s.phase, s.priority]).toEqual(['brink', 'player']);
    // 5 < 3 + 2 + 1 (the Golem left out): the Rake matters.
    expect(rakeAttackers(s)).toEqual([oak]);
    // The sheet starts on the default: the Bear and the Pup fall; nothing is wasted on the Golem.
    const auto = { blockers: { [golem]: 0, [bear]: 3, [pup]: 2, [pebble]: 0 }, toPlayer: 0 };
    expect(rakeStart(s, oak)).toEqual(auto);
    // A split of yours on the Golem, then Auto (the sheet's reset): back to the default.
    let split = { blockers: {}, toPlayer: 0 };
    for (let i = 0; i < 5; i++) split = rakeAdd(s, oak, split, golem);
    const chosen = applyAction(s, rakeAction(oak, split));
    expect(rakeStart(chosen, oak).blockers[golem]).toBe(5);
    expect(rakeStart({ ...chosen, combat: { ...chosen.combat!, rake: {} } }, oak)).toEqual(auto);
    // The Glimpse shows the same: 🥀 on the Bear and the Pup, no mark on the Golem or the Pebble.
    const g = glimpseFor(s)!;
    expect([bear, pup].map((u) => glimpseMarkText(g.marks[u]))).toEqual(['🥀', '🥀']);
    expect(g.marks[golem]).toBeUndefined();
    expect(g.marks[pebble]).toBeUndefined();
  });

  it('Everlasting in your Thicket (K1-03): the Glimpse shows his default Rake killing your other blocker', () => {
    // His Cinder Pup (2) attacks; you plan your Ever Golem (cost 3) and Pebble on it.
    const s = enemyAttacks({ player: { spirits: ['ever_golem', 'pebble'] }, enemy: { spirits: ['cinder_pup'] } }, ['cinder_pup']);
    const golem = uidIn(s, 'player', 'spirits', 'ever_golem');
    const pebble = uidIn(s, 'player', 'spirits', 'pebble');
    const pup = uidIn(s, 'enemy', 'spirits', 'cinder_pup');
    const g = glimpseFor(s, { [golem]: pup, [pebble]: pup })!;
    expect(glimpseMarkText(g.marks[pebble])).toBe('🥀');
    expect(g.marks[golem]).toBeUndefined();
    expect(glimpseMarkText(g.marks[pup])).toBe('🥀');
  });

  it('no chip on their turn, between the blows, or outside Brink', () => {
    const s = enemyAttacks({ player: { spirits: ['moss_bear', 'tall_willow'] }, enemy: { spirits: ['big_oak'] } }, ['big_oak']);
    expect(rakeAttackers(s)).toEqual([]);
    expect(rakeAttackers({ ...thicket(), resume: 'damage2' })).toEqual([]);
  });
});

describe('attack pre-selection (5.6, FC-05)', () => {
  it('only able attackers can be planned; Attack ×N; after Rustle the declaration goes out unless something budded', () => {
    const s = setup({ player: { spirits: ['moss_bear', 'cinder_pup', { defId: 'big_oak', exhausted: true }] } });
    const [bear, pup, oak] = ['moss_bear', 'cinder_pup', 'big_oak'].map((id) => uidIn(s, 'player', 'spirits', id));
    expect(ableAttackers(s).sort()).toEqual([bear, pup].sort());
    let planned = toggleAttacker(s, [], bear);
    planned = toggleAttacker(s, planned, oak);
    expect(planned).toEqual([bear]);
    planned = toggleAttacker(s, planned, pup);
    expect(barModel({ state: s, enemyName: ENEMY, slipIn: false, planned: planned.length }).primary).toMatchObject({ action: 'goToCombat', label: 'Attack ×2' });
    expect(toggleAttacker(s, planned, pup)).toEqual([bear]);
    // goToCombat: Rustle passes for both (nothing to add), then the declaration step.
    let t = applyAction(s, { type: 'goToCombat', player: 'player' });
    for (let i = 0; i < 4 && t.phase === 'rustle'; i++) t = applyAction(t, { type: 'pass', player: t.priority! });
    expect(t.phase).toBe('declareAttackers');
    expect(plannedAttackers(t, planned).sort()).toEqual([bear, pup].sort());
    expect(autoDeclare(t, planned, false)).toEqual({ type: 'declareAttackers', player: 'player', attackers: plannedAttackers(t, planned) });
    // Something budded during Rustle: the selection stays for a re-confirm.
    expect(autoDeclare(t, planned, true)).toBeNull();
    // Nothing planned: no declaration.
    expect(autoDeclare(t, [], false)).toBeNull();
  });

  /**
   * P4-RULES-01: you plan Moss Bear and Cinder Pup and go to combat holding nothing. At your
   * Rustle the enemy Zaps the Pup. Your pass is the engine's (R-A1), so the Zap buds, unfurls
   * and Rustle closes inside one action: no resting state shows it budding. The screen's rule
   * (`nextRustleBudded` on every state it receives) must still keep the selection for a
   * re-confirm, whether or not the enemy held a second (hidden) option.
   */
  const LIGHT = { stops: { wake: 'light', slipIn: false, tillDawn: false } } as const;
  function rustleRun(enemyHand: string[], castAtRustle: boolean, playerHand: string[] = []) {
    let s = setup({ player: { spirits: ['moss_bear', 'cinder_pup'], hand: playerHand }, enemy: { hand: enemyHand } });
    const planned = ['moss_bear', 'cinder_pup'].map((id) => uidIn(s, 'player', 'spirits', id));
    const pup = planned[1];
    let flag = false;
    const seen: string[] = [];
    const see = (prev: DuelState | null, next: DuelState) => {
      seen.push(`${next.phase}/bud${next.bud.length}`);
      flag = nextRustleBudded(flag, prev, next);
    };
    see(null, s);
    let prev = s;
    s = applyAction(s, { type: 'goToCombat', player: 'player' }, LIGHT);
    see(prev, s);
    let cast = false;
    for (let i = 0; i < 20 && s.phase === 'rustle'; i++) {
      const who = whoMustAct(s)!;
      const zap = s.players.enemy.hand.find((c) => c.defId === 'zap');
      const a =
        who === 'enemy' && castAtRustle && !cast && zap && s.bud.length === 0
          ? { type: 'cast' as const, player: 'enemy' as const, uid: zap.uid, target: { kind: 'spirit' as const, uid: pup } }
          : { type: 'pass' as const, player: who };
      if (a.type === 'cast') cast = true;
      prev = s;
      s = applyAction(s, a, LIGHT);
      see(prev, s);
    }
    return { s, flag, seen, pupAlive: s.players.player.spirits.some((x) => x.uid === pup), auto: autoDeclare(s, planned, flag), planned };
  }

  it('an enemy cast at your Rustle that buds and unfurls inside one action keeps the selection (P4-RULES-01)', () => {
    for (const hand of [['zap', 'zap'], ['zap', 'pebble']]) {
      const r = rustleRun(hand, true);
      expect(r.s.phase).toBe('declareAttackers');
      expect(r.pupAlive).toBe(false);
      // No resting state ever showed the Zap budding.
      expect(r.seen.some((x) => x.startsWith('rustle/bud') && !x.endsWith('bud0'))).toBe(false);
      expect(r.flag).toBe(true);
      expect(r.auto).toBeNull();
      // The surviving plan stays on show for the re-confirm.
      expect(plannedAttackers(r.s, r.planned)).toEqual([r.planned[0]]);
    }
  });

  it('nothing budded at your Rustle: the declaration goes out, whether or not the enemy held an option', () => {
    for (const hand of [['zap'], ['pebble']]) {
      const r = rustleRun(hand, false);
      expect(r.s.phase).toBe('declareAttackers');
      expect(r.flag).toBe(false);
      expect(r.auto).toEqual({ type: 'declareAttackers', player: 'player', attackers: r.planned });
    }
  });

  it('the flag clears in main1 and on their turn, and an item budded before Rustle does not count', () => {
    const s = setup({ player: { spirits: ['moss_bear'] } });
    expect(nextRustleBudded(true, null, s)).toBe(false);
    const theirs = setup({ active: 'enemy', player: { spirits: ['moss_bear'] } });
    expect(nextRustleBudded(true, s, theirs)).toBe(false);
    // goToCombat whose Rustle passes for both: nothing budded.
    const t = applyAction(s, { type: 'goToCombat', player: 'player' }, LIGHT);
    expect(nextRustleBudded(false, s, t)).toBe(false);
  });
});
