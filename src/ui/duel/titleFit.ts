/**
 * The phase title's font steps (plan 5.2, LR-01). A long "Budding · <name> → <target>" title
 * wraps to two lines; while it still overflows, its font steps down a pixel at a time, at most
 * 3 px, but never under the duel's 12 px text floor. At 360 the title is 14 px, so it may try
 * 13 and 12 px only (it used to reach 11 px: "Budding · Standing Order's Spur → their
 * Bellringer Sparrow", the P6b gate's 360 smoke); then PhaseBar drops the "→ target" part.
 */
export const TITLE_FLOOR_PX = 12;
/** How far the title's font may step down (px below its CSS size) so a card name fits (5.2). */
export const TITLE_SHRINK_STEPS: readonly number[] = [1, 2, 3];

/** The font sizes (px) to try, largest first, for a title whose CSS size is `base` px. */
export function titleShrinkSizes(base: number): number[] {
  return TITLE_SHRINK_STEPS.map((step) => base - step).filter((px) => px >= TITLE_FLOOR_PX);
}
