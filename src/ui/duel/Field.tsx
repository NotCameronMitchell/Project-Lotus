/**
 * Battlefield rows: one tile per spirit, sized to fit up to 8+ per side (LR-03: one row, then
 * two rows, then compact 48 px tiles, and only then a sideways scroll with edge fades and a
 * "+2 ›" chip). Combat marks (LR-10, 5.6): the lifted attacker with its sword ribbon, pair
 * badges inside the tile, the Thicket fan and chip, and the Glimpse marker.
 * AF-07: tiles glide to their new place and size when the field re-lays out (FLIP, 200 ms),
 * and the switch between one and two rows has hysteresis (two rows at ≥ 5, one at ≤ 3).
 * AF-04: a fallen spirit dissolves in its element (petals, splash, smoke, embers, crumble).
 */
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { EASE, useFeel } from '../feel';
import { Fragment } from 'preact';
import type { JSX } from 'preact';
import { getCardDef, KEYWORD_INFO } from '../../engine';
import type { Keyword, PlayerId, SpiritView } from '../../engine';
import { CardArt } from '../art/CardArt';
import { Glyph, Icon, IconText, KeywordIcon } from '../components/icons';
import { showCardDetail } from '../components/CardDetailSheet';
import { elementClasses } from '../components/elements';
import { useLongPress } from '../components/useLongPress';
import { useBeforePaint } from '../components/beforePaint';
import { GLIMPSE } from './copy';
import type { FloatFx, GhostFx, MarkFx } from './fx';
import { withGhosts } from './fx';
import { GlimpseMarker } from './Glimpse';
import type { GlimpseUi } from './Glimpse';
import { useElementSize } from './hooks';
import { duplicateIndex, tileNameFit } from './tileName';

/** The bramble of the Thicket chip (interim SVG, 5.6; the icon set redraws it in Drop 2). */
export function BrambleIcon({ size = 14 }: { size?: number }) {
  return <Icon name="thicket" size={size} class="bramble-icon" />;
}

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
  /** Planned as an attacker in main1 (FC-05): gold outline. */
  planned?: boolean;
  /** LR-10: the attacker being blocked now: lifted, with a sword ribbon (the others dim). */
  lifted?: boolean;
  /** The Glimpse (5.6): 🥀, `−N` or `?`. */
  glimpse?: GlimpseUi;
  /** A Thicket on this attacker (5.6): its blockers fanned (3 shown, then "+N") and the chip. */
  thicket?: { chip: string; power: number; toughness: number; count: number; fan: string[]; more: number };
  /** Bump to replay the shake of an illegal tap (5.6). */
  shake?: number;
  /** A fizzle puff (an ability found no target). */
  fizzle?: boolean;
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
        <Icon name="spur" />
        {state === 'sick' && (
          <span class="spur-gem-sick">
            <Icon name="arrived" />
          </span>
        )}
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
  /** LR-06: the tile's number among its twins on this side (1, 2, …), when it has any. */
  dup?: number;
  /** LR-03: a compact tile (no name band). */
  compact?: boolean;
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
/** Plain data equal to `depth` levels (arrays and objects compared member by member). */
export function sameShallow(a: unknown, b: unknown, depth: number): boolean {
  if (a === b) return true;
  if (depth <= 0 || !a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameShallow(x, b[i], depth - 1));
  if (Array.isArray(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => sameShallow((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], depth - 1));
}

/**
 * PF-01: a tile re-renders only when what it shows changed (the board re-renders on every step
 * of the effects timeline). The views and the ui are rebuilt each render, so they are compared
 * by value; the callbacks are stable (Field passes wrappers).
 */
export function sameTileProps(p: SpiritTileProps, n: SpiritTileProps): boolean {
  return (
    p.width === n.width &&
    p.compact === n.compact &&
    p.dup === n.dup &&
    p.ghost === n.ghost &&
    p.onTap === n.onTap &&
    p.onGem === n.onGem &&
    sameShallow(p.marks, n.marks, 1) &&
    sameShallow(p.floats, n.floats, 1) &&
    sameShallow(p.view, n.view, 2) &&
    sameShallow(p.ui, n.ui, 3)
  );
}

export const SpiritTile = memo(SpiritTileView, sameTileProps);

/**
 * The tile's body listens for taps too, though it does nothing with them (the click bubbles to
 * the tile's own handler). Chrome's touch adjustment hands a tap to the innermost element with
 * a tap handler near the finger, and skips any element that holds another one. The tile's
 * handlers sit on its root, which holds the Spur gem, so on a compact tile (48-54 px tall,
 * the gem's 44 px pad 3-6 px below its middle) a tap on the middle went to the gem: the Spur
 * popover opened instead of choosing the attacker (the 360 smoke's tap-bot, fix-p6). With a
 * handler on the body, a tap on the body stays on the tile and a tap on the gem still opens it.
 */
const TILE_BODY_TAP = () => {};

function SpiritTileView({ view, width, ui = {}, ghost, marks, floats, onTap, onGem, dup, compact }: SpiritTileProps) {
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
  const fizzle = markOf(marks, ['fizzle']);
  const badge = markOf(marks, ['badge']);
  const kws = view.keywords;
  const { shown: shownKws, more: moreKws, grid: kwGrid } = tileKeywords(kws, width);
  const temp = new Set(kws.filter((k) => !(def.keywords ?? []).includes(k)));
  const mythic = def.rarity === 'mythic';

  // LR-06: the name band: one line, else two (down to the 12 px floor), squeezed lines, or a third
  // line on a small tile; compact tiles have none.
  const nameFit = compact ? null : tileNameFit(def.name, width);
  const cls = [
    'spirit',
    `spirit-${view.owner}`,
    ui.selectable ? 'is-selectable' : '',
    ui.selected ? 'is-selected' : '',
    ui.planned ? 'is-planned' : '',
    ui.lifted ? 'is-lifted' : '',
    ui.attacking ? 'is-attacking' : '',
    ui.thicket ? 'has-thicket' : '',
    ui.target ? 'is-target' : '',
    ui.hot ? 'is-drop-hover' : '',
    ui.dim ? 'is-dim' : '',
    mythic ? 'is-mythic' : '',
    // AU-08: the rarity gem in the frame's top edge (components/board.css).
    `rarity-${def.rarity}`,
    (nameFit?.lines.length ?? 0) >= 2 ? 'has-name2' : '',
    nameFit?.lines.length === 3 ? 'has-name3' : '',
    view.exhausted ? 'is-exhausted' : '',
    view.isToken ? 'is-token' : '',
    ghost ? `is-ghost ghost-${ghost.kind}` : '',
    ghost?.kind === 'fall' && ghost.dissolve !== undefined ? `dis-${def.elements[0] ?? 'none'}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const style = {
    '--sw': `${width}px`,
    ...(nameFit ? { '--band': `${nameFit.band}px`, '--name-px': `${nameFit.px}px` } : {}),
    ...(ghost ? { '--ghost-delay': `${ghost.delay}ms` } : {}),
    ...(ghost?.dissolve !== undefined ? { '--dissolve': `${ghost.dissolve}ms` } : {}),
  } as JSX.CSSProperties;
  const label = `${view.owner === 'player' ? 'Your' : 'Enemy'} ${def.name}${dup ? ` ${dup}` : ''}, ${view.power}/${shownT}${view.exhausted ? ', exhausted' : ''}${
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
        key={ui.shake ? `shake-${ui.shake}` : 'still'}
        class={`spirit-pulse ${pulse ? `fx-${pulse.cls}` : ''} ${ui.shake ? 'fx-refuse' : ''}`}
        style={pulse ? ({ '--fx-delay': `${pulse.delay}ms` } as JSX.CSSProperties) : undefined}
        onClick={ghost ? undefined : TILE_BODY_TAP}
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
                      <KeywordIcon k={k} />
                    </span>
                  ))}
                  {moreKws > 0 && <span class="spirit-kws-more">+{moreKws}</span>}
                </span>
              )}
              {ui.sleepy && (
                <>
                  {/* FC-20: a settling shimmer at the tile's base, and a 16 px 💤. */}
                  <span class="spirit-settle" data-testid="spirit-settle" aria-hidden="true" />
                  <span class="spirit-sleepy" data-testid="spirit-sleepy" title="Just arrived: can't attack this turn" aria-hidden="true">
                    <Icon name="arrived" />
                  </span>
                </>
              )}
              {dup !== undefined && (
                <span class="spirit-dup" data-testid="spirit-dup" aria-hidden="true">
                  {dup}
                </span>
              )}
              <span class="spirit-pt" aria-hidden="true">
                <span class={statClass(view.power, def.power ?? 0)}>{view.power}</span>
                <span class="spirit-pt-sep">/</span>
                <span class={view.damage > 0 ? 'stat-hurt' : statClass(view.toughness, def.toughness ?? 0)}>{shownT}</span>
              </span>
              {nameFit && (
                <span
                  class={`spirit-name ${nameFit.lines.length >= 2 ? 'is-two' : ''} ${nameFit.lines.length === 3 ? 'is-three' : ''} ${nameFit.cut ? 'is-cut' : ''}`}
                  data-testid="spirit-name"
                  data-lines={nameFit.lines.length}
                >
                  {/* LR-06: one nowrap box per line, broken only between words (P6-PROD-01) or
                      at a compound's join, whose hyphen CSS draws (`is-hy`); a space between
                      words keeps the name's text whole for readers. */}
                  {nameFit.lines.map((line, i) => (
                    <Fragment key={i}>
                      {i > 0 && !nameFit.hy[i - 1] && !nameFit.lines[i - 1].endsWith('-') ? ' ' : null}
                      <span
                        class={`spirit-name-line ${nameFit.squeeze[i] < 1 ? 'is-sq' : ''} ${nameFit.hy[i] ? 'is-hy' : ''}`}
                        style={nameFit.squeeze[i] < 1 ? ({ '--sq': nameFit.squeeze[i] } as JSX.CSSProperties) : undefined}
                      >
                        {line}
                      </span>
                    </Fragment>
                  ))}
                </span>
              )}
            </div>
          </div>
          {buff && <span class="spirit-buff-ring" style={{ '--fx-delay': `${buff.delay}ms` } as JSX.CSSProperties} />}
          {thorns && (
            <span class="spirit-thorns" style={{ '--fx-delay': `${thorns.delay}ms` } as JSX.CSSProperties} aria-hidden="true">
              <Icon name="nettle" class="tint" />
            </span>
          )}
          {badge && (
            <span class="spirit-badge" data-testid="notice-badge" style={{ '--fx-delay': `${badge.delay}ms` } as JSX.CSSProperties} aria-hidden="true">
              <Glyph g={badge.icon ?? ''} />
            </span>
          )}
          {fizzle && <span class="spirit-fizzle" data-testid="fizzle" style={{ '--fx-delay': `${fizzle.delay}ms` } as JSX.CSSProperties} aria-hidden="true" />}
        </div>
      </div>
      {ui.lifted && (
        <span class="sword-ribbon" data-testid="sword-ribbon" aria-hidden="true">
          <Icon name="attack" />
        </span>
      )}
      {ui.pair && (
        <span class={`pair-badge pair-${ui.pair.role}`} style={{ '--pair': ui.pair.color } as JSX.CSSProperties} data-testid="pair-badge">
          <Icon name={ui.pair.role === 'attacker' ? 'attack' : 'block'} />
          {ui.pair.n}
        </span>
      )}
      {ui.glimpse && <GlimpseMarker name={def.name} g={ui.glimpse} />}
      {ui.thicket && (
        <span class="thicket" data-testid="thicket" aria-label={ui.thicket.chip}>
          <span class="thicket-fan" aria-hidden="true">
            {ui.thicket.fan.map((d, i) => (
              <span key={i} class="thicket-fan-card">
                <CardArt def={getCardDef(d)} variant="portrait" />
              </span>
            ))}
            {ui.thicket.more > 0 && <span class="thicket-fan-more">+{ui.thicket.more}</span>}
          </span>
          <span class="thicket-chip" data-testid="thicket-chip" data-text={ui.thicket.chip}>
            <span class="thicket-chip-top">
              <BrambleIcon size={12} />×{ui.thicket.count}
            </span>
            <span class="thicket-chip-vs">
              {ui.thicket.power} vs {ui.thicket.toughness}
            </span>
          </span>
        </span>
      )}
      {ui.gem && !ghost && <SpurGemButton state={ui.gem} name={def.name} onTap={(el) => onGem?.(view.uid, el)} />}
      {ghost?.kind === 'perennial' && (
        <span class="spirit-perennial" style={{ '--ghost-delay': `${ghost.delay}ms` } as JSX.CSSProperties} aria-hidden="true">
          <Icon name="perennial" class="tint" />
        </span>
      )}
      {ghost?.dissolve !== undefined && <span class="spirit-dissolve" aria-hidden="true" />}
      {floats?.map((f) => (
        <span
          key={f.id}
          class={`float-num duel-float float-${f.cls === 'dmg' ? 'dmg' : f.cls === 'heal' ? 'heal' : 'buff'} ${f.pop ? 'is-pop' : ''}`}
          style={{ animationDelay: `${f.delay}ms`, ...(f.slot ? { '--slot': f.slot } : {}) } as JSX.CSSProperties}
        >
          <IconText text={f.text} tint />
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
  /** Block mode (LR-03): these tiles (the attackers) are scrolled into view. */
  focus?: readonly string[];
}

/**
 * Whether the field should scroll to its focus now: the focus has just begun (it was empty),
 * or the row has just begun to scroll. Not when the focus set only changes (the attack
 * step's taps), which would pull the row back on every tap (Drop 1 stop list).
 */
export function focusStarts(prev: { key: string; scrolls: boolean }, key: string, scrolls: boolean): boolean {
  if (!key || !scrolls) return false;
  return prev.key === '' || !prev.scrolls;
}

/** Whether a tile (its left edge and width in the row) shows whole in the row's view. */
export function inView(view: { left: number; right: number }, left: number, width: number): boolean {
  return left >= view.left - 1 && left + width <= view.right + 1;
}

const GAP = 6;
/** Vertical gap between the two rows of a crowded field (room for slid attackers). */
const ROW_GAP = 18;
const MAX_W = 104;
const MIN_W = 56;
/** LR-03: compact tiles (no name line) before any scroll. */
export const COMPACT_W = 48;
/** Spirit tile aspect (height / width). */
export const TILE_RATIO = 1.3;
/** A compact tile's aspect: the name line is hidden. */
export const COMPACT_RATIO = 1.12;
/** The gap between two rows of compact tiles (duel.css: `.field-row.is-wrapped.is-compact`). */
const COMPACT_ROW_GAP = 10;

export interface TileFit {
  w: number;
  rows: number;
  perRow: number;
  compact: boolean;
  scrolls: boolean;
}

/**
 * LR-03: the tile size for n spirits in a w × h field. One row while tiles stay at least
 * MIN_W; else two rows when the field is tall enough for them at MIN_W or more (or one row
 * gives clearly smaller tiles); else compact 48 px tiles (one row, then two); only then a
 * sideways scroll.
 * AF-07: `prevRows` (the rows shown now) adds hysteresis so a field doesn't flip back and
 * forth as spirits come and go: by choice, one row becomes two only at ≥ 5 spirits, and two
 * rows go back to one only at ≤ 3; at 4 the field keeps the rows it has (a row that no longer
 * fits still switches at once). From 5 up the layout depends on the count and size alone.
 */
export function fitTiles(n: number, width: number, height: number, prevRows = 1): TileFit {
  const fit = (rows: number, ratio: number) => {
    const perRow = Math.ceil(n / rows);
    // Vertical room: row padding (14+14) plus the gap between rows (narrower between compact
    // rows: the badges sit inside the tiles, LR-10).
    const gap = ratio === COMPACT_RATIO ? COMPACT_ROW_GAP : ROW_GAP;
    const byHeight = height > 0 ? (height - 28 - gap * (rows - 1)) / rows / ratio : MAX_W;
    const byWidth = width > 0 ? (width - 16 - GAP * (perRow - 1)) / perRow : MAX_W;
    return { rows, perRow, raw: Math.min(MAX_W, byHeight, byWidth) };
  };
  const one = fit(1, TILE_RATIO);
  const two = n >= 4 ? fit(2, TILE_RATIO) : null;
  const oneFits = one.raw >= MIN_W;
  const twoFits = !!two && two.raw >= MIN_W;
  const twoBetter = !!two && two.raw >= 60 && two.raw > one.raw + 6;
  // Four spirits is the band between: they keep the rows they have (when those still fit).
  const wantTwo = twoFits && (!oneFits || (n >= 5 ? twoBetter : n === 4 && prevRows >= 2));
  if (oneFits && !wantTwo) return { w: Math.floor(one.raw), rows: 1, perRow: n, compact: false, scrolls: false };
  if (two && twoFits) return { w: Math.floor(two.raw), rows: 2, perRow: two.perRow, compact: false, scrolls: false };
  const cOne = fit(1, COMPACT_RATIO);
  if (cOne.raw >= COMPACT_W) return { w: Math.floor(Math.min(cOne.raw, MIN_W - 1)), rows: 1, perRow: n, compact: true, scrolls: false };
  const cTwo = n >= 2 ? fit(2, COMPACT_RATIO) : null;
  if (cTwo && cTwo.raw >= COMPACT_W) return { w: Math.floor(Math.min(cTwo.raw, MIN_W - 1)), rows: 2, perRow: cTwo.perRow, compact: true, scrolls: false };
  // Nothing fits: compact tiles in one row that scrolls sideways (edge fades and "+N ›").
  return { w: COMPACT_W, rows: 1, perRow: n, compact: true, scrolls: width > 0 };
}

/** Room kept between a Thicket chip and the field's (or the screen's) edge. */
const EDGE_ROOM = 4;

/**
 * P4-PROD-03: how far to slide a box spanning `left`–`right` so that it stays inside `lo`–`hi`
 * (0 when it already does). A Thicket's fan and chip are wider than a tile; centred under a
 * tile at the end of a row they would run past the screen's edge and make the duel scroll
 * sideways. A box wider than the room keeps its left edge in.
 */
export function edgeShift(left: number, right: number, lo: number, hi: number): number {
  if (right - left > hi - lo) return lo - left;
  if (left < lo) return lo - left;
  if (right > hi) return hi - right;
  return 0;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlaps = (a: Rect, b: Rect): boolean => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;

/**
 * Drop 2 carry: whether an enemy attacker's Thicket goes above its tile. Below the tile (Close
 * V1) it sits on the phase bar's top edge at 360x640, where his row meets the bar. It goes up
 * when it would touch the bar there, and the room above (below his bar, clear of other tiles)
 * holds it whole.
 */
export function thicketAbove(below: Rect, above: Rect, bar: Rect | null, ceiling: number, tiles: readonly Rect[]): boolean {
  if (!bar || !overlaps(below, bar)) return false;
  return above.top >= ceiling + 1 && !tiles.some((t) => overlaps(above, t));
}

/**
 * Place each Thicket (fan and chip) of a field: above an enemy tile when below would sit on the
 * phase bar (`thicketAbove`), then slid back inside the field and the screen.
 */
function keepThicketsIn(root: HTMLElement, owner: PlayerId): void {
  const els = root.querySelectorAll<HTMLElement>('.thicket');
  if (els.length === 0) return;
  // Measured at rest: the board's shake (AF-01) moves the field a few px, not the screen's edge.
  const shake = { translate: root.style.translate, rotate: root.style.rotate };
  root.style.removeProperty('translate');
  root.style.removeProperty('rotate');
  for (const el of els) {
    el.style.removeProperty('--thicket-dx');
    el.classList.remove('is-above');
  }
  if (owner === 'enemy') {
    const box = (el: Element): Rect => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const barEl = document.querySelector('[data-testid="phase-bar"]');
    const bar = barEl ? box(barEl) : null;
    const below = Array.from(els, box);
    const touching = Array.from(els).filter((_, i) => bar && overlaps(below[i], bar));
    if (touching.length && bar) {
      const enemyBar = document.querySelector('.enemy-bar');
      const ceiling = enemyBar ? enemyBar.getBoundingClientRect().bottom : root.getBoundingClientRect().top;
      for (const el of touching) el.classList.add('is-above');
      const tiles = Array.from(root.querySelectorAll('[data-testid="spirit"]'), box);
      const stay = touching.map((el) => thicketAbove(below[Array.prototype.indexOf.call(els, el)], box(el), bar, ceiling, tiles));
      touching.forEach((el, i) => {
        if (!stay[i]) el.classList.remove('is-above');
      });
    }
  }
  const fr = root.getBoundingClientRect();
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const lo = Math.max(fr.left, 0) + EDGE_ROOM;
  const hi = Math.min(fr.right, vw) - EDGE_ROOM;
  // All reads, then all writes: one layout, not one per Thicket.
  const shifts = Array.from(els, (el) => {
    const r = el.getBoundingClientRect();
    return Math.round(edgeShift(r.left, r.right, lo, hi));
  });
  els.forEach((el, i) => {
    if (shifts[i] !== 0) el.style.setProperty('--thicket-dx', `${shifts[i]}px`);
  });
  if (shake.translate) root.style.translate = shake.translate;
  if (shake.rotate) root.style.rotate = shake.rotate;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * An element's layout box relative to `root` (offsets, so transforms don't count: a lunge in
 * flight, a FLIP in flight or the board's shake would otherwise move the box measured), less
 * the sideways scroll of the rows between them.
 */
function layoutBox(el: HTMLElement, root: HTMLElement): Box {
  const at = (from: HTMLElement) => {
    let x = 0;
    let y = 0;
    let n: HTMLElement | null = from;
    while (n && n !== root) {
      x += n.offsetLeft;
      y += n.offsetTop;
      n = n.offsetParent as HTMLElement | null;
    }
    return { x, y, reached: n === root };
  };
  const own = at(el);
  // The root isn't on the offset chain (it isn't positioned): measure both from the page.
  const base = own.reached ? { x: 0, y: 0 } : at(root);
  let scroll = 0;
  for (let p = el.parentElement; p && p !== root; p = p.parentElement) scroll += p.scrollLeft;
  return { x: own.x - base.x - scroll, y: own.y - base.y, w: el.offsetWidth, h: el.offsetHeight };
}

/** AF-07: the FLIP duration (ms); halved under Fast animations, none under calm motion. */
export const FLIP_MS = 200;

/**
 * AF-07: when the layout key changes (tiles arrive or leave, a row switch, a new tile size),
 * each tile that was there before glides from its old box to its new one (`translate` and
 * `scale`, so its own CSS transforms are untouched). Boxes are layout boxes kept relative to
 * the field, so a field that moves as a whole doesn't animate, and a box measured while the
 * tile lunges or the board shakes is still where the tile sits.
 */
function useFlip(rowRef: { current: HTMLElement | null }, rootRef: { current: HTMLElement | null }, key: string): void {
  const boxes = useRef(new Map<string, Box>());
  const { calm, fast } = useFeel();
  // PF-01: measured before the next paint (in its frame), not inside the task that moved them.
  useBeforePaint(() => {
    const row = rowRef.current;
    const root = rootRef.current;
    if (!row || !root) return;
    const next = new Map<string, Box>();
    // All reads, then all writes: a started animation dirties its tile's style, which the next
    // tile's read would recalculate.
    const tiles = (Array.from(row.children) as HTMLElement[]).filter((el) => el.dataset.testid === 'spirit' && !!el.dataset.uid);
    for (const el of tiles) next.set(el.dataset.uid!, layoutBox(el, root));
    for (const el of tiles) {
      const box = next.get(el.dataset.uid!)!;
      const old = boxes.current.get(el.dataset.uid!);
      if (!old || calm || typeof el.animate !== 'function' || box.w === 0) continue;
      const dx = old.x + old.w / 2 - (box.x + box.w / 2);
      const dy = old.y + old.h / 2 - (box.y + box.h / 2);
      const sc = old.w / box.w;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sc - 1) < 0.02) continue;
      try {
        el.animate([{ translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px`, scale: `${sc.toFixed(3)}` }, { translate: '0px 0px', scale: '1' }], {
          duration: fast ? FLIP_MS / 2 : FLIP_MS,
          easing: EASE.move,
        });
      } catch {
        /* no WAAPI */
      }
    }
    boxes.current = next;
  }, [key]);
}

/** A battlefield (LR-03): tiles shrink to fit, wrap to two rows, go compact, and only then scroll. */
export function Field({ owner, views, ghosts, marks, floats, uiFor, onTap, emptyText, class: cls, drop, onGem, focus }: FieldProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const items = withGhosts(views, ghosts, owner);
  // An empty field (a duel's start) has no tiles to size: no forced layout as it mounts (P9-PROD-01).
  const size = useElementSize(ref, items.length > 0);
  // Stable callbacks for the memoized tiles (they call the latest handlers).
  const handlers = useRef({ onTap, onGem });
  handlers.current = { onTap, onGem };
  const tap = useCallback((uid: string) => handlers.current.onTap(uid, owner), [owner]);
  const gem = useCallback((uid: string, el: HTMLElement) => handlers.current.onGem?.(uid, el), []);
  const n = Math.max(1, items.length);
  const rowsNow = useRef(1);
  const layout = fitTiles(n, size.width, size.height, rowsNow.current);
  rowsNow.current = layout.rows;
  const w = layout.w;
  const wrapped = layout.rows > 1;
  const scrolls = layout.scrolls && n * w + GAP * (n - 1) + 16 > size.width + 1;
  // Edge fades and the "+N ›" chip: how many tiles are hidden past the right edge.
  const [hidden, setHidden] = useState({ left: false, right: 0 });
  const measure = () => {
    const row = rowRef.current;
    if (!row || !scrolls) {
      setHidden((h) => (h.left || h.right ? { left: false, right: 0 } : h));
      return;
    }
    const rr = row.getBoundingClientRect();
    let right = 0;
    for (const el of Array.from(row.children) as HTMLElement[]) {
      const r = el.getBoundingClientRect();
      if (r.left + r.width / 2 > rr.right) right++;
    }
    const left = row.scrollLeft > 4;
    setHidden((h) => (h.left === left && h.right === right ? h : { left, right }));
  };
  useBeforePaint(measure, [scrolls, items.length, size.width, w]);
  // A Thicket may have appeared, or the tiles moved (P4-PROD-03). Only when the tiles or the
  // Thickets change, never on every render (the combat choreography re-renders a lot).
  const thicketKey = items
    .map(({ view, ghost }) => (ghost ? `g${ghost.id}` : `${view.uid}${uiFor(view).thicket?.count ?? ''}`))
    .join(',');
  useBeforePaint(() => {
    if (ref.current) keepThicketsIn(ref.current, owner);
  }, [thicketKey, w, size.width]);
  useFlip(rowRef, ref, `${items.map(({ view, ghost }) => (ghost ? `g${ghost.id}` : view.uid)).join(',')}|${w}|${layout.rows}`);
  // Block mode: bring the attackers into view (LR-03). Only as the focus starts (or the row
  // starts to scroll): a tap that adds or drops an attacker leaves the row where it is.
  const focusKey = (focus ?? []).join(',');
  const lastFocus = useRef({ key: '', scrolls: false });
  useEffect(() => {
    const prev = lastFocus.current;
    lastFocus.current = { key: focusKey, scrolls };
    const row = rowRef.current;
    if (!row || !scrolls || !focus || focus.length === 0) return;
    if (!focusStarts(prev, focusKey, scrolls)) return;
    // A focus tile already in view (the one just tapped) needs no scroll.
    const view = { left: row.scrollLeft, right: row.scrollLeft + row.clientWidth };
    const tiles = focus.map((uid) => row.querySelector<HTMLElement>(`[data-uid="${uid}"]`)).filter((t): t is HTMLElement => !!t);
    if (tiles.some((t) => inView(view, t.offsetLeft, t.offsetWidth))) return;
    const first = tiles[0];
    if (first) row.scrollTo({ left: Math.max(0, first.offsetLeft - 12), behavior: 'smooth' });
  }, [focusKey, scrolls]);

  // LR-06: twins on this side get an index dot (live spirits only, in board order).
  const dups = duplicateIndex(views.map((v) => ({ uid: v.uid, defId: v.def.id })));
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
    <div
      class={`field field-${owner} ${drop ? 'is-drop-zone' : ''} ${drop?.hot ? 'is-drop-hot' : ''} ${hidden.left ? 'fade-left' : ''} ${hidden.right > 0 ? 'fade-right' : ''} ${cls ?? ''}`}
      ref={ref}
      data-testid={`field-${owner}`}
      data-layout={`${layout.rows}${layout.compact ? 'c' : ''}${scrolls ? 's' : ''}`}
    >
      <div
        ref={rowRef}
        onScroll={measure}
        class={`field-row ${scrolls ? 'is-scrolling' : ''} ${wrapped ? 'is-wrapped' : ''} ${w < 72 ? 'is-tight' : ''} ${layout.compact ? 'is-compact' : ''}`}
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
            onTap={tap}
            onGem={onGem ? gem : undefined}
            dup={ghost ? undefined : dups.get(view.uid)}
            compact={layout.compact}
          />
        ))}
      </div>
      {hidden.right > 0 && (
        <button
          type="button"
          class="field-more"
          data-testid="field-more"
          onClick={() => rowRef.current?.scrollBy({ left: Math.max(120, (rowRef.current?.clientWidth ?? 240) - 60), behavior: 'smooth' })}
        >
          {GLIMPSE.more(hidden.right)}
        </button>
      )}
      {items.length === 0 && !drop && <div class="field-empty">{emptyText}</div>}
      {drop && (
        <div class="drop-zone" aria-hidden="true" data-testid="drop-zone">
          <span class="drop-zone-label">{drop.label}</span>
        </div>
      )}
    </div>
  );
}
