/**
 * The player's hand: a horizontal row of small cards that overlaps (fans) when
 * long and scrolls past that. Tap selects a card (details + Play), long-press
 * shows details, and pressing a card and moving it up picks it up to drag it
 * onto the battlefield (see drag.ts). Sideways swipes scroll a long hand.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type { CardInstance } from '../../engine';
import { CardFace } from '../components/CardFace';
import { useNoScrollWhileDragging } from './drag';
import { useElementSize } from './hooks';

export interface HandProps {
  cards: CardInstance[];
  /** Card width in px (height follows 5:7). */
  cardWidth: number;
  selected: string | null;
  /** Hand uids that can be played right now (glow: they can be dragged onto the board). */
  playable: Set<string>;
  /** Dim everything (e.g. while choosing a target). */
  dimOthers?: boolean;
  onSelect: (uid: string) => void;
  /** The card being dragged (its slot is left as a faint placeholder). */
  dragUid?: string | null;
  /** Pointer-down on a card (starts a possible drag). */
  onCardPointerDown?: (e: PointerEvent, uid: string, defId: string) => void;
  /** True while a card is held (the hand then never scrolls). */
  isDragging?: () => boolean;
  /** Set right after the hands were re-dealt (wheel): cards deal in one by one. */
  redeal?: boolean;
}

const GAP = 5;
const NEVER = () => false;

export function Hand({ cards, cardWidth, selected, playable, dimOthers, onSelect, dragUid, onCardPointerDown, isDragging, redeal }: HandProps) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useElementSize(ref);
  useNoScrollWhileDragging(ref, isDragging ?? NEVER);
  const [dealing, setDealing] = useState(!!redeal);
  useEffect(() => {
    if (!dealing) return undefined;
    const t = setTimeout(() => setDealing(false), 1400);
    return () => clearTimeout(t);
  }, []);

  const n = cards.length;
  const avail = Math.max(0, size.width - 20);
  let step = cardWidth + GAP;
  if (n > 1 && avail > 0 && n * cardWidth + (n - 1) * GAP > avail) {
    // Overlap so everything fits, but never hide more than ~45% of a card; scroll beyond that.
    step = Math.max(cardWidth * 0.55, (avail - cardWidth) / (n - 1));
  }
  const overlap = step - cardWidth; // negative when overlapping
  const scrolls = n > 1 && cardWidth + step * (n - 1) > avail + 1;

  return (
    <div class={`hand ${dragUid ? 'is-dragging' : ''} ${dealing ? 'is-dealing' : ''}`} ref={ref} data-testid="hand">
      <div class={`hand-row ${scrolls ? 'is-scrolling' : ''} ${overlap < 0 ? 'is-overlapped' : ''}`} style={{ '--hand-w': `${cardWidth}px` }}>
        {n === 0 && <div class="hand-empty faint">Your hand is empty</div>}
        {cards.map((c, i) => {
          const isSel = selected === c.uid;
          const canPlay = playable.has(c.uid);
          const isDrag = dragUid === c.uid;
          return (
            <div
              key={c.uid}
              class={`hand-slot ${isSel ? 'is-selected' : ''} ${canPlay ? 'is-playable' : ''} ${isDrag ? 'is-drag-source' : ''}`}
              data-testid="hand-card"
              data-uid={c.uid}
              data-playable={canPlay ? 'true' : 'false'}
              style={{ marginLeft: i === 0 ? 0 : `${overlap}px`, zIndex: isSel ? 30 : i + 1, '--deal-i': i } as JSX.CSSProperties}
              onPointerDown={onCardPointerDown ? (e) => onCardPointerDown(e as PointerEvent, c.uid, c.defId) : undefined}
            >
              <CardFace
                card={c.defId}
                size="sm"
                width={cardWidth}
                selected={isSel}
                glow={canPlay && !isSel}
                class={dimOthers && !isSel ? 'is-muted' : ''}
                onClick={() => onSelect(c.uid)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
