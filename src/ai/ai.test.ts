import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb, OPPONENTS } from '../data';
import { applyAction, createDuel, validateAction, whoMustAct } from '../engine';
import type { Action, AiStyle, DuelState, PlayerId } from '../engine';
import { build, uidIn, type BuildSpec } from '../engine/testkit';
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

function act(s: DuelState, p: PlayerId, style: AiStyle): Action {
  const a = chooseAiAction(s, p, style);
  expect(validateAction(s, a)).toBeNull();
  return a;
}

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
        player: { life: 6, spirits: ['token_sprout'] },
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
      expect(after.players.player.life).toBe(3);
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
      s = applyAction(s, { type: 'goToCombat', player: 'player' });
      s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'token_wisp'), sp(s, 'player', 'ashtail_fox')] });
      const a = act(s, 'enemy', style);
      expect(a).toEqual({
        type: 'declareBlockers',
        player: 'enemy',
        blocks: { [sp(s, 'enemy', 'lilypad_sage')]: sp(s, 'player', 'token_wisp'), [sp(s, 'enemy', 'shrinegate_golem')]: sp(s, 'player', 'ashtail_fox') },
      });
      expect(applyAction(s, a).winner).toBeNull();
    }
  });

  it("doesn't all-in attack into a defence that survives and swings back for lethal", () => {
    for (const style of STYLES) {
      let s = setup({
        active: 'enemy',
        enemy: { life: 3, spirits: ['token_wisp', 'ashtail_fox'] },
        player: { life: 1, spirits: ['lilypad_sage', 'shrinegate_golem', { defId: 'barkclad_ox', exhausted: true }] },
      });
      s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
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
    const c = applyAction(s, { type: 'goToCombat', player: 'enemy' });
    for (const style of STYLES) times.push(timed(c, 'enemy', style));
    const attackers = c.players.enemy.spirits.filter((x) => !x.defId.includes('pebble')).map((x) => x.uid);
    const b = applyAction(c, { type: 'declareAttackers', player: 'enemy', attackers });
    for (const style of STYLES) times.push(timed(b, 'player', style));
    console.log(`[ai perf] huge board decisions: ${times.map((t) => t.toFixed(1)).join(', ')} ms`);
    for (const t of times) expect(t).toBeLessThan(250);
  });
});

describe('AI self-play fuzz', () => {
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
