/** WP-01: the duel UI helpers know the v0.3 phases and Bud targets (plan 0b, 5.2). */
import { beforeAll, describe, expect, it } from 'vitest';
import type { BudItem, DuelState } from '../../engine';
import { build, uidIn, useTestDb } from '../../engine/testkit';
import { budItemName, phaseLabel, refKey, targetName } from './logic';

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
