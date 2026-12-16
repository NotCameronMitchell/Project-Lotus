/**
 * The Herbarium's filters (plan LR-14): one sticky row of element chips, and a
 * Filter sheet for the rest (type, speed, rarity, keyword, Spur, unlocked or
 * locked, set) with a count of the active ones on its button. Pure: the screen
 * (CodexScreen.tsx) renders them, the tests pin them.
 */
import { CARD_SET_NAME, CARD_SET_ORDER, cardSetOf } from '../../../data';
import type { CardSetId } from '../../../data';
import { ELEMENTS, ELEMENT_INFO, KEYWORDS, KEYWORD_INFO } from '../../../engine';
import type { CardDef, CardType, Element, Keyword, Rarity } from '../../../engine';
import { compareByType } from './deckInfo';

export type SpeedFilter = 'all' | 'windsown' | 'handsown';
export type OwnedFilter = 'all' | 'unlocked' | 'locked';

export interface CodexFilters {
  /** The sticky row. */
  element: Element | 'all';
  /** The Filter sheet. */
  type: CardType | 'all';
  speed: SpeedFilter;
  rarity: Rarity | 'all';
  keyword: Keyword | 'all';
  /** Only cards with a Spur. */
  spur: boolean;
  owned: OwnedFilter;
  set: CardSetId | 'all';
}

export const NO_FILTERS: CodexFilters = {
  element: 'all',
  type: 'all',
  speed: 'all',
  rarity: 'all',
  keyword: 'all',
  spur: false,
  owned: 'all',
  set: 'all',
};

/** The sheet's filters in use (the element row shows its own state), for the Filter button's count. */
export function activeFilterCount(f: CodexFilters): number {
  return (
    Number(f.type !== 'all') +
    Number(f.speed !== 'all') +
    Number(f.rarity !== 'all') +
    Number(f.keyword !== 'all') +
    Number(f.spur) +
    Number(f.owned !== 'all') +
    Number(f.set !== 'all')
  );
}

/** The sheet's filters back to their defaults; the element row stays. */
export function clearSheetFilters(f: CodexFilters): CodexFilters {
  return { ...NO_FILTERS, element: f.element };
}

/** Whether a card can be cast whenever its owner has a say: a Windsown rite, or a spirit with Windsown. */
export function isWindsown(def: CardDef): boolean {
  if (def.type === 'rite') return def.speed === 'windsown';
  return (def.keywords ?? []).includes('windsown');
}

/** A Handsown rite: only in its owner's own quiet main phase (a rite without a speed counts as Handsown). */
export function isHandsown(def: CardDef): boolean {
  return def.type === 'rite' && def.speed !== 'windsown';
}

export function hasSpur(def: CardDef): boolean {
  return (def.abilities ?? []).some((a) => a.kind === 'spur');
}

export function cardMatches(def: CardDef, f: CodexFilters, unlocked: boolean): boolean {
  if (f.element !== 'all' && !def.elements.includes(f.element)) return false;
  if (f.type !== 'all' && def.type !== f.type) return false;
  if (f.speed === 'windsown' && !isWindsown(def)) return false;
  if (f.speed === 'handsown' && !isHandsown(def)) return false;
  if (f.rarity !== 'all' && def.rarity !== f.rarity) return false;
  if (f.keyword !== 'all' && !(def.keywords ?? []).includes(f.keyword)) return false;
  if (f.spur && !hasSpur(def)) return false;
  if (f.owned === 'unlocked' && !unlocked) return false;
  if (f.owned === 'locked' && unlocked) return false;
  if (f.set !== 'all' && cardSetOf(def.id) !== f.set) return false;
  return true;
}

export interface FilterOption<T extends string> {
  value: T;
  label: string;
  /** A glyph shown before the label (keywords). */
  glyph?: string;
}

export const TYPE_OPTIONS: ReadonlyArray<FilterOption<CardType | 'all'>> = [
  { value: 'all', label: 'All types' },
  { value: 'spirit', label: 'Spirits' },
  { value: 'rite', label: 'Rites' },
  { value: 'talisman', label: 'Talismans' },
  { value: 'shrine', label: 'Shrines' },
];

/**
 * The Windsown/Handsown group of the Filter sheet (LR-14). 0b names this axis only through
 * Windsown and Handsown ("never coin a parallel synonym"): the heading is the sowing word they
 * share, never "speed", the other games' word for it (P6-PROD-03).
 */
export const SOWN_LABEL = 'Sown';

export const SPEED_OPTIONS: ReadonlyArray<FilterOption<SpeedFilter>> = [
  { value: 'all', label: 'Any' },
  { value: 'windsown', label: 'Windsown', glyph: KEYWORD_INFO.windsown.glyph },
  { value: 'handsown', label: 'Handsown' },
];

export const RARITY_OPTIONS: ReadonlyArray<FilterOption<Rarity | 'all'>> = [
  { value: 'all', label: 'Any rarity' },
  { value: 'common', label: 'Common' },
  { value: 'uncommon', label: 'Uncommon' },
  { value: 'rare', label: 'Rare' },
  { value: 'mythic', label: 'Mythic' },
];

export const OWNED_OPTIONS: ReadonlyArray<FilterOption<OwnedFilter>> = [
  { value: 'all', label: 'All cards' },
  { value: 'unlocked', label: 'Unlocked' },
  { value: 'locked', label: 'Locked' },
];

/** The named sets, in display order: Small Hours after Echoes (plan 3.1). The core cards have no set name. */
export const SET_OPTIONS: ReadonlyArray<FilterOption<CardSetId | 'all'>> = [
  { value: 'all', label: 'All sets' },
  ...CARD_SET_ORDER.flatMap((id) => {
    const name = CARD_SET_NAME[id];
    return name ? [{ value: id, label: name }] : [];
  }),
];

/** The keywords some card carries, in rules order. Windsown has its own row (speed). */
export function keywordOptions(cards: readonly CardDef[]): Array<FilterOption<Keyword | 'all'>> {
  const used = new Set(cards.flatMap((c) => c.keywords ?? []));
  return [
    { value: 'all', label: 'Any keyword' },
    ...KEYWORDS.filter((k) => k !== 'windsown' && used.has(k)).map((k) => ({ value: k, label: KEYWORD_INFO[k].name, glyph: KEYWORD_INFO[k].glyph })),
  ];
}

export interface CodexGroup {
  key: string;
  title: string;
  element?: Element;
  cards: CardDef[];
}

/** Sections: one per element (single-element cards), then two-element cards, then colorless ones. */
export function codexGroups(shown: readonly CardDef[], element: Element | 'all'): CodexGroup[] {
  const groups: CodexGroup[] = [];
  for (const e of ELEMENTS) {
    if (element !== 'all' && element !== e) continue;
    const cards = shown.filter((c) => c.elements.length === 1 && c.elements[0] === e).sort(compareByType);
    if (cards.length) groups.push({ key: e, title: ELEMENT_INFO[e].name, element: e, cards });
  }
  const multi = shown.filter((c) => c.elements.length > 1).sort(compareByType);
  if (multi.length) groups.push({ key: 'multi', title: element === 'all' ? 'Two elements' : `${ELEMENT_INFO[element].name} pairs`, cards: multi });
  // Colorless cards (most talismans): any deck can use them.
  const colorless = shown.filter((c) => c.elements.length === 0).sort(compareByType);
  if (colorless.length) groups.push({ key: 'colorless', title: 'Colorless', cards: colorless });
  return groups;
}
