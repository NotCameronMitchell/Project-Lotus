/**
 * WP-07 answer tests (plan 4.5): scripted positions where the AI must answer, or must not, with
 * the say (4.2) and with its own choices (4.2b). Real content; every decision goes through
 * `chooseAiActionTraced`, so each test also checks the decision trace's row and sim count.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../data';
import { applyAction, assumedAnswer, copyKey, defaultTriggerOrder, validateAction, whoMustAct } from '../engine';
import type { Action, AiStyle, ApplyOptions, BudItem, Choice, DuelState, PlayerId, TargetRef } from '../engine';
import { build, passAll, playerRef, spiritRef, uidIn, type BuildSpec } from '../engine/testkit';
import { evaluate, makeCtx } from './eval';
import { chooseAiActionTraced, planningView, type AiTrace } from './index';
import { predictAttackers } from './respond';
import { ORDER_BUDGET } from './limits';
import { sim } from './sim';

beforeAll(initGameDb);

const STYLES: AiStyle[] = ['aggro', 'midrange', 'control'];
const DECK = Array.from({ length: 8 }, () => 'kindle_newt');
/** The human seat passes (and answers its choices) without being asked; the AI seat is asked. */
const HUMAN_PASSES: ApplyOptions = { assumePass: 'player' };

function duel(spec: BuildSpec): DuelState {
  return build({ ...spec, player: { deck: DECK, ...spec.player }, enemy: { deck: DECK, ...spec.enemy } });
}
const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const hand = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'hand', defId, n);
const top = (s: DuelState): BudItem => s.bud[s.bud.length - 1];
const cast = (s: DuelState, p: PlayerId, defId: string, target?: TargetRef, opts?: ApplyOptions): DuelState =>
  applyAction(s, { type: 'cast', player: p, uid: hand(s, p, defId), ...(target ? { target } : {}) }, opts);

/** The AI's traced decision for the enemy seat, checked legal. */
function ask(s: DuelState, style: AiStyle): AiTrace {
  const t = chooseAiActionTraced(s, 'enemy', style);
  expect(validateAction(s, t.action), `${style}: ${JSON.stringify(t.action)}`).toBeNull();
  expect(t.fault).toBe(false);
  return t;
}

/** Plays `s` on with the AI on the enemy seat and the human seat passing, until nobody holds the say. */
function settle(s: DuelState, style: AiStyle = 'midrange'): DuelState {
  for (let i = 0; i < 50 && s.phase !== 'ended'; i++) {
    if (s.choices.length > 0 && s.choices[0].player === 'enemy') s = applyAction(s, ask(s, style).action, HUMAN_PASSES);
    else if (s.priority === 'enemy') s = applyAction(s, ask(s, style).action, HUMAN_PASSES);
    else if (s.priority !== null || s.choices.length > 0) s = passAll(s, HUMAN_PASSES);
    else break;
  }
  return s;
}

/** The states at every say the enemy seat got inside one action (the engine's `onSay` hook, 2.1). */
function saysOf(s: DuelState, a: Action, opts: ApplyOptions): { says: DuelState[]; after: DuelState } {
  const says: DuelState[] = [];
  const after = applyAction(s, a, { ...opts, onSay: (x) => x.priority === 'enemy' && says.push(structuredClone(x) as DuelState) });
  return { says, after };
}

// ---------------------------------------------------------------------------
// Round 1 answers (4.5)
// ---------------------------------------------------------------------------

describe('answers with the say (plan 4.5)', () => {
  /** The human casts Cinder Arrow at the enemy's face; the enemy holds Lost Among the Reeds. */
  function arrowAtFace(life: number): DuelState {
    const s = duel({
      active: 'player',
      player: { hand: ['cinder_arrow'], shrines: ['shrine_ember', 'shrine_ember'] },
      enemy: { life, hand: ['bd_lost_among_the_reeds'], shrines: ['shrine_tide'], spirits: ['peakwarden_colossus'] },
    });
    return cast(s, 'player', 'cinder_arrow', playerRef('enemy'), HUMAN_PASSES);
  }

  it('nips lethal', () => {
    for (const style of STYLES) {
      const s = arrowAtFace(3);
      expect(s.priority).toBe('enemy');
      const t = ask(s, style);
      expect(t.row).toBe('enemy-item');
      expect(t.action).toMatchObject({ type: 'cast', uid: hand(s, 'enemy', 'bd_lost_among_the_reeds'), target: { kind: 'bud', id: top(s).id } });
      const after = settle(applyAction(s, t.action, HUMAN_PASSES), style);
      expect(after.phase).not.toBe('ended');
      expect(after.players.enemy.life).toBe(3);
    }
    // The same Arrow at 20 life is not worth the Nip.
    for (const style of STYLES) expect(ask(arrowAtFace(20), style).action.type).toBe('pass');
  });

  it("doesn't nip a 1-for-1 when it is ahead", () => {
    for (const style of STYLES) {
      // The human's Ember Flick (one card) kills the enemy's Lantern Monk (one card); the enemy is far ahead.
      let s = duel({
        active: 'player',
        player: { hand: ['ember_flick'], shrines: ['shrine_ember'], spirits: ['dewmoss_sprite'] },
        enemy: { hand: ['bd_lost_among_the_reeds'], shrines: ['shrine_tide'], spirits: ['peakwarden_colossus', 'barkclad_ox', 'lantern_monk'] },
      });
      s = cast(s, 'player', 'ember_flick', spiritRef(sp(s, 'enemy', 'lantern_monk')), HUMAN_PASSES);
      expect(s.priority).toBe('enemy');
      const t = ask(s, style);
      expect(t.action).toEqual({ type: 'pass', player: 'enemy' });
      expect(t.sims).toBeGreaterThan(0);
    }
  });

  it('ambush-blocks with a Windsown spirit', () => {
    for (const style of STYLES) {
      // The human's Ashfoot Newt (2/2) attacks into an empty board; the enemy holds Gatelion Guardian (Windsown 2/3).
      let s = duel({ active: 'player', player: { spirits: ['kindle_newt'] }, enemy: { hand: ['st_gatelion_guardian'], shrines: ['shrine_stone', 'shrine_stone'] } });
      s = applyAction(s, { type: 'goToCombat', player: 'player' }, { assumePass: 'both' });
      s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'kindle_newt')] }, HUMAN_PASSES);
      expect(s.phase).toBe('declareBlockers');
      const t = ask(s, style);
      expect(t.row).toBe('ambush');
      expect(t.action).toMatchObject({ type: 'cast', uid: hand(s, 'enemy', 'st_gatelion_guardian') });
      s = settle(applyAction(s, t.action, HUMAN_PASSES), style);
      // It arrived in the block step, then blocked the Newt and killed it.
      expect(whoMustAct(s)).toBe('enemy');
      const blocks = ask(s, style);
      expect(blocks.action).toEqual({ type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'st_gatelion_guardian')]: sp(s, 'player', 'kindle_newt') } });
      s = passAll(applyAction(s, blocks.action, HUMAN_PASSES), HUMAN_PASSES);
      expect(s.players.player.spirits).toEqual([]);
      expect(s.players.enemy.life).toBe(20);
    }
  });

  it("uses a Spur at the enemy's Dusk (and a free one at its own)", () => {
    // Bone Wind-Chime: 3 energy, drain 1. Its energy readies at the enemy's Dawn anyway.
    const b = duel({ phase: 'dusk', active: 'player', player: { spirits: ['kindle_newt'] }, enemy: { talismans: ['bd_bone_wind_chime'], shrines: ['shrine_shade', 'shrine_shade', 'shrine_shade'] } });
    const chime = b.players.enemy.talismans[0].uid;
    for (const style of STYLES) {
      const theirs = ask({ ...b, priority: 'enemy', passedBy: 'player' }, style);
      expect(theirs.row).toBe('enemy-dusk');
      expect(theirs.action).toEqual({ type: 'spur', player: 'enemy', uid: chime, index: 0 });
      const mine = ask({ ...b, active: 'enemy', priority: 'enemy', passedBy: null }, style);
      expect(mine.row).toBe('own-dusk');
      expect(mine.action).toEqual({ type: 'spur', player: 'enemy', uid: chime, index: 0 });
    }
  });

  /** The human attacks with `attacker` into the enemy's `blockers`; returns the block step. */
  function attackInto(attacker: string | { defId: string; permPower?: number; permToughness?: number }, blockers: string[], life: number): DuelState {
    const defId = typeof attacker === 'string' ? attacker : attacker.defId;
    let s = duel({ active: 'player', player: { spirits: [attacker] }, enemy: { life, spirits: blockers } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' }, { assumePass: 'both' });
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', defId)] }, { assumePass: 'both' });
    expect(s.phase).toBe('declareBlockers');
    return s;
  }

  it('Thickets a 5/5 with a 3/3 and a 2/2', () => {
    for (const style of STYLES) {
      // Burlhide Rhino made 5/5; Ledgehorn Goat 3/3 and Ashfoot Newt 2/2. Each alone is a chump.
      const s = attackInto({ defId: 'bl_burlhide_rhino', permPower: 1, permToughness: 1 }, ['st_ledgehorn_goat', 'kindle_newt'], 8);
      const rhino = sp(s, 'player', 'bl_burlhide_rhino');
      const t = ask(s, style);
      expect(t.row).toBe('block');
      expect(t.action).toEqual({ type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'st_ledgehorn_goat')]: rhino, [sp(s, 'enemy', 'kindle_newt')]: rhino } });
      const after = passAll(applyAction(s, t.action, { assumePass: 'both' }), { assumePass: 'both' });
      expect(after.players.player.spirits).toEqual([]);
      expect(after.players.enemy.life).toBe(8);
    }
  });

  it("doesn't Thicket into a known Nettle trade that loses value", () => {
    for (const style of ['midrange', 'control'] as const) {
      // Two Mistveil Swans (2/1) on a 1/3: together they kill it. Without Nettle one Swan dies;
      // against Needlecrown Saguaro (1/3 Nettle) the pricks kill both, so the AI takes the 1 damage.
      const plain = attackInto('ec_st_beadcounting_novice', ['mistveil_swan', 'mistveil_swan'], 8);
      const novice = sp(plain, 'player', 'ec_st_beadcounting_novice');
      expect(ask(plain, style).action).toEqual({
        type: 'declareBlockers',
        player: 'enemy',
        blocks: { [sp(plain, 'enemy', 'mistveil_swan', 0)]: novice, [sp(plain, 'enemy', 'mistveil_swan', 1)]: novice },
      });
      const nettle = attackInto('ec_bl_needlecrown_saguaro', ['mistveil_swan', 'mistveil_swan'], 8);
      expect(ask(nettle, style).action).toEqual({ type: 'declareBlockers', player: 'enemy', blocks: {} });
    }
    // Every style refuses the losing Nettle Thicket.
    expect(ask(attackInto('ec_bl_needlecrown_saguaro', ['mistveil_swan', 'mistveil_swan'], 8), 'aggro').action).toMatchObject({ blocks: {} });
  });

  it("predicts the human's Rustle greedily: every spirit no single blocker of the AI's would kill (4.2)", () => {
    // Rhino 4/4 survives the Goat and the Newt; Ripple Mote (Drift) can't be blocked by either;
    // Dewmoss Sprite 1/2 dies to the Newt, so it stays home; an exhausted Colossus can't attack.
    const s = duel({
      active: 'player',
      player: {
        spirits: ['bl_burlhide_rhino', 'ripple_mote', 'dewmoss_sprite', { defId: 'peakwarden_colossus', exhausted: true }],
      },
      enemy: { spirits: ['st_ledgehorn_goat', 'kindle_newt'] },
    });
    expect(predictAttackers(s, 'player', 'enemy')).toEqual([sp(s, 'player', 'bl_burlhide_rhino'), sp(s, 'player', 'ripple_mote')]);
    // The prediction reads only the open board: a different hidden hand and deck give the same answer.
    const hidden = structuredClone(s) as DuelState;
    hidden.players.player.hand = [{ uid: 'h1', defId: 'cinder_arrow', owner: 'player' }];
    hidden.players.player.deck = [];
    expect(predictAttackers(hidden, 'player', 'enemy')).toEqual(predictAttackers(s, 'player', 'enemy'));
  });
});

// ---------------------------------------------------------------------------
// Round 2: abilities on the Bud (4.2's ability rows)
// ---------------------------------------------------------------------------

describe('answers to abilities (plan 4.5, round 2)', () => {
  /**
   * The human casts Gravemoor Troll (arrival: destroy target enemy spirit) at the enemy's best
   * spirit, Peakwarden Colossus, with `answer` in the enemy's hand. Returns the first say the
   * enemy seat gets.
   */
  function trollAtColossus(answer: string, shrines: string[]): DuelState {
    const s = duel({
      active: 'player',
      player: { hand: ['ec_sh_gravemoor_troll'], shrines: Array(5).fill('shrine_shade') },
      enemy: { spirits: ['peakwarden_colossus', 'kindle_newt'], hand: [answer], shrines },
    });
    return cast(s, 'player', 'ec_sh_gravemoor_troll', spiritRef(sp(s, 'enemy', 'peakwarden_colossus')), HUMAN_PASSES);
  }

  it('nips an enemy arrival ability aimed at its best spirit with The Bell Left Unrung', () => {
    for (const style of STYLES) {
      const s = trollAtColossus('bd_the_bell_left_unrung', ['shrine_shade']);
      // The Bell can't nip the Troll card, so the engine first stops at its ability (R-A1).
      expect(s.priority).toBe('enemy');
      expect(top(s).source.kind).toBe('trigger');
      expect(top(s).target).toEqual(spiritRef(sp(s, 'enemy', 'peakwarden_colossus')));
      const t = ask(s, style);
      expect(t.row).toBe('harmful-ability');
      expect(t.action).toEqual({ type: 'cast', player: 'enemy', uid: hand(s, 'enemy', 'bd_the_bell_left_unrung'), target: { kind: 'bud', id: top(s).id } });
      const after = settle(applyAction(s, t.action, HUMAN_PASSES), style);
      expect(after.players.enemy.spirits.map((x) => x.defId)).toEqual(['peakwarden_colossus', 'kindle_newt']);
      expect(after.events.some((e) => e.type === 'nipped')).toBe(true);
    }
  });

  it("doesn't nip a harmless enemy ability (a life-gain dawn ability), and passes at once with 0 sims", () => {
    // The human's Pillar Sage heals them at their Dawn; the enemy holds The Bell Left Unrung.
    const s = duel({
      phase: 'main2',
      active: 'enemy',
      player: { life: 15, spirits: ['pillar_sage'] },
      enemy: { hand: ['bd_the_bell_left_unrung'], shrines: ['shrine_shade'] },
    });
    // In play the engine passes for the AI there (aiPassesAtOnce, R-A1): it is never asked.
    const { says, after } = saysOf(s, { type: 'endTurn', player: 'enemy' }, HUMAN_PASSES);
    expect(after.active).toBe('player');
    expect(after.phase).toBe('main1');
    expect(after.players.player.life).toBeGreaterThan(15);
    expect(after.players.enemy.hand.map((c) => c.defId)).toEqual(['bd_the_bell_left_unrung']);
    // The AI's own answer at that say (tests and self-play reach it): pass, no scoring.
    const dawn = says.find((x) => x.bud.length > 0 && top(x).source.kind === 'trigger' && top(x).controller === 'player');
    expect(dawn).toBeDefined();
    for (const style of STYLES) {
      const t = ask(dawn!, style);
      expect(t).toMatchObject({ action: { type: 'pass', player: 'enemy' }, row: 'harmless-ability', sims: 0 });
    }
  });

  it('passes at once on its own abilities, with 0 sims', () => {
    // The enemy's own Pillar Sage at its Dawn; it holds a Nip and energy.
    const s = duel({
      phase: 'main2',
      active: 'player',
      enemy: { life: 15, spirits: ['pillar_sage'], hand: ['bd_the_bell_left_unrung', 'ti_pearl_shroud'], shrines: ['shrine_shade', 'shrine_tide', 'shrine_tide'] },
    });
    // The enemy may first get a say at the human's Dusk (it holds Pearl Shroud): the AI answers it.
    let step = saysOf(s, { type: 'endTurn', player: 'player' }, HUMAN_PASSES);
    const says = [...step.says];
    for (let i = 0; i < 5 && step.after.priority === 'enemy' && step.after.active === 'player'; i++) {
      step = saysOf(step.after, ask(step.after, 'midrange').action, HUMAN_PASSES);
      says.push(...step.says);
    }
    const own = says.find((x) => x.bud.length > 0 && top(x).source.kind === 'trigger' && top(x).controller === 'enemy');
    expect(own).toBeDefined();
    for (const style of STYLES) expect(ask(own!, style)).toMatchObject({ action: { type: 'pass', player: 'enemy' }, row: 'own-ability', sims: 0 });
  });

  it('protects a spirit an enemy ability aims at with a Veiled trick when it holds no Nip', () => {
    for (const style of STYLES) {
      let s = trollAtColossus('ti_pearl_shroud', ['shrine_tide', 'shrine_tide']);
      // First the Troll card itself: protection now would only make its ability re-aim (R-G9).
      expect(top(s).source.kind).toBe('card');
      const first = ask(s, style);
      expect(first.action).toEqual({ type: 'pass', player: 'enemy' });
      s = applyAction(s, first.action, HUMAN_PASSES);
      // Then its ability, aimed at the Colossus: Pearl Shroud gives it Veiled, so the ability drops (R-D1).
      expect(top(s).source.kind).toBe('trigger');
      const colossus = sp(s, 'enemy', 'peakwarden_colossus');
      const t = ask(s, style);
      expect(t.row).toBe('harmful-ability');
      expect(t.action).toEqual({ type: 'cast', player: 'enemy', uid: hand(s, 'enemy', 'ti_pearl_shroud'), target: spiritRef(colossus) });
      const after = settle(applyAction(s, t.action, HUMAN_PASSES), style);
      expect(after.players.enemy.spirits.map((x) => x.defId)).toEqual(['peakwarden_colossus', 'kindle_newt']);
      expect(after.players.enemy.spirits[0].permKeywords).toContain('ward');
    }
  });
});

// ---------------------------------------------------------------------------
// Round 2: choices (4.2b)
// ---------------------------------------------------------------------------

/** The score of an order answer, as `orderOwnTriggers` measures it (planning view, quiet sim). */
function orderScore(s: DuelState, ids: string[], style: AiStyle): number {
  const v = planningView(s);
  const after = sim(v, { type: 'orderTriggers', player: 'enemy', ids });
  return after ? evaluate(after, makeCtx(v, 'enemy', style)) : -Infinity;
}

/** The row of an order choice an item belongs to: identical copies share one (plan 4.2b). */
function rowKey(s: DuelState, id: string): string {
  const it = s.bud.find((b) => b.id === id)!;
  return copyKey(it) ?? `id:${id}`;
}
const rowsOf = (s: DuelState, choice: Extract<Choice, { kind: 'order' }>): number => new Set(choice.ids.map((id) => rowKey(s, id))).size;

describe('choices (plan 4.2b)', () => {
  /**
   * The human's rite kills the enemy's spirits in `falling` while it controls Barrowlight
   * Necromancer (an allyFall recall): the enemy's batch needs an order (R-G8).
   */
  function fallBatch(falling: string[], rite = 'em_sparkfall_drizzle', target?: (s: DuelState) => TargetRef): DuelState {
    const s = duel({
      active: 'player',
      player: { hand: [rite], shrines: ['shrine_ember', 'shrine_ember'] },
      enemy: { spirits: [...falling, 'ec_sh_barrowlight_necromancer'], graveyard: ['kindle_newt', 'ashtail_fox'] },
    });
    return cast(s, 'player', rite, target?.(s), HUMAN_PASSES);
  }

  it('orders a Perennial-plus-recall batch so the Perennial card comes back (the default order)', () => {
    for (const style of STYLES) {
      const s = fallBatch(['ec_sh_ninelife_gravecat'], 'ember_flick', (x) => spiritRef(sp(x, 'enemy', 'ec_sh_ninelife_gravecat')));
      const choice = s.choices[0];
      expect(choice).toMatchObject({ kind: 'order', player: 'enemy' });
      if (choice.kind !== 'order') throw new Error('order');
      const items = choice.ids.map((id) => s.bud.find((b) => b.id === id)!);
      expect(defaultTriggerOrder(s, items).map((b) => b.id)).toEqual(choice.ids);
      const t = ask(s, style);
      expect(t.row).toBe('order');
      expect(t.action).toEqual({ type: 'orderTriggers', player: 'enemy', ids: choice.ids });
      // Two rows: both orders scored, nothing more.
      expect(t.sims).toBe(2);
      const after = passAll(applyAction(s, t.action, HUMAN_PASSES), HUMAN_PASSES);
      expect(after.players.enemy.hand.map((c) => c.defId)).toContain('ec_sh_ninelife_gravecat');
      expect(after.players.enemy.hand).toHaveLength(2);
    }
  });

  it('searches orders only for 2–4 distinct rows, within 24 sims, and never answers below the default', () => {
    const cases: Array<{ s: DuelState; rows: number }> = [];
    const add = (s: DuelState) => {
      const c = s.choices[0];
      if (c?.kind === 'order' && c.player === 'enemy') cases.push({ s, rows: rowsOf(s, c) });
    };
    // 2 rows; 4 rows (three Perennial cards and the Necromancer's copies); 5 rows (plus a fall recall).
    add(fallBatch(['ec_sh_ninelife_gravecat'], 'ember_flick', (x) => spiritRef(sp(x, 'enemy', 'ec_sh_ninelife_gravecat'))));
    add(fallBatch(['ec_sh_ninelife_gravecat', 'ec_bl_hedgerow_rose', 'ec_ti_foamborn_pilgrim']));
    add(fallBatch(['ec_sh_ninelife_gravecat', 'ec_bl_hedgerow_rose', 'ec_ti_foamborn_pilgrim', 'sh_restless_revenant']));
    add(fallBatch(['ec_sh_ninelife_gravecat', 'sh_restless_revenant']));
    expect(cases.map((c) => c.rows).sort()).toEqual([2, 3, 4, 5]);
    for (const { s, rows } of cases) {
      const choice = s.choices[0] as Extract<Choice, { kind: 'order' }>;
      for (const style of STYLES) {
        const t = ask(s, style);
        expect(t.row).toBe('order');
        if (rows >= 2 && rows <= 4) {
          expect(t.sims).toBeGreaterThan(0);
          expect(t.sims).toBeLessThanOrEqual(ORDER_BUDGET);
        } else {
          expect(t.sims).toBe(0);
          expect(t.action).toEqual(assumedAnswer(s, choice));
        }
        if (t.action.type !== 'orderTriggers') throw new Error('order');
        expect(orderScore(s, t.action.ids, style)).toBeGreaterThanOrEqual(orderScore(s, choice.ids, style) - 1e-9);
        // The same items; an order other than the default keeps copies together (each row contiguous).
        expect([...t.action.ids].sort()).toEqual([...choice.ids].sort());
        if (t.action.ids.join() !== choice.ids.join()) {
          const keys = t.action.ids.map((id) => rowKey(s, id));
          expect(keys.filter((k, i) => i === 0 || keys[i - 1] !== k)).toHaveLength(rows);
        }
      }
    }
  });

  it('answers a one-row order (identical copies) with the default at once, no sims', () => {
    // Two pricks of one Nettle spirit on the same spirit (they could kill it, so the sheet opens): one row.
    const s0 = duel({ active: 'player', enemy: { spirits: ['ec_bl_needlecrown_saguaro'] }, player: { spirits: ['lantern_monk'] } });
    const src = { kind: 'trigger' as const, on: 'prick' as const, uid: sp(s0, 'enemy', 'ec_bl_needlecrown_saguaro'), defId: 'ec_bl_needlecrown_saguaro', builtin: 'thorns' as const };
    const prick = { hit: sp(s0, 'player', 'lantern_monk'), venom: false, heartsap: false };
    const s: DuelState = {
      ...s0,
      phase: 'brink',
      resume: 'damage2',
      combat: { attackers: [], blocks: {}, blocked: [], rake: {}, second: null },
      bud: ['b900', 'b901'].map((id) => ({ id, batch: 'b900', controller: 'enemy' as const, source: { ...src, prick } })),
      priority: 'player',
      choices: [{ kind: 'order', player: 'enemy', ids: ['b900', 'b901'] }],
    };
    for (const style of STYLES) expect(ask(s, style)).toMatchObject({ action: { type: 'orderTriggers', player: 'enemy', ids: ['b900', 'b901'] }, row: 'order', sims: 0 });
  });

  it('re-aims at the best remaining target', () => {
    for (const style of STYLES) {
      // The enemy's Whetclaw Badger (arrival: target friendly spirit gains Shears) aimed at its Newt;
      // the human bounces the Newt. Left: Veilfin Minnow (1/1, listed first) and Peakwarden Colossus (5/6).
      let s = duel({
        active: 'enemy',
        player: { hand: ['receding_wave'], shrines: ['shrine_tide', 'shrine_tide'] },
        enemy: { hand: ['ec_st_whetclaw_badger'], shrines: Array(4).fill('shrine_stone'), spirits: ['kindle_newt', 'ec_ti_veilfin_minnow', 'peakwarden_colossus'] },
      });
      const newt = sp(s, 'enemy', 'kindle_newt');
      s = cast(s, 'enemy', 'ec_st_whetclaw_badger', spiritRef(newt));
      expect(s.priority).toBe('player');
      s = cast(s, 'player', 'receding_wave', spiritRef(newt), HUMAN_PASSES);
      const choice = s.choices[0];
      expect(choice).toMatchObject({ kind: 'aim', player: 'enemy' });
      if (choice.kind !== 'aim') throw new Error('aim');
      const colossus = spiritRef(sp(s, 'enemy', 'peakwarden_colossus'));
      expect(choice.targets).toEqual([spiritRef(sp(s, 'enemy', 'ec_ti_veilfin_minnow')), colossus]);
      // The assumed answer would take the Minnow (first in list order); the AI takes the Colossus.
      expect(assumedAnswer(s, choice)).toMatchObject({ target: choice.targets[0] });
      const t = ask(s, style);
      expect(t.row).toBe('aim');
      expect(t.action).toEqual({ type: 'aim', player: 'enemy', id: choice.id, target: colossus });
      expect(t.sims).toBeLessThanOrEqual(6);
      const after = passAll(applyAction(s, t.action, HUMAN_PASSES), HUMAN_PASSES);
      expect(after.players.enemy.spirits.find((x) => x.defId === 'peakwarden_colossus')!.permKeywords).toContain('twinstrike');
    }
  });

  /**
   * The enemy's Cinder Arrow, aimed at the human's Lichenback Boar (3/3, which it kills), faces
   * the human's What the Heron Asks (Stake 2): the enemy's stake choice, on the human's turn.
   */
  function staking(shrines: number, hand: string[] = [], life = 20): DuelState {
    const s = duel({
      active: 'player',
      enemy: { shrines: Array(shrines).fill('shrine_ember'), hand },
      player: { life, graveyard: ['bd_what_the_heron_asks'], spirits: ['bl_lichenback_boar'] },
    });
    const id = 'b900';
    return {
      ...s,
      bud: [{ id, batch: id, controller: 'enemy', source: { kind: 'card', card: { uid: 'c900', defId: 'cinder_arrow', owner: 'enemy' } }, target: spiritRef(sp(s, 'player', 'bl_lichenback_boar')) }],
      priority: 'player',
      passedBy: 'enemy',
      choices: [{ kind: 'stake', player: 'enemy', id, amount: 2, by: 'player', nipUid: s.players.player.graveyard[0].uid, nipDefId: 'bd_what_the_heron_asks' }],
    };
  }

  it('pays a Stake when the kept card is worth more than the energy and nothing better needs it', () => {
    for (const style of STYLES) {
      const s = staking(2);
      const t = ask(s, style);
      expect(t).toMatchObject({ action: { type: 'stake', player: 'enemy', pay: true }, row: 'stake', sims: 2 });
      const after = passAll(applyAction(s, t.action, HUMAN_PASSES), HUMAN_PASSES);
      expect(after.players.player.spirits).toEqual([]);
      // With energy for both the Stake and a held lethal card, it still pays.
      expect(ask(staking(5, ['molten_verdict'], 4), style).action).toEqual({ type: 'stake', player: 'enemy', pay: true });
    }
  });

  it('declines a Stake when paying would leave a held lethal Windsown card unaffordable', () => {
    for (const style of STYLES) {
      // Molten Verdict (3 energy, 4 damage) is lethal at 4 life; 4 energy can't pay 2 and then 3.
      const t = ask(staking(4, ['molten_verdict'], 4), style);
      expect(t).toMatchObject({ action: { type: 'stake', player: 'enemy', pay: false }, row: 'stake', sims: 2 });
    }
  });

  it("is never asked when it can't pay (and declines with no sims if it is)", () => {
    // The real flow: the enemy's Cinder Arrow, the human's Heron. Two shrines pay the Arrow and leave nothing.
    const flow = (shrines: number): DuelState => {
      let s = duel({
        active: 'enemy',
        enemy: { hand: ['cinder_arrow'], shrines: Array(shrines).fill('shrine_ember') },
        player: { hand: ['bd_what_the_heron_asks'], shrines: ['shrine_tide', 'shrine_tide'] },
      });
      s = cast(s, 'enemy', 'cinder_arrow', playerRef('player'));
      expect(s.priority).toBe('player');
      s = cast(s, 'player', 'bd_what_the_heron_asks', { kind: 'bud', id: top(s).id });
      // Both pass: the human seat by hand, the enemy (with no options) inside the engine.
      for (let i = 0; i < 6 && s.priority !== null && s.choices.length === 0; i++) s = applyAction(s, { type: 'pass', player: s.priority });
      return s;
    };
    const poor = flow(2);
    expect(poor.choices).toEqual([]);
    expect(poor.players.player.life).toBe(20);
    expect(poor.players.enemy.graveyard.map((c) => c.defId)).toContain('cinder_arrow');
    const rich = flow(4);
    expect(rich.choices).toEqual([expect.objectContaining({ kind: 'stake', player: 'enemy', amount: 2 })]);
    // A Stake it can't pay (a hand-built state): decline, no sims.
    for (const style of STYLES) expect(ask(staking(1), style)).toMatchObject({ action: { type: 'stake', pay: false }, sims: 0 });
  });
});
