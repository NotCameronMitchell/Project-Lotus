/**
 * Pure deck/run helpers shared by the run & meta screens (no DOM).
 * Everything reads card data through the engine's game db.
 */
import { ELEMENTS, ELEMENT_INFO, tryGetCardDef } from '../../../engine';
import type { CardDef, CardType, Element, OpponentTier, RunState } from '../../../engine';
import { MIN_SHRINES, UNLOCKS } from '../../../run';

export function defOf(id: string): CardDef | undefined {
  try {
    return tryGetCardDef(id);
  } catch {
    return undefined;
  }
}

/** Total energy cost (generic + pips). */
export const totalCost = (def: CardDef): number => def.cost.generic + def.cost.pips.length;

export interface DeckEntry {
  id: string;
  def: CardDef;
  count: number;
}

const TYPE_ORDER: Record<CardType, number> = { spirit: 0, rite: 1, talisman: 2, shrine: 3 };
const elementRank = (def: CardDef): number =>
  def.elements.length === 0 ? 99 : ELEMENTS.indexOf(def.elements[0]) + (def.elements.length > 1 ? 0.5 : 0);

/** Sort: cost, then element (wheel order), then name. */
export function compareCards(a: CardDef, b: CardDef): number {
  return totalCost(a) - totalCost(b) || elementRank(a) - elementRank(b) || a.name.localeCompare(b.name);
}

/** Sort: type (spirit, rite, talisman, shrine), then cost, element, name. */
export function compareByType(a: CardDef, b: CardDef): number {
  return TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || compareCards(a, b);
}

/** Group a list of ids into unique entries with counts, sorted by cost then name. Unknown ids are skipped. */
export function groupDeck(ids: readonly string[]): DeckEntry[] {
  const map = new Map<string, DeckEntry>();
  for (const id of ids) {
    const hit = map.get(id);
    if (hit) {
      hit.count += 1;
      continue;
    }
    const def = defOf(id);
    if (def) map.set(id, { id, def, count: 1 });
  }
  return [...map.values()].sort((a, b) => compareCards(a.def, b.def));
}

export interface DeckSections {
  spirits: DeckEntry[];
  rites: DeckEntry[];
  talismans: DeckEntry[];
  shrines: DeckEntry[];
}

export function splitByType(entries: readonly DeckEntry[]): DeckSections {
  return {
    spirits: entries.filter((e) => e.def.type === 'spirit'),
    rites: entries.filter((e) => e.def.type === 'rite'),
    talismans: entries.filter((e) => e.def.type === 'talisman'),
    shrines: entries.filter((e) => e.def.type === 'shrine'),
  };
}

export const sumCounts = (entries: readonly DeckEntry[]): number => entries.reduce((s, e) => s + e.count, 0);

export const zeroByElement = (): Record<Element, number> =>
  Object.fromEntries(ELEMENTS.map((e) => [e, 0])) as Record<Element, number>;

/** Element pips of the spirits & rites in a deck list. */
export function pipCounts(ids: readonly string[]): Record<Element, number> {
  const out = zeroByElement();
  for (const id of ids) {
    const def = defOf(id);
    if (!def || def.type === 'shrine') continue;
    for (const p of def.cost.pips) out[p] += 1;
  }
  return out;
}

/** Spirits & rites per element (a two-element card counts for both). */
export function elementCardCounts(ids: readonly string[]): Record<Element, number> {
  const out = zeroByElement();
  for (const id of ids) {
    const def = defOf(id);
    if (!def || def.type === 'shrine') continue;
    for (const e of def.elements) out[e] += 1;
  }
  return out;
}

/** Energy curve: spirits & rites bucketed by total cost (last bucket = maxBucket+). Each bucket lists its cards. */
export function energyCurve(ids: readonly string[], maxBucket = 6): CardDef[][] {
  const buckets: CardDef[][] = Array.from({ length: maxBucket + 1 }, () => []);
  for (const id of ids) {
    const def = defOf(id);
    if (!def || def.type === 'shrine') continue;
    buckets[Math.min(maxBucket, totalCost(def))].push(def);
  }
  for (const b of buckets) b.sort((a, c) => elementRank(a) - elementRank(c));
  return buckets;
}

/** Average total cost of the spirits & rites (0 for none). */
export function averageCost(ids: readonly string[]): number {
  let n = 0;
  let sum = 0;
  for (const id of ids) {
    const def = defOf(id);
    if (!def || def.type === 'shrine') continue;
    n += 1;
    sum += totalCost(def);
  }
  return n === 0 ? 0 : sum / n;
}

/** Total basic shrines attuned. */
export function basicShrines(run: RunState): number {
  return ELEMENTS.reduce((s, e) => s + Math.max(0, Math.floor(run.shrines?.[e] ?? 0)), 0);
}

/** Drafted (dual) shrines in run.deck. */
export function draftedShrines(run: RunState): string[] {
  return run.deck.filter((id) => defOf(id)?.type === 'shrine');
}

export const TIER_INFO: Record<OpponentTier, { label: string; icon: string }> = {
  normal: { label: 'Duel', icon: '🌿' },
  elite: { label: 'Elite', icon: '⚔️' },
  boss: { label: 'Boss', icon: '👑' },
};

export function unlockDef(id: string) {
  return UNLOCKS.find((u) => u.id === id);
}

export const elementName = (e: Element): string => ELEMENT_INFO[e].name;

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/**
 * The shrine rule in plain words (plan LR-19), under the attunement panel. The floor is
 * `MIN_SHRINES` (16 from WP-21's 40-card decks), never a number written here.
 */
export function shrineRuleText(): string {
  return `About 3 shrines for every 4 other cards (at least ${MIN_SHRINES}). Dual shrines count toward it; energy talismans are extra energy on top.`;
}
