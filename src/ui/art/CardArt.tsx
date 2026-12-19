import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CardDef } from '../../engine/types';
import { bucketFor, finalVersion, rasterCache, rasterKey, rasterSize, renderedVersion } from './raster';
import type { Bucket } from './raster';
import { buildScene, renderScene } from './scene';
import type { ArtVariant } from './scene';
import { loadSubjects, needsChunk, onSubjectsLoaded, subjectsLoaded } from './subjects/registry';

export type { ArtVariant } from './scene';

/*
 * Memoized procedural art. Generating a card's scene takes ~0.5 ms. Only the
 * data: URL of each requested card id + variant is cached (not the SVG string as
 * well), so lists (Codex, hand, board) pay once per card and variant, and a list
 * that only shows the full art never renders the portrait crop.
 *
 * On top of that, CardArt shows sm and md art from the raster cache (raster.ts,
 * plan AU-07): a bitmap per size bucket, made in idle time and kept in IndexedDB.
 * lg art (bigger than the largest bucket) stays live SVG.
 */

const urlCache = new Map<string, string>();
const focusCache = new Map<string, number>();

function focusKey(def: CardDef): string {
  return `${renderedVersion(def.id)}:${def.id}`;
}

/** The card's illustration as a standalone SVG document (deterministic per card id and subject state; not cached). */
export function cardArtSvg(def: CardDef, variant: ArtVariant = 'full'): string {
  return renderScene(buildScene(def), variant);
}

/** Percent-encode only what a data: URL needs (much smaller than base64 / encodeURIComponent). */
function encodeSvg(svg: string): string {
  return svg.replace(/[\n\r%#<>"{}|\\^`]|[^\x20-\x7e]/gu, (ch) => encodeURIComponent(ch));
}

/**
 * Memoized `data:image/svg+xml` URL of the card's illustration (for <img src> or CSS url()).
 * A card with a drawn subject shows its emoji until the art-subjects chunk loads, then the drawing;
 * a rite gets its motif then.
 */
export function cardArtUrl(def: CardDef, variant: ArtVariant = 'full'): string {
  const key = `${renderedVersion(def.id)}:${variant}:${def.id}`;
  let url = urlCache.get(key);
  if (url === undefined) {
    const scene = buildScene(def);
    focusCache.set(focusKey(def), Math.round(scene.subject.focus));
    url = `data:image/svg+xml;charset=utf-8,${encodeSvg(renderScene(scene, variant))}`;
    urlCache.set(key, url);
  }
  return url;
}

/**
 * The scene y a short art window shows from (SubjectInfo.focus), memoized like the URL.
 * CardArt passes it to card.css as `--art-top`: an art-short or art-shorter window moves
 * up to it, never down, so a big spirit keeps its head (P8-ART-01).
 */
export function cardArtFocus(def: CardDef): number {
  const key = focusKey(def);
  let y = focusCache.get(key);
  if (y === undefined) {
    y = Math.round(buildScene(def).subject.focus);
    focusCache.set(key, y);
  }
  return y;
}

/** Drop cached art (dev tools / tests). */
export function clearCardArtCache(): void {
  urlCache.clear();
  focusCache.clear();
}

// One ResizeObserver for every CardArt on the page.
type SizeListener = (w: number, h: number) => void;
const sizeListeners = new WeakMap<Element, SizeListener>();
let observer: ResizeObserver | null | undefined;

function sizeObserver(): ResizeObserver | null {
  if (observer !== undefined) return observer;
  observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver((entries) => {
          for (const e of entries) sizeListeners.get(e.target)?.(e.contentRect.width, e.contentRect.height);
        });
  return observer;
}

function dpr(): number {
  return typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
}

/** Re-render when the art-subjects chunk arrives (only cards with a drawn subject or a rite motif ask for it). */
function useSubjectChunk(id: string): void {
  const [, setLoaded] = useState(subjectsLoaded());
  useEffect(() => {
    if (!needsChunk(id) || subjectsLoaded()) return;
    const off = onSubjectsLoaded(() => setLoaded(true));
    void loadSubjects();
    return off;
  }, [id]);
}

/** How long a card waits for the raster store before it shows the SVG. */
const STORE_WAIT_MS = 120;

/**
 * The URL to show: a raster from the cache when the box fits a bucket, else the
 * live SVG. `null` only before the first answer (a few ms, before anything is
 * painted); after that the last picture stays up until its replacement is ready.
 */
function useArtSrc(def: CardDef, variant: ArtVariant, img: { current: HTMLImageElement | null }): { src: string | null; svgUrl: string } {
  useSubjectChunk(def.id);
  const cache = rasterCache();
  const svgUrl = cardArtUrl(def, variant);
  const version = renderedVersion(def.id);
  // undefined: not measured yet; null: live SVG (too big for a bucket, or no size)
  const [bucket, setBucket] = useState<Bucket | null | undefined>(cache ? undefined : null);
  const key = bucket ? rasterKey(version, variant, bucket, def.id) : null;
  const [answer, setAnswer] = useState<{ key: string; url: string | null } | null>(null);
  // The last picture shown, kept up while this card's next one (new bucket or version) comes.
  const last = useRef<{ id: string; variant: ArtVariant; url: string } | null>(null);
  const held = last.current && last.current.id === def.id && last.current.variant === variant ? last.current.url : null;

  // Follow the box's size (layout size: transforms don't re-bucket). The observer reports
  // after layout and before paint, so nothing is measured mid-commit (no forced layouts
  // between CardFace's own fit measurements) and the first paint already has its bucket.
  useLayoutEffect(() => {
    const el = img.current;
    if (!cache || !el) return;
    const ro = sizeObserver();
    if (!ro) {
      setBucket((b) => (b === undefined ? null : b));
      return;
    }
    sizeListeners.set(el, (w, h) => {
      if (w > 0 && h > 0) setBucket(bucketFor(variant, w, h, dpr()));
    });
    ro.observe(el);
    return () => {
      ro.unobserve(el);
      sizeListeners.delete(el);
    };
  }, [cache, variant]);

  // Ask the cache for this bucket's raster: memory, IndexedDB, or a new idle-time job.
  useEffect(() => {
    if (!cache || !key || !bucket) return;
    // A drawn subject whose chunk is still loading: its final raster may already be
    // stored (a later visit), so show that. Its emoji stand-in is never rasterized.
    const final = rasterKey(finalVersion(def.id), variant, bucket, def.id);
    const standIn = final !== key;
    const hit = cache.peek(key) ?? (standIn ? cache.peek(final) : undefined);
    if (hit !== undefined) {
      setAnswer({ key, url: hit });
      return;
    }
    let live = true;
    const [w, h] = rasterSize(variant, bucket);
    void cache.lookup(standIn ? final : key).then((found) => {
      if (!live) return;
      if (found !== undefined || standIn) {
        setAnswer({ key, url: found ?? null });
        return;
      }
      // Not stored yet: the SVG now, the raster once an idle-time job has made it. The job is
      // dropped if this box has changed bucket (or left) by the time it comes up: LR-11's fit
      // can resize a fresh face once, and only its final bucket should be rasterized and stored.
      if (!held) setAnswer({ key, url: null });
      void cache.make(key, svgUrl, w, h, true, () => live).then((url) => {
        if (live) setAnswer({ key, url });
      });
    });
    // The store is slow to answer and nothing is on screen yet: show the SVG meanwhile.
    const t = setTimeout(() => {
      if (live && !held) setAnswer((a) => (a?.key === key ? a : { key, url: null }));
    }, STORE_WAIT_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [cache, key]);

  let src: string | null;
  if (!cache || bucket === null) src = svgUrl;
  else if (key && answer?.key === key) src = answer.url ?? svgUrl;
  else src = (key && cache.peek(key)) || held;
  if (src) last.current = { id: def.id, variant, url: src };
  return { src, svgUrl };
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
 * `data-art` says what it shows: `raster`, `svg`, or `wait` (the first few ms).
 */
export function CardArt({ def, variant = 'full', class: cls, foil = false, alt = '' }: CardArtProps) {
  const ref = useRef<HTMLImageElement>(null);
  const art = useArtSrc(def, variant, ref);
  // A raster URL that stopped loading (revoked after a long session): show the SVG.
  const [failed, setFailed] = useState<string | null>(null);
  const src = art.src !== null && art.src === failed ? art.svgUrl : art.src;
  const img = (
    <img
      ref={ref}
      class={`card-art-img art-${variant}${cls ? ` ${cls}` : ''}`}
      style={variant === 'full' ? `--art-top:${cardArtFocus(def)}` : undefined}
      src={src ?? undefined}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => src?.startsWith('blob:') && setFailed(src)}
      data-art={src === null ? 'wait' : src.startsWith('blob:') ? 'raster' : 'svg'}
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
