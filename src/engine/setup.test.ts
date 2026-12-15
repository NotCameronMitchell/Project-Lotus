import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, createDuel, getCardDef, getLegalActions, IllegalActionError, validateAction, whoMustAct } from './index';
import type { DuelConfig, DuelState, PlayerId } from './index';
import { build, useTestDb } from './testkit';

beforeAll(useTestDb);

const rep = (id: string, n: number) => Array.from({ length: n }, () => id);
const spells = (n: number) => Array.from({ length: n }, (_, i) => ['cinder_pup', 'moss_bear', 'flare', 'insight'][i % 4]);

function config(over: Partial<DuelConfig> = {}): DuelConfig {
  return {
    seed: 42,
    playerDeck: [...rep('shrine_ember', 8), ...rep('shrine_bloom', 6), ...spells(26)],
    enemyDeck: [...rep('shrine_tide', 14), ...spells(26)],
    playerLife: 20,
    enemyLife: 18,
    playerRelics: [],
    enemyRelics: [],
    first: 'player',
    freeMulligans: 1,
    ...over,
  };
}

const shrineCount = (s: DuelState, p: PlayerId) => s.players[p].hand.filter((c) => getCardDef(c.defId).type === 'shrine').length;
const allCards = (s: DuelState, p: PlayerId) => {
  const ps = s.players[p];
  return [...ps.deck, ...ps.hand, ...ps.graveyard];
};

describe('createDuel', () => {
  it('builds a mulligan-phase state with 7-card hands', () => {
    const s = createDuel(config());
    expect(s.phase).toBe('mulligan');
    expect(s.turn).toBe(0);
    expect(s.active).toBe('player');
    expect(s.first).toBe('player');
    expect(s.winner).toBeNull();
    expect(s.combat).toBeNull();
    expect(s.version).toBe(2);
    // The v0.3 fields (plan 2.1): nothing budding, nobody holds the say, no choice open.
    expect(s.bud).toEqual([]);
    expect(s.priority).toBeNull();
    expect(s.passedBy).toBeNull();
    expect(s.lastAdd).toBeNull();
    expect(s.freshEnemyBud).toBe(false);
    expect(s.lastUnfurled).toBeNull();
    expect(s.choices).toEqual([]);
    expect(s.resume).toBeNull();
    expect(s.turnTriggers).toBe(0);
    for (const p of ['player', 'enemy'] as const) {
      expect(s.players[p].hand).toHaveLength(7);
      expect(s.players[p].deck).toHaveLength(33);
      expect(s.players[p].hand.every((c) => c.owner === p)).toBe(true);
    }
    expect(s.players.player.life).toBe(20);
    expect(s.players.enemy.life).toBe(18);
    expect(s.players.player.maxLife).toBe(20);
    expect(s.players.player.freeMulligans).toBe(1);
    const uids = [...allCards(s, 'player'), ...allCards(s, 'enemy')].map((c) => c.uid);
    expect(new Set(uids).size).toBe(80);
    expect(s.log.length).toBeGreaterThan(0);
    expect(whoMustAct(s)).toBe('player');
  });

  it('respects config.first', () => {
    const s = createDuel(config({ first: 'enemy' }));
    expect(s.active).toBe('enemy');
    expect(s.first).toBe('enemy');
    expect(whoMustAct(s)).toBe('player'); // the player still decides on the mulligan
  });

  it('is deterministic for a seed and varies across seeds', () => {
    expect(createDuel(config())).toEqual(createDuel(config()));
    const a = createDuel(config({ seed: 1 })).players.player.hand.map((c) => c.defId).join();
    const others = [2, 3, 4, 5].map((seed) => createDuel(config({ seed })).players.player.hand.map((c) => c.defId).join());
    expect(others.some((o) => o !== a)).toBe(true);
  });

  it('hand smoothing keeps opening hands between 2 and 5 shrines (both sides)', () => {
    // 12 shrines in 40 cards: ~31% of raw 7-card hands are outside 2..5.
    const deck = [...rep('shrine_ember', 12), ...spells(28)];
    let inRange = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const s = createDuel(config({ seed, playerDeck: deck, enemyDeck: deck }));
      for (const p of ['player', 'enemy'] as const) {
        const k = shrineCount(s, p);
        if (k >= 2 && k <= 5) inRange++;
      }
    }
    expect(inRange).toBeGreaterThanOrEqual(385); // of 400 hands
  });

  it('hand smoothing gives up silently when impossible', () => {
    const s = createDuel(config({ playerDeck: rep('shrine_ember', 20), enemyDeck: [...spells(19), 'shrine_tide'] }));
    expect(shrineCount(s, 'player')).toBe(7);
    expect(s.players.enemy.hand).toHaveLength(7);
    expect(shrineCount(s, 'enemy')).toBeLessThanOrEqual(1);
  });

  it('handles tiny decks', () => {
    const s = createDuel(config({ playerDeck: ['cinder_pup', 'shrine_ember', 'shrine_ember'], enemyDeck: [] }));
    expect(s.players.player.hand).toHaveLength(3);
    expect(s.players.player.deck).toHaveLength(0);
    expect(s.players.enemy.hand).toHaveLength(0);
  });

  describe('relic setup', () => {
    it('startingLife raises life and maxLife', () => {
      const s = createDuel(config({ playerRelics: ['life3'] }));
      expect(s.players.player.life).toBe(23);
      expect(s.players.player.maxLife).toBe(23);
    });
    it('opponentStartDamage reduces opponent life', () => {
      const s = createDuel(config({ playerRelics: ['enemy_minus3'], enemyRelics: ['enemy_minus3'] }));
      expect(s.players.enemy.life).toBe(15);
      expect(s.players.player.life).toBe(17);
    });
    it('startingShrine puts a ready basic shrine of the most-pipped element into play', () => {
      // Player deck pips: cinder_pup (ember) + flare (ember) dominate over moss_bear (bloom).
      const s = createDuel(config({ playerRelics: ['extra_shrine'], enemyDeck: [...rep('shrine_tide', 10), ...rep('insight', 10), ...rep('moss_bear', 3)], enemyRelics: ['extra_shrine'] }));
      expect(s.players.player.shrines).toHaveLength(1);
      expect(s.players.player.shrines[0]).toMatchObject({ defId: 'shrine_ember', exhausted: false, owner: 'player' });
      expect(s.players.enemy.shrines[0]).toMatchObject({ defId: 'shrine_tide', exhausted: false, owner: 'enemy' });
      // A fresh card instance: not taken from the deck.
      expect(allCards(s, 'player')).toHaveLength(40);
      const all = [...allCards(s, 'player').map((c) => c.uid), s.players.player.shrines[0].uid];
      expect(new Set(all).size).toBe(41);
    });
    it('startToken creates tokens in play', () => {
      const s = createDuel(config({ enemyRelics: ['sprout_start'] }));
      expect(s.players.enemy.spirits).toHaveLength(2);
      expect(s.players.enemy.spirits.every((x) => x.isToken && x.defId === 'sprout' && x.owner === 'enemy')).toBe(true);
    });
    it('openingHand adds extra cards after smoothing', () => {
      const s = createDuel(config({ playerRelics: ['open1'] }));
      expect(s.players.player.hand).toHaveLength(8);
      expect(s.players.enemy.hand).toHaveLength(7);
    });
    it('throws on unknown relic or card ids', () => {
      expect(() => createDuel(config({ playerRelics: ['nope'] }))).toThrow();
      expect(() => createDuel(config({ playerDeck: ['nope'] }))).toThrow();
    });
  });
});

describe('mulligan', () => {
  it('draws 7, 7, 6, 5 with one free mulligan; max 3', () => {
    let s = createDuel(config());
    const sizes: number[] = [];
    for (let i = 0; i < 3; i++) {
      s = applyAction(s, { type: 'mulligan', player: 'player' });
      sizes.push(s.players.player.hand.length);
      expect(s.players.player.hand.length + s.players.player.deck.length).toBe(40);
      expect(s.phase).toBe('mulligan');
    }
    expect(sizes).toEqual([7, 6, 5]);
    expect(s.players.player.mulligans).toBe(3);
    expect(validateAction(s, { type: 'mulligan', player: 'player' })).not.toBeNull();
    expect(() => applyAction(s, { type: 'mulligan', player: 'player' })).toThrow(IllegalActionError);
    expect(getLegalActions(s, 'player')).toEqual([{ type: 'keepHand', player: 'player' }]);
    expect(s.events).toContainEqual({ type: 'draw', player: 'player', count: 5 });
  });

  it('freeMulligans 2 keeps 7 for two mulligans', () => {
    let s = createDuel(config({ freeMulligans: 2 }));
    s = applyAction(s, { type: 'mulligan', player: 'player' });
    s = applyAction(s, { type: 'mulligan', player: 'player' });
    expect(s.players.player.hand).toHaveLength(7);
    s = applyAction(s, { type: 'mulligan', player: 'player' });
    expect(s.players.player.hand).toHaveLength(6);
  });

  it('freeMulligans 0 draws 6 on the first mulligan; openingHand relic adds one', () => {
    let s = createDuel(config({ freeMulligans: 0, playerRelics: ['open1'] }));
    expect(s.players.player.hand).toHaveLength(8);
    s = applyAction(s, { type: 'mulligan', player: 'player' });
    expect(s.players.player.hand).toHaveLength(7);
  });

  it('mulligan hands are smoothed too', () => {
    const deck = [...rep('shrine_ember', 12), ...spells(28)];
    let ok = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const s = applyAction(createDuel(config({ seed, playerDeck: deck })), { type: 'mulligan', player: 'player' });
      const k = shrineCount(s, 'player');
      if (k >= 2 && k <= 5) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(95);
  });

  it('the enemy cannot mulligan or keep', () => {
    const s = createDuel(config());
    expect(validateAction(s, { type: 'mulligan', player: 'enemy' })).not.toBeNull();
    expect(validateAction(s, { type: 'keepHand', player: 'enemy' })).not.toBeNull();
    expect(getLegalActions(s, 'enemy')).toEqual([]);
    expect(getLegalActions(s, 'player')).toEqual([
      { type: 'keepHand', player: 'player' },
      { type: 'mulligan', player: 'player' },
    ]);
  });
});

describe('keepHand and turn 1', () => {
  it('starts turn 1 for the player without a draw', () => {
    let s = createDuel(config());
    s = applyAction(s, { type: 'keepHand', player: 'player' });
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('main1');
    expect(s.active).toBe('player');
    expect(s.players.player.hand).toHaveLength(7);
    expect(s.players.player.turnsTaken).toBe(1);
    expect(s.events[0]).toEqual({ type: 'turnStart', player: 'player', turn: 1 });
    expect(whoMustAct(s)).toBe('player');
    // Turn 2: the enemy draws.
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.turn).toBe(2);
    expect(s.active).toBe('enemy');
    expect(s.players.enemy.hand).toHaveLength(8);
    expect(s.players.enemy.turnsTaken).toBe(1);
    expect(whoMustAct(s)).toBe('enemy');
  });

  it('starts turn 1 for the enemy when the enemy goes first', () => {
    let s = createDuel(config({ first: 'enemy' }));
    s = applyAction(s, { type: 'keepHand', player: 'player' });
    expect(s.turn).toBe(1);
    expect(s.active).toBe('enemy');
    expect(s.players.enemy.hand).toHaveLength(7);
    expect(whoMustAct(s)).toBe('enemy');
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect(s.players.player.hand).toHaveLength(8);
  });

  it('keepHand is only legal in the mulligan phase', () => {
    const s = build();
    expect(validateAction(s, { type: 'keepHand', player: 'player' })).not.toBeNull();
    expect(validateAction(s, { type: 'mulligan', player: 'player' })).not.toBeNull();
  });
});

describe('whoMustAct', () => {
  it('follows the phase', () => {
    expect(whoMustAct(build({ phase: 'mulligan', active: 'enemy' }))).toBe('player');
    expect(whoMustAct(build({ phase: 'main1', active: 'enemy' }))).toBe('enemy');
    expect(whoMustAct(build({ phase: 'main2', active: 'player' }))).toBe('player');
    expect(whoMustAct(build({ phase: 'declareAttackers', active: 'enemy' }))).toBe('enemy');
    expect(whoMustAct(build({ phase: 'declareBlockers', active: 'enemy' }))).toBe('player');
    expect(whoMustAct(build({ phase: 'ended' }))).toBeNull();
  });
});
