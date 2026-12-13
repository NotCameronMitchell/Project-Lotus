import { describe, expect, it } from 'vitest';
import { hitZone } from './drag';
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
