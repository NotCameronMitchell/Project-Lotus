/**
 * The run end's keepsake (plan AF-15): a card to remember the run by, from its final duel.
 *
 * When a duel ends, the duel board writes the card of yours that did the most in it (the
 * result card's "Best play") under its own localStorage key, with the run's seed and the
 * duel's position. The run end shows it when that record belongs to this run's last duel;
 * otherwise (a duel played through without the board, or a reload that lost the tally) it
 * falls back to the newest card the run took. A UI record, not save data (8.1).
 */
import type { RunState } from '../../../engine';
import { defOf } from './deckInfo';

export const KEEPSAKE_KEY = 'lotus.keepsake';

/**
 * What the run end calls this card (0b.6, P9 fix). Not "Keepsake": that is the Lotus Tree
 * upgrade and the relic it gives at the end of the Sowing. A pressed leaf is what a
 * herbarium keeps. No other surface uses this term.
 */
export const KEEPSAKE_LABEL = 'Pressed leaf';

export interface KeepsakeRecord {
  seed: number;
  position: number;
  defId: string;
}

let memory: KeepsakeRecord | null = null;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function saveKeepsake(rec: KeepsakeRecord, store: Pick<Storage, 'setItem'> | null = storage()): void {
  memory = rec;
  try {
    store?.setItem(KEEPSAKE_KEY, JSON.stringify(rec));
  } catch {
    /* memory only */
  }
}

export function loadKeepsake(store: Pick<Storage, 'getItem'> | null = storage()): KeepsakeRecord | null {
  try {
    const raw = store?.getItem(KEEPSAKE_KEY);
    if (raw) {
      const r = JSON.parse(raw) as Partial<KeepsakeRecord>;
      if (typeof r.seed === 'number' && typeof r.position === 'number' && typeof r.defId === 'string') {
        return { seed: r.seed, position: r.position, defId: r.defId };
      }
    }
  } catch {
    /* memory */
  }
  return memory;
}

export interface Keepsake {
  defId: string;
  /** Why this card: your best play in the final duel, or the newest card the run took. */
  from: 'best' | 'newest';
}

/** The run's keepsake card (null when the run holds no card that isn't a shrine). */
export function keepsakeFor(run: Pick<RunState, 'seed' | 'position' | 'deck'>, rec: KeepsakeRecord | null): Keepsake | null {
  if (rec && rec.seed === run.seed && rec.position === run.position && defOf(rec.defId)) return { defId: rec.defId, from: 'best' };
  for (let i = run.deck.length - 1; i >= 0; i -= 1) {
    const id = run.deck[i]!;
    const def = defOf(id);
    if (def && def.type !== 'shrine') return { defId: id, from: 'newest' };
  }
  return null;
}
