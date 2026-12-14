/**
 * WP-01: the AI with the v0.3 say and choices (plan 4.1). Until WP-07's response
 * policy exists, the AI passes whenever it holds the say, and its fallback only
 * ever looks at its own seat's legal actions.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../data';
import { applyAction, getLegalActions, validateAction } from '../engine';
import type { DuelState } from '../engine';
import { build } from '../engine/testkit';
import { chooseAiAction, fallback } from './index';

beforeAll(initGameDb);

const STYLES = ['aggro', 'midrange', 'control'] as const;

function window(phase: 'rustle' | 'brink' | 'dusk'): DuelState {
  const s = build({
    phase,
    active: 'player',
    player: { hand: ['cinder_arrow'], shrines: ['shrine_ember', 'shrine_ember'] },
    enemy: { hand: ['cinder_arrow'], shrines: ['shrine_ember', 'shrine_ember'] },
  });
  return {
    ...s,
    combat: phase === 'dusk' ? null : { attackers: [], blocks: {}, blocked: [], rake: {}, second: null },
    priority: 'enemy',
    passedBy: 'player',
  };
}

describe('AI with the say', () => {
  it('passes in every window, in every style', () => {
    for (const phase of ['rustle', 'brink', 'dusk'] as const) {
      for (const style of STYLES) {
        expect(chooseAiAction(window(phase), 'enemy', style), `${phase} ${style}`).toEqual({ type: 'pass', player: 'enemy' });
      }
    }
  });

  it('fallback passes with the say, and is legal in free steps', () => {
    expect(fallback(window('brink'), 'enemy')).toEqual({ type: 'pass', player: 'enemy' });
    const main = build({ active: 'enemy', enemy: { hand: ['cinder_arrow'] } });
    const a = fallback(main, 'enemy');
    expect(validateAction(main, a)).toBeNull();
    expect(a.type).toBe('endTurn');
  });

  it("fallback never computes another seat's legal actions", () => {
    // The human holds the say: nothing is legal for the enemy, and the fallback is not legal either.
    const s = { ...window('dusk'), priority: 'player' as const, passedBy: 'enemy' as const };
    expect(getLegalActions(s, 'enemy')).toEqual([]);
    const a = fallback(s, 'enemy');
    expect(a.player).toBe('enemy');
    expect(validateAction(s, a)).not.toBeNull();
  });
});

describe('AI with a choice (WP-03 shim: the assumed answer until WP-07)', () => {
  /** The enemy's Cinder Arrow budding, facing the player's Nip with a Stake of 2. */
  function staking(enemyShrines: string[]): DuelState {
    const s = build({
      active: 'enemy',
      enemy: { shrines: enemyShrines },
      player: { graveyard: ['ember_flick'] },
    });
    const id = 'b900';
    return {
      ...s,
      bud: [{ id, batch: id, controller: 'enemy', source: { kind: 'card', card: { uid: 'c900', defId: 'cinder_arrow', owner: 'enemy' } }, target: { kind: 'player', player: 'player' } }],
      priority: 'player',
      passedBy: 'enemy',
      choices: [{ kind: 'stake', player: 'enemy', id, amount: 2, by: 'player', nipUid: s.players.player.graveyard[0].uid, nipDefId: 'ember_flick' }],
    };
  }

  it('pays its Stake iff it can, in every style', () => {
    for (const style of STYLES) {
      const rich = staking(['shrine_ember', 'shrine_ember']);
      expect(chooseAiAction(rich, 'enemy', style)).toEqual({ type: 'stake', player: 'enemy', pay: true });
      const poor = staking(['shrine_ember']);
      expect(chooseAiAction(poor, 'enemy', style)).toEqual({ type: 'stake', player: 'enemy', pay: false });
    }
  });

  it('its answer applies: a paid Stake keeps the Arrow budding, a declined one lets it be nipped', () => {
    const answered = (shrines: string[]) => {
      const s = staking(shrines);
      return applyAction(s, chooseAiAction(s, 'enemy', 'midrange'), { assumePass: 'player' });
    };
    const paid = answered(['shrine_ember', 'shrine_ember']);
    expect(paid.choices).toEqual([]);
    expect(paid.players.player.life).toBe(17);
    const declined = answered(['shrine_ember']);
    expect(declined.players.player.life).toBe(20);
    expect(declined.players.enemy.graveyard.map((c) => c.defId)).toEqual(['cinder_arrow']);
  });
});
