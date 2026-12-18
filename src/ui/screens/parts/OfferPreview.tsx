import type { JSX } from 'preact';
import { CardFace } from '../../components/CardFace';
import { Icon } from '../../components/icons';
import { CARD_RATIO } from './offerLayout';

export interface OfferPreviewProps {
  /** The selected card (null: a placeholder of the same size). */
  id: string | null;
  /** Preview width (px), at least 150 (no text under 11 px, LR-12). */
  width: number;
  /** Tapping the preview opens the card's details. */
  onOpen: (id: string) => void;
  /** The placeholder's words. */
  hint?: string;
}

/**
 * The large preview of the selected offer (plan LR-12, LR-17): a full face at least
 * 150 px wide, so its rules text reads at 11 px or more. It sits above Take.
 */
export function OfferPreview({ id, width, onOpen, hint = 'Tap a card to see it here. Tap it again to take it.' }: OfferPreviewProps) {
  const box = { '--pw': `${width}px`, '--ph': `${Math.round(width * CARD_RATIO)}px` } as JSX.CSSProperties;
  if (!id) {
    return (
      <div class="offer-preview is-empty" style={box} data-testid="offer-preview">
        <div class="offer-preview-hole">
          <span aria-hidden="true">
            <Icon name="lotus" class="tint" />
          </span>
          <p class="small muted">{hint}</p>
        </div>
      </div>
    );
  }
  return (
    <div class="offer-preview" style={box} data-testid="offer-preview" data-card-id={id}>
      <CardFace key={id} card={id} size={width >= 220 ? 'lg' : 'md'} width={width} class="offer-preview-card" onClick={() => onOpen(id)} />
    </div>
  );
}
