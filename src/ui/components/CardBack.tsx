/**
 * The card back (plan AU-11): a lotus mandala in gold line on indigo lacquer, drawn here
 * from a few rings of petals (an original design, no other game's back). The SVG is built
 * once and kept as a data: URL; the duel's draw animation builds its back from
 * `cardBackHtml()` so every face-down card looks the same.
 */
import type { ComponentChildren, JSX } from 'preact';
import type { CardSize } from './CardFace';

/** The back's drawing box: a 5:7 card. */
export const BACK_W = 100;
export const BACK_H = 140;
const CX = BACK_W / 2;
const CY = BACK_H / 2;

const f = (n: number): string => (Math.round(n * 100) / 100).toString();

/** One lotus petal pointing up from radius r0 to its tip at r1, `w` wide (centred on the origin). */
export function petalPath(r0: number, r1: number, w: number): string {
  const len = r1 - r0;
  return [
    `M0 ${f(-r0)}`,
    `C${f(w)} ${f(-(r0 + len * 0.3))} ${f(w * 0.55)} ${f(-(r1 - len * 0.12))} 0 ${f(-r1)}`,
    `C${f(-w * 0.55)} ${f(-(r1 - len * 0.12))} ${f(-w)} ${f(-(r0 + len * 0.3))} 0 ${f(-r0)}Z`,
  ].join('');
}

/** A ring of `n` petals around the centre, the first pointing up (offset by `turn` of a step). */
function petalRing(n: number, r0: number, r1: number, w: number, attrs: string, turn = 0): string {
  const d = petalPath(r0, r1, w);
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const a = ((i + turn) * 360) / n;
    out += `<path d="${d}" transform="translate(${CX} ${CY}) rotate(${f(a)})" ${attrs}/>`;
  }
  return out;
}

/** A ring of `n` dots at radius r. */
function dotRing(n: number, r: number, size: number, attrs: string): string {
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    out += `<circle cx="${f(CX + Math.sin(a) * r)}" cy="${f(CY - Math.cos(a) * r)}" r="${f(size)}" ${attrs}/>`;
  }
  return out;
}

/** A small three-petal bud for the corners, pointing along `angle` (degrees) from (x, y). */
function cornerBud(x: number, y: number, angle: number): string {
  const p = petalPath(0, 7, 2.6);
  const side = petalPath(0, 5.5, 2);
  return (
    `<g transform="translate(${x} ${y}) rotate(${angle})">` +
    `<path d="${p}"/>` +
    `<path d="${side}" transform="rotate(-38)"/>` +
    `<path d="${side}" transform="rotate(38)"/>` +
    `</g>`
  );
}

let svgCache: string | null = null;

/** The back as a standalone SVG document (deterministic). */
export function cardBackSvg(): string {
  if (svgCache) return svgCache;
  const gold = 'stroke="url(#gold)" fill="none" stroke-linejoin="round"';
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BACK_W} ${BACK_H}" preserveAspectRatio="none">`,
    '<defs>',
    '<linearGradient id="lac" x1="0" y1="0" x2="0.35" y2="1">',
    '<stop offset="0" stop-color="#2a2f86"/><stop offset="0.55" stop-color="#171a55"/><stop offset="1" stop-color="#0b0c30"/>',
    '</linearGradient>',
    '<radialGradient id="sheen" cx="0.3" cy="0.18" r="0.7">',
    '<stop offset="0" stop-color="#8f9bff" stop-opacity="0.35"/><stop offset="1" stop-color="#8f9bff" stop-opacity="0"/>',
    '</radialGradient>',
    '<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">',
    '<stop offset="0" stop-color="#f6d58e" stop-opacity="0.32"/><stop offset="1" stop-color="#f6d58e" stop-opacity="0"/>',
    '</radialGradient>',
    '<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">',
    '<stop offset="0" stop-color="#fff0c4"/><stop offset="0.5" stop-color="#e8c06e"/><stop offset="1" stop-color="#b8863a"/>',
    '</linearGradient>',
    '</defs>',
    // Indigo lacquer with a soft sheen and a warm glow behind the flower.
    `<rect width="${BACK_W}" height="${BACK_H}" fill="url(#lac)"/>`,
    `<rect width="${BACK_W}" height="${BACK_H}" fill="url(#sheen)"/>`,
    `<circle cx="${CX}" cy="${CY}" r="44" fill="url(#glow)"/>`,
    // Gold frame lines.
    `<rect x="5" y="5" width="${BACK_W - 10}" height="${BACK_H - 10}" rx="5" ${gold} stroke-width="1.3"/>`,
    `<rect x="8.5" y="8.5" width="${BACK_W - 17}" height="${BACK_H - 17}" rx="3" ${gold} stroke-width="0.5" opacity="0.7"/>`,
    // The mandala: rings, a dotted band, sixteen outer petals, eight inner petals, the heart.
    `<circle cx="${CX}" cy="${CY}" r="38" ${gold} stroke-width="1"/>`,
    `<circle cx="${CX}" cy="${CY}" r="34.5" ${gold} stroke-width="0.45" opacity="0.8"/>`,
    dotRing(32, 36.25, 0.65, 'fill="#f3d48e"'),
    petalRing(16, 17, 33, 4.6, `${gold} stroke-width="0.7" opacity="0.85"`, 0.5),
    petalRing(8, 7.5, 27, 7.2, `${gold} stroke-width="1.05"`),
    petalRing(8, 9.5, 20, 3.4, `${gold} stroke-width="0.5" opacity="0.7"`),
    `<circle cx="${CX}" cy="${CY}" r="7" ${gold} stroke-width="0.9"/>`,
    dotRing(8, 4.6, 0.7, 'fill="#f3d48e"'),
    `<circle cx="${CX}" cy="${CY}" r="2" fill="#ffe9b0"/>`,
    // Stems up and down to the frame, each ending in a dot.
    `<path d="M${CX} 9.5V${CY - 38}M${CX} ${CY + 38}V${BACK_H - 9.5}" ${gold} stroke-width="0.7"/>`,
    `<circle cx="${CX}" cy="${CY - 45}" r="1.4" fill="#f3d48e"/>`,
    `<circle cx="${CX}" cy="${CY + 45}" r="1.4" fill="#f3d48e"/>`,
    // Buds in the corners, pointing in.
    `<g stroke="url(#gold)" fill="none" stroke-width="0.7">`,
    cornerBud(12, 12, 135),
    cornerBud(BACK_W - 12, 12, 225),
    cornerBud(12, BACK_H - 12, 45),
    cornerBud(BACK_W - 12, BACK_H - 12, 315),
    '</g>',
    '</svg>',
  );
  svgCache = parts.join('');
  return svgCache;
}

let urlCache: string | null = null;

/** The back as a data: URL (built once). */
export function cardBackUrl(): string {
  if (!urlCache) {
    const svg = cardBackSvg().replace(/[\n\r%#<>"{}|\\^`]/gu, (ch) => encodeURIComponent(ch));
    urlCache = `data:image/svg+xml;charset=utf-8,${svg}`;
  }
  return urlCache;
}

/** The inside of a face-down card, as HTML (for the duel's draw animation, built outside Preact). */
export function cardBackHtml(): string {
  return `<div class="card-inner"><span class="card-back-art" aria-hidden="true" style="background-image:url(&quot;${cardBackUrl()}&quot;)"></span></div>`;
}

/** Face-down card (the Harvest deal, the duel's draws). Same sizes as CardFace. */
export function CardBack({
  size = 'sm',
  width,
  class: cls,
  label = 'Face-down card',
  children,
}: {
  size?: CardSize;
  width?: number;
  class?: string;
  /** Spoken name; pass null to hide the card from assistive tech. */
  label?: string | null;
  children?: ComponentChildren;
}) {
  const style = width ? ({ '--cw': `${width}px` } as JSX.CSSProperties) : undefined;
  return (
    <div
      class={`card card-${size} card-back ${cls ?? ''}`}
      style={style}
      data-testid="card-back"
      {...(label === null ? { 'aria-hidden': 'true' } : { 'aria-label': label, role: 'img' })}
    >
      <div class="card-inner">
        <span class="card-back-art" aria-hidden="true" style={{ backgroundImage: `url("${cardBackUrl()}")` }} />
      </div>
      {children}
    </div>
  );
}
