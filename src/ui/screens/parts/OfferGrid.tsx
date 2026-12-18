import type { JSX } from 'preact';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { CardFace } from '../../components/CardFace';
import { closeCardDetail, showCardDetail } from '../../components/CardDetailSheet';
import { defOf } from './deckInfo';

export interface OfferGridProps {
  offer: readonly string[];
  /** Selected card id (null = none). */
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Take a card: tapping the selected card again (FC-14), or Take in its details. */
  onTake: (id: string) => void;
  /** data-testid on each offered card wrapper (it also carries data-card-id and data-rarity). */
  testId: string;
  /** Copies of each card already in the deck (shows an "in deck" tag). */
  owned?: Record<string, number>;
  /** Changes whenever a new offer is dealt: replays the deal-in animation and the glint. */
  dealKey: string;
  /** Width of each card (px) and the columns (offerLayout). */
  cardW: number;
  cols: number;
  /** How many cards are face-up, from the left (the Harvest reveal). Default: all. */
  shown?: number;
  /** No taps (e.g. while the reveal plays). */
  locked?: boolean;
  /** Glint as the cards are dealt (default true; off when coming back to an offer already dealt). */
  glint?: boolean;
}

/** A face-down card (the Harvest deal, before its flip). */
export function CardBack({ width }: { width: number }) {
  return (
    <div class="card card-md card-back" style={{ '--cw': `${width}px` } as JSX.CSSProperties} aria-hidden="true">
      <div class="card-inner">
        <span class="card-back-mark">
          <Icon name="lotus" />
        </span>
      </div>
    </div>
  );
}

/** Open a card's details with Close and Take in the footer. */
export function openOfferDetail(id: string, onTake: (id: string) => void) {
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
}

/**
 * The card offer (plan LR-17): compact faces 3-across (2×2 for Wider Petals' four).
 * Tap selects (the large preview shows it), tap the selected card again to take it
 * (FC-14), hold for details. Each card glints as it is dealt: gold for a rare, an
 * iridescent burst for a mythic (AF-12).
 */
export function OfferGrid({ offer, selected, onSelect, onTake, testId, owned, dealKey, cardW, cols, shown, locked, glint = true }: OfferGridProps) {
  const upTo = shown ?? offer.length;
  return (
    <div
      class={`offer-grid offer-${offer.length} ${selected ? 'has-selection' : ''} ${locked ? 'is-locked' : ''}`}
      style={{ '--offer-cols': cols, '--offer-cw': `${cardW}px` } as JSX.CSSProperties}
      key={dealKey}
    >
      {offer.map((id, i) => {
        const isSel = id === selected;
        const have = owned?.[id] ?? 0;
        const up = i < upTo;
        const rarity = defOf(id)?.rarity ?? 'common';
        return (
          <div
            key={`${id}-${i}`}
            class={`offer-slot ${isSel ? 'is-picked' : ''} ${up ? 'is-up' : 'is-down'} ${shown !== undefined ? 'is-revealed' : ''}`}
            data-testid={testId}
            data-card-id={id}
            data-rarity={rarity}
            data-selected={isSel || undefined}
            data-face={up ? 'up' : 'down'}
            style={{ '--i': i } as JSX.CSSProperties}
          >
            {up ? (
              <div class="offer-face" key="up">
                <CardFace
                  card={id}
                  size="md"
                  width={cardW}
                  compact
                  selected={isSel}
                  onClick={locked ? undefined : () => (isSel ? onTake(id) : onSelect(id))}
                  onLongPress={() => openOfferDetail(id, onTake)}
                />
                {glint && <span class={`offer-glint glint-${rarity}`} aria-hidden="true" />}
              </div>
            ) : (
              <div class="offer-face" key="down">
                <CardBack width={cardW} />
              </div>
            )}
            {up && have > 0 && <span class="offer-owned tiny">{have} in deck</span>}
          </div>
        );
      })}
    </div>
  );
}
