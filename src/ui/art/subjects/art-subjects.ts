/**
 * The lazy `art-subjects` chunk (plan 7.2): every drawn subject and the kit they
 * draw with. Only registry.ts imports this file, with a dynamic import(), so it
 * stays out of the main bundle (budget: ≤ 250 KB gz) and the service worker
 * precaches it from the build manifest.
 *
 * To add a subject: import its file below and add it to the list, then add its id
 * to SUBJECT_VERSIONS in registry.ts.
 */
import { makeKit } from './kit';
import type { SubjectDef } from './types';
import { subject as blossomMatriarch } from './drawn/blossom_matriarch';
import { subject as kilnbornShaman } from './drawn/kilnborn_shaman';
import { subject as hushwingOwl } from './drawn/sh_hushwing_owl';
import { subject as waterClock } from './drawn/ta_patient_water_clock';
import { subject as templebackElephant } from './drawn/templeback_elephant';
import { subject as tidecrownSerpent } from './drawn/tidecrown_serpent';

const LIST: SubjectDef[] = [hushwingOwl, templebackElephant, kilnbornShaman, blossomMatriarch, tidecrownSerpent, waterClock];

export const SUBJECTS: Readonly<Record<string, SubjectDef>> = Object.freeze(Object.fromEntries(LIST.map((s) => [s.id, s])));

export { makeKit };
