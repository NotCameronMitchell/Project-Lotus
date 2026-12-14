/**
 * The smoke scenes' fixtures (devHooks.ts) assume what the real AI does at their key moment.
 * These tests pin those premises, so an AI change that breaks a scene fails here, with a clear
 * reason, before smoke reports a misleading pacing failure.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { chooseAiActionTraced } from '../../ai';
import { applyAction, blockReason, getOpponentDef, whoMustAct } from '../../engine';
import type { DuelState } from '../../engine';
import { build } from '../../engine/testkit';
import { initGameDb } from '../../data';
import { fixtureSpec } from './devHooks';
import { isDecisionPoint } from './pacing';
import { autoDeclare, nextRustleBudded, plannedAttackers } from './thicket';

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

describe('P4 fix scene fixtures', () => {
  const LIGHT = { stops: { wake: 'light', slipIn: false, tillDawn: false } } as const;

  it('rustleConfirm: his Arrow at your Rustle buds and unfurls inside his one action; the Sage waits for a re-confirm', () => {
    const s0 = build({ seed: 7, ...fixtureSpec('rustleConfirm')! });
    const planned = s0.players.player.spirits.map((x) => x.uid);
    const swan = s0.players.player.spirits.find((x) => x.defId === 'mistveil_swan')!.uid;
    const s1 = applyAction(s0, { type: 'goToCombat', player: 'player' }, LIGHT);
    // He holds the Arrow: the engine stops for him at your Rustle (the scene scripts his cast).
    expect(s1.phase).toBe('rustle');
    expect(whoMustAct(s1)).toBe('enemy');
    const arrow = s1.players.enemy.hand.find((c) => c.defId === 'cinder_arrow')!.uid;
    const s2 = applyAction(s1, { type: 'cast', player: 'enemy', uid: arrow, target: { kind: 'spirit', uid: swan } }, LIGHT);
    expect(s2.phase).toBe('declareAttackers');
    expect(s2.bud).toEqual([]);
    expect(s2.players.player.spirits.some((x) => x.uid === swan)).toBe(false);
    let flag = nextRustleBudded(false, s0, s1);
    flag = nextRustleBudded(flag, s1, s2);
    expect(flag).toBe(true);
    expect(autoDeclare(s2, planned, flag)).toBeNull();
    expect(plannedAttackers(s2, planned)).toHaveLength(1);
  });

  it('thicketEdge: three of your spirits can join on each of his Bisons', () => {
    const s = build({ seed: 7, ...fixtureSpec('thicketEdge')! });
    const bisons = s.players.enemy.spirits.filter((x) => x.defId === 'em_scorchhorn_bison');
    expect(bisons).toHaveLength(2);
    expect(s.players.enemy.spirits[0].uid).toBe(bisons[0].uid);
    expect(s.players.enemy.spirits[4].uid).toBe(bisons[1].uid);
    for (const b of s.players.player.spirits) for (const a of bisons) expect(blockReason(s, b.uid, a.uid)).toBeNull();
  });
});
