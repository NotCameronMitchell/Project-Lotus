import { beforeAll, describe, expect, it } from 'vitest';
import { CARDS, initGameDb, OPPONENTS } from '../data';
import { applyAction, createDuel, ELEMENTS, validateAction, whoMustAct } from '../engine';
import type { Action, AiStyle, ApplyOptions, CardDef, DuelState, Element, PlayerId } from '../engine';
import { Rng } from '../engine/rng';
import { build, uidIn, type BuildSpec } from '../engine/testkit';
import { clash, type Unit } from './combat';
import { evaluate, guaranteedDamage, makeCtx } from './eval';
import { chooseAiAction } from './index';
import { playDuel } from './selfplay';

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

  it("doesn't trade-block a Quickstrike attacker that strikes first, but blocks it with a spirit that survives", () => {
    for (const style of STYLES) {
      const attack = (blockers: string[]) => {
        let s = setup({ active: 'enemy', enemy: { spirits: ['em_flameblade_duelist'] }, player: { spirits: blockers } });
        s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
        return applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'em_flameblade_duelist')] });
      };
      // A 2/1 would die before dealing damage to the 3/2 Quickstrike duelist.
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

  it('takes lethal past blockers that cannot block Phantom or Daunting attackers', () => {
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
      // A Daunting attacker can't be blocked by weaker spirits (the Elk and the Sprout have less power).
      const stalker = powerOf('ec_sh_hollowhorn_stalker');
      expect(powerOf('fernback_elk')).toBeLessThan(stalker);
      let d = setup({ active: 'enemy', enemy: { spirits: ['ec_sh_hollowhorn_stalker'] }, player: { life: stalker, spirits: ['fernback_elk', 'token_sprout'] } });
      d = applyAction(d, { type: 'goToCombat', player: 'enemy' });
      const b = act(d, 'enemy', style);
      expect(b).toEqual({ type: 'declareAttackers', player: 'enemy', attackers: [sp(d, 'enemy', 'ec_sh_hollowhorn_stalker')] });
      expect(applyAction(d, b).winner).toBe('enemy');
    }
  });

  it("doesn't attack an X/1 into a Thorns blocker", () => {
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

  it('Quickstrike kills first; a first-step casualty deals no damage', () => {
    expect(clash(unit(3, 2, { quick: true }), unit(2, 1))).toEqual({ attackerDies: false, blockerDies: true, excess: 0 });
    expect(clash(unit(2, 1), unit(3, 2, { quick: true }))).toEqual({ attackerDies: true, blockerDies: false, excess: 0 });
    // Both Quickstrike: simultaneous again.
    expect(clash(unit(2, 2, { quick: true }), unit(2, 2, { quick: true }))).toEqual({ attackerDies: true, blockerDies: true, excess: 0 });
    // Without first strikers: the old simultaneous trade.
    expect(clash(unit(2, 2), unit(2, 2))).toEqual({ attackerDies: true, blockerDies: true, excess: 0 });
  });

  it('Twofold deals damage twice; Thorns pricks back; Everlasting never falls to damage', () => {
    // 2/2 Twofold vs 0/4: 2 + 2 = 4 damage.
    expect(clash(unit(2, 2, { twin: true }), unit(0, 4)).blockerDies).toBe(true);
    expect(clash(unit(2, 2), unit(0, 4)).blockerDies).toBe(false);
    // Twofold vs a 2/2: kills it in the first step and takes nothing.
    expect(clash(unit(2, 2, { twin: true }), unit(2, 2))).toEqual({ attackerDies: false, blockerDies: true, excess: 0 });
    // Thorns: a 2/1 attacker dies to a 0/5 Thorns blocker; a Twofold 2/2 takes two pricks.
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

  it('guaranteed damage counts Twofold twice and Phantom/Daunting past blockers that cannot block them', () => {
    const wall = { air: false, t: 5, p: 1 };
    expect(guaranteedDamage([{ p: 2, drift: false, overgrow: false }], [wall])).toBe(0);
    expect(guaranteedDamage([{ p: 2, drift: false, overgrow: false, phantom: true }], [wall])).toBe(2);
    expect(guaranteedDamage([{ p: 4, drift: false, overgrow: false, dread: 4 }], [wall])).toBe(4);
    expect(guaranteedDamage([{ p: 4, drift: false, overgrow: false, dread: 4 }], [{ air: false, t: 5, p: 4 }])).toBe(0);
    // Twofold: an unblocked 3-power spirit deals 6.
    expect(guaranteedDamage([{ p: 6, drift: false, overgrow: false }, { p: 1, drift: false, overgrow: false }], [wall])).toBe(1);
  });
});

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
    for (const t of times) expect(t).toBeLessThan(250);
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
      for (const t of r.decisionMs) times.push(t);
    }
    times.sort((x, y) => x - y);
    const median = times[Math.floor(times.length / 2)];
    const p99 = times[Math.floor(times.length * 0.99)];
    const max = times[times.length - 1];
    console.log(
      `[ai fuzz] ${N} duels, ${times.length} decisions; median ${median.toFixed(2)} ms, p99 ${p99.toFixed(2)} ms, max ${max.toFixed(1)} ms; most actions in a duel: ${maxActions}`,
    );
    expect(median).toBeLessThan(30);
    expect(max).toBeLessThan(250);
  }, 300_000);
});
