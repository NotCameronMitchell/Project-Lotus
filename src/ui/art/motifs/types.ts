/**
 * The rite motif API (plan 7.2 step 4): a motif is drawn on the rite's sigil circle,
 * in its own box: the origin is the circle's centre, 1 unit is a hundredth of the
 * card's subject size, y runs down. Type-only; the drawings are in the lazy chunk.
 */
import type { Kit } from '../subjects/kit';
import type { MotifKind } from './kind';

/** Where a motif stands (motif units, origin at the circle's centre). */
export interface MotifPlace {
  /** the rite's colour (its element's glow toward its effect's colour) */
  color: string;
  /** the colour lifted toward white, for cores and sparks */
  bright: string;
  /** the circle's radii */
  rx: number;
  ry: number;
  /** the floating subject's centre (x 0) and its half size */
  subjectY: number;
  subjectR: number;
  /** 0 … 1 per card, so two rites of one kind differ a little */
  seed: number;
}

/** One motif: what goes behind the floating subject and what goes in front of it. */
export interface MotifDef {
  kind: MotifKind;
  draw: (k: Kit, p: MotifPlace) => { back: string; front: string };
}
