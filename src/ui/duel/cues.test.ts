/**
 * SH-02 (plan 6.10): the duel cue set and its counter (smoke reads it through the dev hooks),
 * `bud.ability` once per batch of copies, and AF-09's result-card tally.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAction, whoMustAct } from '../../engine';
import type { DuelState } from '../../engine';
import { build, uidIn } from '../../engine/testkit';
import { initGameDb } from '../../data';
import { cueBase, cueStats, DUEL_CUES, duelCue, resetCueStats } from './cues';
import { fixtureSpec } from './devHooks';
import { buildFx } from './fx';
import type { FxBatch } from './fx';
import { bestPlay, emptyTally, tallyAction } from './tally';

beforeAll(() => initGameDb());
beforeEach(() => resetCueStats());

const LIGHT = { stops: { wake: 'light', slipIn: false, tillDawn: false } } as const;

function fixture(name: string): DuelState {
  const spec = fixtureSpec(name);
  if (!spec) throw new Error(`no fixture ${name}`);
  return build({ seed: 7, ...spec });
}

function fxOf(prev: DuelState, next: DuelState): FxBatch {
  let id = 1;
  return buildFx(prev, next, { speed: 1, enemyName: 'Old Ruo', nextId: () => id++ });
}

describe('the duel cue set (6.10, SH-02)', () => {
  it('holds every duel cue of 6.10 but the lethal loop (AF-14, P2), each once', () => {
    expect(new Set(DUEL_CUES).size).toBe(DUEL_CUES.length);
    expect(DUEL_CUES).toHaveLength(38);
    expect(DUEL_CUES).not.toContain('lethal.loop');
    for (const id of ['bud.ability', 'choice.open', 'window.dusk', 'card.land', 'spirit.fall', 'wilt'] as const) expect(DUEL_CUES).toContain(id);
  });

  it('element variants count under their base', () => {
    expect(cueBase('card.land.ember')).toBe('card.land');
    expect(cueBase('spirit.fall.tide')).toBe('spirit.fall');
    expect(cueBase('bud.unfurl')).toBe('bud.unfurl');
    duelCue('card.cast.bloom');
    duelCue('card.cast.none');
    expect(cueStats['card.cast']).toBe(2);
  });

  it('bud.ability counts once per batch of copies; a new batch counts again', () => {
    duelCue('bud.ability', { el: 'shade', batch: 'b1' });
    duelCue('bud.ability', { el: 'shade', batch: 'b1' });
    duelCue('bud.ability', { el: 'shade', batch: 'b1' });
    expect(cueStats['bud.ability']).toBe(1);
    duelCue('bud.ability', { el: 'ember', batch: 'b2' });
    expect(cueStats['bud.ability']).toBe(2);
    resetCueStats();
    expect(cueStats['bud.ability']).toBeUndefined();
    duelCue('bud.ability', { batch: 'b1' });
    expect(cueStats['bud.ability']).toBe(1);
  });

  it('the ability rows scene: three recalls budding together ask for bud.ability once', () => {
    let s = fixture('abilityRows');
    s = applyAction(s, { type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'elder_solcinder') }, LIGHT);
    let recalls = 0;
    for (let i = 0; i < 12 && !s.winner; i++) {
      const who = whoMustAct(s);
      if (!who || s.choices.length) break;
      const prev = s;
      s = applyAction(s, { type: 'pass', player: who }, LIGHT);
      const batch = fxOf(prev, s);
      const asks = batch.cues.filter((c) => c.id === 'bud.ability');
      const batches = new Set(asks.map((c) => c.opts?.batch));
      // One cue per batch in the timeline already (6.10).
      expect(asks.length).toBe(batches.size);
      const before = cueStats['bud.ability'] ?? 0;
      for (const c of batch.cues) duelCue(c.id, c.opts);
      expect((cueStats['bud.ability'] ?? 0) - before).toBe(batches.size);
      // The three recalls bud as one batch (they may unfurl in the same action).
      const byBatch = new Map<string, number>();
      for (const e of s.events) if (e.type === 'budAdded' && e.item.controller === 'player' && e.item.source.kind === 'trigger') byBatch.set(e.item.batch, (byBatch.get(e.item.batch) ?? 0) + 1);
      for (const [b, n] of byBatch) if (n === 3) recalls = asks.filter((c) => c.opts?.batch === b).length;
      if (s.bud.length === 0 && i > 0) break;
    }
    expect(recalls).toBe(1);
  });
});

describe("the result card's tally (AF-09)", () => {
  it('counts the cards you played, the damage you dealt and your best play', () => {
    let s = fixture('bud');
    let tally = emptyTally();
    const step = (next: DuelState) => {
      tally = tallyAction(tally, s, next);
      s = next;
    };
    step(applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'cinder_arrow'), target: { kind: 'player', player: 'enemy' } }, LIGHT));
    expect(tally.played).toBe(1);
    for (let i = 0; i < 6 && s.bud.length > 0; i++) step(applyAction(s, { type: 'pass', player: whoMustAct(s)! }, LIGHT));
    const dealt = 20 - s.players.enemy.life;
    expect(dealt).toBeGreaterThan(0);
    expect(tally.dealt).toBe(dealt);
    expect(bestPlay(tally)).toEqual({ defId: 'cinder_arrow', points: dealt });
    // The enemy's own casts count nothing for you.
    expect(bestPlay(emptyTally())).toBeNull();
  });
});
