import { elementClasses } from '../../components/elements';
import { averageCost, energyCurve } from './deckInfo';

export interface EnergyCurveProps {
  /** Deck list (card ids); shrines are ignored. */
  deck: readonly string[];
  /** Highest bucket (shown as "N+"). Default 6. */
  maxBucket?: number;
  /** Bar area height in px. Default 64. */
  height?: number;
  class?: string;
}

/**
 * Energy curve: one column per total cost (0..6+), each a stack of little
 * element-coloured blocks (one per spirit/rite), with the count on top.
 */
export function EnergyCurve({ deck, maxBucket = 6, height = 64, class: cls }: EnergyCurveProps) {
  const buckets = energyCurve(deck, maxBucket);
  const max = Math.max(1, ...buckets.map((b) => b.length));
  // Block height shrinks as the tallest column grows, so everything fits in `height`.
  const block = Math.max(3, Math.min(12, Math.floor((height - (max - 1)) / max)));
  const total = buckets.reduce((s, b) => s + b.length, 0);
  const avg = averageCost(deck);
  return (
    <figure class={`curve ${cls ?? ''}`} aria-label={`Energy curve, average cost ${avg.toFixed(1)}`}>
      <div class="curve-bars" style={{ height: `${height + 18}px` }}>
        {buckets.map((cards, i) => (
          <div class="curve-col" key={i}>
            <span class={`curve-count ${cards.length === 0 ? 'is-zero' : ''}`}>{cards.length}</span>
            <div class="curve-stack">
              {cards.map((c, j) => (
                <span
                  key={j}
                  class={`curve-block ${elementClasses(c.elements)}`}
                  style={{ height: `${block}px` }}
                  title={c.name}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div class="curve-axis" aria-hidden="true">
        {buckets.map((_, i) => (
          <span key={i}>{i === maxBucket ? `${i}+` : i}</span>
        ))}
      </div>
      <figcaption class="curve-caption tiny faint">
        {total === 0 ? 'No spirits or rites yet' : `Energy curve · average ${avg.toFixed(1)}`}
      </figcaption>
    </figure>
  );
}
