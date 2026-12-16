import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CARDS, initGameDb, OPPONENTS } from '../data';
import { applyAction, createDuel, ELEMENTS, validateAction, whoMustAct } from '../engine';
import type { Action, AiStyle, ApplyOptions, CardDef, DuelState, Element, PlayerId, TargetRef } from '../engine';
import { Rng } from '../engine/rng';
import { build, spiritRef, uidIn, type BuildSpec } from '../engine/testkit';
import { clash, modelRake, thicketClash, type Unit } from './combat';
import { evaluate, guaranteedDamage, makeCtx } from './eval';
import { aiFaults, chooseAiAction, chooseAiActionTraced, type AiTrace } from './index';
import { playDuel } from './selfplay';

/**
 * The no-peek spy (plan 4.5 test 1): the engine functions the AI may call are wrapped so a test
 * can see every `getLegalActions` and `hasOptions` call (and for whom), and every simulation the
 * AI runs with `assumePass: 'both'` gets the engine's `onOptionsCheck` hook (2.2), which reports
 * any `hasOptions` or `blockStepWakes` check inside `applyAction`. `planAttack` is counted too
 * (4.2: the Rustle prediction never uses it). The wrappers change no result.
 */
const spy = vi.hoisted(() => ({ on: false, calls: [] as string[], bothSims: 0, planAttack: 0 }));
vi.mock('../engine', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../engine')>();
  const note = (what: string, p: string): void => {
    if (spy.on) spy.calls.push(`${what}:${p}`);
  };
  const getLegalActions: typeof mod.getLegalActions = (s, p) => {
    note('getLegalActions', p);
    return mod.getLegalActions(s, p);
  };
  const hasOptions: typeof mod.hasOptions = (s, p) => {
    note('hasOptions', p);
    return mod.hasOptions(s, p);
  };
  const applyAction: typeof mod.applyAction = (s, a, opts) => {
    if (spy.on && opts?.assumePass === 'both') {
      spy.bothSims++;
      return mod.applyAction(s, a, { ...opts, onOptionsCheck: (p) => note('optionsCheck', p) });
    }
    return mod.applyAction(s, a, opts);
  };
  return { ...mod, getLegalActions, hasOptions, applyAction };
});
vi.mock('./combat', async (importOriginal) => {
  const mod = await importOriginal<typeof import('./combat')>();
  const planAttack: typeof mod.planAttack = (...args) => {
    if (spy.on) spy.planAttack++;
    return mod.planAttack(...args);
  };
  const planAttackFromMain: typeof mod.planAttackFromMain = (...args) => {
    if (spy.on) spy.planAttack++;
    return mod.planAttackFromMain(...args);
  };
  return { ...mod, planAttack, planAttackFromMain };
});

beforeAll(initGameDb);

const STYLES: AiStyle[] = ['aggro', 'midrange', 'control'];

/** Build a state with real content; both decks get a few shrines so draws never wilt. */
function setup(spec: BuildSpec): DuelState {
  const deck = ['shrine_bloom', 'shrine_bloom', 'shrine_bloom', 'shrine_bloom'];
  return build({ ...spec, player: { deck, ...spec.player }, enemy: { deck, ...spec.enemy } });
}

const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
/** Printed power of a card (tests below derive life totals from it so stat tuning does not break them). */
const powerOf = (defId: string) => CARDS.find((c) => c.id === defId)!.power!;

/** Both seats pass without being asked (plan R-A5), so a test can step through the windows to the decision it checks. */
const QUIET: ApplyOptions = { assumePass: 'both' };

function act(s: DuelState, p: PlayerId, style: AiStyle): Action {
  const a = chooseAiAction(s, p, style);
  expect(validateAction(s, a)).toBeNull();
  return a;
}

/** Def ids of the cards cast by `actions` (looked up in `s0`, the state before them). */
const castIds = (s0: DuelState, p: PlayerId, actions: Action[]): string[] =>
  actions.filter((a) => a.type === 'cast').map((a) => s0.players[p].hand.find((c) => c.uid === (a as { uid: string }).uid)!.defId);

const stopAtMainEnd = (a: Action) => a.type === 'endTurn' || a.type === 'goToCombat';

/** Let the AI play `p`'s actions until it ends its turn / declares / the duel ends. Returns the actions taken. */
function runUntil(s: DuelState, p: PlayerId, style: AiStyle, stop: (a: Action) => boolean, max = 30): { state: DuelState; actions: Action[] } {
  const actions: Action[] = [];
  for (let i = 0; i < max && s.phase !== 'ended' && whoMustAct(s) === p; i++) {
    const a = act(s, p, style);
    actions.push(a);
    s = applyAction(s, a);
    if (stop(a)) break;
  }
  return { state: s, actions };
}

describe('AI scenarios', () => {
  it('keeps its hand in the mulligan phase', () => {
    const s = createDuel({
      seed: 7,
      playerDeck: OPPONENTS[0].deck,
      enemyDeck: OPPONENTS[1].deck,
      playerLife: 20,
      enemyLife: 20,
      playerRelics: [],
      enemyRelics: [],
      first: 'player',
      freeMulligans: 1,
    });
    for (const style of STYLES) expect(act(s, 'player', style)).toEqual({ type: 'keepHand', player: 'player' });
  });

  it('takes lethal: attacks with everything when the damage gets through any blocks', () => {
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: { spirits: ['barkclad_ox', 'barkclad_ox', 'fernback_elk'] },
        player: { life: 7, spirits: ['dewmoss_sprite'] },
      });
      // From main 1 it goes to combat, then attacks with all three.
      const a1 = act(s, 'enemy', style);
      expect(a1.type).toBe('goToCombat');
      const s2 = applyAction(s, a1);
      const a2 = act(s2, 'enemy', style);
      expect(a2.type).toBe('declareAttackers');
      expect(a2.type === 'declareAttackers' && a2.attackers.length).toBe(3);
    }
  });

  it('takes lethal with a damage rite to the face', () => {
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: { hand: ['cinder_arrow', 'kindle_newt'], shrines: ['shrine_ember', 'shrine_ember'] },
        player: { life: 3, spirits: ['barkclad_ox'] },
      });
      const a = act(s, 'enemy', style);
      expect(a).toMatchObject({ type: 'cast', target: { kind: 'player', player: 'player' } });
      expect(applyAction(s, a).winner).toBe('enemy');
    }
  });

  it('blocks to avoid lethal (chumps the biggest threat)', () => {
    for (const style of STYLES) {
      let s = setup({
        active: 'enemy',
        enemy: { spirits: ['barkclad_ox', 'fernback_elk'] },
        // exactly lethal if unblocked
        player: { life: powerOf('barkclad_ox') + powerOf('fernback_elk'), spirits: ['token_sprout'] },
      });
      s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
      s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: s.players.enemy.spirits.map((x) => x.uid) });
      expect(s.phase).toBe('declareBlockers');
      const a = act(s, 'player', style);
      expect(a.type).toBe('declareBlockers');
      const blocks = a.type === 'declareBlockers' ? a.blocks : {};
      expect(Object.keys(blocks)).toHaveLength(1);
      expect(Object.values(blocks)[0]).toBe(sp(s, 'enemy', 'barkclad_ox'));
      const after = applyAction(s, a);
      expect(after.phase).not.toBe('ended');
      expect(after.players.player.life).toBe(powerOf('barkclad_ox'));
    }
  });

  it('takes a free kill when blocking (blocker survives, attacker dies)', () => {
    let s = setup({
      active: 'enemy',
      enemy: { spirits: ['kindle_newt'] },
      player: { life: 20, spirits: ['fernback_elk'] },
    });
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'kindle_newt')] });
    for (const style of STYLES) {
      const a = act(s, 'player', style);
      expect(a).toEqual({ type: 'declareBlockers', player: 'player', blocks: { [sp(s, 'player', 'fernback_elk')]: sp(s, 'enemy', 'kindle_newt') } });
    }
  });

  it('does not chump-block when not facing lethal', () => {
    let s = setup({
      active: 'enemy',
      enemy: { spirits: ['barkclad_ox'] },
      player: { life: 20, spirits: ['petalwing_moth'] },
    });
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'barkclad_ox')] });
    for (const style of STYLES) expect(act(s, 'player', style)).toEqual({ type: 'declareBlockers', player: 'player', blocks: {} });
  });

  it("doesn't attack a 1/1 into an untapped 4/4 when not lethal", () => {
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: { spirits: ['sparkcaller_imp'] },
        player: { life: 20, spirits: ['barkclad_ox'] },
      });
      const a = act(s, 'enemy', style);
      expect(a.type).toBe('endTurn');
      const c = applyAction(s, { type: 'goToCombat', player: 'enemy' });
      expect(act(c, 'enemy', style)).toEqual({ type: 'declareAttackers', player: 'enemy', attackers: [] });
    }
  });

  it('attacks when the defender has no profitable block', () => {
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: { spirits: ['barkclad_ox'] },
        player: { life: 20, spirits: ['token_sprout'] },
      });
      const r = runUntil(s, 'enemy', style, (a) => a.type === 'declareAttackers' || a.type === 'endTurn');
      const last = r.actions[r.actions.length - 1];
      expect(last).toEqual({ type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'barkclad_ox')] });
    }
  });

  it('keeps a blocker home when the crack-back would be lethal', () => {
    // Attacking with both leaves no blocker against a lethal 7-power swing back (life 6).
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: { life: 6, spirits: ['granite_tortoise', 'stonehide_buffalo'] },
        player: { life: 20, spirits: ['barkclad_ox', 'cinderpelt_leopard'], hand: [] },
      });
      const c = applyAction(s, { type: 'goToCombat', player: 'enemy' });
      const a = act(c, 'enemy', style);
      expect(a.type).toBe('declareAttackers');
      const atk = a.type === 'declareAttackers' ? a.attackers : [];
      // At least one untapped (non-vigil) defender must remain.
      const tortoise = sp(s, 'enemy', 'granite_tortoise');
      expect(atk.includes(tortoise) && atk.length === 2).toBe(false);
    }
  });

  it('casts a spirit when it can', () => {
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: { hand: ['barkclad_ox'], shrines: ['shrine_bloom', 'shrine_bloom', 'shrine_bloom', 'shrine_bloom'] },
      });
      const a = act(s, 'enemy', style);
      expect(a).toEqual({ type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'barkclad_ox') });
    }
  });

  it('plays a shrine first, choosing the one that lets it cast this turn', () => {
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: {
          hand: ['shrine_tide_shade', 'shrine_shade', 'nightshade_stalker'],
          shrines: ['shrine_tide', 'shrine_tide'],
        },
      });
      const a = act(s, 'enemy', style);
      expect(a).toEqual({ type: 'playShrine', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'shrine_shade') });
      const s2 = applyAction(s, a);
      expect(act(s2, 'enemy', style)).toEqual({ type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'nightshade_stalker') });
    }
  });

  it('plays a dual shrine when the energy is not needed this turn', () => {
    const s = setup({
      active: 'enemy',
      enemy: { hand: ['shrine_tide_shade', 'shrine_shade', 'hollow_reaper', 'skyfin_koi'], shrines: ['shrine_tide'] },
    });
    // Nothing castable this turn either way (both cost 4); the dual enters exhausted at no cost.
    const a = act(s, 'enemy', 'midrange');
    expect(a.type).toBe('playShrine');
    expect(a.type === 'playShrine' && a.uid).toBe(uidIn(s, 'enemy', 'hand', 'shrine_tide_shade'));
  });

  it('uses removal on the biggest threat', () => {
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: { hand: ['shroud_of_ending'], shrines: ['shrine_shade', 'shrine_shade', 'shrine_shade', 'shrine_shade'] },
        player: { spirits: ['token_sprout', 'mistveil_swan', 'ancient_lilyback', 'dewmoss_sprite'] },
      });
      const a = act(s, 'enemy', style);
      expect(a).toEqual({
        type: 'cast',
        player: 'enemy',
        uid: uidIn(s, 'enemy', 'hand', 'shroud_of_ending'),
        target: { kind: 'spirit', uid: sp(s, 'player', 'ancient_lilyback') },
      });
    }
  });

  it('respects Drift when blocking (only Drift/Canopy spirits block Drift attackers)', () => {
    let s = setup({
      active: 'enemy',
      enemy: { spirits: ['skyfin_koi', 'kindle_newt'] },
      player: { life: 4, spirits: ['barkclad_ox', 'dewmoss_sprite'] },
    });
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: s.players.enemy.spirits.map((x) => x.uid) });
    const a = act(s, 'player', 'midrange');
    const blocks = a.type === 'declareBlockers' ? a.blocks : {};
    // 3 (drift) + 2 = 5 >= 4: must stop the Koi with the canopy Sprite, and the Newt with the Ox.
    expect(blocks[sp(s, 'player', 'dewmoss_sprite')]).toBe(sp(s, 'enemy', 'skyfin_koi'));
    expect(blocks[sp(s, 'player', 'barkclad_ox')]).toBe(sp(s, 'enemy', 'kindle_newt'));
    expect(applyAction(s, a).players.player.life).toBe(4);
  });

  it('finds a survivable block that needs two changes at once (Canopy blocker on the Drift attacker)', () => {
    for (const style of STYLES) {
      let s = setup({ player: { spirits: ['token_wisp', 'ashtail_fox'] }, enemy: { life: 1, spirits: ['lilypad_sage', 'shrinegate_golem'] } });
      // Both sides pass through the windows (plan R-A5): this test is about the block.
      s = applyAction(s, { type: 'goToCombat', player: 'player' }, QUIET);
      s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'token_wisp'), sp(s, 'player', 'ashtail_fox')] }, QUIET);
      const a = act(s, 'enemy', style);
      expect(a).toEqual({
        type: 'declareBlockers',
        player: 'enemy',
        blocks: { [sp(s, 'enemy', 'lilypad_sage')]: sp(s, 'player', 'token_wisp'), [sp(s, 'enemy', 'shrinegate_golem')]: sp(s, 'player', 'ashtail_fox') },
      });
      expect(applyAction(s, a, QUIET).winner).toBeNull();
    }
  });

  it("doesn't all-in attack into a defence that survives and swings back for lethal", () => {
    for (const style of STYLES) {
      let s = setup({
        active: 'enemy',
        enemy: { life: 3, spirits: ['token_wisp', 'ashtail_fox'] },
        player: { life: 1, spirits: ['lilypad_sage', 'shrinegate_golem', { defId: 'barkclad_ox', exhausted: true }] },
      });
      s = applyAction(s, { type: 'goToCombat', player: 'enemy' }, QUIET);
      const a = act(s, 'enemy', style);
      expect(a.type).toBe('declareAttackers');
      if (a.type === 'declareAttackers') expect(a.attackers.length).toBeLessThan(2);
    }
  });

  it('hand order does not change the cast choice on a crowded board (budget reaches every card)', () => {
    const hand = ['ember_flick', 'cinder_arrow', 'skyfire_comet', 'sparkcaller_imp', 'kilnborn_shaman', 'wildfire_wyrm'];
    for (const style of STYLES) {
      const picks = new Set<string>();
      for (const h of [hand, ['wildfire_wyrm', ...hand.slice(0, 5)], hand.slice().reverse()]) {
        const s = setup({
          active: 'enemy',
          enemy: { hand: h, shrines: Array(6).fill('shrine_ember'), spirits: Array(14).fill('token_pebble') },
          player: { spirits: Array(14).fill('token_pebble') },
        });
        const a = act(s, 'enemy', style);
        picks.add(a.type === 'cast' ? s.players.enemy.hand.find((c) => c.uid === a.uid)!.defId : a.type);
      }
      expect([...picks]).toEqual(['wildfire_wyrm']);
    }
  });

  it("doesn't peek at hidden random outcomes: decisions ignore the engine's RNG state", () => {
    // Emberhorn Ram's attack trigger pings a random enemy spirit; which one is decided by state.rng.
    const base = setup({
      active: 'enemy',
      enemy: { spirits: ['emberhorn_ram'] },
      player: { spirits: ['token_sprout', 'fernback_elk'] },
    });
    for (const style of STYLES) {
      const choices = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        let s: DuelState = { ...base, rng: seed * 7919 };
        s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
        choices.add(JSON.stringify(act(s, 'enemy', style)));
      }
      expect(choices.size).toBe(1);
    }
  });

  it('is deterministic and never throws (wrong player, ended duel)', () => {
    const s = setup({
      active: 'enemy',
      enemy: { hand: ['barkclad_ox', 'cinder_arrow'], shrines: ['shrine_bloom', 'shrine_ember', 'shrine_ember', 'shrine_bloom'], spirits: ['kindle_newt'] },
      player: { spirits: ['token_sprout', 'fernback_elk'] },
    });
    const a = chooseAiAction(s, 'enemy', 'midrange');
    expect(chooseAiAction(s, 'enemy', 'midrange')).toEqual(a);
    // Asked for the wrong side: still returns something without throwing.
    expect(() => chooseAiAction(s, 'player', 'midrange')).not.toThrow();
    const ended: DuelState = { ...s, phase: 'ended', winner: 'enemy' };
    expect(() => chooseAiAction(ended, 'enemy', 'aggro')).not.toThrow();
  });
});

describe('AI scenarios: v0.2 mechanics', () => {
  it('casts floating energy only when it enables a better cast this turn', () => {
    for (const style of STYLES) {
      // 3 shrines + Starpetal Offering (+3 energy of any element) = the 6 a Wildfire Wyrm needs.
      const s = setup({ active: 'enemy', enemy: { hand: ['pr_starpetal_offering', 'wildfire_wyrm'], shrines: Array(3).fill('shrine_ember') } });
      const r = runUntil(s, 'enemy', style, stopAtMainEnd);
      expect(castIds(s, 'enemy', r.actions)).toEqual(['pr_starpetal_offering', 'wildfire_wyrm']);
      expect(r.state.players.enemy.spirits.map((x) => x.defId)).toContain('wildfire_wyrm');
      // Nothing bigger to enable: the Offering stays in hand.
      const s2 = setup({ active: 'enemy', enemy: { hand: ['pr_starpetal_offering', 'kindle_newt'], shrines: Array(3).fill('shrine_ember') } });
      const r2 = runUntil(s2, 'enemy', style, stopAtMainEnd);
      expect(castIds(s2, 'enemy', r2.actions)).toEqual(['kindle_newt']);
      expect(r2.state.players.enemy.hand.map((c) => c.defId)).toEqual(['pr_starpetal_offering']);
    }
  });

  it('does not cast a dawn-sacrifice talisman into its own small board (The Hungering Standard)', () => {
    // Regression: the talisman's recurring sacrifice was priced like a spirit's (never itself),
    // so with one spirit it cost nothing and the AI fed its only spirit to it.
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        phase: 'main2',
        turn: 8,
        enemy: {
          hand: ['ec_mu_the_hungering_standard'],
          shrines: Array(4).fill('shrine_stone'),
          spirits: ['ec_st_ten_thousand_year_tortoise'],
        },
        player: { spirits: ['st_gatelion_guardian'] },
      });
      const r = runUntil(s, 'enemy', style, stopAtMainEnd);
      expect(castIds(s, 'enemy', r.actions), style).toEqual([]);
    }
  });

  it('plays a free energy talisman and uses its energy the same turn', () => {
    for (const style of STYLES) {
      const s = setup({ active: 'enemy', enemy: { hand: ['pr_everspring_peach', 'barkclad_ox'], shrines: Array(3).fill('shrine_bloom') } });
      const r = runUntil(s, 'enemy', style, stopAtMainEnd);
      expect(castIds(s, 'enemy', r.actions)).toEqual(['pr_everspring_peach', 'barkclad_ox']);
    }
  });

  it('counts ready talisman energy when choosing a shrine', () => {
    for (const style of STYLES) {
      // Tide shrine + Fivefold Prism + a new Shade shrine pay for the Stalker now; the dual enters exhausted.
      const s = setup({
        active: 'enemy',
        enemy: { hand: ['shrine_tide_shade', 'shrine_shade', 'nightshade_stalker'], shrines: ['shrine_tide'], talismans: ['ta_fivefold_prism'] },
      });
      expect(act(s, 'enemy', style)).toEqual({ type: 'playShrine', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'shrine_shade') });
    }
  });

  it('casts an anthem talisman for its board effect', () => {
    for (const style of STYLES) {
      const s = setup({ active: 'enemy', enemy: { hand: ['ta_warbanner_of_the_pyre'], shrines: Array(3).fill('shrine_ember'), spirits: ['kindle_newt'] } });
      expect(castIds(s, 'enemy', runUntil(s, 'enemy', style, stopAtMainEnd).actions)).toEqual(['ta_warbanner_of_the_pyre']);
    }
  });

  it('takes an extra turn when its attackers can use it, and saves it otherwise', () => {
    for (const style of STYLES) {
      const s = setup({ active: 'enemy', enemy: { hand: ['pr_second_moonrise'], shrines: ['shrine_tide', 'shrine_tide'], spirits: ['barkclad_ox', 'barkclad_ox'] }, player: { life: 14 } });
      const r = runUntil(s, 'enemy', style, (a) => a.type === 'endTurn');
      expect(castIds(s, 'enemy', r.actions)).toEqual(['pr_second_moonrise']);
      expect(r.state.active).toBe('enemy'); // its extra turn has begun
      expect(r.state.players.player.life).toBe(14 - 2 * powerOf('barkclad_ox'));
      // An empty board and an empty hand: nothing to do with an extra turn yet.
      const s2 = setup({ active: 'enemy', enemy: { hand: ['pr_second_moonrise'], shrines: ['shrine_tide', 'shrine_tide'] } });
      expect(castIds(s2, 'enemy', runUntil(s2, 'enemy', style, (a) => a.type === 'endTurn').actions)).toEqual([]);
    }
  });

  it('values a queued extra turn and plays through it (turns do not always alternate)', () => {
    const base: BuildSpec = { active: 'enemy', enemy: { spirits: ['barkclad_ox'], hand: ['kindle_newt'], shrines: ['shrine_ember'] }, player: { life: 14 } };
    const ctx = makeCtx(setup(base), 'enemy', 'midrange');
    expect(evaluate(setup({ ...base, enemy: { ...base.enemy, extraTurns: 1 } }), ctx)).toBeGreaterThan(evaluate(setup(base), ctx));
    for (const style of STYLES) {
      let s = setup({ ...base, enemy: { ...base.enemy, extraTurns: 1 } });
      const turns: PlayerId[] = [];
      for (let i = 0; i < 60 && s.phase !== 'ended' && turns.length < 3; i++) {
        s = applyAction(s, act(s, whoMustAct(s)!, style));
        for (const e of s.events) if (e.type === 'turnStart') turns.push(e.player);
      }
      expect(turns).toEqual(['enemy', 'player', 'enemy']);
    }
  });

  it('wheels when its own hand is empty and the opponent holds many cards, not to refill an empty hand', () => {
    const deck = Array(20).fill('kindle_newt');
    for (const style of STYLES) {
      const good = setup({
        active: 'enemy',
        enemy: { hand: ['pr_the_great_returning'], deck, shrines: Array(3).fill('shrine_tide') },
        player: { deck, hand: Array(6).fill('kindle_newt') },
      });
      expect(castIds(good, 'enemy', runUntil(good, 'enemy', style, (a) => a.type === 'endTurn').actions)).toEqual(['pr_the_great_returning']);
      const bad = setup({
        active: 'enemy',
        enemy: {
          hand: ['pr_the_great_returning', 'ancient_lilyback', 'ancient_lilyback', 'barkclad_ox', 'wildfire_wyrm', 'skyfin_koi'],
          deck,
          shrines: Array(3).fill('shrine_tide'),
        },
        player: { deck, hand: [] },
      });
      expect(castIds(bad, 'enemy', runUntil(bad, 'enemy', style, (a) => a.type === 'endTurn').actions)).toEqual([]);
    }
  });

  it('pays a sacrifice cost with a token, not with its best spirit', () => {
    for (const style of STYLES) {
      // Feed the Bonfire: sacrifice a spirit, 4 damage to an enemy spirit (kills the 3/3 Koi).
      const s = setup({
        active: 'enemy',
        enemy: { hand: ['em_feed_the_bonfire'], shrines: Array(3).fill('shrine_ember'), spirits: [{ defId: 'token_sprout', isToken: true }] },
        player: { spirits: ['skyfin_koi'] },
      });
      expect(act(s, 'enemy', style)).toEqual({
        type: 'cast',
        player: 'enemy',
        uid: uidIn(s, 'enemy', 'hand', 'em_feed_the_bonfire'),
        target: { kind: 'spirit', uid: sp(s, 'player', 'skyfin_koi') },
      });
      // Its only fodder is a 6/5 Wyrm and the target a 2/1: keep both.
      const s2 = setup({
        active: 'enemy',
        enemy: { hand: ['em_feed_the_bonfire'], shrines: Array(3).fill('shrine_ember'), spirits: ['wildfire_wyrm'] },
        player: { spirits: ['kindle_newt'] },
      });
      const r2 = runUntil(s2, 'enemy', style, stopAtMainEnd);
      expect(castIds(s2, 'enemy', r2.actions)).toEqual([]);
    }
  });

  it('never targets Veiled spirits and does not waste destroy effects on Everlasting spirits', () => {
    for (const style of STYLES) {
      const s = setup({
        active: 'enemy',
        enemy: { hand: ['shroud_of_ending'], shrines: Array(4).fill('shrine_shade') },
        player: { spirits: ['ec_st_ten_thousand_year_tortoise', 'ti_hazefin_shark', 'kindle_newt'] },
      });
      const a = act(s, 'enemy', style);
      if (a.type === 'cast') expect(a.target).toEqual({ kind: 'spirit', uid: sp(s, 'player', 'kindle_newt') });
      else expect(a.type).toBe('endTurn');
    }
  });

  it("doesn't trade-block a Whipcrack attacker that strikes first, but blocks it with a spirit that survives", () => {
    for (const style of STYLES) {
      const attack = (blockers: string[]) => {
        let s = setup({ active: 'enemy', enemy: { spirits: ['em_flameblade_duelist'] }, player: { spirits: blockers } });
        s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
        return applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'em_flameblade_duelist')] });
      };
      // A 2/1 would die before dealing damage to the 3/2 Whipcrack duelist.
      const s1 = attack(['kindle_newt']);
      expect(act(s1, 'player', style)).toEqual({ type: 'declareBlockers', player: 'player', blocks: {} });
      // A 3/4 survives the first strike and kills it.
      const s2 = attack(['fernback_elk']);
      expect(act(s2, 'player', style)).toEqual({
        type: 'declareBlockers',
        player: 'player',
        blocks: { [sp(s2, 'player', 'fernback_elk')]: sp(s2, 'enemy', 'em_flameblade_duelist') },
      });
    }
  });

  it('takes lethal past blockers that cannot block Phantom or Looming attackers', () => {
    for (const style of STYLES) {
      let s = setup({
        active: 'enemy',
        enemy: { spirits: ['ec_ti_sandghost_crab', 'ec_ti_sandghost_crab'] },
        player: { life: 4, spirits: ['barkclad_ox', 'barkclad_ox', 'barkclad_ox'] },
      });
      s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
      const a = act(s, 'enemy', style);
      expect(a.type === 'declareAttackers' && a.attackers.length).toBe(2);
      expect(applyAction(s, a).winner).toBe('enemy');
      // A Looming attacker can't be blocked by weaker spirits (the Elk and the Greenling have less power).
      const stalker = powerOf('ec_sh_hollowhorn_stalker');
      expect(powerOf('fernback_elk')).toBeLessThan(stalker);
      let d = setup({ active: 'enemy', enemy: { spirits: ['ec_sh_hollowhorn_stalker'] }, player: { life: stalker, spirits: ['fernback_elk', 'token_sprout'] } });
      d = applyAction(d, { type: 'goToCombat', player: 'enemy' });
      const b = act(d, 'enemy', style);
      expect(b).toEqual({ type: 'declareAttackers', player: 'enemy', attackers: [sp(d, 'enemy', 'ec_sh_hollowhorn_stalker')] });
      expect(applyAction(d, b).winner).toBe('enemy');
    }
  });

  it("doesn't attack an X/1 into a Nettle blocker", () => {
    for (const style of STYLES) {
      let s = setup({ active: 'enemy', enemy: { spirits: ['kindle_newt'] }, player: { spirits: ['ec_st_ironquill_hedgehog'] } });
      s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
      expect(act(s, 'enemy', style)).toEqual({ type: 'declareAttackers', player: 'enemy', attackers: [] });
    }
  });
});

describe('AI combat model (v0.2 keywords)', () => {
  const unit = (p: number, t: number, kw: Partial<Unit> = {}): Unit => ({
    uid: 'u',
    p,
    t,
    venom: false,
    overgrow: false,
    drift: false,
    air: false,
    quick: false,
    twin: false,
    ever: false,
    thorns: false,
    hit: kw.twin ? 2 * p : p,
    value: p + t,
    ...kw,
  });

  it('Whipcrack kills first; a first-step casualty deals no damage', () => {
    expect(clash(unit(3, 2, { quick: true }), unit(2, 1))).toEqual({ attackerDies: false, blockerDies: true, excess: 0 });
    expect(clash(unit(2, 1), unit(3, 2, { quick: true }))).toEqual({ attackerDies: true, blockerDies: false, excess: 0 });
    // Both Whipcrack: simultaneous again.
    expect(clash(unit(2, 2, { quick: true }), unit(2, 2, { quick: true }))).toEqual({ attackerDies: true, blockerDies: true, excess: 0 });
    // Without first strikers: the old simultaneous trade.
    expect(clash(unit(2, 2), unit(2, 2))).toEqual({ attackerDies: true, blockerDies: true, excess: 0 });
  });

  it('Shears deals damage twice; Nettle pricks back; Everlasting never falls to damage', () => {
    // 2/2 Shears vs 0/4: 2 + 2 = 4 damage.
    expect(clash(unit(2, 2, { twin: true }), unit(0, 4)).blockerDies).toBe(true);
    expect(clash(unit(2, 2), unit(0, 4)).blockerDies).toBe(false);
    // Shears vs a 2/2: kills it in the first step and takes nothing.
    expect(clash(unit(2, 2, { twin: true }), unit(2, 2))).toEqual({ attackerDies: false, blockerDies: true, excess: 0 });
    // Nettle: a 2/1 attacker dies to a 0/5 Nettle blocker; a Shears 2/2 takes two pricks.
    expect(clash(unit(2, 1), unit(0, 5, { thorns: true })).attackerDies).toBe(true);
    expect(clash(unit(2, 2, { twin: true }), unit(0, 5, { thorns: true })).attackerDies).toBe(true);
    expect(clash(unit(2, 2), unit(0, 5, { thorns: true })).attackerDies).toBe(false);
    // Everlasting: survives lethal damage and Blightsting.
    expect(clash(unit(6, 6), unit(1, 2, { ever: true })).blockerDies).toBe(false);
    expect(clash(unit(1, 1, { venom: true }), unit(1, 2, { ever: true })).blockerDies).toBe(false);
    // Overgrow through a quick kill: everything left goes to the player in the second step.
    expect(clash(unit(3, 3, { overgrow: true }), unit(1, 1)).excess).toBe(2);
    expect(clash(unit(3, 3, { overgrow: true, twin: true }), unit(1, 1)).excess).toBe(2 + 3);
  });

  it('models the default Rake with Everlasting blockers in no kill set (R-K7, K1-03)', () => {
    // A 4/4 into an Everlasting 3/3 (cost 2) and a 2/2 (cost 1): the 2/2 falls, not a wasted 4 on the 3/3.
    const ever = unit(3, 3, { ever: true, cost: 2 });
    const newt = unit(2, 2, { cost: 1 });
    expect(modelRake(4, [3, 2], [ever, newt], false)).toEqual({ split: [0, 4], toPlayer: 0 });
    expect(thicketClash(unit(4, 4), [ever, newt]).blockersDie).toEqual([false, true]);
    // Overgrow: the Everlasting blocker takes its lethal only when the player gets the rest.
    expect(modelRake(6, [3, 2], [ever, newt], true)).toEqual({ split: [3, 2], toPlayer: 1 });
    expect(modelRake(5, [3, 2], [ever, newt], true)).toEqual({ split: [0, 5], toPlayer: 0 });
    // The leftover goes on it only when no survivor without Nettle can take it; before a Nettle survivor (K103-R2).
    expect(modelRake(1, [3, 4], [ever, unit(0, 4, { cost: 1 })], false)).toEqual({ split: [0, 1], toPlayer: 0 });
    expect(modelRake(1, [3, 4], [ever, unit(0, 4, { cost: 1, thorns: true })], false)).toEqual({ split: [1, 0], toPlayer: 0 });
    expect(modelRake(1, [3], [ever], false)).toEqual({ split: [1], toPlayer: 0 });
    // A 3/1 into a Nettle 0/4 and an Everlasting 0/4: no prick, so the 3/1 lives.
    expect(thicketClash(unit(3, 1), [unit(0, 4, { cost: 1, thorns: true }), unit(0, 4, { cost: 3, ever: true })]).attackerDies).toBe(false);
  });

  it('guaranteed damage counts Shears twice and Phantom/Looming past blockers that cannot block them', () => {
    const wall = { air: false, t: 5, p: 1 };
    expect(guaranteedDamage([{ p: 2, drift: false, overgrow: false }], [wall])).toBe(0);
    expect(guaranteedDamage([{ p: 2, drift: false, overgrow: false, phantom: true }], [wall])).toBe(2);
    expect(guaranteedDamage([{ p: 4, drift: false, overgrow: false, dread: 4 }], [wall])).toBe(4);
    expect(guaranteedDamage([{ p: 4, drift: false, overgrow: false, dread: 4 }], [{ air: false, t: 5, p: 4 }])).toBe(0);
    // Shears: an unblocked 3-power spirit deals 6.
    expect(guaranteedDamage([{ p: 6, drift: false, overgrow: false }, { p: 1, drift: false, overgrow: false }], [wall])).toBe(1);
  });
});

/**
 * Headroom on CI (where CI is set) for the single-decision bounds that GitHub's runners measured
 * near or over 250 ms. The AI reads no clock, so the work is the same on every machine; the
 * runners are slower and noisier than the quiet 4-core machine the bounds were set on (on the
 * slow runs, the seeded fuzz's p99 was about 2x that machine's). Local runs keep 250 ms; the
 * engine benches get 3x on CI (fuzz.abilities.test.ts).
 */
const CI_SLACK = process.env.CI ? 2 : 1;

describe('AI performance', () => {
  it('stays under 250 ms per decision on a huge board (15 v 15 spirits, 10-card hand)', () => {
    const mine = ['barkclad_ox', 'fernback_elk', 'sparkcaller_imp', 'token_sprout', 'token_sprout', 'mistveil_swan', 'kindle_newt', 'gloomcap_mite',
      'granite_tortoise', 'stonehide_buffalo', 'emberhorn_ram', 'token_pebble', 'token_pebble', 'pyre_wraith', 'skyfin_koi'];
    const theirs = ['ancient_lilyback', 'dewmoss_sprite', 'token_sprout', 'token_sprout', 'token_sprout', 'nightshade_stalker', 'lantern_monk',
      'shrinegate_golem', 'barkclad_ox', 'mistveil_swan', 'token_wisp', 'kindle_newt', 'peakwarden_colossus', 'token_cinder', 'fernback_elk'];
    const hand = ['sparkcaller_imp', 'kilnborn_shaman', 'cinder_arrow', 'ember_flick', 'shroud_of_ending', 'receding_wave', 'drums_of_the_pyre',
      'sap_surge', 'hundredfold_bloom', 'molten_verdict'];
    const shrines = ['shrine_ember', 'shrine_ember', 'shrine_ember', 'shrine_shade', 'shrine_shade', 'shrine_bloom', 'shrine_bloom', 'shrine_tide',
      'shrine_ember_stone', 'shrine_shade_ember'];
    const s = setup({ active: 'enemy', enemy: { spirits: mine, hand, shrines }, player: { spirits: theirs, hand: ['ember_flick'] } });
    const timed = (st: DuelState, p: PlayerId, style: AiStyle): number => {
      const t0 = performance.now();
      act(st, p, style);
      return performance.now() - t0;
    };
    const times: number[] = [];
    for (const style of STYLES) times.push(timed(s, 'enemy', style));
    const c = applyAction(s, { type: 'goToCombat', player: 'enemy' }, QUIET);
    for (const style of STYLES) times.push(timed(c, 'enemy', style));
    const attackers = c.players.enemy.spirits.filter((x) => !x.defId.includes('pebble')).map((x) => x.uid);
    const b = applyAction(c, { type: 'declareAttackers', player: 'enemy', attackers }, QUIET);
    for (const style of STYLES) times.push(timed(b, 'player', style));
    console.log(`[ai perf] huge board decisions: ${times.map((t) => t.toFixed(1)).join(', ')} ms`);
    for (const t of times) expect(t).toBeLessThan(250);
  });

  it('stays under 250 ms per decision on a huge v0.2 board (talismans, pool, new keywords and mythics in hand)', () => {
    const mine = ['ec_em_twinlance_outrider', 'em_flameblade_duelist', 'ec_st_ten_thousand_year_tortoise', 'ec_ti_sandghost_crab', 'ec_sh_hollowhorn_stalker',
      'ec_st_ironquill_hedgehog', 'ec_em_coalknuckle_brawler', 'ec_sh_ninelife_gravecat', 'ti_hazefin_shark', 'st_ninthgate_bladewarden', 'barkclad_ox',
      'token_sprout', 'token_sprout', 'em_sunflare_tiger', 'ec_bl_bramblecoat_sloth'];
    const theirs = ['ec_em_twinlance_outrider', 'ec_bl_bramblecoat_sloth', 'ec_sh_ninelife_gravecat', 'em_cinderjaw_tyrant', 'ti_moonwake_tidemother',
      'ec_ti_sandghost_crab', 'fernback_elk', 'token_sprout', 'token_sprout', 'ec_sh_hollowhorn_stalker', 'ec_st_ironquill_hedgehog', 'kindle_newt',
      'st_ninthgate_bladewarden', 'skyfin_koi', 'granite_tortoise'];
    const hand = ['pr_starpetal_offering', 'pr_second_moonrise', 'pr_the_great_returning', 'em_feed_the_bonfire', 'sh_moongate_bargain', 'ta_fivefold_prism',
      'ta_warbanner_of_the_pyre', 'wildfire_wyrm', 'cinder_arrow', 'shroud_of_ending'];
    const shrines = ['shrine_ember', 'shrine_ember', 'shrine_tide', 'shrine_shade', 'shrine_shade', 'shrine_tide_shade', 'shrine_shade_ember', 'shrine_stone'];
    const s = setup({
      active: 'enemy',
      enemy: { spirits: mine, hand, shrines, talismans: ['pr_shard_of_the_noon_sun', 'ta_emberglass_alembic', 'ta_web_of_last_breaths'], pool: ['any', 'ember'] },
      player: { spirits: theirs, hand: ['ember_flick'], talismans: ['ta_doorstone_of_welcome', 'ta_warbanner_of_the_pyre'] },
    });
    const timed = (st: DuelState, p: PlayerId, style: AiStyle): number => {
      const t0 = performance.now();
      act(st, p, style);
      return performance.now() - t0;
    };
    const times: number[] = [];
    for (const style of STYLES) times.push(timed(s, 'enemy', style));
    const c = applyAction(s, { type: 'goToCombat', player: 'enemy' });
    for (const style of STYLES) times.push(timed(c, 'enemy', style));
    const attackers = c.players.enemy.spirits.filter((x) => !x.defId.includes('hedgehog')).map((x) => x.uid);
    const b = applyAction(c, { type: 'declareAttackers', player: 'enemy', attackers });
    if (b.phase === 'declareBlockers') for (const style of STYLES) times.push(timed(b, 'player', style));
    console.log(`[ai perf] huge v0.2 board decisions: ${times.map((t) => t.toFixed(1)).join(', ')} ms`);
    // About 70-95 ms here; 127-261 ms on CI (the attack plan, aggro, is the slowest).
    for (const t of times) expect(t).toBeLessThan(250 * CI_SLACK);
  });
});

/** Draftable cards (spirits, rites, talismans; mythics and Echoes included) of at most these elements. */
function cardsOf(pair: readonly Element[]): CardDef[] {
  return CARDS.filter((c) => !c.token && !c.basic && c.type !== 'shrine' && c.elements.every((e) => pair.includes(e)));
}

/**
 * A random two-element deck from all content: 15 spells (one mythic, one talisman,
 * mythics capped at 1 copy and others at 3), the pair's dual shrines and 11 basics.
 * `extra` cards are added on top (e.g. the extra-turn and wheel mythics).
 */
function randomDeck(rng: Rng, extra: string[] = []): { deck: string[]; pair: Element[] } {
  const a = rng.pick(ELEMENTS);
  const b = rng.pick(ELEMENTS.filter((e) => e !== a));
  const pair: Element[] = [a, b];
  const pool = cardsOf(pair);
  const deck: string[] = [...extra];
  const count = new Map<string, number>();
  for (const id of extra) count.set(id, (count.get(id) ?? 0) + 1);
  const add = (c: CardDef): void => {
    const n = count.get(c.id) ?? 0;
    if (n >= (c.rarity === 'mythic' ? 1 : 3)) return;
    count.set(c.id, n + 1);
    deck.push(c.id);
  };
  const mythics = pool.filter((c) => c.rarity === 'mythic');
  const talismans = pool.filter((c) => c.type === 'talisman');
  if (mythics.length) add(rng.pick(mythics));
  if (talismans.length) add(rng.pick(talismans));
  for (let i = 0; deck.length < 15 + extra.length && i < 500; i++) add(rng.pick(pool));
  for (const d of CARDS) if (d.type === 'shrine' && !d.basic && d.elements.length === 2 && d.elements.every((e) => pair.includes(e))) deck.push(d.id);
  for (let i = 0; i < 6; i++) deck.push(`shrine_${a}`);
  for (let i = 0; i < 5; i++) deck.push(`shrine_${b}`);
  return { deck, pair };
}

describe('AI self-play fuzz', () => {
  it('80 AI-vs-AI duels with random decks of all content (talismans, mythics, new keywords) stay legal and fast', () => {
    const rng = new Rng(2026);
    const times: number[] = [];
    const events: Record<string, number> = {};
    const N = 80;
    for (let i = 0; i < N; i++) {
      // Every 4th duel, one seat also gets the extra-turn and wheel mythics (a Tide deck can cast them).
      const extra = i % 4 === 0 ? ['pr_second_moonrise', 'pr_the_great_returning', 'pr_starpetal_offering'] : [];
      const p = randomDeck(rng, extra);
      const e = randomDeck(rng);
      const r = playDuel({
        seed: 31337 + i * 101,
        playerOpponent: OPPONENTS[0].id,
        enemyOpponent: OPPONENTS[1].id,
        first: i % 2 === 0 ? 'player' : 'enemy',
        relics: false,
        playerDeck: p.deck,
        enemyDeck: e.deck,
        playerStyle: STYLES[i % 3],
        enemyStyle: STYLES[(i + 1) % 3],
        maxActions: 3000,
      });
      if (r.illegal) throw new Error(`duel ${i}: illegal action ${JSON.stringify(r.illegal)}`);
      expect(r.final.phase).toBe('ended');
      for (const t of r.decisionMs) times.push(t);
      for (const [k, v] of Object.entries(r.eventCounts)) events[k] = (events[k] ?? 0) + v;
    }
    times.sort((x, y) => x - y);
    const median = times[Math.floor(times.length / 2)];
    const max = times[times.length - 1];
    console.log(`[ai fuzz v0.2] ${N} duels, ${times.length} decisions; median ${median.toFixed(2)} ms, max ${max.toFixed(1)} ms; events ${JSON.stringify(events)}`);
    expect(median).toBeLessThan(30);
    expect(max).toBeLessThan(250);
    // The AI actually uses the new mechanics.
    for (const k of ['talismanArrived', 'energyAdded', 'search', 'extraTurn', 'wheel']) expect(events[k] ?? 0, k).toBeGreaterThan(0);
  }, 300_000);

  it('120 seeded AI-vs-AI duels finish with only legal actions, quickly', () => {
    const ids = OPPONENTS.map((o) => o.id);
    const times: number[] = [];
    let maxActions = 0;
    let totalActions = 0;
    let sims = 0;
    const faults0 = aiFaults.count;
    const N = 120;
    for (let i = 0; i < N; i++) {
      // Deterministic pseudo-random pairing.
      const a = ids[(i * 7 + 3) % ids.length];
      const b = ids[(i * 11 + 5 + Math.floor(i / ids.length)) % ids.length];
      const r = playDuel({ seed: 9000 + i * 31, playerOpponent: a, enemyOpponent: b, first: i % 2 === 0 ? 'player' : 'enemy', maxActions: 3000 });
      if (r.illegal) throw new Error(`duel ${i} (${a} vs ${b}): illegal action ${JSON.stringify(r.illegal)}`);
      expect(r.final.phase).toBe('ended');
      expect(r.actions).toBeLessThan(3000);
      maxActions = Math.max(maxActions, r.actions);
      totalActions += r.actions;
      sims += r.metrics.sims;
      expect(r.metrics.faults).toBe(0);
      expect(r.decisionRows).toHaveLength(r.decisionMs.length);
      for (const t of r.decisionMs) times.push(t);
    }
    times.sort((x, y) => x - y);
    const median = times[Math.floor(times.length / 2)];
    const p99 = times[Math.floor(times.length * 0.99)];
    const max = times[times.length - 1];
    console.log(
      `[ai fuzz] ${N} duels, ${times.length} decisions; median ${median.toFixed(2)} ms, p99 ${p99.toFixed(2)} ms, max ${max.toFixed(1)} ms; ` +
        `actions per duel ${(totalActions / N).toFixed(1)} (most ${maxActions}); sims per decision ${(sims / times.length).toFixed(1)}`,
    );
    expect(median).toBeLessThan(30);
    // The slowest decision is a main-1 combat check on a crowded board (duel 83: 61 v 25
    // spirits, 136 sims), about 135-160 ms here. On CI this max was 218-388 ms on the commits
    // up to a353c46, against 170-210 ms here (CI_SLACK above).
    expect(max).toBeLessThan(250 * CI_SLACK);
    // Plan 2.5 / 8.4: every action either seat sends (pass and choice answers included) stays within 130 per duel.
    expect(totalActions / N).toBeLessThanOrEqual(130);
    expect(aiFaults.count).toBe(faults0);
  }, 300_000);
});

// ---------------------------------------------------------------------------
// No peek, no leak (plan 4.5, 8.3 WP-07)
// ---------------------------------------------------------------------------

const otherSeat = (p: PlayerId): PlayerId => (p === 'player' ? 'enemy' : 'player');
const DUEL_DECK = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? 'kindle_newt' : 'shrine_ember'));
/** Cards that can stand in for a hidden hand or deck: every non-token card. */
const ANY_CARD = CARDS.filter((c) => !c.token).map((c) => c.id);

/** One AI decision watched by the spy: what it called, for whom. */
function spied(s: DuelState, who: PlayerId, style: AiStyle): { trace: AiTrace; calls: string[]; planAttack: number } {
  spy.calls = [];
  spy.planAttack = 0;
  spy.on = true;
  try {
    const trace = chooseAiActionTraced(s, who, style);
    return { trace, calls: spy.calls.slice(), planAttack: spy.planAttack };
  } finally {
    spy.on = false;
  }
}

/** A position where the enemy seat (the AI) must act, the human seat's hidden cards to be varied. */
interface Position {
  s: DuelState;
  style: AiStyle;
  kind: string;
}

function kindOf(s: DuelState): string {
  const c = s.choices[0];
  if (c) return c.kind;
  if (s.priority === 'enemy') {
    if (s.bud.length > 0) return s.bud[s.bud.length - 1].source.kind === 'trigger' ? 'ability' : 'item';
    if (s.resume !== null) return 'trigger-say';
    if (s.phase === 'rustle' && s.active === 'player') return 'rustle-defend';
    return s.phase;
  }
  return s.phase;
}

/**
 * Steps a seeded AI-vs-AI duel (real engine, no assumed passes, so the engine stops for each
 * seat where it holds options) and calls `visit` at every state where the enemy seat must act.
 */
function walkDuel(seed: number, decks: { player: string[]; enemy: string[] }, styles: Record<PlayerId, AiStyle>, visit: (s: DuelState) => void, maxActions = 500): void {
  let s = createDuel({
    seed,
    playerDeck: decks.player,
    enemyDeck: decks.enemy,
    playerLife: 20,
    enemyLife: 20,
    playerRelics: [],
    enemyRelics: [],
    first: seed % 2 === 0 ? 'player' : 'enemy',
    freeMulligans: 1,
  });
  for (let i = 0; i < maxActions && s.phase !== 'ended'; i++) {
    const who = whoMustAct(s)!;
    if (who === 'enemy') visit(s);
    s = applyAction(s, chooseAiAction(s, who, styles[who]));
  }
}

/** The human seat's hand and deck replaced by random cards (same uids, same counts): what the AI can't see. */
function withHiddenCards(s: DuelState, rng: Rng): DuelState {
  const ps = s.players.player;
  const swap = (cs: typeof ps.hand) => cs.map((c) => ({ ...c, defId: rng.pick(ANY_CARD) }));
  return { ...s, players: { ...s.players, player: { ...ps, hand: swap(ps.hand), deck: rng.shuffle(swap(ps.deck)) } } };
}

const handOf = (rng: Rng, n: number): string[] => Array.from({ length: n }, () => rng.pick(ANY_CARD));
const pickSome = <T,>(rng: Rng, xs: readonly T[], min: number): T[] => {
  const out = xs.filter(() => rng.next() < 0.5);
  for (const x of xs) if (out.length < min && !out.includes(x)) out.push(x);
  return out;
};

/** Constructed positions with open AI choices (order, aim, stake) and Rustle defences, randomised. */
function constructedPositions(rng: Rng): Position[] {
  const out: Position[] = [];
  const style = (): AiStyle => rng.pick(STYLES);
  const SMALL = ['kindle_newt', 'dewmoss_sprite', 'lantern_monk', 'ec_ti_veilfin_minnow', 'mistveil_swan'];
  const BIG = ['peakwarden_colossus', 'barkclad_ox', 'bl_burlhide_rhino', 'st_ledgehorn_goat', 'granite_tortoise'];
  for (let i = 0; i < 14; i++) {
    // Order: a 1-damage sweeper kills Perennial cards and a recall beside Barrowlight Necromancer (R-G8).
    const falling = pickSome(rng, ['ec_sh_ninelife_gravecat', 'ec_bl_hedgerow_rose', 'ec_ti_foamborn_pilgrim', 'sh_restless_revenant'], 1);
    let s = setup({
      active: 'player',
      player: { hand: ['em_sparkfall_drizzle', ...handOf(rng, 1 + (i % 4))], shrines: ['shrine_ember', 'shrine_ember'], spirits: pickSome(rng, SMALL, 0), deck: DUEL_DECK },
      enemy: { spirits: [...falling, 'ec_sh_barrowlight_necromancer', ...pickSome(rng, BIG, 0)], graveyard: pickSome(rng, ['kindle_newt', 'ashtail_fox', 'barkclad_ox'], 1), deck: DUEL_DECK },
    });
    s = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'em_sparkfall_drizzle') }, { assumePass: 'player' });
    if (s.choices[0]?.player === 'enemy') out.push({ s, style: style(), kind: 'order' });
  }
  for (let i = 0; i < 14; i++) {
    // Aim: Whetclaw Badger's target bounced, two or more friendly spirits left (R-G9).
    const mine = ['kindle_newt', ...pickSome(rng, [...SMALL.slice(1), ...BIG], 2)];
    let s = setup({
      active: 'enemy',
      player: { hand: ['receding_wave', ...handOf(rng, i % 4)], shrines: ['shrine_tide', 'shrine_tide'], spirits: pickSome(rng, BIG, 0), deck: DUEL_DECK },
      enemy: { hand: ['ec_st_whetclaw_badger'], shrines: ['shrine_stone', 'shrine_stone', 'shrine_stone', 'shrine_stone'], spirits: mine, deck: DUEL_DECK },
    });
    const newt = uidIn(s, 'enemy', 'spirits', 'kindle_newt');
    s = applyAction(s, { type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'ec_st_whetclaw_badger'), target: spiritRef(newt) });
    s = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'receding_wave'), target: spiritRef(newt) }, { assumePass: 'player' });
    if (s.choices[0]?.kind === 'aim') out.push({ s, style: style(), kind: 'aim' });
  }
  for (let i = 0; i < 14; i++) {
    // Stake: the enemy's Cinder Arrow facing the human's What the Heron Asks (R-N3).
    let s = setup({
      active: 'enemy',
      enemy: { hand: ['cinder_arrow', ...pickSome(rng, ['molten_verdict', 'ember_flick', 'barkclad_ox'], 0)], shrines: Array(4 + (i % 3)).fill('shrine_ember'), spirits: pickSome(rng, BIG, 0), deck: DUEL_DECK },
      player: { life: 3 + i, hand: ['bd_what_the_heron_asks', ...handOf(rng, i % 3)], shrines: ['shrine_tide', 'shrine_tide'], spirits: pickSome(rng, SMALL, 1), deck: DUEL_DECK },
    });
    const target: TargetRef = rng.next() < 0.5 ? { kind: 'player', player: 'player' } : spiritRef(s.players.player.spirits[0].uid);
    s = applyAction(s, { type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'cinder_arrow'), target });
    s = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'bd_what_the_heron_asks'), target: { kind: 'bud', id: s.bud[0].id } });
    for (let k = 0; k < 6 && s.priority !== null && s.choices.length === 0; k++) s = applyAction(s, { type: 'pass', player: s.priority });
    if (s.choices[0]?.kind === 'stake') out.push({ s, style: style(), kind: 'stake' });
  }
  for (let i = 0; i < 14; i++) {
    // Rustle, defending: the human goes to combat; the enemy holds a Windsown answer (4.2's greedy prediction).
    let s = setup({
      active: 'player',
      player: { spirits: pickSome(rng, [...SMALL, ...BIG], 1), hand: handOf(rng, 1 + (i % 3)), deck: DUEL_DECK },
      enemy: {
        spirits: pickSome(rng, [...SMALL, ...BIG], 0),
        hand: pickSome(rng, ['cinder_arrow', 'st_gatelion_guardian', 'ember_flick', 'fernback_elk'], 1),
        shrines: ['shrine_ember', 'shrine_ember', 'shrine_stone', 'shrine_bloom', 'shrine_bloom'],
        deck: DUEL_DECK,
      },
    });
    s = applyAction(s, { type: 'goToCombat', player: 'player' }, { assumePass: 'player' });
    if (kindOf(s) === 'rustle-defend') out.push({ s, style: style(), kind: 'rustle-defend' });
  }
  return out;
}

/** 200+ positions: constructed choices and Rustle defences, then self-play positions of random decks. */
function noPeekPositions(): Position[] {
  const rng = new Rng(4545);
  const out = constructedPositions(rng);
  for (let i = 0; out.length < 220 && i < 40; i++) {
    const p = randomDeck(rng);
    const e = randomDeck(rng);
    const styles = { player: STYLES[i % 3], enemy: STYLES[(i + 1) % 3] };
    let k = 0;
    walkDuel(7100 + i * 13, { player: p.deck, enemy: e.deck }, styles, (s) => {
      const kind = kindOf(s);
      const rare = kind !== 'main1' && kind !== 'main2' && kind !== 'mulligan';
      if ((rare && k % 2 === 0) || k % 9 === 0) out.push({ s, style: styles.enemy, kind });
      k++;
    });
  }
  return out;
}

describe('AI no peek, no leak (plan 4.5)', () => {
  let positions: Position[] = [];
  beforeAll(() => {
    positions = noPeekPositions();
  });
  afterEach(() => {
    spy.on = false;
    vi.restoreAllMocks();
  });

  it('builds 200+ positions, with order, aim and stake choices and Rustle defences among them', () => {
    expect(positions.length).toBeGreaterThanOrEqual(200);
    const kinds = new Map<string, number>();
    for (const p of positions) kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + 1);
    console.log(`[no peek] ${positions.length} positions: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}`);
    for (const k of ['order', 'aim', 'stake', 'rustle-defend', 'declareAttackers', 'declareBlockers']) expect(kinds.get(k) ?? 0, k).toBeGreaterThanOrEqual(5);
  });

  it("never lists the human's actions or options, and no simulation checks anyone's options (the spy)", () => {
    let own = 0;
    for (const { s, style } of positions) {
      for (const who of ['enemy', 'player'] as const) {
        // The AI decides for the enemy seat; it also plays the human seat in self-play, from that seat's side.
        if (who === 'player' && whoMustAct(s) !== 'player') continue;
        const r = spied(s, who, style);
        const human = otherSeat(who);
        expect(r.calls.filter((c) => c === `getLegalActions:${human}` || c === `hasOptions:${human}`), JSON.stringify(r.trace.action)).toEqual([]);
        // R-A5: inside `assumePass: 'both'` neither player's options (or block-step wake) are checked.
        expect(r.calls.filter((c) => c.startsWith('optionsCheck:'))).toEqual([]);
        if (r.calls.includes(`getLegalActions:${who}`)) own++;
        if (r.trace.row === 'rustle-defend') expect(r.planAttack).toBe(0);
      }
    }
    // The spy is wired: the AI did list its own actions and ran 'both' simulations under the hook.
    expect(own).toBeGreaterThan(100);
    expect(spy.bothSims).toBeGreaterThan(1000);
  }, 120_000);

  it("gives the same answer and sim count whatever the human holds (hand and deck)", () => {
    const rng = new Rng(777);
    let compared = 0;
    for (const { s, style, kind } of positions) {
      const base = chooseAiActionTraced(s, 'enemy', style);
      expect(base.fault, kind).toBe(false);
      for (let v = 0; v < 2; v++) {
        const t = chooseAiActionTraced(withHiddenCards(s, rng), 'enemy', style);
        expect({ kind, action: t.action, sims: t.sims, row: t.row }).toEqual({ kind, action: base.action, sims: base.sims, row: base.row });
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(400);
  }, 120_000);

  it('response and choice decisions use deterministic sim caps: the same position, the same answer and sim count', () => {
    for (const { s, style } of positions) {
      const a = chooseAiActionTraced(s, 'enemy', style);
      const b = chooseAiActionTraced(structuredClone(s), 'enemy', style);
      expect(b).toEqual(a);
    }
  });

  it('reads no clock outside its timing log: with a faked clock, answers are identical', () => {
    const sample = positions.filter((_, i) => i % 4 === 0);
    const real = sample.map(({ s, style }) => chooseAiActionTraced(s, 'enemy', style));
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 997_331));
    vi.spyOn(Date, 'now').mockImplementation(() => (t += 86_400_000));
    const faked = sample.map(({ s, style }) => chooseAiActionTraced(s, 'enemy', style));
    vi.restoreAllMocks();
    expect(faked).toEqual(real);
    // And by source: only selfplay.ts (the timing log) and the sims read a clock.
    const dir = new URL('.', import.meta.url);
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.ts') || f.endsWith('.test.ts') || f.endsWith('.sim.ts') || f === 'selfplay.ts') continue;
      // Code only: comments may name what the code never does.
      const src = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(src, f).not.toMatch(/performance\s*\.\s*now|Date\s*\.\s*now|new\s+Date\b|setTimeout|setInterval|Math\.random/);
    }
  });
});

describe('AI performance at 7v7 (plan 2.5, 8.4)', () => {
  it('p95 <= 100 ms and every decision <= 250 ms in Node, order searches included', () => {
    const rng = new Rng(9090);
    const SPIRITS = ['barkclad_ox', 'fernback_elk', 'sparkcaller_imp', 'mistveil_swan', 'kindle_newt', 'gloomcap_mite', 'granite_tortoise', 'emberhorn_ram',
      'pyre_wraith', 'skyfin_koi', 'nightshade_stalker', 'lantern_monk', 'peakwarden_colossus', 'ec_bl_mossback_silverback', 'st_gatelion_guardian',
      'ec_sh_barrowlight_necromancer', 'ec_em_lanternfair_juggler', 'sh_mournscarab', 'bd_where_the_bees_winter', 'pillar_sage'];
    const HAND = ['cinder_arrow', 'ember_flick', 'molten_verdict', 'ti_pearl_shroud', 'bd_the_bell_left_unrung', 'bd_lost_among_the_reeds', 'receding_wave',
      'st_gatelion_guardian', 'kilnborn_shaman', 'barkclad_ox', 'shroud_of_ending', 'sap_surge'];
    const SHRINES = ['shrine_ember', 'shrine_ember', 'shrine_tide', 'shrine_shade', 'shrine_stone', 'shrine_bloom', 'shrine_ember_stone'];
    const times: number[] = [];
    const timed = (s: DuelState, who: PlayerId, style: AiStyle): Action => {
      const t0 = performance.now();
      const a = chooseAiAction(s, who, style);
      times.push(performance.now() - t0);
      expect(validateAction(s, a)).toBeNull();
      return a;
    };
    for (let i = 0; i < 8; i++) {
      const style = STYLES[i % 3];
      const pick7 = () => Array.from({ length: 7 }, () => rng.pick(SPIRITS));
      const side = () => ({ spirits: pick7(), hand: Array.from({ length: 6 }, () => rng.pick(HAND)), shrines: SHRINES, deck: DUEL_DECK, talismans: ['bd_bone_wind_chime'] });
      const s = setup({ active: 'enemy', enemy: side(), player: side() });
      // Main phase, attack, the human's attack into it (blocks), and a say on the human's turn.
      timed(s, 'enemy', style);
      const c = applyAction(s, { type: 'goToCombat', player: 'enemy' }, QUIET);
      if (whoMustAct(c) === 'enemy') timed(c, 'enemy', style);
      const h = { ...s, active: 'player' as const };
      const hc = applyAction(h, { type: 'goToCombat', player: 'player' }, { assumePass: 'player' });
      if (whoMustAct(hc) === 'enemy') timed(hc, 'enemy', style);
      const atk = applyAction(h, { type: 'goToCombat', player: 'player' }, QUIET);
      const att = applyAction(atk, { type: 'declareAttackers', player: 'player', attackers: atk.players.player.spirits.map((x) => x.uid).slice(0, 4) }, { assumePass: 'player' });
      if (whoMustAct(att) === 'enemy') timed(att, 'enemy', style);
    }
    // Order searches at 7v7: four distinct rows (24 orders) beside three survivors a side.
    for (let i = 0; i < 6; i++) {
      let s = setup({
        active: 'player',
        player: { hand: ['em_sparkfall_drizzle'], shrines: ['shrine_ember', 'shrine_ember'], spirits: ['peakwarden_colossus', 'barkclad_ox', 'granite_tortoise', 'bl_burlhide_rhino', 'st_ledgehorn_goat', 'skyfin_koi', 'fernback_elk'], deck: DUEL_DECK },
        enemy: {
          spirits: ['ec_sh_ninelife_gravecat', 'ec_bl_hedgerow_rose', 'sh_restless_revenant', 'ec_sh_barrowlight_necromancer', 'peakwarden_colossus', 'barkclad_ox', 'granite_tortoise'],
          graveyard: ['kindle_newt', 'ashtail_fox'],
          hand: ['cinder_arrow', 'molten_verdict'],
          shrines: SHRINES,
          deck: DUEL_DECK,
        },
      });
      s = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'em_sparkfall_drizzle') }, { assumePass: 'player' });
      // It holds Windsown cards, so it first gets a say on the sweeper (timed too).
      for (let k = 0; k < 4 && s.choices.length === 0 && s.priority === 'enemy'; k++) s = applyAction(s, timed(s, 'enemy', STYLES[i % 3]), { assumePass: 'player' });
      expect(s.choices[0]).toMatchObject({ kind: 'order', player: 'enemy' });
      const t = chooseAiActionTraced(s, 'enemy', STYLES[i % 3]);
      expect(t.sims).toBeGreaterThan(6);
      timed(s, 'enemy', STYLES[i % 3]);
    }
    times.sort((x, y) => x - y);
    const p95 = times[Math.floor(times.length * 0.95)];
    const max = times[times.length - 1];
    console.log(`[ai perf 7v7] ${times.length} decisions: median ${times[Math.floor(times.length / 2)].toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms`);
    expect(times.length).toBeGreaterThanOrEqual(30);
    expect(p95).toBeLessThanOrEqual(100);
    expect(max).toBeLessThanOrEqual(250);
  });
});
