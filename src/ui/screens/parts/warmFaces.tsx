/**
 * Warm the card face path at an idle moment (plan PF-02). The first card face a
 * session draws pays one-off costs: compiling CardFace and the art generator,
 * the browser's SVG image machinery (card art and frame corners are SVG images)
 * and font fallback for the glyphs. Paid in the middle of opening the Herbarium
 * (or the first Sowing), that was a long task on its own; paid once at idle on
 * Home, with nothing on screen, the first open only draws.
 *
 * Draws two compact faces (a spirit with keywords and a rite) off screen, waits
 * for them to lay out and paint, then removes them. Compact faces have no rules
 * box, so nothing is measured for text fit (cardFit's counters don't move).
 */
import { render } from 'preact';
import { CARDS } from '../../../data';
import type { CardDef } from '../../../engine';
import { CardFace } from '../../components/CardFace';

let warmed: Promise<void> | null = null;

/** The cards drawn: the first spirit with a keyword and the first rite (any will do). */
export function warmCards(cards: readonly CardDef[] = CARDS): CardDef[] {
  const spirit = cards.find((c) => !c.token && c.type === 'spirit' && (c.keywords?.length ?? 0) > 0);
  const rite = cards.find((c) => !c.token && c.type === 'rite');
  return [spirit, rite].filter((c): c is CardDef => !!c);
}

const nextFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 16);
  });

/** Draw a couple of faces off screen once per session; resolves when they are gone again. */
export function warmCardFaces(): Promise<void> {
  if (warmed) return warmed;
  if (typeof document === 'undefined') return Promise.resolve();
  warmed = (async () => {
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.className = 'face-warmup';
    document.body.appendChild(host);
    try {
      render(
        <>
          {warmCards().map((c) => (
            <CardFace key={c.id} card={c} size="md" width={110} compact />
          ))}
        </>,
        host,
      );
      await nextFrame();
      await nextFrame();
    } finally {
      render(null, host);
      host.remove();
    }
  })();
  return warmed;
}
