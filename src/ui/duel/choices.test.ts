/**
 * The round-2 choice surfaces as pure models (plan 5.4a–5.4d; FC-29): the Bud sheet's ability
 * rows and brackets, the order sheet (pre-filled R-G7 order, ↑, `Split`, the locked enemy row),
 * re-aim, and the stake prompt; plus the phase bar while each is open (5.2).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, assumedAnswer, budView, whoMustAct } from '../../engine';
import type { DuelState, TargetRef } from '../../engine';
import { build, uidIn, useTestDb } from '../../engine/testkit';
import { aimModel, budSheetModel, choiceOwner, moveUp, orderIds, orderModel, splitRow, stakeModel } from './choices';
import { aimBannerAt } from './AimBanner';
import { barModel, stepCancelsDrag, stepKey } from './logic';

beforeAll(useTestDb);

const lots = ['shrine_ember', 'shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_stone', 'shrine_shade'];
const deck = Array.from({ length: 10 }, () => 'pebble');
const ENEMY = 'Old Ruo';

const cast = (s: DuelState, p: 'player' | 'enemy', defId: string, target?: TargetRef): DuelState =>
  applyAction(s, { type: 'cast', player: p, uid: uidIn(s, p, 'hand', defId), ...(target ? { target } : {}) });
const pass = (s: DuelState): DuelState => applyAction(s, { type: 'pass', player: s.priority! });
/** Pass until a choice opens or nobody holds the say. */
const passToChoice = (s: DuelState): DuelState => {
  let t = s;
  for (let i = 0; i < 20 && t.choices.length === 0 && t.priority !== null; i++) t = pass(t);
  return t;
};

describe('the order sheet (5.4b, R-G8)', () => {
  /** Your Seed Keeper (Perennial; on fall: recall) is destroyed by your own Doom. */
  function perennialRecall(): DuelState {
    const s = build({ player: { hand: ['doom'], spirits: ['seed_keeper'], shrines: lots, deck }, enemy: { shrines: lots, deck } });
    return passToChoice(cast(s, 'player', 'doom', { kind: 'spirit', uid: uidIn(s, 'player', 'spirits', 'seed_keeper') }));
  }

  it('opens only when the engine opens an `order` choice: rows pre-filled in the R-G7 order (Perennial first)', () => {
    const s = perennialRecall();
    expect(s.choices[0]?.kind).toBe('order');
    const m = orderModel(s, ENEMY)!;
    expect(m.rows.map((r) => [r.name, r.line])).toEqual([
      ['Seed Keeper', 'Perennial'],
      ['Seed Keeper', 'On fall'],
    ]);
    expect(m.locked).toBeNull();
    // The pre-filled order is the choice's own (first = unfurls first).
    const c = s.choices[0];
    expect(orderIds(m.rows)).toEqual(c.kind === 'order' ? c.ids : []);
    expect(choiceOwner(s)).toBe('player');
  });

  it('↑ moves a row up one place; the answer reorders: the recall unfurls first', () => {
    const s = perennialRecall();
    const m = orderModel(s, ENEMY)!;
    const rows = moveUp(m.rows, 1);
    expect(rows.map((r) => r.line)).toEqual(['On fall', 'Perennial']);
    // ↑ on the top row (it has none) or out of range changes nothing.
    expect(moveUp(rows, 0)).toEqual(rows);
    expect(moveUp(rows, 5)).toEqual(rows);
    const ids = orderIds(rows);
    let t = applyAction(s, { type: 'orderTriggers', player: 'player', ids });
    expect(t.events.some((e) => e.type === 'reordered')).toBe(true);
    t = passToChoice(t);
    t = passToChoice(t);
    const unfurled = t.events.filter((e) => e.type === 'unfurled');
    expect(unfurled.length).toBeGreaterThan(0);
    // The recall took the card, so Perennial finds nothing (the R-G7 default would keep it).
    expect(t.players.player.hand.map((c) => c.defId)).toEqual(['seed_keeper']);
  });

  it('3 identical copies are order-free: no sheet, one "×3" Bud row', () => {
    // Your Ripple fells three Dusk Rats; their three fall abilities are copies (R-G8 a).
    // (You hold a Zap, so you get the say while they wait.)
    const s0 = build({ player: { hand: ['ripple', 'zap'], spirits: ['dusk_rat', 'dusk_rat', 'dusk_rat'], shrines: lots, deck }, enemy: { shrines: lots, deck } });
    let s = cast(s0, 'player', 'ripple');
    for (let i = 0; i < 6 && !s.bud.some((b) => b.source.kind === 'trigger'); i++) s = pass(s);
    // The Ripple unfurled; the three rats' abilities bud as one batch with no choice.
    expect(s.choices).toEqual([]);
    expect(orderModel(s, ENEMY)).toBeNull();
    const view = budView(s).filter((r) => r.kind === 'trigger');
    expect(view).toHaveLength(3);
    const m = budSheetModel(s, ENEMY);
    const ability = m.rows.filter((r) => r.ability);
    expect(ability).toHaveLength(1);
    expect(ability[0].ids).toHaveLength(3);
    expect(ability[0].label).toBe('On fall');
    expect(m.abilityReminder).toBe(true);
    // A one-owner batch has a bracket but no owner label and no APNAP tip.
    expect(m.apnapTip).toBe(false);
    expect(ability[0].bracket?.owner).toBeUndefined();
  });

  it('copies beside another ability: one "×2" row; `Split` peels one copy off directly below, repeatably', () => {
    // Two Dusk Rats and a Fall Burner fall to your Ripple: not order-free (the rats hurt your side).
    const s0 = build({
      player: { hand: ['ripple'], spirits: ['dusk_rat', 'dusk_rat', 'fall_burner'], shrines: lots, deck },
      enemy: { shrines: lots, deck },
    });
    const s = passToChoice(cast(s0, 'player', 'ripple'));
    expect(s.choices[0]?.kind).toBe('order');
    const m = orderModel(s, ENEMY)!;
    const counts = m.rows.map((r) => [r.name, r.ids.length]);
    expect(counts).toContainEqual(['Dusk Rat', 2]);
    expect(counts).toContainEqual(['Fall Burner', 1]);
    const i = m.rows.findIndex((r) => r.ids.length === 2);
    const split = splitRow(m.rows, i);
    expect(split).toHaveLength(m.rows.length + 1);
    expect([split[i].ids.length, split[i + 1].ids.length, split[i + 1].name]).toEqual([1, 1, 'Dusk Rat']);
    // Split on a single row changes nothing; the ids stay a permutation of the choice's.
    expect(splitRow(split, i)).toEqual(split);
    const c = s.choices[0];
    expect(orderIds(split).slice().sort()).toEqual(c.kind === 'order' ? c.ids.slice().sort() : []);
    // A split copy can move up past the Fall Burner: copies interleave with the others.
    const last = split.length - 1;
    const moved = moveUp(split, last);
    const answer = applyAction(s, { type: 'orderTriggers', player: 'player', ids: orderIds(moved) });
    expect(answer.choices).toEqual([]);
    expect(answer.events.find((e) => e.type === 'reordered')).toMatchObject({ ids: orderIds(moved) });
  });

  it("the enemy's same-moment abilities: one locked row, at the top on your turn (\"unfurls before yours\")", () => {
    // Your Ripple fells your Seed Keeper and his Dusk Leech: one flush, both sides (R-G6).
    const s0 = build({ player: { hand: ['ripple'], spirits: ['seed_keeper'], shrines: lots, deck }, enemy: { spirits: ['dusk_leech'], shrines: lots, deck } });
    const s = passToChoice(cast(s0, 'player', 'ripple'));
    const m = orderModel(s, ENEMY)!;
    expect(m.locked).toEqual({ text: "Old Ruo's ability · unfurls before yours", count: 1, position: 'top' });
    // The Bud sheet brackets both owners and shows the APNAP tip (5.4a).
    const sheet = budSheetModel(s, ENEMY);
    expect(sheet.apnapTip).toBe(true);
    const owners = sheet.rows.filter((r) => r.bracket?.owner).map((r) => r.bracket!.owner);
    // The player whose turn it isn't sits on top.
    expect(owners).toEqual(["Old Ruo's", 'Yours']);
  });

  it("on their turn the locked row sits at the bottom: \"unfurl after yours\" (plural)", () => {
    // His Ripple, on his turn, fells his two Dusk Leeches and your Seed Keeper.
    const s0 = build({
      active: 'enemy',
      player: { spirits: ['seed_keeper'], shrines: lots, deck },
      enemy: { hand: ['ripple'], spirits: ['dusk_leech', 'dusk_leech'], shrines: lots, deck },
    });
    let s = cast(s0, 'enemy', 'ripple');
    // His own copies are order-free; yours need the sheet.
    for (let i = 0; i < 20 && !(s.choices[0]?.player === 'player') && (s.priority !== null || s.choices.length > 0); i++) {
      s = s.choices.length > 0 ? applyAction(s, assumedAnswer(s, s.choices[0])) : pass(s);
    }
    expect(s.choices[0]).toMatchObject({ kind: 'order', player: 'player' });
    const m = orderModel(s, ENEMY)!;
    expect(m.locked).toEqual({ text: "Old Ruo's abilities ×2 · unfurl after yours", count: 2, position: 'bottom' });
  });
});

describe('re-aiming (5.4c, R-G9)', () => {
  /** You cast Ambush Imp at his Mist Heron; he Zaps his own Heron in answer; the Imp's ability re-aims. */
  function reaim(): DuelState {
    const s0 = build({
      player: { hand: ['ambush_imp'], shrines: lots, deck },
      enemy: { hand: ['zap'], spirits: ['mist_heron', 'moss_bear', 'cinder_pup'], shrines: lots, deck },
    });
    let s = cast(s0, 'player', 'ambush_imp', { kind: 'spirit', uid: uidIn(s0, 'enemy', 'spirits', 'mist_heron') });
    expect(whoMustAct(s)).toBe('enemy');
    s = cast(s, 'enemy', 'zap', { kind: 'spirit', uid: uidIn(s0, 'enemy', 'spirits', 'mist_heron') });
    return passToChoice(s);
  }

  it('an open aim choice of yours: the legal targets (never its own source) glow; the bar names the ability, primary disabled', () => {
    const s = reaim();
    expect(s.choices[0]).toMatchObject({ kind: 'aim', player: 'player' });
    const m = aimModel(s)!;
    expect(m.name).toBe("Ambush Imp's ability");
    expect([...m.keys].sort()).toEqual([`s:${uidIn(s, 'enemy', 'spirits', 'moss_bear')}`, `s:${uidIn(s, 'enemy', 'spirits', 'cinder_pup')}`].sort());
    const bar = barModel({ state: s, enemyName: ENEMY, slipIn: false });
    expect(bar.title).toBe("Budding · Ambush Imp's ability");
    expect(bar.hint).toBe('Tap a glowing target');
    expect(bar.primary.disabled).toBe(true);
    // A target tap sends `aim`, and the ability buds aimed.
    const bear = uidIn(s, 'enemy', 'spirits', 'moss_bear');
    const t = applyAction(s, { type: 'aim', player: 'player', id: m.id, target: { kind: 'spirit', uid: bear } });
    expect(t.choices).toEqual([]);
    expect(t.events.find((e) => e.type === 'aimed' || e.type === 'unfurled')).toBeTruthy();
    expect(t.players.enemy.spirits.find((x) => x.uid === bear)?.damage).toBe(1);
    // No other surface is open meanwhile.
    expect([orderModel(s, ENEMY), stakeModel(s)]).toEqual([null, null]);
  });

  it('the banner sits at the bottom of the board when every target is his, else at the top', () => {
    const s = reaim();
    const theirs = new Set(s.players.enemy.spirits.map((x) => x.uid));
    expect(aimBannerAt(aimModel(s)!.targets, theirs)).toBe('bottom');
    const mine: TargetRef = { kind: 'player', player: 'player' };
    expect(aimBannerAt([...aimModel(s)!.targets, mine], theirs)).toBe('top');
    expect(aimBannerAt([{ kind: 'player', player: 'enemy' }], theirs)).toBe('bottom');
    expect(aimBannerAt([], theirs)).toBe('top');
  });

  it('opening a choice of yours cancels a drag, an aim or a thumb-peek (the step key changes, 5.5)', () => {
    const s = reaim();
    // The state just before the choice opened: no choice.
    const before = { ...s, choices: [] };
    expect(stepKey(s)).not.toBe(stepKey(before));
    expect(stepCancelsDrag(s)).toBe(true);
  });
});

describe('the stake prompt (5.4d, R-N3)', () => {
  /** You Zap him; he answers with Heron Asks (Stake 2); you let it unfurl. */
  function staked(shrines: string[]): DuelState {
    const s0 = build({
      player: { hand: ['zap'], shrines, deck },
      enemy: { hand: ['heron'], shrines: lots, deck },
    });
    let s = cast(s0, 'player', 'zap', { kind: 'player', player: 'enemy' });
    const zapId = s.bud[s.bud.length - 1].id;
    s = cast(s, 'enemy', 'heron', { kind: 'bud', id: zapId });
    // You have nothing to add: the Heron unfurls and asks (or nips at once if you can't pay).
    return passToChoice(s);
  }

  it('the question, the subline naming the Nip, the payment preview, and the bar\'s two answers with no default', () => {
    const s = staked(lots);
    expect(s.choices[0]).toMatchObject({ kind: 'stake', player: 'player', amount: 2 });
    const m = stakeModel(s)!;
    expect(m.question).toBe('Stake 2 to keep Zap budding?');
    expect(m.subline).toBe("If you don't, Heron Asks nips it.");
    expect(m.amount).toBe(2);
    // The planner's sources: two of your ready shrines, outlined on the board.
    expect(m.sources).toHaveLength(2);
    for (const uid of m.sources) expect(s.players.player.shrines.some((x) => x.uid === uid && !x.exhausted)).toBe(true);
    // Its target is the enemy player: the prompt anchors above the bar.
    expect(m.target).toEqual({ kind: 'player', player: 'enemy' });
    const bar = barModel({ state: s, enemyName: ENEMY, slipIn: false });
    expect(bar.titleHidden).toBe(true);
    expect([bar.primary.action, bar.primary.label, bar.secondary?.action, bar.secondary?.label]).toEqual(['stake', 'Stake 2', 'noStake', "Don't stake"]);
  });

  it('`Stake 2` and `Don\'t stake` give the log lines of 5.9', () => {
    const s = staked(lots);
    const paid = applyAction(s, { type: 'stake', player: 'player', pay: true });
    const paidLines = paid.log.map((l) => (typeof l === 'string' ? l : l.text));
    expect(paidLines.some((l) => /You stake 2: Zap keeps budding\./.test(l))).toBe(true);
    const declined = applyAction(s, { type: 'stake', player: 'player', pay: false });
    const lines = declined.log.map((l) => (typeof l === 'string' ? l : l.text));
    expect(lines.some((l) => /You don't stake 2: Enemy nips Zap\./.test(l))).toBe(true);
  });

  it("can't pay: no prompt; the item is nipped with \"You can't stake 2\"", () => {
    // One shrine, spent on the Zap: nothing left to stake with.
    const s = staked(['shrine_ember']);
    expect(s.choices).toEqual([]);
    expect(stakeModel(s)).toBeNull();
    const lines = s.log.map((l) => (typeof l === 'string' ? l : l.text));
    expect(lines.some((l) => /You can't stake 2: Enemy nips Zap\./.test(l))).toBe(true);
  });
});

describe('Bud sheet rows (5.4a)', () => {
  it('an enemy ability row: its ribbon label, its target in the UI\'s words, and the ability reminder', () => {
    // His Ember Imp arrives aimed at your Moss Bear: "Ember Imp · On arrival → your Moss Bear".
    const s0 = build({ active: 'enemy', player: { hand: ['zap'], spirits: ['moss_bear'], shrines: lots, deck }, enemy: { hand: ['ember_imp'], shrines: lots, deck } });
    let s = cast(s0, 'enemy', 'ember_imp', { kind: 'spirit', uid: uidIn(s0, 'player', 'spirits', 'moss_bear') });
    for (let i = 0; i < 6 && !s.bud.some((b) => b.source.kind === 'trigger'); i++) s = pass(s);
    const m = budSheetModel(s, ENEMY);
    const row = m.rows.find((r) => r.ability)!;
    expect([row.label, row.target, row.row.controller]).toEqual(['On arrival', 'your Moss Bear', 'enemy']);
    expect(m.abilityReminder).toBe(true);
    expect(row.bracket).toBeNull();
  });
});
