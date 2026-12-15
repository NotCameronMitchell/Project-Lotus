import { describe, expect, it } from 'vitest';
import { PEEK_LIFT, hitZone, peekOf } from './drag';
import type { DragZones } from './drag';

describe('hitZone (drag drop zones)', () => {
  const zones: DragZones = {
    handTop: 704,
    boardBottom: 600,
    targets: [
      { key: 's:foe', rect: { left: 10, top: 100, right: 90, bottom: 180 } },
      { key: 'p:player', rect: { left: 20, top: 650, right: 90, bottom: 700 } },
    ],
  };

  it('over the hand cancels', () => {
    expect(hitZone(zones, 50, 720)).toEqual({ kind: 'hand' });
  });

  it('just above the hand (player bar, shrine row) is not the board: it cancels', () => {
    // Regression: releasing 4px above the hand used to play the card.
    expect(hitZone(zones, 200, 700)).toEqual({ kind: 'hand' });
    expect(hitZone(zones, 200, 610)).toEqual({ kind: 'hand' });
    expect(hitZone(zones, 200, 590)).toEqual({ kind: 'board' });
  });

  it('targets win over the band (a drag target on your portrait still counts)', () => {
    expect(hitZone(zones, 50, 680)).toEqual({ kind: 'target', key: 'p:player' });
    expect(hitZone(zones, 50, 150)).toEqual({ kind: 'target', key: 's:foe' });
  });

  it('without boardBottom everything above the hand is the board', () => {
    expect(hitZone({ handTop: 704, targets: [] }, 200, 700)).toEqual({ kind: 'board' });
  });
});

describe('LR-02 thumb-peek (peekOf)', () => {
  const slots = [
    { uid: 'a', defId: 'x', left: 10, right: 74, top: 700 },
    { uid: 'b', defId: 'y', left: 40, right: 104, top: 700 },
    { uid: 'c', defId: 'z', left: 70, right: 134, top: 690 },
  ];

  it('ends a covered card strip where the next card starts', () => {
    expect(peekOf(slots, slots[0])).toEqual({ uid: 'a', defId: 'x', left: 10, right: 74, top: 700, stripRight: 40 });
    expect(peekOf(slots, slots[1]).stripRight).toBe(70);
  });

  it('shows the last card whole', () => {
    expect(peekOf(slots, slots[2])).toMatchObject({ uid: 'c', stripRight: 134, top: 690 });
  });

  it('picks a card up only after a clear rise', () => {
    expect(PEEK_LIFT).toBeGreaterThanOrEqual(20);
  });
});
