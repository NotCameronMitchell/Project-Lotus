import { describe, expect, it } from 'vitest';
import type { BudItem, DuelState, GameEvent } from '../../engine';
import { nextRecentPlays } from './recentPlays';

const card = (id: string, defId: string, controller: 'player' | 'enemy' = 'enemy'): GameEvent =>
  ({ type: 'budAdded', player: controller, item: { id, batch: id, controller, source: { kind: 'card', card: { uid: `c-${id}`, defId } } } as BudItem }) as GameEvent;
const spur = (id: string, defId: string): GameEvent =>
  ({ type: 'budAdded', player: 'enemy', item: { id, batch: id, controller: 'enemy', source: { kind: 'spur', uid: 'u1', defId, index: 0 } } as BudItem }) as GameEvent;
const ability = (id: string, defId: string): GameEvent =>
  ({ type: 'budAdded', player: 'enemy', item: { id, batch: id, controller: 'enemy', source: { kind: 'trigger', on: 'arrive', uid: 'u2', defId } } as BudItem }) as GameEvent;
const state = (events: GameEvent[]) => ({ events }) as unknown as DuelState;

describe('FC-10 recent plays', () => {
  it('keeps the enemy cards and Spurs, newest first, at most 4; abilities and your plays stay out', () => {
    let list = nextRecentPlays([], state([card('b1', 'cinder_arrow'), ability('b2', 'mistveil_swan'), card('b3', 'ember_flick', 'player')]));
    expect(list.map((p) => p.id)).toEqual(['b1']);
    list = nextRecentPlays(list, state([spur('b4', 'pillar_sage'), card('b5', 'a'), card('b6', 'b'), card('b7', 'c')]));
    expect(list.map((p) => p.id)).toEqual(['b7', 'b6', 'b5', 'b4']);
    expect(list[3].kind).toBe('spur');
  });

  it('a nipped or dropped play keeps its place with its status', () => {
    let list = nextRecentPlays([], state([card('b1', 'cinder_arrow'), card('b2', 'ember_flick')]));
    list = nextRecentPlays(list, state([{ type: 'nipped', id: 'b1', by: 'player', defId: 'cinder_arrow' } as GameEvent]));
    list = nextRecentPlays(list, state([{ type: 'dropped', id: 'b2', player: 'enemy', defId: 'ember_flick' } as GameEvent]));
    expect(list.map((p) => `${p.id}:${p.status}`)).toEqual(['b2:dropped', 'b1:nipped']);
  });
});
