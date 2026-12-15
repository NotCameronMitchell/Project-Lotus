import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { CardFace } from '../../components/CardFace';

/** A taken card on its way into the deck strip (plan FC-14). Positions are relative to the screen. */
export interface Flight {
  key: number;
  id: string;
  x: number;
  y: number;
  w: number;
  dx: number;
  dy: number;
  scale: number;
}

/** How long the flight lasts at normal speed (ms). */
export const FLIGHT_MS = 460;

/**
 * Where a card flies: from its face (`from`) to the strip's count (`to`), both read
 * against the screen (`root`), shrinking to a chip. Null when any is missing.
 */
export function planFlight(key: number, id: string, from: Element | null, to: Element | null, root: Element | null): Flight | null {
  if (!from || !to || !root) return null;
  const r = root.getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (a.width <= 0 || b.width <= 0) return null;
  const scale = Math.max(0.12, Math.min(0.5, (b.height * 1.6) / a.height));
  const x = a.left - r.left;
  const y = a.top - r.top;
  // Aim the card's centre at the target's centre.
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  return { key, id, x, y, w: a.width, dx, dy, scale };
}

/** The flying card: one run of the take-fly animation, then `onDone`. */
export function TakeFlight({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  useEffect(() => {
    // The animation's end also clears it; this covers a skipped or cut animation.
    const t = setTimeout(onDone, FLIGHT_MS * 2);
    return () => clearTimeout(t);
  }, [flight.key]);
  const style = {
    left: `${flight.x}px`,
    top: `${flight.y}px`,
    '--dx': `${flight.dx}px`,
    '--dy': `${flight.dy}px`,
    '--s': flight.scale,
  } as JSX.CSSProperties;
  return (
    <div class="take-flight" style={style} aria-hidden="true" onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) onDone();
      }}
    >
      <CardFace card={flight.id} size="md" width={flight.w} compact noFoil onLongPress={false} />
    </div>
  );
}
