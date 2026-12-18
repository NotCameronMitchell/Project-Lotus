/**
 * The subject registry (plan 7.2): which cards have a drawn subject, and the lazy
 * `art-subjects` chunk that holds the drawings.
 *
 * The main chunk only knows the ids and their versions (SUBJECT_VERSIONS, a few
 * hundred bytes). Until the chunk arrives, those cards render with the integration
 * pass emoji, so there is never blank art; once it loads, every listener re-renders
 * (CardArt does). The service worker precaches the chunk from the build manifest
 * (it is a dynamic import), so it also loads offline.
 *
 * Adding a subject (WP-13): add its file under drawn/, list it in art-subjects.ts,
 * and add its id here with version 1. Bump the version whenever the drawing
 * changes; it is part of the raster cache key. subjects.test.ts checks that this
 * list and the chunk agree.
 */
import type { SubjectChunk, SubjectDef } from './types';

/** Card id → drawing version, for every card with a drawn subject. */
export const SUBJECT_VERSIONS: Readonly<Record<string, number>> = {
  // the six subjects of the art spike (7.1), ported in WP-11
  sh_hushwing_owl: 1,
  templeback_elephant: 1,
  kilnborn_shaman: 1,
  blossom_matriarch: 1,
  tidecrown_serpent: 1,
  ta_patient_water_clock: 1,
};

/** Whether the card has a drawn subject (loaded or not). */
export function hasDrawnSubject(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(SUBJECT_VERSIONS, id);
}

let chunk: SubjectChunk | null = null;
let loading: Promise<SubjectChunk | null> | null = null;
const listeners = new Set<() => void>();

/** The loaded chunk, or null while it has not arrived. */
export function subjectChunk(): SubjectChunk | null {
  return chunk;
}

/** The card's drawn subject, if the chunk is loaded and the card has one. */
export function loadedSubject(id: string): SubjectDef | undefined {
  return chunk?.SUBJECTS[id];
}

/** Whether the chunk has arrived. */
export function subjectsLoaded(): boolean {
  return chunk !== null;
}

/** Calls `cb` once the chunk has loaded (right away if it already has). Returns an unsubscribe. */
export function onSubjectsLoaded(cb: () => void): () => void {
  if (chunk) {
    cb();
    return () => {};
  }
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Use an already imported chunk (tests, the bench). */
export function setSubjectChunk(mod: SubjectChunk | null): void {
  chunk = mod;
  if (!mod) {
    loading = null;
    return;
  }
  const list = [...listeners];
  listeners.clear();
  for (const cb of list) cb();
}

/**
 * Load the `art-subjects` chunk once. Resolves to the chunk, or null if it failed
 * (offline without a precache); a later call tries again.
 */
export function loadSubjects(): Promise<SubjectChunk | null> {
  if (chunk) return Promise.resolve(chunk);
  if (!loading) {
    loading = import('./art-subjects')
      .then((mod) => {
        setSubjectChunk({ SUBJECTS: mod.SUBJECTS, makeKit: mod.makeKit });
        return chunk;
      })
      .catch(() => {
        loading = null;
        return null;
      });
  }
  return loading;
}
