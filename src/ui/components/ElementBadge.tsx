import { ELEMENT_INFO } from '../../engine/types';
import type { Element } from '../../engine/types';
import { ElementIcon } from './icons';

export interface ElementBadgeProps {
  element: Element;
  /** sm 20px, md 28px (default), lg 40px. */
  size?: 'sm' | 'md' | 'lg';
  /** Show the element name next to the badge. */
  showName?: boolean;
  /** Small count shown after the badge (e.g. shrine counts). */
  count?: number;
  class?: string;
}

/** Round element-gradient badge with the element glyph (optionally its name / a count). */
export function ElementBadge({ element, size = 'md', showName, count, class: cls }: ElementBadgeProps) {
  const info = ELEMENT_INFO[element];
  return (
    <span class={`el-badge-wrap ${cls ?? ''}`} title={info.name}>
      <span class={`el-badge el-badge-${size} el-grad el-${element}`} aria-label={info.name} role="img">
        <span class="el-badge-glyph">
          <ElementIcon e={element} />
        </span>
      </span>
      {showName && <span class="el-badge-name">{info.name}</span>}
      {count !== undefined && <span class="el-badge-count">{count}</span>}
    </span>
  );
}
