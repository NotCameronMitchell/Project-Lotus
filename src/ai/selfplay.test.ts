import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb, OPPONENTS } from '../data';
import { TURN_CAP } from '../engine';
import { playDuel } from './selfplay';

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
  });
});
