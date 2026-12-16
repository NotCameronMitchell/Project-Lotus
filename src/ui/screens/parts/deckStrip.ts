/**
 * The Sowing's deck strip numbers (plan FC-14): the count, element pips, the
 * curve and the shrine split. Pure (no DOM), shared by the strip and the
 * "garden planted" interstitial (FC-22).
 */
import { ELEMENTS } from '../../../engine';
import type { Element, RunState } from '../../../engine';
import { defOf, draftedShrines, elementCardCounts, energyCurve } from './deckInfo';

export interface DeckStripStats {
  /** Cards drafted so far (spirits, rites, talismans and dual shrines). */
  count: number;
  /** Spirits, rites and talismans per element (two-element cards count for both), in wheel order, zeros left out. */
  elements: Array<{ e: Element; n: number }>;
  /** Spirits, rites and talismans with no element. */
  colorless: number;
  /** Cards per total cost, 0..6+ (shrines left out). */
  curve: number[];
  /** Basic shrines per element, zeros left out. */
  shrines: Array<{ e: Element; n: number }>;
  /** Dual shrines drafted. */
  duals: number;
}

export function deckStripStats(run: Pick<RunState, 'deck' | 'shrines'>): DeckStripStats {
  const byEl = elementCardCounts(run.deck);
  const colorless = run.deck.filter((id) => {
    const def = defOf(id);
    return !!def && def.type !== 'shrine' && def.elements.length === 0;
  }).length;
  return {
    count: run.deck.length,
    elements: ELEMENTS.filter((e) => byEl[e] > 0).map((e) => ({ e, n: byEl[e] })),
    colorless,
    curve: energyCurve(run.deck).map((b) => b.length),
    shrines: ELEMENTS.filter((e) => (run.shrines?.[e] ?? 0) > 0).map((e) => ({ e, n: Math.floor(run.shrines[e]) })),
    duals: draftedShrines(run as RunState).length,
  };
}

/**
 * The deck fanned by element for the "garden planted" interstitial (FC-22): one fan per
 * element the deck uses (by its first element; two-element cards fan with their first),
 * then colorless cards, then dual shrines. Ids keep their copies.
 */
export function fanByElement(deck: readonly string[]): Array<{ key: Element | 'none' | 'dual'; ids: string[] }> {
  const groups = new Map<Element | 'none' | 'dual', string[]>();
  for (const id of deck) {
    const def = defOf(id);
    if (!def) continue;
    const key = def.type === 'shrine' ? 'dual' : (def.elements[0] ?? 'none');
    const list = groups.get(key) ?? [];
    list.push(id);
    groups.set(key, list);
  }
  const order: Array<Element | 'none' | 'dual'> = [...ELEMENTS, 'none', 'dual'];
  return order.filter((k) => groups.has(k)).map((key) => ({ key, ids: groups.get(key)! }));
}

// ---------------------------------------------------------------------------
// Sizes for a 23-seed Sowing and a 23-spell fan (WP-21)
// ---------------------------------------------------------------------------

/** The Sowing's progress bar: the gap between segments and the thinnest segment it draws (px). */
export const PICK_SEG_GAP = 4;
export const PICK_SEG_MIN_W = 8;

/**
 * Whether `total` segments fit `width` px at {@link PICK_SEG_MIN_W} or wider. Below that the
 * bar is one continuous fill (WP-21: 23 seeds on a narrow phone). An unmeasured bar (0) keeps
 * its segments.
 */
export function pickSegmentsFit(width: number, total: number): boolean {
  if (width <= 0 || total <= 1) return true;
  return (width - (total - 1) * PICK_SEG_GAP) / total >= PICK_SEG_MIN_W;
}

/**
 * One fan of the garden planted (FC-22): a card's width, the step between two overlapping
 * cards (the strip of each card left in view), and the most the end cards turn (degrees).
 */
export const FAN_CARD_W = 58;
export const FAN_STEP = 24;
export const FAN_MAX_TURN = 15;
/** Each card turns this much from the next in a short fan; longer fans share {@link FAN_MAX_TURN}. */
export const FAN_TURN_PER_CARD = 5;
/**
 * The room a fan's turned end card needs past the fan's box on each side (px): the card turns
 * about a point 120% of its height down (the CSS `transform-origin`), so its top corner swings
 * out by about 1.2 × height × sin(turn). A 58 px card is about 81 px tall: at 15° that is 25 px.
 */
export const FAN_EDGE = 26;

/** The turn between two neighbouring cards of a fan of `len` cards (degrees). */
export function fanTurn(len: number): number {
  if (len <= 1) return 0;
  return Math.min(FAN_TURN_PER_CARD, (2 * FAN_MAX_TURN) / (len - 1));
}

/** How wide (px) a fan of `len` cards is, its turned ends included. */
export function fanWidth(len: number): number {
  if (len <= 0) return 0;
  return FAN_CARD_W + (len - 1) * FAN_STEP + (len > 1 ? 2 * FAN_EDGE : 0);
}

/**
 * Splits one element's fan into rows that each fit `width` px (WP-21: 23 spells can put
 * 13 or more cards in one element, wider than a 360 px phone). Rows are as even as possible,
 * the longer ones first, and every card keeps its 24 px strip in view. `width` 0 (not
 * measured yet) keeps one row.
 */
export function fanRows(n: number, width: number): number[] {
  if (n <= 0) return [];
  if (width <= 0) return [n];
  let perRow = 1;
  while (perRow < n && fanWidth(perRow + 1) <= width) perRow++;
  const rows = Math.ceil(n / perRow);
  const base = Math.floor(n / rows);
  const extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}

// ---------------------------------------------------------------------------
// "Garden planted" (FC-22): once per run, between the Sowing and the Moonpath
// ---------------------------------------------------------------------------

const PLANTED_KEY = 'lotus.planted';
let plantedMemory: number | null = null;

/** Whether the run has just been sown: the Moonpath's first duel not yet begun. */
export function justPlanted(run: Pick<RunState, 'stage' | 'position' | 'duelsWon' | 'duel'>): boolean {
  return run.stage === 'ladder' && run.position === 0 && run.duelsWon === 0 && !run.duel;
}

/** Whether the "garden planted" interstitial shows for this run (once per run seed). */
export function showPlanted(run: Pick<RunState, 'seed' | 'stage' | 'position' | 'duelsWon' | 'duel'>, seenSeed: number | null): boolean {
  return justPlanted(run) && seenSeed !== run.seed;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The run seed whose interstitial was last seen (localStorage, else memory). */
export function loadPlantedSeed(store: Pick<Storage, 'getItem'> | null = storage()): number | null {
  try {
    const raw = store?.getItem(PLANTED_KEY);
    if (raw !== null && raw !== undefined && raw !== '' && Number.isFinite(Number(raw))) return Number(raw);
  } catch {
    /* memory */
  }
  return plantedMemory;
}

export function savePlantedSeed(seed: number, store: Pick<Storage, 'setItem'> | null = storage()): void {
  plantedMemory = seed;
  try {
    store?.setItem(PLANTED_KEY, String(seed));
  } catch {
    /* memory only */
  }
}
