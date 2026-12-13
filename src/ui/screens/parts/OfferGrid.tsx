import type { JSX } from 'preact';
import { Button } from '../../components/Button';
import { CardFace } from '../../components/CardFace';
import { closeCardDetail, showCardDetail } from '../../components/CardDetailSheet';
import { defOf } from './deckInfo';
import { useElementWidth, useViewportHeight } from './useSize';

export interface OfferGridProps {
  offer: readonly string[];
  /** Selected card id (null = none). */
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** "Take" straight from the details sheet footer. */
  onTake: (id: string) => void;
  /** data-testid on each offered card wrapper (it also carries data-card-id). */
  testId: string;
  /** Copies of each card already in the deck (shows an "in deck" tag). */
  owned?: Record<string, number>;
  /** Changes whenever a new offer is dealt: replays the deal-in animation. */
  dealKey: string;
  /**
   * Vertical space (px) the rest of the screen needs. When set, cards shrink so
   * two rows fit in the remaining viewport height.
   */
  reserveHeight?: number;
}

const GAP = 12;
const MIN_W = 112;
const MAX_W = 200;

/**
 * Card offer as large cards in a 2-column grid (3 or 4 cards fit on a phone).
 * Tap selects (tap again to unselect), long-press or ⓘ opens details with a Take button.
 */
export function OfferGrid({
  offer,
  selected,
  onSelect,
  onTake,
  testId,
  owned,
  dealKey,
  reserveHeight,
}: OfferGridProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const vh = useViewportHeight();

  let cardW: number | undefined;
  if (width > 0) {
    let w = Math.floor((width - GAP) / 2);
    if (reserveHeight !== undefined) {
      const rows = Math.ceil(offer.length / 2);
      const byHeight = Math.floor((((vh - reserveHeight) / rows) * 5) / 7);
      w = Math.min(w, byHeight);
    }
    cardW = Math.max(MIN_W, Math.min(MAX_W, w));
  }

  const openDetail = (id: string) => {
    const def = defOf(id);
    if (!def) return;
    showCardDetail(def, {
      actions: (
        <div class="row gap-sm">
          <Button variant="ghost" block onClick={() => closeCardDetail()}>
            Close
          </Button>
          <Button
            variant="primary"
            block
            data-testid="detail-take"
            onClick={() => {
              closeCardDetail();
              onTake(id);
            }}
          >
            Take
          </Button>
        </div>
      ),
    });
  };

  return (
    <div class="offer-wrap" ref={ref}>
      <div class={`offer-grid offer-${offer.length} ${selected ? 'has-selection' : ''}`} key={dealKey}>
        {offer.map((id, i) => {
          const isSel = id === selected;
          const have = owned?.[id] ?? 0;
          return (
            <div
              key={`${id}-${i}`}
              class={`offer-slot ${isSel ? 'is-picked' : ''}`}
              data-testid={testId}
              data-card-id={id}
              data-selected={isSel || undefined}
              style={{ '--i': i } as JSX.CSSProperties}
            >
              <CardFace
                card={id}
                size="md"
                width={cardW}
                selected={isSel}
                onClick={() => onSelect(isSel ? null : id)}
                onLongPress={() => openDetail(id)}
              >
                <button
                  type="button"
                  class="card-info offer-info"
                  aria-label={`Details: ${defOf(id)?.name ?? id}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    openDetail(id);
                  }}
                >
                  i
                </button>
              </CardFace>
              {have > 0 && <span class="offer-owned tiny">{have} in deck</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
