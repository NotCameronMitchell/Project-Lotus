/** WP-01: the duel UI helpers know the v0.3 phases and Bud targets (plan 0b, 5.2). */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, whoMustAct } from '../../engine';
import type { BudItem, DuelState } from '../../engine';
import { build, uidIn, useTestDb } from '../../engine/testkit';
import { budItemName, enemyActingBar, phaseLabel, refKey, targetName } from './logic';

beforeAll(useTestDb);

describe('v0.3 phases and Bud targets in the UI helpers', () => {
  it('labels the windows by their terms', () => {
    expect(phaseLabel('rustle')).toBe('Rustle');
    expect(phaseLabel('brink')).toBe('Brink');
    expect(phaseLabel('dusk')).toBe('Dusk');
  });

  it('names budding items and keys Bud refs apart from spirits and players', () => {
    const base = build({ enemy: { spirits: ['moss_bear'] } });
    const bear = uidIn(base, 'enemy', 'spirits', 'moss_bear');
    const bud: BudItem[] = [
      { id: 'b1', batch: 'b1', controller: 'enemy', source: { kind: 'card', card: { uid: 'h1', defId: 'flare', owner: 'enemy' } } },
      { id: 'b2', batch: 'b2', controller: 'player', source: { kind: 'trigger', on: 'arrive', uid: 'u2', defId: 'moss_bear' } },
      { id: 'b3', batch: 'b3', controller: 'player', source: { kind: 'spur', uid: 'u3', defId: 'moss_bear', index: 0 } },
    ];
    const s: DuelState = { ...base, bud, priority: 'player', passedBy: 'enemy' };
    expect(bud.map(budItemName)).toEqual(['Flare', "Moss Bear's ability", "Moss Bear's Spur"]);
    expect(targetName(s, { kind: 'bud', id: 'b1' })).toBe("the enemy's Flare");
    expect(targetName(s, { kind: 'bud', id: 'b1' }, 'Old Ruo')).toBe("Old Ruo's Flare");
    expect(targetName(s, { kind: 'bud', id: 'b2' })).toBe("your Moss Bear's ability");
    expect(targetName(s, { kind: 'bud', id: 'gone' })).toBe('something budding');
    expect(targetName(s, { kind: 'spirit', uid: bear })).toBe("the enemy's Moss Bear");
    expect(refKey({ kind: 'bud', id: 'b1' })).toBe('b:b1');
    expect(refKey({ kind: 'spirit', uid: 'b1' })).toBe('s:b1');
    expect(refKey({ kind: 'player', player: 'enemy' })).toBe('p:enemy');
  });
});

describe('the phase bar while the enemy holds the say (plan 5.2; P2 review P2-PROD-3)', () => {
  const lots = ['shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_stone', 'shrine_ember'];
  const deck = ['pebble', 'pebble', 'pebble', 'pebble'];
  /** The human's turn; the enemy holds a Windsown Zap, so it is woken whenever it gets the say. */
  const humansTurn = (): DuelState =>
    build({ player: { hand: ['zap'], shrines: lots, deck }, enemy: { hand: ['zap'], shrines: lots, deck } });

  it("on the human's turn it stays the human's turn: the window or the budding item, and the enemy considers", () => {
    // End turn: Dusk opens and the enemy (whose turn it isn't) speaks first.
    const dusk = applyAction(humansTurn(), { type: 'endTurn', player: 'player' });
    expect([dusk.active, dusk.phase, whoMustAct(dusk)]).toEqual(['player', 'dusk', 'enemy']);
    expect(enemyActingBar(dusk, 'Old Ruo')).toEqual({ title: 'Dusk', hint: 'Old Ruo considers…', wait: '…' });
    // The human's Zap buds: the enemy holds the say on it.
    const s0 = humansTurn();
    const zap = uidIn(s0, 'player', 'hand', 'zap');
    const cast = applyAction(s0, { type: 'cast', player: 'player', uid: zap, target: { kind: 'player', player: 'enemy' } });
    expect([cast.active, whoMustAct(cast)]).toEqual(['player', 'enemy']);
    expect(enemyActingBar(cast, 'Old Ruo')).toEqual({ title: 'Budding · Zap', hint: 'Old Ruo considers…', wait: '…' });
    for (const s of [dusk, cast]) expect(enemyActingBar(s, 'Old Ruo').title).not.toMatch(/'s turn/);
  });

  it("on the enemy's turn it reads as the enemy's turn; defending, the enemy blocks", () => {
    const s: DuelState = { ...humansTurn(), active: 'enemy', phase: 'declareAttackers' };
    expect(enemyActingBar(s, 'Old Ruo')).toEqual({ title: "Old Ruo's turn", hint: 'Choosing attackers…', wait: 'Enemy turn…' });
    expect(enemyActingBar({ ...s, phase: 'main1' }, 'Old Ruo').title).toBe("Old Ruo's turn");
    const blocks: DuelState = { ...humansTurn(), phase: 'declareBlockers' };
    expect(enemyActingBar(blocks, 'Old Ruo')).toMatchObject({ title: 'Old Ruo blocks', hint: 'Choosing blockers…' });
  });
});
