/**
 * P4-PROD-01 and P4-PROD-05: a choice of yours shows its surface only once the board has shown
 * what caused it, and the order sheet is the only confirm while it asks.
 *
 * The screen shows the order sheet, the stake prompt and a re-aim only when `useDuelFx` has
 * settled (every batch has played), and `choice.open` plays with it: at the end of the batch
 * that opened the choice, after the enemy's cast spotlight, the unfurl peel, the fall and the
 * bud beat. These tests pin that end on the real scene fixtures (devHooks.ts).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction } from '../../engine';
import type { DuelState } from '../../engine';
import { build, uidIn } from '../../engine/testkit';
import { initGameDb } from '../../data';
import { fixtureSpec } from './devHooks';
import { buildFx } from './fx';
import type { FxBatch, FxEntry } from './fx';
import { barModel } from './logic';

beforeAll(() => initGameDb());

const TILL_DAWN = { stops: { wake: 'light', slipIn: false, tillDawn: true } } as const;
const LIGHT = { stops: { wake: 'light', slipIn: false, tillDawn: false } } as const;

function fixture(name: string): DuelState {
  const spec = fixtureSpec(name);
  if (!spec) throw new Error(`no fixture ${name}`);
  return build({ seed: 7, ...spec });
}

function fxOf(prev: DuelState, next: DuelState, speed = 1): FxBatch {
  let id = 1;
  return buildFx(prev, next, { speed, enemyName: 'Old Ruo', nextId: () => id++ });
}

/** When an entry's picture has finished (a ghost fades for 650 ms, 900 for Perennial, after its delay). */
function visualEnd(e: FxEntry, speed = 1): number {
  const item = e.item as { delay?: number; duration?: number; kind?: string };
  if (e.kind === 'ghosts') return (item.delay ?? 0) + Math.round((item.kind === 'perennial' ? 900 : 650) * speed);
  if (item.duration !== undefined) return (item.delay ?? 0) + item.duration;
  return e.end;
}

describe('a choice of yours waits for the board (P4-PROD-01)', () => {
  it('order sheet: his Cinder Arrow fells your Ninelife Gravecat; the sheet opens after the cast, the peel, the fall and the bud beat', () => {
    for (const speed of [1, 0.5]) {
      const s0 = fixture('order');
      const cat = uidIn(s0, 'player', 'spirits', 'ec_sh_ninelife_gravecat');
      const s1 = applyAction(s0, { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'cinder_arrow'), target: { kind: 'spirit', uid: cat } }, TILL_DAWN);
      expect(s1.choices[0]).toMatchObject({ kind: 'order', player: 'player' });
      const batch = fxOf(s0, s1, speed);
      const open = batch.cues.filter((c) => c.id === 'choice.open');
      expect(open).toHaveLength(1);
      const at = open[0].at;
      // The whole batch has played by then: the screen's `settled` flips at `total`.
      expect(at).toBe(batch.total);
      const kinds = new Set(batch.entries.map((e) => e.kind));
      for (const k of ['spots', 'ghosts', 'buds', 'beats'] as const) expect(kinds.has(k), k).toBe(true);
      for (const e of batch.entries.filter((x) => ['spots', 'buds', 'beats'].includes(x.kind))) {
        expect(visualEnd(e, speed), `${e.kind} ends before the sheet`).toBeLessThanOrEqual(at);
      }
      // The fallen Gravecat's ghost: at most its last 50 ms of fade under the sheet.
      for (const e of batch.entries.filter((x) => x.kind === 'ghosts')) expect(visualEnd(e, speed)).toBeLessThanOrEqual(at + 50);
      // The cast spotlight alone is 1400 ms at normal speed (rise, hold, dock; the hold is never shortened).
      expect(at).toBeGreaterThanOrEqual(Math.round(350 * speed) + 800 + Math.round(250 * speed));
    }
  });

  it('stake prompt: the Heron peels before the prompt asks', () => {
    const s0 = fixture('stake');
    const arrow = uidIn(s0, 'player', 'hand', 'cinder_arrow');
    let s = applyAction(s0, { type: 'cast', player: 'player', uid: arrow, target: { kind: 'player', player: 'enemy' } }, LIGHT);
    const top = s.bud[s.bud.length - 1];
    s = applyAction(s, { type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'bd_what_the_heron_asks'), target: { kind: 'bud', id: top.id } }, LIGHT);
    // You tap Unfurl: the Heron unfurls and asks.
    for (let i = 0; i < 4 && !s.choices.length; i++) {
      const prev = s;
      s = applyAction(s, { type: 'pass', player: s.priority! }, LIGHT);
      if (s.choices.length) {
        expect(s.choices[0]).toMatchObject({ kind: 'stake', player: 'player' });
        const batch = fxOf(prev, s);
        const peel = batch.entries.find((e) => e.kind === 'buds' && (e.item as { kind: string }).kind === 'peel');
        expect(peel).toBeTruthy();
        const open = batch.cues.find((c) => c.id === 'choice.open');
        expect(open?.at).toBe(batch.total);
        expect(visualEnd(peel!)).toBeLessThanOrEqual(open!.at);
      }
    }
    expect(s.choices[0]?.kind).toBe('stake');
  });
});

describe('the order sheet is the only confirm (P4-PROD-05)', () => {
  it("while it asks, the bar under its backdrop shows no title, hint or button of its own", () => {
    const s0 = fixture('order');
    const cat = uidIn(s0, 'player', 'spirits', 'ec_sh_ninelife_gravecat');
    const s1 = applyAction(s0, { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'cinder_arrow'), target: { kind: 'spirit', uid: cat } }, TILL_DAWN);
    const bar = barModel({ state: s1, enemyName: 'Old Ruo', slipIn: false });
    expect(bar.titleHidden).toBe(true);
    expect(bar.hint).toBe('');
    expect(bar.primary).toMatchObject({ action: 'order', hidden: true });
    expect(bar.secondary ?? null).toBeNull();
  });
});
