/** Element styling helpers shared by cards, badges and pips. */
import { ELEMENT_INFO } from '../../engine/types';
import type { Element } from '../../engine/types';

/**
 * CSS classes that paint an element gradient (see styles.css):
 *  - one element:  "el-grad el-ember"
 *  - two elements: "el-grad el-tide el2-shade el-dual" (split gradient)
 *  - none:         "el-grad el-none" (colorless)
 */
export function elementClasses(elements: readonly Element[]): string {
  if (elements.length === 0) return 'el-grad el-none';
  if (elements.length === 1) return `el-grad el-${elements[0]}`;
  return `el-grad el-${elements[0]} el2-${elements[1]} el-dual`;
}

/** Inline CSS gradient for one or two elements (when a class is not convenient). */
export function elementGradient(elements: readonly Element[], angle = 160): string {
  if (elements.length === 0) return `linear-gradient(${angle}deg, #b9b2d6, #5b5578)`;
  const [a, b] = elements;
  const ca = ELEMENT_INFO[a].colors;
  if (!b) return `linear-gradient(${angle}deg, ${ca[0]}, ${ca[1]})`;
  const cb = ELEMENT_INFO[b].colors;
  return `linear-gradient(${angle - 45}deg, ${ca[0]} 0%, ${ca[1]} 48%, ${cb[0]} 52%, ${cb[1]} 100%)`;
}

/** "Bloom", "Tide · Shade", "Colorless". */
export function elementNames(elements: readonly Element[]): string {
  return elements.length ? elements.map((e) => ELEMENT_INFO[e].name).join(' · ') : 'Colorless';
}
