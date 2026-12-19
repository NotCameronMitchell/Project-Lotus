/**
 * The player's hand: a row of small cards that overlaps (fans) to fit the screen (LR-02: 40% of
 * each card shows up to 8 cards, and beyond 8 the fan compresses down to strips; only a hand
 * too big for even that scrolls). Each covered card shows a strip with 15 px cost pips and its
 * name at 12 px, in as many lines as the strip has room for (WP-20, `stripNameFit`); the whole
 * card shows its name on its plaque, in two lines or a third (`plaqueNameFit`).
 *
 * Tap selects a card (the lifted preview with Play, FC-19), long-press shows details, pressing
 * a card and moving it up picks it up to drag it onto the battlefield (drag.ts), and sliding
 * sideways along the fan is the thumb-peek: the card under the thumb is enlarged 1.6× with its
 * full name, cost and type (pushing up from there picks it up).
 */
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { Fragment } from 'preact';
import type { ComponentChildren, JSX } from 'preact';
import { cardTypeLine } from '../../data';
import { getCardDef } from '../../engine';
import type { CardInstance } from '../../engine';
import { CardFace } from '../components/CardFace';
import { CostPips } from '../components/CostPips';
import { Glyph, Icon } from '../components/icons';
import { BudIcon } from './BudChip';
import { REASON_GLYPH, REASON_LABEL } from './copy';
import { useNoScrollWhileDragging } from './drag';
import type { HandPeek } from './drag';
import { PEEK_SCALE, handFan, peekLeft } from './handFan';
import { useElementSize } from './hooks';
import type { HandLook } from './logic';
import { plaqueNameFit, stripNameFit } from './tileName';
import type { PlaqueNameFit } from './tileName';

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

  // Stable callbacks, so an unchanged card's slot skips its render (PF-01).
  const handlers = useRef({ onSelect, onCardPointerDown });
  handlers.current = { onSelect, onCardPointerDown };
  const select = useCallback((uid: string) => handlers.current.onSelect(uid), []);
  const pointerDown = useCallback((e: PointerEvent, uid: string, defId: string) => handlers.current.onCardPointerDown?.(e, uid, defId), []);
  const n = cards.length;
  const fan = handFan(n, cardWidth, size.width);
  const fanned = fan.overlapped && !fan.scrolls;

  return (
    <div class={`hand ${dragUid ? 'is-dragging' : ''} ${dealing ? 'is-dealing' : ''} ${preview ? 'has-preview' : ''} ${peek ? 'is-peeking' : ''}`} ref={ref} data-testid="hand">
      {preview}
      {peek && <HandPeekCard peek={peek} cardWidth={cardWidth} viewportWidth={viewportWidth ?? size.width} viewportHeight={viewportHeight ?? 0} />}
      <div
        class={`hand-row ${fan.scrolls ? 'is-scrolling' : ''} ${fan.overlapped ? 'is-overlapped' : ''} ${fanned ? 'is-fanned' : ''} ${fan.compressed ? 'is-compressed' : ''}`}
        style={{ '--hand-w': `${cardWidth}px` }}
        data-fan={fan.scrolls ? 'scroll' : fan.compressed ? 'compressed' : fan.overlapped ? 'fanned' : 'open'}
      >
        {n === 0 && <div class="hand-empty faint">Your hand is empty</div>}
        {cards.map((c, i) => {
          const look = looks.get(c.uid);
          const isSel = selected === c.uid;
          return (
            <HandSlot
              key={c.uid}
              uid={c.uid}
              defId={c.defId}
              first={i === 0}
              z={isSel ? 30 : i + 1}
              dealIndex={dealing ? i : -1}
              overlap={fan.overlap}
              cardWidth={cardWidth}
              // LR-02: a covered card shows its strip (pips and a name tab); the last one shows whole.
              strip={fan.overlapped && i < n - 1 && !isSel}
              stripW={Math.max(19, Math.round(fan.step) - 4)}
              selected={isSel}
              canPlay={!!look?.glow}
              reason={look && !look.glow ? look.reason : null}
              windsown={!!look?.windsown}
              muted={!!dimOthers && !isSel}
              dragSource={dragUid === c.uid}
              peeked={peek?.uid === c.uid}
              onSelect={select}
              onPointerDown={onCardPointerDown ? pointerDown : undefined}
            />
          );
        })}
      </div>
    </div>
  );
}

interface HandSlotProps {
  uid: string;
  defId: string;
  first: boolean;
  z: number;
  /** The deal-in order while the hand is dealt, else -1. */
  dealIndex: number;
  overlap: number;
  cardWidth: number;
  strip: boolean;
  /** The strip tab's width (px). */
  stripW: number;
  selected: boolean;
  canPlay: boolean;
  reason: HandLook['reason'] | null;
  windsown: boolean;
  muted: boolean;
  dragSource: boolean;
  peeked: boolean;
  onSelect: (uid: string) => void;
  onPointerDown?: (e: PointerEvent, uid: string, defId: string) => void;
}

/**
 * A name set in lines by tileName.ts: broken between words or at a compound's join (its hyphen
 * drawn by CSS), never mid-word; a name too long even so ends in a clean ellipsis. Each line is
 * its own nowrap box, as on a spirit tile.
 */
function NameLines({ fit }: { fit: PlaqueNameFit }) {
  return (
    <span class={`hand-name ${fit.cut ? 'is-cut' : ''}`} data-testid="hand-name" data-lines={fit.lines.length} data-cut={fit.cut ? 'true' : undefined}>
      {fit.lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && !fit.hy[i - 1] && !fit.lines[i - 1].endsWith('-') ? ' ' : null}
          <span
            class={`hand-name-line ${fit.squeeze[i] < 1 ? 'is-sq' : ''} ${fit.hy[i] ? 'is-hy' : ''}`}
            style={fit.squeeze[i] < 1 ? ({ '--sq': fit.squeeze[i] } as JSX.CSSProperties) : undefined}
          >
            {line}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

/** The cost pips a strip shows (CostPips: the generic pip, or a 0 on a free non-shrine card, then each element's). */
function stripPips(cost: { generic: number; pips: readonly unknown[] }, showZero: boolean): number {
  const total = cost.generic + cost.pips.length;
  if (total === 0) return showZero ? 1 : 0;
  return (cost.generic > 0 ? 1 : 0) + cost.pips.length;
}

/**
 * One hand card. PF-01: memoized on plain props, so a state change re-renders only the cards it
 * touches; and no custom property that changes with the fan sits on it or on the row (an
 * inherited one restyles the whole card under it on every draw and play: tens of ms at 4×).
 */
const HandSlot = memo(function HandSlot(p: HandSlotProps) {
  const def = getCardDef(p.defId);
  // WP-20: the name in as many lines as the strip or plaque has room for (worked out, not measured).
  const strip = p.strip
    ? stripNameFit(def.name, { cardW: p.cardWidth, stripW: p.stripW, pips: stripPips(def.cost, def.type !== 'shrine'), glyph: p.windsown, reason: !!p.reason })
    : null;
  const plaque = p.strip ? null : plaqueNameFit(def.name, p.cardWidth);
  const style = {
    marginLeft: p.first ? 0 : `${p.overlap}px`,
    zIndex: p.z,
    ...(p.dealIndex >= 0 ? { '--deal-i': p.dealIndex } : {}),
  } as JSX.CSSProperties;
  return (
    <div
      class={`hand-slot ${p.strip ? 'is-strip' : ''} ${plaque && plaque.lines.length > 2 ? 'is-plaque3' : plaque && plaque.lines.length === 2 ? 'is-plaque2' : ''} ${p.selected ? 'is-selected' : ''} ${p.canPlay ? 'is-playable' : ''} ${p.reason ? 'is-reason-dim' : ''} ${p.dragSource ? 'is-drag-source' : ''} ${p.peeked ? 'is-peeked' : ''}`}
      data-testid="hand-card"
      data-uid={p.uid}
      data-playable={p.canPlay ? 'true' : 'false'}
      data-reason={p.reason ?? undefined}
      data-windsown={p.windsown ? 'true' : undefined}
      style={style}
      onPointerDown={p.onPointerDown ? (e) => p.onPointerDown!(e as PointerEvent, p.uid, p.defId) : undefined}
    >
      <CardFace card={def} size="sm" width={p.cardWidth} selected={p.selected} glow={p.canPlay && !p.selected} class={p.muted ? 'is-muted' : ''} onClick={() => p.onSelect(p.uid)} />
      {p.strip ? (
        <span class={`hand-tab is-strip ${strip?.side ? 'is-side' : 'is-top'} ${p.reason ? 'has-reason' : ''}`} style={{ width: `${p.stripW}px` }} data-testid="hand-tab" aria-hidden="true">
          <CostPips cost={def.cost} size="sm" showZero={def.type !== 'shrine'} class="hand-tab-pips" />
          {p.windsown && (
            <span class="hand-tab-glyph">
              <Icon name="windsown" class="tint" />
            </span>
          )}
          {strip && strip.lines.length > 0 && <NameLines fit={strip} />}
        </span>
      ) : (
        <span class="hand-tab is-plaque" data-testid="hand-tab" aria-hidden="true">
          {plaque && <NameLines fit={plaque} />}
        </span>
      )}
      {p.windsown && !p.strip && (
        <span class="hand-windsown" aria-hidden="true" title="Windsown">
          <Icon name="windsown" class="tint" />
        </span>
      )}
      {p.reason && (
        <span class={`hand-reason reason-${p.reason}`} title={REASON_LABEL[p.reason]} aria-label={REASON_LABEL[p.reason]} data-testid="hand-reason">
          {p.reason === 'budFull' ? <BudIcon size={12} /> : <Glyph g={REASON_GLYPH[p.reason]} />}
        </span>
      )}
    </div>
  );
});
