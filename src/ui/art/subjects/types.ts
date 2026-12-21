/**
 * The subject API (plan 7.2 step 2): what a drawn subject is and what it draws with.
 * Type-only: the main chunk imports these types; the drawings and the kit live in
 * the lazy `art-subjects` chunk (see registry.ts and art-subjects.ts).
 */
import type { PaletteKey } from '../palettes';
import type { Kit } from './kit';

export type { Kit } from './kit';

/** A head's box (x0, y0, x1, y1) in a drawing's own units (SubjectDef.head). */
export type HeadBox = readonly [number, number, number, number];

/** What the scene tells a subject about where it stands (all colours are hex strings). */
export interface SubjectMeta {
  /** the card's first element ('none' for colourless) */
  el: PaletteKey;
  /** the element's ink: keylines, core shadows, pupils */
  ink: string;
  /** the scene's light colour: rim lights and catchlights */
  light: string;
  /** the scene's glow colour (the aura) */
  glow: string;
  /** the scene's foliage, dark to light */
  foliage: [string, string, string];
  /** the scene's particle colours */
  particles: string[];
  /** 0 (day) .. 1 (night) */
  dark: number;
}

/**
 * One drawn subject. `draw` returns SVG markup in the subject's own 100-unit box:
 * the origin is the subject's centre, the ground line is y = 44, and it is lit from
 * the upper left (the scene mirrors it when its light is on the right). See STYLE.md.
 */
export interface SubjectDef {
  /** the card id */
  id: string;
  /** bumped whenever the drawing changes: part of the raster cache key (registry.ts SUBJECT_VERSIONS) */
  version: number;
  draw: (k: Kit) => string;
  /** size on top of the card's subject size (1 = the emoji's em box) */
  scale?: number;
  /** the drawing's highest point in its own units (default -50): the frame cap and the sm crop use it */
  top?: number;
  /** a floating subject keeps no cast shadow on the ground (default: the card's own drift) */
  floats?: boolean;
  /**
   * The heads' boxes, one per head: (x0, y0, x1, y1) in the drawing's own units, unmirrored,
   * hair, horns and crest included. A spirit that marks them keeps each one clear of the md
   * cost pips (P9-ART-02). A rite marks its main read instead (the horn's bell, the cairn,
   * the drum's head): it is kept clear of the pips on the smallest faces (R2-ART-01) and
   * inside the sm crop.
   */
  head?: readonly HeadBox[];
}

/** The lazy chunk's exports. */
export interface SubjectChunk {
  SUBJECTS: Readonly<Record<string, SubjectDef>>;
  /** the 15 rite motifs (plan 7.2 step 4), by kind */
  MOTIFS: Readonly<Record<import('../motifs/kind').MotifKind, import('../motifs/types').MotifDef>>;
  makeKit: (svg: import('../svg').Svg, meta: SubjectMeta) => Kit;
}
