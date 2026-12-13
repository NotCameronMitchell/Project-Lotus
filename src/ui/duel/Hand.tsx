/** The player's hand: a horizontal row of small cards that overlaps (fans) when long and scrolls past that. */
import { useRef } from 'preact/hooks';
import type { CardInstance } from '../../engine';
import { CardFace } from '../components/CardFace';
import { useElementSize } from './hooks';

export interface HandProps {
  cards: CardInstance[];
  /** Card width in px (height follows 5:7). */
  cardWidth: number;
  selected: string | null;
  /** Hand uids that can be played right now (glow). */
  playable: Set<string>;
  /** Dim everything (e.g. while choosing a target). */
  dimOthers?: boolean;
  onSelect: (uid: string) => void;
}

const GAP = 5;

export function Hand({ cards, cardWidth, selected, playable, dimOthers, onSelect }: HandProps) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useElementSize(ref);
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
    <div class="hand" ref={ref} data-testid="hand">
      <div class={`hand-row ${scrolls ? 'is-scrolling' : ''} ${overlap < 0 ? 'is-overlapped' : ''}`} style={{ '--hand-w': `${cardWidth}px` }}>
        {n === 0 && <div class="hand-empty faint">Your hand is empty</div>}
        {cards.map((c, i) => {
          const isSel = selected === c.uid;
          return (
            <div
              key={c.uid}
              class={`hand-slot ${isSel ? 'is-selected' : ''}`}
              data-testid="hand-card"
              data-uid={c.uid}
              data-playable={playable.has(c.uid) ? 'true' : 'false'}
              style={{ marginLeft: i === 0 ? 0 : `${overlap}px`, zIndex: isSel ? 30 : i + 1 }}
            >
              <CardFace
                card={c.defId}
                size="sm"
                width={cardWidth}
                selected={isSel}
                glow={playable.has(c.uid) && !isSel}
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
