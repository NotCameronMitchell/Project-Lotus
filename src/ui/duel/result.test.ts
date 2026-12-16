/**
 * AF-08 and AF-09 (WP-10, fixed in P5's fix pass): the end of a duel.
 *
 * - The result card's tally counts only what you caused (P5-RULES-04): never life the enemy
 *   pays himself (his own rites, his Spurs' life costs).
 * - The lethal hit plays in slow motion whatever dealt it (P5-RULES-05): a rite's number and
 *   roll stretch by `LETHAL_SLOW`, and the finisher waits for them.
 * - Until the result card shows, the bar keeps the moment before the end (P5-PROD-01).
 * - The result card's petals read 🪷, never an element glyph (P5-RULES-06, P5-PROD-03).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, ELEMENT_INFO, whoMustAct } from '../../engine';
import type { Action, DuelState } from '../../engine';
import { build, uidIn } from '../../engine/testkit';
import { initGameDb } from '../../data';
import { BUTTON, resultPetals, TITLE } from './copy';
import { LETHAL_SLOW } from './choreo';
import { fixtureSpec } from './devHooks';
import { buildFx, ROLL_MS } from './fx';
import type { FinishFx, FxBatch, LifeNumFx, RollFx } from './fx';
import { barModel, finishPendingBar } from './logic';
import { bestPlay, emptyTally, tallyAction } from './tally';
import type { DuelTally } from './tally';

beforeAll(() => initGameDb());

const LIGHT = { stops: { wake: 'light', slipIn: false, tillDawn: false } } as const;
const shrines = (id: string, n: number) => Array.from({ length: n }, () => id);
const deckOf = (id: string) => Array.from({ length: 10 }, () => id);

function fixture(name: string): DuelState {
  const spec = fixtureSpec(name);
  if (!spec) throw new Error(`no fixture ${name}`);
  return build({ seed: 7, ...spec });
}

function fxOf(prev: DuelState, next: DuelState, calm = false): FxBatch {
  let id = 1;
  return buildFx(prev, next, { speed: 1, calm, enemyName: 'Old Ruo', nextId: () => id++ });
}

const items = <T>(batch: FxBatch, kind: string): T[] => batch.entries.filter((e) => e.kind === kind).map((e) => e.item as T);

/** Play actions from `s`, tallying each one; then pass until the Bud is empty. */
function playTallied(s: DuelState, actions: Action[]): { s: DuelState; tally: DuelTally } {
  let tally = emptyTally();
  const step = (a: Action) => {
    const next = applyAction(s, a, LIGHT);
    tally = tallyAction(tally, s, next);
    s = next;
  };
  for (const a of actions) step(a);
  for (let i = 0; i < 8 && (s.bud.length > 0 || s.choices.length > 0) && !s.winner; i++) step({ type: 'pass', player: whoMustAct(s)! });
  return { s, tally };
}

/** Your Cinder Arrow at his face, then passes until the Bud is empty: each action's prev and next. */
function arrowSteps(s: DuelState): Array<{ prev: DuelState; next: DuelState }> {
  const out: Array<{ prev: DuelState; next: DuelState }> = [];
  const act = (a: Action) => {
    const next = applyAction(s, a, LIGHT);
    out.push({ prev: s, next });
    s = next;
  };
  act({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'cinder_arrow'), target: { kind: 'player', player: 'enemy' } });
  for (let i = 0; i < 8 && s.bud.length > 0 && !s.winner; i++) act({ type: 'pass', player: whoMustAct(s)! });
  return out;
}

describe("the result card's tally counts only what you caused (AF-09, P5-RULES-04)", () => {
  it('the enemy paying his own life (Whispered Bargain) is no damage you dealt', () => {
    const s0 = build({
      seed: 3,
      active: 'enemy',
      player: { shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
      enemy: { hand: ['whispered_bargain'], shrines: shrines('shrine_shade', 3), deck: deckOf('shrine_shade') },
    });
    const { s, tally } = playTallied(s0, [{ type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'whispered_bargain') }]);
    expect(s.players.enemy.life).toBe(18);
    expect(tally.dealt).toBe(0);
    expect(bestPlay(tally)).toBeNull();
  });

  it("the enemy's Spur life cost (Mournscarab) is no damage you dealt", () => {
    const s0 = build({
      seed: 3,
      active: 'enemy',
      player: { spirits: ['sh_mournscarab'], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
      enemy: { spirits: ['sh_mournscarab'], shrines: shrines('shrine_shade', 3), deck: deckOf('shrine_shade') },
    });
    const target = { kind: 'spirit' as const, uid: uidIn(s0, 'player', 'spirits', 'sh_mournscarab') };
    const { s, tally } = playTallied(s0, [{ type: 'spur', player: 'enemy', uid: uidIn(s0, 'enemy', 'spirits', 'sh_mournscarab'), index: 1, target }]);
    expect(s.players.enemy.life).toBe(18);
    expect(tally.dealt).toBe(0);
  });

  it('life the enemy loses to your drain counts, and so does your blow', () => {
    const s0 = build({
      seed: 3,
      player: { hand: ['sip_of_dusk', 'cinder_arrow'], shrines: [...shrines('shrine_shade', 2), ...shrines('shrine_ember', 2)], deck: deckOf('shrine_tide') },
      enemy: { shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
    });
    let { s, tally } = playTallied(s0, [{ type: 'cast', player: 'player', uid: uidIn(s0, 'player', 'hand', 'sip_of_dusk') }]);
    expect(s.players.enemy.life).toBe(18);
    expect(tally.dealt).toBe(2);
    const more = playTallied(s, [{ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'cinder_arrow'), target: { kind: 'player', player: 'enemy' } }]);
    s = more.s;
    tally = { dealt: tally.dealt + more.tally.dealt, played: tally.played + more.tally.played, impact: { ...tally.impact, ...more.tally.impact } };
    expect(s.players.enemy.life).toBe(15);
    expect(tally.dealt).toBe(5);
    expect(tally.played).toBe(2);
  });
});

describe('the lethal hit plays slow, whatever dealt it (AF-09, P5-RULES-05)', () => {
  /** tourWin: one Cinder Arrow at his face (2 life) ends the duel. */
  function lethalArrow(): { prev: DuelState; next: DuelState } {
    const steps = arrowSteps(fixture('tourWin'));
    const last = steps[steps.length - 1];
    if (!last.next.winner) throw new Error('the arrow did not end the duel');
    return last;
  }

  it("a lethal rite: its number pops and holds at 0.5×, its roll is slowed, and the finisher waits for them", () => {
    const { prev, next } = lethalArrow();
    expect(next.winner).toBe('player');
    const batch = fxOf(prev, next);
    const [num] = items<LifeNumFx>(batch, 'lifeNums');
    expect(num).toMatchObject({ player: 'enemy', amount: -3, slow: LETHAL_SLOW });
    const [roll] = items<RollFx>(batch, 'rolls');
    expect(roll.duration).toBe(ROLL_MS * LETHAL_SLOW);
    const [fin] = items<FinishFx>(batch, 'finish');
    expect(fin.kind).toBe('win');
    expect(fin.delay).toBeGreaterThanOrEqual(num.delay + 900 * LETHAL_SLOW);
    // Under calm motion nothing plays slow.
    const calm = fxOf(prev, next, true);
    expect(items<LifeNumFx>(calm, 'lifeNums')[0].slow).toBeUndefined();
    expect(items<RollFx>(calm, 'rolls')[0].duration).toBe(0);
  });

  it('a blow that does not end the duel plays at normal speed', () => {
    const s0 = fixture('tourWin');
    const steps = arrowSteps({ ...s0, players: { ...s0.players, enemy: { ...s0.players.enemy, life: 10 } } });
    const nums = steps.flatMap((st) => items<LifeNumFx>(fxOf(st.prev, st.next), 'lifeNums'));
    expect(nums.map((n) => [n.amount, n.slow])).toEqual([[-3, undefined]]);
    expect(steps[steps.length - 1].next.players.enemy.life).toBe(7);
  });
});

describe('the bar while the last blow and the finisher play (AF-08, P5-PROD-01)', () => {
  it('keeps the moment before the end, with a disabled Wait: no Victory and no Continue', () => {
    const steps = arrowSteps(fixture('tourWin'));
    const { prev: pre, next: s } = steps[steps.length - 1];
    expect(s.winner).toBe('player');
    expect(pre.winner).toBeNull();
    const input = { enemyName: 'Old Ruo', slipIn: false };
    // The finished duel's own bar: Victory and Continue (shown with the result card).
    const done = barModel({ state: s, ...input });
    expect(done.title).toBe(TITLE.victory);
    expect(done.primary).toMatchObject({ action: 'finish', label: BUTTON.continue });
    // Before the card shows: the bar of the moment before, waiting.
    const before = barModel({ state: pre, ...input });
    const pending = finishPendingBar(before);
    expect(pending.title).toBe(before.title);
    expect(pending.title).not.toBe(TITLE.victory);
    expect(pending.primary).toMatchObject({ action: 'wait', label: BUTTON.wait, disabled: true });
    expect(pending.secondary ?? null).toBeNull();
    expect(pending.hint).toBe('');
  });
});

describe("the result card's petals (0b, P5-RULES-06, P5-PROD-03)", () => {
  it('read 🪷, the petals glyph, never an element glyph', () => {
    expect(resultPetals(10)).toBe('+10 🪷');
    for (const info of Object.values(ELEMENT_INFO)) expect(resultPetals(10)).not.toContain(info.glyph);
  });
});
