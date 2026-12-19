/**
 * Opening the Almanac from anywhere (Home, Settings, a note, the welcome page, the duel menu):
 * a tiny observable the App shell's overlay host listens to. Main chunk; the Almanac itself
 * loads lazily when it first opens.
 */
import { useEffect, useState } from 'preact/hooks';

/** The Almanac's label (FC-28, 0b set B): Home's link, Settings, the Herbarium's tab. */
export const ALMANAC_LABEL = 'Almanac';

export const SECTION_IDS = ['start', 'elements', 'cards', 'turn', 'bud', 'abilities', 'combat', 'spurs', 'keywords', 'pauses', 'notes'] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export interface AlmanacTarget {
  /** The section to scroll to. */
  section?: SectionId;
  /** An entry of that section to scroll to, e.g. `{ section: 'cards', entry: 'pips' }` (LR-19). */
  entry?: string;
  /** A note id to scroll to and mark (the Notes section). */
  note?: string;
}

let current: AlmanacTarget | null = null;
const listeners = new Set<(t: AlmanacTarget | null) => void>();

export function openAlmanac(target: AlmanacTarget = {}): void {
  current = { ...target };
  for (const fn of listeners) fn(current);
}

export function closeAlmanac(): void {
  current = null;
  for (const fn of listeners) fn(current);
}

export function almanacTarget(): AlmanacTarget | null {
  return current;
}

/** The open target, or null while the Almanac overlay is closed. */
export function useAlmanacTarget(): AlmanacTarget | null {
  const [t, setT] = useState<AlmanacTarget | null>(current);
  useEffect(() => {
    listeners.add(setT);
    setT(current);
    return () => {
      listeners.delete(setT);
    };
  }, []);
  return t;
}
