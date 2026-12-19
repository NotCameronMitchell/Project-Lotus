/**
 * Hidden dev gallery for visual review of every card: open the app with
 * `?gallery` (card faces), `?gallery=art` (raw illustrations), `?gallery=sm`
 * or `?gallery=lg` (other card sizes). Filter with `&el=bloom`, `&type=rite`,
 * `&rarity=mythic`, `&q=text`, `&ids=a,b,c` (those cards, in that order) or
 * `&subjects` (cards with a drawn subject) or `&motif=damage` (rites with that motif).
 *
 * `&strip` (plan 7.2) shows one row per card at sm, md and lg: card faces in the
 * face modes, bare art windows with `?gallery=art&strip`, each labelled with the
 * subject's size, heft and frame overflow. Every drawn subject is reviewed at sm
 * here. `&inline` puts the SVG in the page instead of an <img> (so a page font
 * can stand in for Apple's emoji in calibration shots), and `&raster=0` turns the
 * raster cache off.
 *
 * `&audit` (plan LR-13) measures every face once it is laid out and outlines in
 * red each card whose name, type line or rules text is cut. The counts show in
 * the header and the full report is on `window.__galleryAudit` for
 * `scripts/gallery-audit.mjs`.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getGameDb } from '../../engine/db';
import { ELEMENTS } from '../../engine/types';
import type { CardDef, CardType, Element as CardElement, Rarity } from '../../engine/types';
import { CardDetailHost } from '../components/CardDetailSheet';
import { CardFace, rowGistLines } from '../components/CardFace';
import type { CardSize } from '../components/CardFace';
import { CardArt, cardArtSvg, cardArtUrl, clearCardArtCache } from './CardArt';
import './gallery.css';
import { spiritHeft } from './integration';
import { buildScene } from './scene';
import type { SubjectInfo } from './scene';
import { H, W } from './scenery';
import { riteMotifKind } from './motifs/kind';
import { SUBJECT_VERSIONS, hasDrawnSubject, loadSubjects, onSubjectsLoaded, subjectsLoaded } from './subjects/registry';

type Mode = CardSize | 'art' | 'portrait';

function params(): URLSearchParams {
  return new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
}

/** Whether the page was opened with `?gallery`. */
export function isGalleryRequested(): boolean {
  return params().has('gallery');
}

const TYPE_ORDER: Record<CardType, number> = { spirit: 0, rite: 1, talisman: 2, shrine: 3 };
const RARITY_ORDER: Record<Rarity, number> = { mythic: 0, rare: 1, uncommon: 2, common: 3 };

function elementKey(def: CardDef): number {
  if (def.elements.length === 0) return 99;
  if (def.elements.length > 1) return 50 + ELEMENTS.indexOf(def.elements[0]);
  return ELEMENTS.indexOf(def.elements[0]);
}

function sortCards(cards: CardDef[]): CardDef[] {
  return cards.slice().sort(
    (a, b) =>
      Number(!!a.token) - Number(!!b.token) ||
      elementKey(a) - elementKey(b) ||
      TYPE_ORDER[a.type] - TYPE_ORDER[b.type] ||
      RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity] ||
      a.cost.generic + a.cost.pips.length - (b.cost.generic + b.cost.pips.length) ||
      a.name.localeCompare(b.name),
  );
}

function measure(cards: CardDef[]): { ms: number; avgKb: number; maxKb: number; maxId: string } {
  clearCardArtCache();
  const t0 = performance.now();
  let total = 0;
  let max = 0;
  let maxId = '';
  for (const c of cards) {
    const len = cardArtSvg(c).length;
    cardArtSvg(c, 'portrait');
    total += len;
    if (len > max) {
      max = len;
      maxId = c.id;
    }
  }
  const ms = performance.now() - t0;
  return { ms, avgKb: total / Math.max(1, cards.length) / 1024, maxKb: max / 1024, maxId };
}

const MODES: Mode[] = ['md', 'sm', 'lg', 'art', 'portrait'];

/** A part of a card face that can be cut: the name, the type line, or the rules box (rules and flavour). */
export type AuditPart = 'name' | 'type' | 'text';

export interface GalleryAudit {
  mode: Mode;
  /** The laid-out card width in px (the first card's). */
  cardWidth: number;
  viewport: { width: number; height: number };
  cards: number;
  counts: Record<AuditPart, number>;
  overflow: Array<{ id: string; parts: AuditPart[] }>;
}

/** What `scripts/art-bench.mjs` drives on the gallery page. */
export interface GalleryArt {
  /** the shown cards' ids */
  ids: string[];
  /** a card's SVG data URL as the page shows it */
  url(id: string, variant?: 'full' | 'portrait'): string;
  /** load the art-subjects chunk; resolves true once drawn subjects render */
  subjects(): Promise<boolean>;
  /** a drawn spirit's head boxes in scene units (SubjectInfo.heads), or null (P9-ART-02) */
  heads(id: string): [number, number, number, number][] | null;
}

declare global {
  interface Window {
    __galleryAudit?: GalleryAudit;
    __galleryArt?: GalleryArt;
  }
}

/** Sub-pixel rounding allowance. */
const SLACK = 1;

/** Whether an element's content box is overrun: clipped scroll size, or a text range wider or taller than the box. */
function overruns(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.scrollHeight > el.clientHeight + SLACK || el.scrollWidth > el.clientWidth + SLACK) return true;
  // A centred flex box clips its overflow on both sides; scroll sizes only see one, so measure the text too.
  if (!getComputedStyle(el).display.includes('flex')) return false;
  const range = document.createRange();
  range.selectNodeContents(el);
  const text = range.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  return text.height > box.height + SLACK || text.width > box.width + SLACK;
}

/** Whether the rules box cuts its content: the last shown line ends below the box. */
function textCut(card: Element): boolean {
  const body = card.querySelector('.card-text-body');
  if (!(body instanceof HTMLElement)) return false;
  if (body.scrollHeight > body.clientHeight + SLACK) return true;
  const bottom = body.getBoundingClientRect().bottom;
  for (const p of body.querySelectorAll('.card-rule, .card-flavor')) {
    if (getComputedStyle(p).display === 'none') continue;
    if (p.getBoundingClientRect().bottom > bottom + SLACK) return true;
  }
  return false;
}

/** Measure every face in the grid (plan LR-13); outlines the cut parts in red. */
function auditGrid(grid: HTMLElement, mode: Mode): GalleryAudit {
  const counts: Record<AuditPart, number> = { name: 0, type: 0, text: 0 };
  const overflow: GalleryAudit['overflow'] = [];
  const cells = Array.from(grid.querySelectorAll<HTMLElement>('.gallery-cell'));
  for (const cell of cells) {
    const card = cell.querySelector('.card');
    if (!card) continue;
    const name = card.querySelector('.card-name');
    const type = card.querySelector('.card-type-text');
    const parts: AuditPart[] = [];
    if (overruns(name)) parts.push('name');
    if (overruns(type)) parts.push('type');
    if (textCut(card)) parts.push('text');
    for (const [part, el] of [['name', name], ['type', type], ['text', card.querySelector('.card-text')]] as const) {
      if (el instanceof HTMLElement) el.style.outline = parts.includes(part) ? '2px solid #ff3b3b' : '';
    }
    cell.style.outline = parts.length ? '2px dashed #ff3b3b' : '';
    cell.dataset.audit = parts.join(' ');
    if (parts.length) {
      overflow.push({ id: cell.dataset.cardId ?? '', parts });
      for (const p of parts) counts[p]++;
    }
  }
  const first = grid.querySelector('.card');
  return {
    mode,
    cardWidth: first ? Math.round(first.getBoundingClientRect().width * 10) / 10 : 0,
    viewport: { width: innerWidth, height: innerHeight },
    cards: cells.length,
    counts,
    overflow,
  };
}

/** Re-render once the art-subjects chunk is in (and ask for it). */
function useSubjects(): boolean {
  const [loaded, setLoaded] = useState(subjectsLoaded());
  useEffect(() => {
    if (loaded) return;
    const off = onSubjectsLoaded(() => setLoaded(true));
    void loadSubjects();
    return off;
  }, []);
  return loaded;
}

/** The raster cache's counters, refreshed every second (its own component, so the grid doesn't re-render). */
function RasterLine() {
  const [line, setLine] = useState('raster: …');
  useEffect(() => {
    const tick = () => {
      const r = window.__lotusArt?.stats();
      if (!r) return setLine('raster: off (live SVG)');
      const ms = r.jobMs.length ? r.jobMs.reduce((a, b) => a + b, 0) / r.jobMs.length : 0;
      setLine(
        `raster: ${r.rasterized} made (avg ${ms.toFixed(1)} ms) · ${r.storeHits} from IndexedDB · ${r.memHits} from memory · ${r.pending} queued${r.usable ? '' : ' · unusable here'}`,
      );
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div class="gallery-meta" data-testid="gallery-raster">
      {line}
    </div>
  );
}

type Window3 = 'sm' | 'md' | 'lg' | 'full';

/** The art windows of the strip: the scene variant and the window's aspect (CSS sizes in gallery.css). */
const WINDOWS: Record<Window3, { variant: 'full' | 'portrait'; aspect: number; label: string }> = {
  sm: { variant: 'portrait', aspect: 72 / 74, label: 'sm 72' },
  md: { variant: 'full', aspect: 140 / 73, label: 'md 140' },
  lg: { variant: 'full', aspect: 281 / 159, label: 'lg 281' },
  full: { variant: 'full', aspect: W / H, label: 'full scene' },
};

let inlineIds = 0;

/**
 * The SVG for `&inline`: cropped to what the window shows (as object-fit: cover and
 * card.css's object-position 50% 68% would), with its ids made unique in the page.
 */
function inlineSvg(def: CardDef, win: Window3): string {
  const scene = buildScene(def);
  const { variant, aspect } = WINDOWS[win];
  let vb: string;
  if (variant === 'portrait') {
    const [x, y, w, h] = scene.portrait;
    const vh = Math.min(h, w / aspect);
    vb = `${x} ${y + (h - vh) / 2} ${w} ${vh}`;
  } else {
    const vh = Math.min(H, W / aspect);
    vb = `0 ${(H - vh) * 0.68} ${W} ${vh}`;
  }
  const p = `g${(inlineIds++).toString(36)}-`;
  return scene.svg
    .render(vb)
    .replace(/\bid="([^"]+)"/g, `id="${p}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${p}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${p}$1"`);
}

function ArtWindow({ def, win, inline }: { def: CardDef; win: Window3; inline: boolean }) {
  const { variant } = WINDOWS[win];
  return (
    <div class={`gallery-win gallery-win-${win}`}>
      {inline ? (
        <div class={`art-inline art-${variant}`} dangerouslySetInnerHTML={{ __html: inlineSvg(def, win) }} />
      ) : (
        <CardArt def={def} variant={variant} foil />
      )}
    </div>
  );
}

function subjectLabel(def: CardDef, info: SubjectInfo): string[] {
  const out = [`size ${info.size.toFixed(0)}`, `overflow ${(info.overflow * 100).toFixed(1)}%`];
  if (def.type === 'spirit') out.splice(1, 0, `heft ${spiritHeft(def).toFixed(2)}`);
  out.push(info.drawn ? `drawn v${SUBJECT_VERSIONS[def.id]}` : hasDrawnSubject(def.id) ? 'drawn (loading)' : info.sigil ? 'sigil' : 'emoji');
  if (def.type === 'rite') out.push(`motif ${riteMotifKind(def)}${info.motif ? '' : ' (loading)'}`);
  return out;
}

/** One `&strip` row: the card at sm, md and lg (faces, or bare art windows in the art modes). */
function StripRow({ def, art, inline }: { def: CardDef; art: boolean; inline: boolean }) {
  const info = buildScene(def).subject;
  const stats = def.type === 'spirit' ? ` · ${def.power ?? 0}/${def.toughness ?? 0}` : '';
  return (
    <figure class="gallery-strip-row gallery-cell" data-card-id={def.id}>
      <figcaption class="gallery-strip-label">
        <b>{def.name}</b>
        <span>
          {def.id} · {def.type}
          {stats}
        </span>
        {subjectLabel(def, info).map((t) => (
          <span key={t}>{t}</span>
        ))}
      </figcaption>
      {art
        ? (['sm', 'md', 'lg', 'full'] as const).map((w) => (
            <div class="gallery-strip-cell" key={w}>
              <ArtWindow def={def} win={w} inline={inline} />
              <span class="gallery-strip-size">{WINDOWS[w].label}</span>
            </div>
          ))
        : (
            [
              ['sm', 72],
              ['md', 150],
              ['lg', 240],
            ] as const
          ).map(([size, width]) => (
            <div class="gallery-strip-cell" key={size}>
              <CardFace card={def} size={size} width={width} />
              <span class="gallery-strip-size">
                {size} {width}
              </span>
            </div>
          ))}
    </figure>
  );
}

/** The md grid's face width: `.gallery-md .card`'s min(150px, (min(100vw, 1200px) - 40px) / 3). */
function galleryMdWidth(): number {
  const vw = typeof innerWidth === 'number' ? innerWidth : 1200;
  return Math.round(Math.min(150, (Math.min(vw, 1200) - 40) / 3) * 10) / 10;
}

export function Gallery() {
  const q = params();
  const initial = q.get('gallery');
  const [mode, setMode] = useState<Mode>(MODES.includes(initial as Mode) ? (initial as Mode) : 'md');
  // The md grid draws its faces at a known width, as the Sowing and the Herbarium do (the
  // CSS's own formula), so its compact summaries and art windows are the game's (P10-ART-01).
  const mdW = galleryMdWidth();
  const [el, setEl] = useState<string>(q.get('el') ?? 'all');
  const loaded = useSubjects();
  const all = useMemo(() => sortCards(Object.values(getGameDb().cards)), []);
  const stats = useMemo(() => measure(all), [all, loaded]);
  const type = q.get('type');
  const rarity = q.get('rarity');
  const text = (q.get('q') ?? '').toLowerCase();
  const ids = (q.get('ids') ?? '').split(',').filter(Boolean);
  const subjectsOnly = q.has('subjects');
  const motif = q.get('motif');
  const strip = q.has('strip');
  const inline = q.has('inline');
  const audit = q.has('audit');
  const gridRef = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState<GalleryAudit | null>(null);
  const byId = getGameDb().cards;
  const pool = ids.length ? ids.map((id) => byId[id]).filter((c): c is CardDef => !!c) : all;
  const cards = pool.filter(
    (c) =>
      (el === 'all' ||
        (el === 'none' ? c.elements.length === 0 : el === 'multi' ? c.elements.length > 1 : c.elements.includes(el as CardElement))) &&
      (!type || c.type === type) &&
      (!rarity || c.rarity === rarity) &&
      (!subjectsOnly || hasDrawnSubject(c.id)) &&
      (!motif || (c.type === 'rite' && riteMotifKind(c) === motif)) &&
      (!text || c.name.toLowerCase().includes(text) || c.id.includes(text)),
  );
  const art = mode === 'art' || mode === 'portrait';
  // The md grid's columns (read from the laid-out grid), so each row shares one summary height
  // as the Herbarium's rows do (P10-ART-01).
  const [cols, setCols] = useState(0);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || mode !== 'md' || strip) return;
    const read = () => setCols(getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
    read();
    addEventListener('resize', read);
    return () => removeEventListener('resize', read);
  }, [mode, strip]);
  const rowLines = useMemo(() => {
    if (mode !== 'md' || cols < 1) return null;
    const out: Array<2 | 3> = [];
    for (let i = 0; i < cards.length; i += cols) {
      const lines = rowGistLines(cards.slice(i, i + cols), mdW);
      for (let j = i; j < Math.min(cards.length, i + cols); j++) out.push(lines);
    }
    return out;
  }, [mode, cols, mdW, cards.map((c) => c.id).join()]);

  // For scripts/art-bench.mjs, and the head check of scripts/gallery-audit.mjs.
  useEffect(() => {
    window.__galleryArt = {
      ids: cards.map((c) => c.id),
      url: (id, variant = 'full') => cardArtUrl(byId[id], variant),
      subjects: () => loadSubjects().then((m) => m !== null),
      heads: (id) => (byId[id] ? (buildScene(byId[id]).subject.heads ?? null) : null),
    };
  });

  // &audit: measure once fonts are in and the faces are laid out (two frames), and again on every mode or filter change.
  useEffect(() => {
    if (!audit || art) return;
    let live = true;
    setReport(null);
    window.__galleryAudit = undefined;
    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    void fontsReady.then(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!live || !gridRef.current) return;
          const r = auditGrid(gridRef.current, mode);
          window.__galleryAudit = r;
          setReport(r);
        }),
      ),
    );
    return () => {
      live = false;
    };
  }, [audit, mode, el]);

  return (
    <div class="gallery">
      <header class="gallery-head">
        <div class="gallery-title">
          Card gallery <span class="gallery-meta">{cards.length} / {all.length} cards</span>
        </div>
        <div class="gallery-meta" data-testid="gallery-stats">
          art: {stats.ms.toFixed(0)} ms for all · avg {stats.avgKb.toFixed(1)} KB · max {stats.maxKb.toFixed(1)} KB ({stats.maxId}) · subjects{' '}
          {loaded ? 'loaded' : 'loading'}
        </div>
        <RasterLine />
        {audit && (
          <div class="gallery-meta" data-testid="gallery-audit" style={report?.overflow.length ? { color: '#ff6b6b' } : undefined}>
            {report
              ? `audit (${report.mode}, ${report.cardWidth}px cards): ${report.overflow.length} cut · names ${report.counts.name} · type lines ${report.counts.type} · rules ${report.counts.text}`
              : 'audit: measuring…'}
          </div>
        )}
        <div class="gallery-controls">
          {MODES.map((m) => (
            <button type="button" key={m} class={`gallery-btn ${m === mode ? 'is-on' : ''}`} onClick={() => setMode(m)}>
              {m}
            </button>
          ))}
          <span class="gallery-sep" />
          {['all', ...ELEMENTS, 'multi', 'none'].map((e) => (
            <button type="button" key={e} class={`gallery-btn ${e === el ? 'is-on' : ''}`} onClick={() => setEl(e)}>
              {e}
            </button>
          ))}
        </div>
      </header>
      {strip ? (
        <div class="gallery-strip" ref={gridRef}>
          {cards.map((c) => (
            <StripRow key={c.id} def={c} art={art} inline={inline} />
          ))}
        </div>
      ) : (
        <div class={`gallery-grid gallery-${mode}`} ref={gridRef}>
          {cards.map((c, i) => (
            <figure class="gallery-cell" key={c.id} data-card-id={c.id}>
              {art ? (
                <div class={`gallery-pic gallery-pic-${mode}`}>
                  {inline ? (
                    <div
                      class={`art-inline art-${mode === 'portrait' ? 'portrait' : 'full'}`}
                      dangerouslySetInnerHTML={{ __html: inlineSvg(c, mode === 'portrait' ? 'sm' : 'full') }}
                    />
                  ) : (
                    <CardArt def={c} variant={mode === 'portrait' ? 'portrait' : 'full'} foil />
                  )}
                </div>
              ) : (
                <CardFace card={c} size={mode} {...(mode === 'md' ? { width: mdW, compact: true, rowLines: rowLines?.[i] } : {})} />
              )}
              <figcaption class="gallery-id">{c.id}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <CardDetailHost />
    </div>
  );
}
