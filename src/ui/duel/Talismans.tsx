/**
 * What a talisman makes, as glyphs (the duel's talisman row and the deck list both show it).
 * Kept apart from the row (`TalismanRow.tsx`) so the deck list doesn't pull the duel board
 * into the main bundle (2.5).
 */
import { ELEMENTS, ELEMENT_INFO } from '../../engine';

/** "✨" for a talisman that makes any element, else the element glyphs ("" if it makes no energy). */
export function producesLabel(produces: readonly string[] | undefined): string {
  if (!produces || produces.length === 0) return '';
  if (ELEMENTS.every((e) => produces.includes(e))) return '✨';
  return produces.map((e) => ELEMENT_INFO[e as keyof typeof ELEMENT_INFO]?.glyph ?? '').join('');
}
