/**
 * The lazy `art-subjects` chunk (plan 7.2): every drawn subject, the 15 rite
 * motifs (7.2 step 4) and the kit they draw with. Only registry.ts imports this
 * file, with a dynamic import(), so it stays out of the main bundle (budget:
 * ≤ 250 KB gz) and the service worker precaches it from the build manifest.
 *
 * Every file in drawn/ is part of the chunk (an eager glob, so the build bundles
 * them here). To add a subject: write drawn/<card_id>.ts, then add its id to
 * SUBJECT_VERSIONS in registry.ts (subjects.test.ts checks that the two agree).
 */
import { MOTIFS } from '../motifs/motifs';
import { makeKit } from './kit';
import type { SubjectDef } from './types';

const FILES = import.meta.glob<{ subject: SubjectDef }>('./drawn/*.ts', { eager: true });

const LIST: SubjectDef[] = Object.values(FILES)
  .map((m) => m.subject)
  .sort((a, b) => (a.id < b.id ? -1 : 1));

export const SUBJECTS: Readonly<Record<string, SubjectDef>> = Object.freeze(Object.fromEntries(LIST.map((s) => [s.id, s])));

export { MOTIFS, makeKit };
