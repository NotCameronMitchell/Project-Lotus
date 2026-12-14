/** Battlefield rows: one compact tile per spirit, sized to fit (or scroll) up to 8+ per side. */
import { useRef } from 'preact/hooks';
import type { JSX } from 'preact';
import { KEYWORD_INFO } from '../../engine';
import type { Keyword, PlayerId, SpiritView } from '../../engine';
import { CardArt } from '../art/CardArt';
import { showCardDetail } from '../components/CardDetailSheet';
import { elementClasses } from '../components/elements';
import { useLongPress } from '../components/useLongPress';
import type { FloatFx, GhostFx, MarkFx } from './fx';
import { withGhosts } from './fx';
import { useElementSize } from './hooks';

/** Per-spirit UI state decided by the screen (selection modes, combat pairing). */
export interface SpiritUi {
  /** Can be tapped in the current mode (soft glow). */
  selectable?: boolean;
  /** Chosen (attacker toggled on, pending blocker...). */
  selected?: boolean;
  /** In combat as an attacker (slides toward the opponent). */
  attacking?: boolean;
  /** A valid target for the card being cast (gold glow). */
  target?: boolean;
  /** Not usable in the current mode (dimmed). */
  dim?: boolean;
  /** Combat pairing badge: attacker number + color, role decides the icon. */
  pair?: { n: number; color: string; role: 'attacker' | 'blocker' };
  /** Show the "just arrived" sleepy marker. */
  sleepy?: boolean;
  /** A dragged card is held over this valid target (bright glow). */
  hot?: boolean;
  /** The Spur gem (5.7): ready (usable now) or sick (greyed, 💤). */
  gem?: 'ready' | 'sick';
}

/**
 * The ✴️ Spur gem (5.7) on a spirit's bottom edge or a talisman chip: a 44 px hit area,
 * greyed with 💤 while the card is sick. Its taps never reach the tile underneath.
 */
export function SpurGemButton({ state, name, onTap }: { state: 'ready' | 'sick'; name: string; onTap?: (el: HTMLElement) => void }) {
  const stop = (e: Event) => e.stopPropagation();
  return (
    <button
      type="button"
      class={`spur-gem is-${state}`}
      data-testid="spur-gem"
      data-state={state}
      aria-label={state === 'ready' ? `Spur ${name}` : `${name}: just arrived, Spur after your next Dawn`}
      onPointerDown={stop}
      onPointerUp={stop}
      onClick={(e) => {
        e.stopPropagation();
        onTap?.(e.currentTarget as HTMLElement);
      }}
    >
      <span class="spur-gem-face" aria-hidden="true">
        ✴️{state === 'sick' && <span class="spur-gem-sick">💤</span>}
      </span>
    </button>
  );
}

export interface SpiritTileProps {
  view: SpiritView;
  width: number;
  ui?: SpiritUi;
  ghost?: GhostFx;
  marks?: MarkFx[];
  floats?: FloatFx[];
  onTap?: (uid: string) => void;
  onGem?: (uid: string, el: HTMLElement) => void;
}

function statClass(current: number, printed: number): string {
  if (current > printed) return 'stat-up';
  if (current < printed) return 'stat-down';
  return '';
}

function markOf(marks: MarkFx[] | undefined, kinds: MarkFx['cls'][]): MarkFx | undefined {
  return marks?.find((m) => kinds.includes(m.cls));
}

/**
 * Keyword icons that fit on a tile of width `w`, in the art's top-right corner
 * above the power/toughness badge: one column of up to 3, else a two-column
 * grid of up to 6 cells (4 on narrow tiles). When they don't all fit: the first
 * few plus a "+N" chip (the details list them all).
 */
export function tileKeywords(kws: readonly Keyword[], w: number): { shown: Keyword[]; more: number; grid: boolean } {
  const max = w >= 74 ? 6 : 4;
  const grid = kws.length > 3;
  if (kws.length <= max) return { shown: kws.slice(), more: 0, grid };
  return { shown: kws.slice(0, max - 1), more: kws.length - (max - 1), grid };
}

/** One spirit on the battlefield. Tap = act (per mode); long-press = details. */
export function SpiritTile({ view, width, ui = {}, ghost, marks, floats, onTap, onGem }: SpiritTileProps) {
  const def = view.def;
  const shownT = view.toughness - view.damage;
  const lp = useLongPress(
    ghost
      ? null
      : () =>
          showCardDetail(def, {
            power: view.power,
            toughness: view.toughness,
            damage: view.damage,
            keywords: view.keywords,
          }),
    { onClick: ghost || !onTap ? undefined : () => onTap(view.uid) },
  );

  const pulse = markOf(marks, ['attack', 'block', 'arrive']);
  const hit = markOf(marks, ['hit']);
  const buff = markOf(marks, ['buff']);
  const thorns = markOf(marks, ['thorns']);
  const kws = view.keywords;
  const { shown: shownKws, more: moreKws, grid: kwGrid } = tileKeywords(kws, width);
  const temp = new Set(kws.filter((k) => !(def.keywords ?? []).includes(k)));
  const mythic = def.rarity === 'mythic';

  const cls = [
    'spirit',
    `spirit-${view.owner}`,
    ui.selectable ? 'is-selectable' : '',
    ui.selected ? 'is-selected' : '',
    ui.attacking ? 'is-attacking' : '',
    ui.target ? 'is-target' : '',
    ui.hot ? 'is-drop-hover' : '',
    ui.dim ? 'is-dim' : '',
    mythic ? 'is-mythic' : '',
    view.exhausted ? 'is-exhausted' : '',
    view.isToken ? 'is-token' : '',
    ghost ? `is-ghost ghost-${ghost.kind}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const style = { '--sw': `${width}px`, ...(ghost ? { '--ghost-delay': `${ghost.delay}ms` } : {}) } as JSX.CSSProperties;
  const label = `${view.owner === 'player' ? 'Your' : 'Enemy'} ${def.name}, ${view.power}/${shownT}${view.exhausted ? ', exhausted' : ''}${
    kws.length ? `, ${kws.map((k) => KEYWORD_INFO[k].name).join(', ')}` : ''
  }`;

  return (
    <div
      class={cls}
      style={style}
      data-testid={ghost ? 'spirit-ghost' : 'spirit'}
      data-uid={view.uid}
      data-owner={view.owner}
      role={ghost ? undefined : 'button'}
      tabIndex={ghost ? -1 : 0}
      aria-label={label}
      onKeyDown={(e) => {
        if (!ghost && onTap && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onTap(view.uid);
        }
      }}
      {...lp}
    >
      <div
        class={`spirit-pulse ${pulse ? `fx-${pulse.cls}` : ''}`}
        style={pulse ? ({ '--fx-delay': `${pulse.delay}ms` } as JSX.CSSProperties) : undefined}
      >
        <div
          class={`spirit-shake ${hit ? 'fx-hit' : ''}`}
          style={hit ? ({ '--fx-delay': `${hit.delay}ms` } as JSX.CSSProperties) : undefined}
        >
          <div class={`spirit-body ${elementClasses(def.elements)}`}>
            <div class="spirit-inner">
              <div class="spirit-art">
                <CardArt def={def} variant="portrait" foil={mythic} />
              </div>
              {shownKws.length > 0 && (
                <span class={`spirit-kws ${kwGrid ? 'is-grid' : ''}`} aria-hidden="true" data-testid="spirit-keywords">
                  {shownKws.map((k) => (
                    <span key={k} class={`spirit-kw ${temp.has(k) ? 'is-granted' : ''}`} title={KEYWORD_INFO[k].name}>
                      {KEYWORD_INFO[k].glyph}
                    </span>
                  ))}
                  {moreKws > 0 && <span class="spirit-kws-more">+{moreKws}</span>}
                </span>
              )}
              {ui.sleepy && (
                <span class="spirit-sleepy" title="Just arrived: can't attack this turn" aria-hidden="true">
                  💤
                </span>
              )}
              <span class="spirit-pt" aria-hidden="true">
                <span class={statClass(view.power, def.power ?? 0)}>{view.power}</span>
                <span class="spirit-pt-sep">/</span>
                <span class={view.damage > 0 ? 'stat-hurt' : statClass(view.toughness, def.toughness ?? 0)}>{shownT}</span>
              </span>
              <span class="spirit-name">{def.name}</span>
            </div>
          </div>
          {buff && <span class="spirit-buff-ring" style={{ '--fx-delay': `${buff.delay}ms` } as JSX.CSSProperties} />}
          {thorns && (
            <span class="spirit-thorns" style={{ '--fx-delay': `${thorns.delay}ms` } as JSX.CSSProperties} aria-hidden="true">
              🌵
            </span>
          )}
        </div>
      </div>
      {ui.pair && (
        <span class={`pair-badge pair-${ui.pair.role}`} style={{ '--pair': ui.pair.color } as JSX.CSSProperties}>
          <span aria-hidden="true">{ui.pair.role === 'attacker' ? '⚔' : '🛡'}</span>
          {ui.pair.n}
        </span>
      )}
      {ui.gem && !ghost && <SpurGemButton state={ui.gem} name={def.name} onTap={(el) => onGem?.(view.uid, el)} />}
      {ghost?.kind === 'perennial' && (
        <span class="spirit-perennial" style={{ '--ghost-delay': `${ghost.delay}ms` } as JSX.CSSProperties} aria-hidden="true">
          🔁
        </span>
      )}
      {floats?.map((f) => (
        <span
          key={f.id}
          class={`float-num duel-float float-${f.cls === 'dmg' ? 'dmg' : f.cls === 'heal' ? 'heal' : 'buff'}`}
          style={{ animationDelay: `${f.delay}ms` }}
        >
          {f.text}
        </span>
      ))}
    </div>
  );
}

export interface FieldProps {
  owner: PlayerId;
  views: SpiritView[];
  ghosts: GhostFx[];
  marks: MarkFx[];
  floats: FloatFx[];
  uiFor: (view: SpiritView) => SpiritUi;
  onTap: (uid: string, owner: PlayerId) => void;
  /** Shown when the row is empty. */
  emptyText: string;
  /** Extra class for highlighting (e.g. targeting). */
  class?: string;
  /** Drop zone for a dragged card: shown while one is held ('hot': over it now). */
  drop?: { label: string; hot: boolean } | null;
  /** A Spur gem was tapped (5.7). */
  onGem?: (uid: string, el: HTMLElement) => void;
}

const GAP = 6;
/** Vertical gap between the two rows of a crowded field (room for slid attackers). */
const ROW_GAP = 18;
const MAX_W = 104;
const MIN_W = 56;
/** Spirit tile aspect (height / width). */
export const TILE_RATIO = 1.3;

interface TileFit {
  w: number;
  rows: number;
  perRow: number;
}

/**
 * Picks the tile width for n spirits in a w x h field: one row (scrolling sideways past
 * MIN_W), or two rows when the field is tall enough that it gives clearly bigger tiles.
 */
function fitTiles(n: number, width: number, height: number): TileFit {
  const fit = (rows: number) => {
    const perRow = Math.ceil(n / rows);
    // Vertical room: row padding (14+14) plus the gap between rows.
    const byHeight = height > 0 ? (height - 28 - ROW_GAP * (rows - 1)) / rows / TILE_RATIO : MAX_W;
    const byWidth = width > 0 ? (width - 16 - GAP * (perRow - 1)) / perRow : MAX_W;
    return { rows, perRow, raw: Math.min(MAX_W, byHeight, byWidth) };
  };
  const one = fit(1);
  const two = n >= 4 ? fit(2) : null;
  const best = two && two.raw >= 60 && two.raw > one.raw + 6 ? two : one;
  return { w: Math.floor(Math.max(MIN_W, best.raw)), rows: best.rows, perRow: best.perRow };
}

/** A battlefield. Tiles shrink to fit, wrap to two rows when tall enough, else scroll sideways. */
export function Field({ owner, views, ghosts, marks, floats, uiFor, onTap, emptyText, class: cls, drop, onGem }: FieldProps) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useElementSize(ref);
  const items = withGhosts(views, ghosts, owner);
  const n = Math.max(1, items.length);
  const layout = fitTiles(n, size.width, size.height);
  const w = layout.w;
  const wrapped = layout.rows > 1;
  const scrolls = !wrapped && size.width > 0 && n * w + GAP * (n - 1) + 16 > size.width + 1;

  const marksBy = new Map<string, MarkFx[]>();
  for (const m of marks) {
    const list = marksBy.get(m.uid) ?? [];
    list.push(m);
    marksBy.set(m.uid, list);
  }
  const floatsBy = new Map<string, FloatFx[]>();
  for (const f of floats) {
    if (!f.at.startsWith('s:')) continue;
    const uid = f.at.slice(2);
    const list = floatsBy.get(uid) ?? [];
    list.push(f);
    floatsBy.set(uid, list);
  }

  return (
    <div class={`field field-${owner} ${drop ? 'is-drop-zone' : ''} ${drop?.hot ? 'is-drop-hot' : ''} ${cls ?? ''}`} ref={ref} data-testid={`field-${owner}`}>
      <div
        class={`field-row ${scrolls ? 'is-scrolling' : ''} ${wrapped ? 'is-wrapped' : ''} ${w < 72 ? 'is-tight' : ''}`}
        style={wrapped ? { maxWidth: `${layout.perRow * w + GAP * (layout.perRow - 1) + 17}px` } : undefined}
      >
        {items.map(({ view, ghost }) => (
          <SpiritTile
            key={ghost ? `ghost-${ghost.id}` : view.uid}
            view={view}
            width={w}
            ghost={ghost}
            ui={ghost ? undefined : uiFor(view)}
            marks={marksBy.get(view.uid)}
            floats={floatsBy.get(view.uid)}
            onTap={(uid) => onTap(uid, owner)}
            onGem={onGem}
          />
        ))}
      </div>
      {items.length === 0 && !drop && <div class="field-empty">{emptyText}</div>}
      {drop && (
        <div class="drop-zone" aria-hidden="true" data-testid="drop-zone">
          <span class="drop-zone-label">{drop.label}</span>
        </div>
      )}
    </div>
  );
}
