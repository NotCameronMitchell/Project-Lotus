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
