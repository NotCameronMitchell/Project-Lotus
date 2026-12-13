/**
 * WP-01: the AI with the v0.3 say and choices (plan 4.1). Until WP-07's response
 * policy exists, the AI passes whenever it holds the say, and its fallback only
 * ever looks at its own seat's legal actions.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../data';
import { getLegalActions, validateAction } from '../engine';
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
