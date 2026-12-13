import type { CardDef } from '../../engine/types';
import { buildScene, renderScene } from './scene';
import type { ArtVariant } from './scene';

export type { ArtVariant } from './scene';

/*
 * Memoized procedural art. Generating a card's scene takes ~0.5 ms. Only the
 * data: URL of each requested card id + variant is cached (not the SVG string as
 * well), so lists (Codex, hand, board) pay once per card and variant, and a list
 * that only shows the full art never renders the portrait crop.
 */

const urlCache = new Map<string, string>();

/** The card's illustration as a standalone SVG document (deterministic per card id; not cached). */
export function cardArtSvg(def: CardDef, variant: ArtVariant = 'full'): string {
  return renderScene(buildScene(def), variant);
}

/** Percent-encode only what a data: URL needs (much smaller than base64 / encodeURIComponent). */
function encodeSvg(svg: string): string {
  return svg.replace(/[\n\r%#<>"{}|\\^`]|[^\x20-\x7e]/gu, (ch) => encodeURIComponent(ch));
}

/** Memoized `data:image/svg+xml` URL of the card's illustration (for <img src> or CSS url()). */
export function cardArtUrl(def: CardDef, variant: ArtVariant = 'full'): string {
  const key = `${variant}:${def.id}`;
  let url = urlCache.get(key);
  if (url === undefined) {
    url = `data:image/svg+xml;charset=utf-8,${encodeSvg(cardArtSvg(def, variant))}`;
    urlCache.set(key, url);
  }
  return url;
}

/** Drop cached art (dev tools / tests). */
export function clearCardArtCache(): void {
  urlCache.clear();
}

export interface CardArtProps {
  def: CardDef;
  /** 'full' (default): the whole 4:3 scene. 'portrait': a tighter ~9:10 crop around the subject, for small tiles. */
  variant?: ArtVariant;
  class?: string;
  /** Mythic cards get an animated foil sheen layered over the image (parent must be position: relative). Default false. */
  foil?: boolean;
  /** Alt text; default '' (decorative: the card name is shown elsewhere). */
  alt?: string;
}

/**
 * The card's procedural illustration as a lazily loaded <img>. It fills its box
 * (object-fit: cover) — size it with CSS (e.g. `position: absolute; inset: 0`).
 * Not draggable and ignores pointer events, so taps/drags reach the card around it.
 */
export function CardArt({ def, variant = 'full', class: cls, foil = false, alt = '' }: CardArtProps) {
  const img = (
    <img
      class={`card-art-img art-${variant}${cls ? ` ${cls}` : ''}`}
      src={cardArtUrl(def, variant)}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
  if (!foil || def.rarity !== 'mythic') return img;
  return (
    <>
      {img}
      <span class="art-foil" aria-hidden="true" />
    </>
  );
}
