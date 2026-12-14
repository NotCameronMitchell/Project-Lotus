import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  createDuel,
  getLegalActions,
  getSpiritView,
  IllegalActionError,
  validateAction,
  whoMustAct,
} from './index';
import type { Action, DuelState } from './index';
import { build, castCard, playerRef, spiritRef, uidIn, useTestDb } from './testkit';

beforeAll(useTestDb);

describe('wilting', () => {
  it('drawing from an empty deck deals 1, then 2, ...', () => {
    let s = build({ player: { deck: [] }, enemy: { deck: [] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.players.enemy.life).toBe(19);
    expect(s.players.enemy.wiltCount).toBe(1);
    expect(s.events).toContainEqual({ type: 'wilt', player: 'enemy', amount: 1 });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect(s.players.player.life).toBe(19);
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.players.enemy.life).toBe(17);
    expect(s.players.enemy.wiltCount).toBe(2);
  });

  it('wilting from a draw effect and wilting to death', () => {
    let s = build({ player: { hand: ['insight'], shrines: ['shrine_tide', 'shrine_tide'], deck: ['pebble'], life: 1 } });
    s = castCard(s, 'insight');
    expect(s.players.player.hand).toHaveLength(1);
    expect(s.players.player.life).toBe(0);
    expect(s.winner).toBe('enemy');
    expect(s.phase).toBe('ended');
  });
});

describe('end of turn', () => {
  it('clears damage, temporary buffs/keywords and venom marks for all spirits', () => {
    let s = build({
      player: {
        deck: ['pebble'],
        spirits: [{ defId: 'big_oak', damage: 3, tempPower: 2, tempToughness: 1, tempKeywords: ['swift'], permPower: 1 }],
      },
      enemy: { deck: ['pebble'], spirits: [{ defId: 'big_oak', damage: 4 }] },
    });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    for (const p of ['player', 'enemy'] as const) {
      const x = s.players[p].spirits[0];
      expect(x).toMatchObject({ damage: 0, tempPower: 0, tempToughness: 0, tempKeywords: [], venomed: false });
    }
    expect(s.players.player.spirits[0].permPower).toBe(1);
    expect(s.turn).toBe(4);
    expect(s.active).toBe('enemy');
    expect(s.phase).toBe('main1');
    // WP-03 pin rewrite: endTurn now opens Dusk first (windowOpened, passed), so the turn start is found by type.
    expect(s.events.find((e) => e.type === 'turnStart')).toEqual({ type: 'turnStart', player: 'enemy', turn: 4 });
  });

  it('dawn refreshes only the active player spirits and clears arrivedThisTurn', () => {
    let s = build({
      player: { deck: ['pebble'], spirits: [{ defId: 'moss_bear', exhausted: true, arrivedThisTurn: true }] },
      enemy: { deck: ['pebble'], spirits: [{ defId: 'moss_bear', exhausted: true, arrivedThisTurn: true }] },
    });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.players.enemy.spirits[0]).toMatchObject({ exhausted: false, arrivedThisTurn: false });
    expect(s.players.player.spirits[0]).toMatchObject({ exhausted: true, arrivedThisTurn: true });
  });

  it('endTurn from main 1 skips combat; not allowed during combat steps', () => {
    const s = build({ phase: 'declareBlockers' });
    expect(validateAction(s, { type: 'endTurn', player: 'player' })).not.toBeNull();
    expect(validateAction(s, { type: 'endTurn', player: 'enemy' })).not.toBeNull();
  });

  it('turn cap: ending turn 80 ends the duel as a player loss', () => {
    let s = build({ turn: 80, player: { deck: ['pebble'] }, enemy: { deck: ['pebble'] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('enemy');
    expect(s.turn).toBe(80);
    expect(s.events.at(-1)).toEqual({ type: 'gameOver', winner: 'enemy' });
    let t = build({ turn: 79, player: { deck: ['pebble'] }, enemy: { deck: ['pebble'] } });
    t = applyAction(t, { type: 'endTurn', player: 'player' });
    expect(t.turn).toBe(80);
    expect(t.phase).toBe('main1');
  });
});

describe('game over', () => {
  it('a player at 0 life loses; further actions are illegal', () => {
    let s = build({ player: { hand: ['flare'], shrines: ['shrine_ember'] }, enemy: { life: 3 } });
    s = castCard(s, 'flare', playerRef('enemy'));
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('player');
    expect(s.events.filter((e) => e.type === 'gameOver')).toEqual([{ type: 'gameOver', winner: 'player' }]);
    expect(s.log.at(-1)!.text).toMatch(/win/);
    expect(validateAction(s, { type: 'endTurn', player: 'player' })).toMatch(/over/);
    expect(() => applyAction(s, { type: 'endTurn', player: 'player' })).toThrow(IllegalActionError);
    expect(whoMustAct(s)).toBeNull();
  });

  it('a rite stops resolving once the duel is over', () => {
    let s = build({ player: { hand: ['pact'], shrines: ['shrine_shade'], deck: ['pebble', 'pebble'], life: 1 } });
    s = castCard(s, 'pact');
    expect(s.winner).toBe('enemy');
    expect(s.players.player.deck).toHaveLength(2);
  });
});

describe('validateAction', () => {
  const s = build({
    player: { hand: ['moss_bear', 'flare', 'shrine_ember'], shrines: ['shrine_ember'], spirits: ['cinder_pup'] },
    enemy: { hand: ['moss_bear'], spirits: ['pebble'] },
  });
  const bad: Array<[string, Action]> = [
    ['enemy acting on player turn', { type: 'endTurn', player: 'enemy' }],
    ['card not in hand', { type: 'cast', player: 'player', uid: 'nope' }],
    ["casting the opponent's card", { type: 'cast', player: 'player', uid: uidIn(s, 'enemy', 'hand', 'moss_bear') }],
    ['not enough energy', { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'moss_bear') }],
    ['missing target', { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'flare') }],
    ['spirit target not on battlefield', { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'flare'), target: spiritRef('c999') }],
    ['shrine as cast', { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'shrine_ember') }],
    ['non-shrine as shrine', { type: 'playShrine', player: 'player', uid: uidIn(s, 'player', 'hand', 'flare') }],
    ['declare attackers in main', { type: 'declareAttackers', player: 'player', attackers: [] }],
    ['declare blockers in main', { type: 'declareBlockers', player: 'player', blocks: {} }],
    ['keep in main', { type: 'keepHand', player: 'player' }],
    ['mulligan in main', { type: 'mulligan', player: 'player' }],
    ['unknown type', { type: 'dance', player: 'player' } as unknown as Action],
  ];
  for (const [name, action] of bad) {
    it(`rejects: ${name}`, () => {
      expect(validateAction(s, action)).toEqual(expect.any(String));
      expect(() => applyAction(s, action)).toThrow(IllegalActionError);
    });
  }

  it('accepts every action from getLegalActions', () => {
    const acts = getLegalActions(s, 'player');
    expect(acts.length).toBeGreaterThan(3);
    for (const a of acts) expect(validateAction(s, a)).toBeNull();
    expect(getLegalActions(s, 'enemy')).toEqual([]);
  });
});

describe('purity & determinism', () => {
  it('never mutates the input state', () => {
    const s0 = build({
      player: {
        hand: ['flare', 'moss_bear', 'shrine_bloom', 'gather', 'whisper'],
        shrines: ['shrine_ember', 'shrine_bloom', 'shrine_bloom', 'shrine_shade', 'shrine_stone'],
        spirits: ['cinder_pup', 'raid_fox', 'grave_moth'],
        deck: ['pebble', 'pebble'],
      },
      enemy: { hand: ['insight', 'pebble'], spirits: ['big_oak', 'sprout'], deck: ['pebble'] },
    });
    const steps: Array<(s: DuelState) => Action> = [
      (s) => ({ type: 'playShrine', player: 'player', uid: uidIn(s, 'player', 'hand', 'shrine_bloom') }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'flare'), target: spiritRef(uidIn(s, 'enemy', 'spirits', 'sprout')) }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'whisper') }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'moss_bear') }),
      () => ({ type: 'goToCombat', player: 'player' }),
      (s) => ({ type: 'declareAttackers', player: 'player', attackers: [uidIn(s, 'player', 'spirits', 'cinder_pup'), uidIn(s, 'player', 'spirits', 'grave_moth'), uidIn(s, 'player', 'spirits', 'raid_fox')] }),
      (s) => ({ type: 'declareBlockers', player: 'enemy', blocks: { [uidIn(s, 'enemy', 'spirits', 'big_oak')]: uidIn(s, 'player', 'spirits', 'grave_moth') } }),
      () => ({ type: 'endTurn', player: 'player' }),
      () => ({ type: 'endTurn', player: 'enemy' }),
    ];
    let s = s0;
    for (const step of steps) {
      const before = structuredClone(s);
      const next = applyAction(s, step(s));
      expect(s).toEqual(before);
      expect(next).not.toBe(s);
      // Mutating the result does not leak into the input.
      const probe = structuredClone(next);
      for (const p of ['player', 'enemy'] as const) {
        next.players[p].spirits.forEach((x) => {
          x.damage += 7;
          x.permKeywords.push('venom');
        });
        next.players[p].shrines.forEach((x) => (x.exhausted = !x.exhausted));
        next.players[p].hand.push({ uid: 'zz', defId: 'pebble', owner: p });
      }
      expect(s).toEqual(before);
      s = probe;
    }
    expect(s.turn).toBe(5);
  });

  it('same seed + same actions => identical states', () => {
    const run = (seed: number) => {
      const deck = [...Array(14).fill('shrine_ember'), ...Array(6).fill('shrine_shade'), ...Array(10).fill('cinder_pup'), ...Array(5).fill('whisper'), ...Array(5).fill('scatter')];
      let s = createDuel({ seed, playerDeck: deck, enemyDeck: deck, playerLife: 20, enemyLife: 20, playerRelics: [], enemyRelics: [], first: 'player', freeMulligans: 1 });
      const states = [s];
      let i = 0;
      while (s.phase !== 'ended' && i++ < 400) {
        const who = whoMustAct(s)!;
        const acts = getLegalActions(s, who);
        // Deterministic policy: prefer casts/shrines, attack with everything, never block.
        let a = acts.find((x) => x.type === 'playShrine') ?? acts.find((x) => x.type === 'cast') ?? acts.find((x) => x.type === 'goToCombat') ?? acts[acts.length - 1];
        if (s.phase === 'mulligan') a = { type: 'keepHand', player: 'player' };
        if (a.type === 'declareAttackers') {
          a = { ...a, attackers: s.players[who].spirits.filter((x) => !x.exhausted && !x.arrivedThisTurn).map((x) => x.uid) };
        }
        s = applyAction(s, a);
        states.push(s);
      }
      return states;
    };
    const a = run(7);
    const b = run(7);
    expect(a.length).toBeGreaterThan(10);
    expect(b).toEqual(a);
    expect(run(8)).not.toEqual(a);
  });
});

describe('events', () => {
  it('are reset on every action', () => {
    let s = build({ player: { hand: ['cinder_pup'], shrines: ['shrine_ember', 'shrine_ember'] } });
    s = castCard(s, 'cinder_pup');
    // WP-03 pin rewrite: the cast buds, both pass and it unfurls in the same action (2.3 order).
    expect(s.events.map((e) => e.type)).toEqual(['cast', 'budAdded', 'passed', 'unfurled', 'spiritArrived']);
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    // Only Rustle's own events: it opens with the attacker counted as passed, so the defender's
    // single pass closes it (plan 1.2); nothing from the cast is left.
    expect(s.events.map((e) => e.type)).toEqual(['windowOpened', 'passed']);
  });

  it('a spirit entering with toughness 0 falls, but its arrival trigger still resolves', () => {
    let s = build({ player: { hand: ['hollow_husk'], shrines: ['shrine_shade'], deck: ['pebble'] } });
    const husk = uidIn(s, 'player', 'hand', 'hollow_husk');
    s = castCard(s, 'hollow_husk');
    expect(s.players.player.spirits).toHaveLength(0);
    // WP-03 pin rewrite: the spirit arrived with a fresh uid (R-B4), mapped from the hand uid by spiritArrived.fromUid.
    const arrived = s.events.find((e) => e.type === 'spiritArrived');
    expect(arrived).toMatchObject({ fromUid: husk, defId: 'hollow_husk' });
    expect(s.players.player.graveyard.map((c) => c.uid)).toEqual([(arrived as { uid: string }).uid]);
    expect(s.players.player.graveyard.map((c) => c.defId)).toEqual(['hollow_husk']);
    expect(s.players.player.hand.map((c) => c.defId)).toEqual(['pebble']);
  });
});

describe('log', () => {
  it('is capped at 200 entries and readable', () => {
    let s = build({ player: { deck: Array(150).fill('pebble') }, enemy: { deck: Array(150).fill('pebble') } });
    for (let i = 0; i < 70; i++) s = applyAction(s, { type: 'endTurn', player: s.active });
    expect(s.log.length).toBeLessThanOrEqual(200);
    expect(s.log.at(-1)!.text).toMatch(/draw/);
    expect(s.log.at(-1)!.turn).toBe(s.turn);
  });

  it('uses card names and sides', () => {
    let s = build({ player: { hand: ['cinder_pup'], shrines: ['shrine_ember', 'shrine_ember'] } });
    s = castCard(s, 'cinder_pup');
    expect(s.log.map((l) => l.text)).toContain('You cast Cinder Pup.');
    let e = build({ active: 'enemy', enemy: { hand: ['cinder_pup'], shrines: ['shrine_ember', 'shrine_ember'] } });
    e = castCard(e, 'cinder_pup');
    expect(e.log.map((l) => l.text)).toContain('Enemy casts Cinder Pup.');
    expect(getSpiritView(e, e.players.enemy.spirits[0].uid).owner).toBe('enemy');
  });
});
