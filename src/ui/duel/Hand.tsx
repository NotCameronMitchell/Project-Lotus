/**
 * The player's hand: a horizontal row of small cards that overlaps (fans) when
 * long and scrolls past that. Tap selects a card (details + Play), long-press
 * shows details, and pressing a card and moving it up picks it up to drag it
 * onto the battlefield (see drag.ts). Sideways swipes scroll a long hand.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import type { CardInstance } from '../../engine';
import { CardFace } from '../components/CardFace';
import { BudIcon } from './BudChip';
import { REASON_GLYPH, REASON_LABEL } from './copy';
import { useNoScrollWhileDragging } from './drag';
import { useElementSize } from './hooks';
import type { HandLook } from './logic';

export interface HandProps {
  cards: CardInstance[];
  /** Card width in px (height follows 5:7). */
  cardWidth: number;
  selected: string | null;
  /**
   * How each card shows (5.5, FC-06): it glows when castable with your say, else dims by
   * 20% with a reason glyph; Windsown cards carry the 🌬️ corner glyph.
   */
  looks: ReadonlyMap<string, HandLook>;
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
  /** FC-19: the selected card's lifted preview, stood just above the hand. */
  preview?: ComponentChildren;
}

const GAP = 5;
const NEVER = () => false;

export function Hand({ cards, cardWidth, selected, looks, dimOthers, onSelect, dragUid, onCardPointerDown, isDragging, redeal, preview }: HandProps) {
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
    // At 360 px wide the cards peek by 40% (5.12).
    step = Math.max(cardWidth * (size.width <= 360 ? 0.4 : 0.55), (avail - cardWidth) / (n - 1));
  }
  const overlap = step - cardWidth; // negative when overlapping
  const scrolls = n > 1 && cardWidth + step * (n - 1) > avail + 1;

  return (
    <div class={`hand ${dragUid ? 'is-dragging' : ''} ${dealing ? 'is-dealing' : ''} ${preview ? 'has-preview' : ''}`} ref={ref} data-testid="hand">
      {preview}
      <div class={`hand-row ${scrolls ? 'is-scrolling' : ''} ${overlap < 0 ? 'is-overlapped' : ''}`} style={{ '--hand-w': `${cardWidth}px` }}>
        {n === 0 && <div class="hand-empty faint">Your hand is empty</div>}
        {cards.map((c, i) => {
          const isSel = selected === c.uid;
          const look = looks.get(c.uid);
          const canPlay = !!look?.glow;
          const reason = look && !look.glow ? look.reason : null;
          const isDrag = dragUid === c.uid;
          return (
            <div
              key={c.uid}
              class={`hand-slot ${isSel ? 'is-selected' : ''} ${canPlay ? 'is-playable' : ''} ${reason ? 'is-reason-dim' : ''} ${isDrag ? 'is-drag-source' : ''}`}
              data-testid="hand-card"
              data-uid={c.uid}
              data-playable={canPlay ? 'true' : 'false'}
              data-reason={reason ?? undefined}
              data-windsown={look?.windsown ? 'true' : undefined}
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
              {look?.windsown && (
                <span class="hand-windsown" aria-hidden="true" title="Windsown">
                  🌬️
                </span>
              )}
              {reason && (
                <span class={`hand-reason reason-${reason}`} title={REASON_LABEL[reason]} aria-label={REASON_LABEL[reason]} data-testid="hand-reason">
                  {reason === 'budFull' ? <BudIcon size={12} /> : REASON_GLYPH[reason]}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
