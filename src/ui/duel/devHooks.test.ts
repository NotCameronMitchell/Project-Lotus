/**
 * The smoke scenes' fixtures (devHooks.ts) assume what the real AI does at their key moment.
 * These tests pin those premises, so an AI change that breaks a scene fails here, with a clear
 * reason, before smoke reports a misleading pacing failure.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { chooseAiActionTraced } from '../../ai';
import { applyAction, getOpponentDef, whoMustAct } from '../../engine';
import type { DuelState } from '../../engine';
import { build } from '../../engine/testkit';
import { initGameDb } from '../../data';
import { fixtureSpec } from './devHooks';
import { isDecisionPoint } from './pacing';

beforeAll(() => initGameDb());

/** The fixture as the scene loads it, after you tap End turn in your main 2. */
function endTurnIn(name: string): DuelState {
  const spec = fixtureSpec(name);
  if (!spec) throw new Error(`no fixture ${name}`);
  return applyAction(build({ seed: 7, ...spec }), { type: 'endTurn', player: 'player' });
}

describe('decision beat scene fixtures (smoke decisionBeatScene, 5.3)', () => {
  // P4 gate: WP-07's AI casts a drawing trick (Riding the Swell) at your Dusk, so the scene's
  // "holds a Windsown trick he passes on" premise broke and smoke read the different outcome
  // as a timing leak. Its trick now neither draws nor harms, which 4.2's enemy-Dusk row
  // never casts, whatever WP-09 tunes.
  it('beatWindsown: he holds the say at your Dusk (a decision point) and Old Ruo passes', () => {
    const s = endTurnIn('beatWindsown');
    expect(s.phase).toBe('dusk');
    expect(s.active).toBe('player');
    expect(whoMustAct(s)).toBe('enemy');
    expect(isDecisionPoint(s)).toBe(true);
    const style = getOpponentDef('old_ruo').aiStyle;
    const t = chooseAiActionTraced(s, 'enemy', style);
    expect(t.action).toEqual({ type: 'pass', player: 'enemy' });
    expect(t.row).toBe('enemy-dusk');
    expect(t.fault).toBe(false);
    // And it reaches his Dawn with the trick still in hand.
    const next = applyAction(s, t.action);
    expect(next.active).toBe('enemy');
    expect(next.players.enemy.hand.some((c) => c.defId === 'ec_ti_seamist_shawl')).toBe(true);
  });

  it('beatNone: the engine passes for him inside your action (no say to answer)', () => {
    const s = endTurnIn('beatNone');
    expect(s.active).toBe('enemy');
  });
});
