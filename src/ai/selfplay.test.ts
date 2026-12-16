import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb, OPPONENTS } from '../data';
import { TURN_CAP } from '../engine';
import { turnSpread, turnSpreadLine } from './metrics';
import { duelEnding, playDuel } from './selfplay';

beforeAll(initGameDb);

describe('playDuel endings', () => {
  it('a duel stopped by the turn cap is reported as turnCap, using the engine cap (TURN_CAP)', () => {
    // Shrines only: nobody can deal damage, and 100 cards never run out before the cap.
    const deck = Array.from({ length: 100 }, () => 'shrine_bloom');
    const r = playDuel({
      seed: 7,
      playerOpponent: OPPONENTS[0].id,
      enemyOpponent: OPPONENTS[1].id,
      first: 'player',
      relics: false,
      playerDeck: deck,
      enemyDeck: deck,
    });
    expect(r.illegal).toBeNull();
    expect(r.final.phase).toBe('ended');
    expect(r.turns).toBe(TURN_CAP);
    expect(r.winner).toBe('enemy');
    expect(r.final.players.player.life).toBeGreaterThan(0);
    expect(r.endedBy).toBe('turnCap');
    // The run sim classifies its duels with the same rule (P6b review).
    expect(duelEnding(r.final, false)).toBe('turnCap');
  });

  it('duelEnding tells the turn cap from life and wilting endings (the run sim reports each; P6b review)', () => {
    const deck = Array.from({ length: 100 }, () => 'shrine_bloom');
    const { final } = playDuel({ seed: 7, playerOpponent: OPPONENTS[0].id, enemyOpponent: OPPONENTS[1].id, first: 'player', relics: false, playerDeck: deck, enemyDeck: deck });
    const at = (turn: number, winner: 'player' | 'enemy', loserLife: number) => {
      const loser = winner === 'player' ? 'enemy' : 'player';
      return { ...final, turn, winner, players: { ...final.players, [loser]: { ...final.players[loser], life: loserLife } } };
    };
    expect(duelEnding(at(30, 'player', 0), false)).toBe('life');
    expect(duelEnding(at(30, 'enemy', -2), true)).toBe('wilting');
    // At the cap, a player brought to 0 lost on life, not to the cap.
    expect(duelEnding(at(TURN_CAP, 'enemy', 0), false)).toBe('life');
    expect(duelEnding(at(TURN_CAP, 'player', 0), true)).toBe('wilting');
    expect(duelEnding(at(TURN_CAP, 'enemy', 7), false)).toBe('turnCap');
  });
});

describe('turnSpread (both sims; P6b review)', () => {
  it('reports the percentiles and the long tail, not just the average', () => {
    const turns = [...Array.from({ length: 90 }, (_, i) => 10 + (i % 20)), ...Array.from({ length: 8 }, () => 55), 72, 80];
    const x = turnSpread(turns);
    expect(x.n).toBe(100);
    expect(x.max).toBe(80);
    expect(x.p50).toBe(turns.slice().sort((a, b) => a - b)[50]);
    expect(x.p90).toBe(55);
    expect(x.p99).toBe(80);
    expect(x.atLeast50).toBeCloseTo(0.1);
    expect(x.atLeast70).toBeCloseTo(0.02);
    expect(x.avg).toBeCloseTo(turns.reduce((a, b) => a + b, 0) / 100);
    expect(turnSpreadLine('turns', x)).toMatch(/p99 80, max 80 \| >= 50 turns 10\.0%, >= 70 turns 2\.0% \(100 duels\)/);
    expect(turnSpread([])).toMatchObject({ n: 0, avg: 0, max: 0, atLeast50: 0 });
  });
});
