/**
 * The player's hand: a row of small cards that overlaps (fans) to fit the screen (LR-02: 40% of
 * each card shows up to 8 cards, and beyond 8 the fan compresses down to strips; only a hand
 * too big for even that scrolls). Each covered card shows a strip with 14 px cost pips and a
 * 12 px name tab; the whole card shows its name tab on its plaque.
 *
 * Tap selects a card (the lifted preview with Play, FC-19), long-press shows details, pressing
 * a card and moving it up picks it up to drag it onto the battlefield (drag.ts), and sliding
 * sideways along the fan is the thumb-peek: the card under the thumb is enlarged 1.6× with its
 * full name, cost and type (pushing up from there picks it up).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { cardTypeLine } from '../../data';
import { getCardDef } from '../../engine';
import type { CardInstance } from '../../engine';
import { CardFace } from '../components/CardFace';
import { CostPips } from '../components/CostPips';
import { BudIcon } from './BudChip';
import { REASON_GLYPH, REASON_LABEL } from './copy';
import { useNoScrollWhileDragging } from './drag';
import type { HandPeek } from './drag';
import { PEEK_SCALE, WIDE_STRIP, handFan, peekLeft } from './handFan';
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
  /** Pointer-down on a card (starts a possible drag or thumb-peek). */
  onCardPointerDown?: (e: PointerEvent, uid: string, defId: string) => void;
  /** True while a card is held (the hand then never scrolls). */
  isDragging?: () => boolean;
  /** Set right after the hands were re-dealt (wheel): cards deal in one by one. */
  redeal?: boolean;
  /** FC-19: the selected card's lifted preview, stood just above the hand. */
  preview?: ComponentChildren;
  /** LR-02: the card enlarged under a sliding thumb. */
  peek?: HandPeek | null;
  /** The viewport's width (the peek stays inside it). */
  viewportWidth?: number;
  /** The viewport's height (the peek stands above the hand). */
  viewportHeight?: number;
}

const NEVER = () => false;

/** LR-02: the thumb-peek: the card 1.6× over its strip, with its full name, cost and type. */
export function HandPeekCard({ peek, cardWidth, viewportWidth, viewportHeight }: { peek: HandPeek; cardWidth: number; viewportWidth: number; viewportHeight: number }) {
  const def = getCardDef(peek.defId);
  const w = Math.round(cardWidth * PEEK_SCALE);
  // The caption may be wider than the card (a long name wraps inside it).
  const boxW = Math.max(w, 156);
  const left = peekLeft(peek, peek.stripRight, boxW, 8, Math.max(boxW + 16, viewportWidth - 8));
  const bottom = Math.max(0, viewportHeight - peek.top + 6);
  return (
    <div
      class="hand-peek"
      data-testid="hand-peek"
      data-uid={peek.uid}
      aria-hidden="true"
      style={{ left: `${Math.round(left)}px`, bottom: `${Math.round(bottom)}px`, width: `${boxW}px` } as JSX.CSSProperties}
    >
      <div class="hand-peek-caption">
        <span class="hand-peek-name" data-testid="hand-peek-name">
          {def.name}
        </span>
        <span class="hand-peek-meta">
          <CostPips cost={def.cost} size="md" showZero={def.type !== 'shrine'} />
          <span class="hand-peek-type">{cardTypeLine(def)}</span>
        </span>
      </div>
      <CardFace card={def} size="sm" width={w} onLongPress={false} class="hand-peek-card" />
    </div>
  );
}

export function Hand({ cards, cardWidth, selected, looks, dimOthers, onSelect, dragUid, onCardPointerDown, isDragging, redeal, preview, peek, viewportWidth, viewportHeight }: HandProps) {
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
  const fan = handFan(n, cardWidth, size.width);
  const fanned = fan.overlapped && !fan.scrolls;
  /** A strip wide enough for the name to run the card's height with the pips beside it. */
  const wide = fan.step >= WIDE_STRIP;

  return (
    <div class={`hand ${dragUid ? 'is-dragging' : ''} ${dealing ? 'is-dealing' : ''} ${preview ? 'has-preview' : ''} ${peek ? 'is-peeking' : ''}`} ref={ref} data-testid="hand">
      {preview}
      {peek && <HandPeekCard peek={peek} cardWidth={cardWidth} viewportWidth={viewportWidth ?? size.width} viewportHeight={viewportHeight ?? 0} />}
      <div
        class={`hand-row ${fan.scrolls ? 'is-scrolling' : ''} ${fan.overlapped ? 'is-overlapped' : ''} ${fanned ? 'is-fanned' : ''} ${fan.compressed ? 'is-compressed' : ''}`}
        style={{ '--hand-w': `${cardWidth}px`, '--strip': `${Math.round(fan.step)}px` }}
        data-fan={fan.scrolls ? 'scroll' : fan.compressed ? 'compressed' : fan.overlapped ? 'fanned' : 'open'}
      >
        {n === 0 && <div class="hand-empty faint">Your hand is empty</div>}
        {cards.map((c, i) => {
          const def = getCardDef(c.defId);
          const isSel = selected === c.uid;
          const look = looks.get(c.uid);
          const canPlay = !!look?.glow;
          const reason = look && !look.glow ? look.reason : null;
          const isDrag = dragUid === c.uid;
          const isPeek = peek?.uid === c.uid;
          // LR-02: a covered card shows its strip (pips and a name tab); the last one shows whole.
          const strip = fan.overlapped && i < n - 1 && !isSel;
          return (
            <div
              key={c.uid}
              class={`hand-slot ${strip ? 'is-strip' : ''} ${isSel ? 'is-selected' : ''} ${canPlay ? 'is-playable' : ''} ${reason ? 'is-reason-dim' : ''} ${isDrag ? 'is-drag-source' : ''} ${isPeek ? 'is-peeked' : ''}`}
              data-testid="hand-card"
              data-uid={c.uid}
              data-playable={canPlay ? 'true' : 'false'}
              data-reason={reason ?? undefined}
              data-windsown={look?.windsown ? 'true' : undefined}
              style={{ marginLeft: i === 0 ? 0 : `${fan.overlap}px`, zIndex: isSel ? 30 : i + 1, '--deal-i': i } as JSX.CSSProperties}
              onPointerDown={onCardPointerDown ? (e) => onCardPointerDown(e as PointerEvent, c.uid, c.defId) : undefined}
            >
              <CardFace
                card={def}
                size="sm"
                width={cardWidth}
                selected={isSel}
                glow={canPlay && !isSel}
                class={dimOthers && !isSel ? 'is-muted' : ''}
                onClick={() => onSelect(c.uid)}
              />
              {strip ? (
                <span class={`hand-tab is-strip ${wide ? 'is-wide' : ''} ${reason ? 'has-reason' : ''}`} data-testid="hand-tab" aria-hidden="true">
                  <CostPips cost={def.cost} size="sm" showZero={def.type !== 'shrine'} class="hand-tab-pips" />
                  {look?.windsown && <span class="hand-tab-glyph">🌬️</span>}
                  <span class="hand-name" data-testid="hand-name">
                    {def.name}
                  </span>
                </span>
              ) : (
                <span class="hand-tab is-plaque" data-testid="hand-tab" aria-hidden="true">
                  <span class="hand-name" data-testid="hand-name">
                    {def.name}
                  </span>
                </span>
              )}
              {look?.windsown && !strip && (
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
