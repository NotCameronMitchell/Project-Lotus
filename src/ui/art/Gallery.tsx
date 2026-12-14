/**
 * Hidden dev gallery for visual review of every card: open the app with
 * `?gallery` (card faces), `?gallery=art` (raw illustrations), `?gallery=sm`
 * or `?gallery=lg` (other card sizes). Filter with `&el=bloom`, `&type=rite`,
 * `&rarity=mythic` or `&q=text`.
 *
 * `&audit` (plan LR-13) measures every face once it is laid out and outlines in
 * red each card whose name, type line or rules text is cut. The counts show in
 * the header and the full report is on `window.__galleryAudit` for
 * `scripts/gallery-audit.mjs`.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getGameDb } from '../../engine/db';
import { ELEMENTS } from '../../engine/types';
import type { CardDef, CardType, Element as CardElement, Rarity } from '../../engine/types';
import { CardDetailHost } from '../components/CardDetailSheet';
import { CardFace } from '../components/CardFace';
import type { CardSize } from '../components/CardFace';
import { CardArt, cardArtSvg, clearCardArtCache } from './CardArt';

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

declare global {
  interface Window {
    __galleryAudit?: GalleryAudit;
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

export function Gallery() {
  const q = params();
  const initial = q.get('gallery');
  const [mode, setMode] = useState<Mode>(MODES.includes(initial as Mode) ? (initial as Mode) : 'md');
  const [el, setEl] = useState<string>(q.get('el') ?? 'all');
  const all = useMemo(() => sortCards(Object.values(getGameDb().cards)), []);
  const stats = useMemo(() => measure(all), [all]);
  const type = q.get('type');
  const rarity = q.get('rarity');
  const text = (q.get('q') ?? '').toLowerCase();
  const audit = q.has('audit');
  const gridRef = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState<GalleryAudit | null>(null);
  const cards = all.filter(
    (c) =>
      (el === 'all' ||
        (el === 'none' ? c.elements.length === 0 : el === 'multi' ? c.elements.length > 1 : c.elements.includes(el as CardElement))) &&
      (!type || c.type === type) &&
      (!rarity || c.rarity === rarity) &&
      (!text || c.name.toLowerCase().includes(text) || c.id.includes(text)),
  );

  // &audit: measure once fonts are in and the faces are laid out (two frames), and again on every mode or filter change.
  useEffect(() => {
    if (!audit || mode === 'art' || mode === 'portrait') return;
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
          art: {stats.ms.toFixed(0)} ms for all · avg {stats.avgKb.toFixed(1)} KB · max {stats.maxKb.toFixed(1)} KB ({stats.maxId})
        </div>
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
      <div class={`gallery-grid gallery-${mode}`} ref={gridRef}>
        {cards.map((c) => (
          <figure class="gallery-cell" key={c.id} data-card-id={c.id}>
            {mode === 'art' || mode === 'portrait' ? (
              <div class={`gallery-pic gallery-pic-${mode}`}>
                <CardArt def={c} variant={mode === 'portrait' ? 'portrait' : 'full'} foil />
              </div>
            ) : (
              <CardFace card={c} size={mode} />
            )}
            <figcaption class="gallery-id">{c.id}</figcaption>
          </figure>
        ))}
      </div>
      <CardDetailHost />
    </div>
  );
}
