/**
 * Hidden dev gallery for visual review of every card: open the app with
 * `?gallery` (card faces), `?gallery=art` (raw illustrations), `?gallery=sm`
 * or `?gallery=lg` (other card sizes). Filter with `&el=bloom`, `&type=rite`,
 * `&rarity=mythic` or `&q=text`.
 */
import { useMemo, useState } from 'preact/hooks';
import { getGameDb } from '../../engine/db';
import { ELEMENTS } from '../../engine/types';
import type { CardDef, CardType, Element, Rarity } from '../../engine/types';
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
  const cards = all.filter(
    (c) =>
      (el === 'all' ||
        (el === 'none' ? c.elements.length === 0 : el === 'multi' ? c.elements.length > 1 : c.elements.includes(el as Element))) &&
      (!type || c.type === type) &&
      (!rarity || c.rarity === rarity) &&
      (!text || c.name.toLowerCase().includes(text) || c.id.includes(text)),
  );

  return (
    <div class="gallery">
      <header class="gallery-head">
        <div class="gallery-title">
          Card gallery <span class="gallery-meta">{cards.length} / {all.length} cards</span>
        </div>
        <div class="gallery-meta" data-testid="gallery-stats">
          art: {stats.ms.toFixed(0)} ms for all · avg {stats.avgKb.toFixed(1)} KB · max {stats.maxKb.toFixed(1)} KB ({stats.maxId})
        </div>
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
      <div class={`gallery-grid gallery-${mode}`}>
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
