import type { Cost, Element } from '../../engine/types';
import { formatCost } from '../../data';
import { ElementIcon } from './icons';

export interface CostPipsProps {
  cost: Cost;
  /** sm = compact overlapping dots (small cards), md default, lg bigger. */
  size?: 'sm' | 'md' | 'lg';
  /** Render "0" for free cards (default false: render nothing). */
  showZero?: boolean;
  class?: string;
}

/** Visual cost: a generic-energy number orb followed by one element orb per pip (like formatCost). */
export function CostPips({ cost, size = 'md', showZero, class: cls }: CostPipsProps) {
  const total = cost.generic + cost.pips.length;
  if (total === 0 && !showZero) return null;
  const label = `Cost ${formatCost(cost)}`;
  const pips: readonly Element[] = cost.pips;
  return (
    <span class={`pips pips-${size} ${cls ?? ''}`} aria-label={label} title={label}>
      {(cost.generic > 0 || total === 0) && <span class="pip pip-generic">{cost.generic}</span>}
      {pips.map((e, i) => (
        <span key={i} class={`pip el-grad el-${e}`}>
          <span class="pip-glyph">
            <ElementIcon e={e} />
          </span>
        </span>
      ))}
    </span>
  );
}
