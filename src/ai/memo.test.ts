/**
 * The attack plan memo (combat.ts, WP-09): the main-1 combat check and the `declareAttackers`
 * decision right after it planned the same attack twice. The memo reuses the plan only for the
 * same inputs, so every decision is exactly what it was without it.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../data';
import { applyAction, createDuel, getOpponentDef, whoMustAct } from '../engine';
import type { Action, DuelState, PlayerId } from '../engine';
import { chooseAiActionTraced } from './index';
import { clearPlanMemo, planMemoStats } from './combat';

beforeAll(initGameDb);

/** Plays a duel to the end (or `maxActions`), clearing the memo before every decision when `cold`. */
function play(seed: number, a: string, b: string, cold: boolean, maxActions = 900): { actions: Action[]; sims: number[]; final: DuelState } {
  const p = getOpponentDef(a);
  const e = getOpponentDef(b);
  let s = createDuel({
    seed,
    playerDeck: p.deck,
    enemyDeck: e.deck,
    playerLife: p.life,
    enemyLife: e.life,
    playerRelics: p.relics ?? [],
    enemyRelics: e.relics ?? [],
    first: seed % 2 ? 'player' : 'enemy',
    freeMulligans: 1,
  });
  const styles: Record<PlayerId, typeof p.aiStyle> = { player: p.aiStyle, enemy: e.aiStyle };
  const actions: Action[] = [];
  const sims: number[] = [];
  clearPlanMemo();
  while (s.phase !== 'ended' && actions.length < maxActions) {
    if (cold) clearPlanMemo();
    const who = whoMustAct(s)!;
    const t = chooseAiActionTraced(s, who, styles[who]);
    actions.push(t.action);
    sims.push(t.sims);
    s = applyAction(s, t.action);
  }
  return { actions, sims, final: s };
}

describe('attack plan memo (WP-09)', () => {
  it('changes no decision and no sim count: duels play out the same with the memo cleared before every decision', () => {
    for (const [seed, a, b] of [
      [11, 'gloam', 'brother_cairn'],
      [12, 'ashlet', 'grandmother_hollyhock'],
      [13, 'cindergrave', 'sprig'],
    ] as const) {
      const before = planMemoStats.hits;
      const warm = play(seed, a, b, false);
      const hits = planMemoStats.hits - before;
      const cold = play(seed, a, b, true);
      expect(warm.actions, `${a} vs ${b}`).toEqual(cold.actions);
      expect(warm.sims, `${a} vs ${b}`).toEqual(cold.sims);
      expect(warm.final.turn).toBe(cold.final.turn);
      // The attack decisions did find the main-1 plan.
      const attacks = warm.actions.filter((x) => x.type === 'declareAttackers').length;
      expect(hits, `${a} vs ${b}: ${attacks} attack decisions`).toBeGreaterThan(0.8 * attacks);
    }
  });
});
