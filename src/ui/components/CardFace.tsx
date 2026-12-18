import type { ComponentChildren, JSX, Ref } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cardTypeLabel, cardTypeLine, describeCard, orderedKeywords, speedOf } from '../../data';
import { ELEMENT_INFO, ELEMENTS, KEYWORD_INFO, tryGetCardDef } from '../../engine';
import type { CardDef, Cost, Element, Keyword } from '../../engine';
import { CardArt } from '../art/CardArt';
import { CostPips } from './CostPips';
import { elementClasses, elementNames } from './elements';
import { showCardDetail } from './CardDetailSheet';
import { useLongPress } from './useLongPress';
import { afterFonts, deferTarget, fontsPending, fitKey, FIT_LEVELS, LAST_FIT_LEVEL, startFit, stepFit, whenNear } from './cardFit';
import type { FitState } from './cardFit';
import { beforePaint } from './beforePaint';
import { ElementIcon, Icon, IconText, KEYWORD_ICON, KeywordIcon } from './icons';
import type { IconName } from './icons';

export type CardSize = 'lg' | 'md' | 'sm';

export interface CardFaceProps {
  /** Card definition or def id. */
  card: CardDef | string;
  /** lg ≈ 240px preview, md ≈ 150px, sm ≈ 72px (hand/board). Default 'md'. */
  size?: CardSize;
  /** Override the card width in px (height follows the 5:7 ratio; text scales with it). */
  width?: number;
  /** Lifted with a bright outline. */
  selected?: boolean;
  /** Dimmed and not clickable (still long-pressable for details). */
  disabled?: boolean;
  /** Pulsing glow, e.g. a valid target or a playable card. */
  glow?: boolean;
  onClick?: () => void;
  /**
   * Press-and-hold action. Default: open the CardDetailSheet for this card
   * (with the stat/keyword overrides below). Pass false to disable.
   */
  onLongPress?: (() => void) | false;
  /** Show a small ⓘ button that opens the details (default false). */
  info?: boolean;
  // --- battlefield overrides (e.g. from engine SpiritView) ---
  /** Current power (defaults to the printed power). Higher/lower than printed is colored. */
  power?: number;
  /** Current toughness (defaults to the printed toughness). */
  toughness?: number;
  /** Damage marked this turn: shown as reduced toughness in red. */
  damage?: number;
  /** Current keywords (defaults to the printed keywords). */
  keywords?: readonly Keyword[];
  /** Dim + tilt the card (exhausted spirit/shrine). */
  exhausted?: boolean;
  /** "×N" badge (deck lists). */
  count?: number;
  /** Extra overlay content positioned over the card (markers, float-up numbers...). */
  children?: ComponentChildren;
  class?: string;
  style?: JSX.CSSProperties;
  /** Turn off the mythic foil sheen (e.g. on a drag ghost). Default false. */
  noFoil?: boolean;
  /**
   * The compact face (plan LR-12): an md face narrower than COMPACT_MAX_W shows only the
   * art, name, cost, P/T, keyword icons and a one-line summary, at a readable size.
   * Default: on for faces sized by CSS (no `width`; the card's own width decides, through a
   * container query), off for faces given a `width` (the duel sizes its own). Meta screens
   * pass `compact` with their width.
   */
  compact?: boolean;
}

/** Below this card width (px) an md face may turn compact (plan LR-12); at and above it, no card text is under 11 px. */
export const COMPACT_MAX_W = 150;

/** Whether an md face of this width renders the compact layout (known in JS only when the width is). */
export function isCompactFace(size: CardSize, width: number | undefined, compact: boolean | undefined): boolean {
  return size === 'md' && compact === true && width !== undefined && width <= COMPACT_MAX_W - 0.5;
}

/** The face may turn compact below COMPACT_MAX_W: by its known width, or by CSS when no width is given. */
function mayCompact(size: CardSize, width: number | undefined, compact: boolean | undefined): boolean {
  return size === 'md' && (compact ?? width === undefined);
}

/** Long trigger labels and the short ones the Bud rows use (5.4a), for the compact summary. */
const SHORT_LABELS: Array<[RegExp, string]> = [
  [/^After each rite you cast unfurls:/, 'After a rite:'],
  [/^Whenever (?:another|a) spirit arrives under your control:/, 'Spirit joins:'],
  [/^Whenever (?:another|a) spirit you control falls:/, 'Spirit falls:'],
  [/^On arrival and whenever (?:another|a) spirit you control falls:/, 'On arrival, spirit falls:'],
];

/** Phrases the compact summary shortens (the meaning stays; the full text is in the preview). */
const SHORT_PHRASES: Array<[RegExp, string]> = [
  [/^Exhaust it for 1 /, 'Gives 1 '],
  [/\bDeal (\d+) damage to\b/g, 'Deal $1 to'],
  [/\btarget (enemy|friendly|exhausted enemy|exhausted) spirit\b/gi, 'a $1 spirit'],
  [/\btarget spirit\b/gi, 'a spirit'],
  [/\btarget enemy\b/gi, 'an enemy'],
  [/\bany target\b/g, 'anything'],
  [/\ba (enemy|exhausted)\b/gi, 'an $1'],
  [/ (\d+\/\d+) (?:Bloom|Tide|Shade|Ember|Stone) (\w+) token(s?)\b/g, ' $1 $2$3'],
  [/ (\d+\/\d+) (\w+) token(s?)\b/g, ' $1 $2$3'],
  [/\bEach (other )?spirit you control gets\b/gi, 'Your $1spirits get'],
  [/\bEach (other )?spirit you control gains\b/gi, 'Your $1spirits gain'],
  [/\b(Your (?:other )?spirits get [^.]*?) and gains\b/g, '$1 and gain'],
  // A search is no draw (an empty deck wilts a draw, never a search): "find", as the duel says it.
  [/\bPut a random (\w+) card from your deck into your hand\b/gi, 'Find a random $1 in your deck'],
  // A recall keeps its destination and the 0b term "Fallen pile".
  [/\bReturn a random spirit card from your Fallen pile to your hand\b/gi, 'Return a random spirit from your Fallen pile to hand'],
  [/\bOffer up your weakest (other )?spirit \(tokens first\)/gi, 'Offer up your weakest $1spirit'],
  [/\bto its owner's hand\b/g, 'to hand'],
  [/\bYour opponent loses (\d+) life and you gain \1 life\b/gi, 'Opponent loses $1, you gain $1'],
  [/\bYour opponent\b/g, 'Opponent'],
  [/\byour opponent\b/g, 'the opponent'],
];

/**
 * A rules line made terse for the compact face's single line: the trigger label of the
 * Bud rows ("After a rite:"), shorter phrases ("Deal 2 to an enemy spirit"), no final stop.
 */
export function terseRules(line: string): string {
  let out = line;
  for (const [re, short] of SHORT_LABELS) out = out.replace(re, short);
  for (const [re, short] of SHORT_PHRASES) out = out.replace(re, short);
  out = out.replace(/\.$/, '');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/**
 * The compact face's one-line summary (plan LR-12): the first rules line that isn't the
 * keyword line, made terse; else the keyword names (a keyword-only spirit); else the type
 * line. The card cuts it to one line (the full text is in the preview and the details).
 */
export function compactSummary(def: CardDef): string {
  const kws = def.type !== 'shrine' ? orderedKeywords(def.keywords ?? []) : [];
  const kwLine = kws.map((k) => KEYWORD_INFO[k].name).join(', ');
  const lines = describeCard(def).filter((l) => l !== kwLine);
  if (lines.length > 0) return terseRules(lines[0]);
  if (kwLine) return kwLine;
  return cardTypeLine(def);
}

/** Every rules line of a face, for the compact summary's tooltip and screen readers. */
function fullRules(def: CardDef): string {
  return describeCard(def).join(' ');
}

/** Rules lines that start with a trigger label ("On arrival:", "Whenever …:", "After each rite you cast unfurls:"). */
const TRIGGER_RE = /^((?:On|When|Whenever|At|After)\b[^:]{0,70}):\s*/;

/** The element of each element glyph (ELEMENT_INFO), for reading a printed Spur cost back. */
const GLYPH_ELEMENT = new Map<string, Element>(ELEMENTS.map((e) => [ELEMENT_INFO[e].glyph, e]));
const ELEMENT_GLYPHS = ELEMENTS.map((e) => ELEMENT_INFO[e].glyph).join('|');

/** A Spur line as printed by the data ("Spur 1🔥, lose 2 life: Deal 1 damage…", plan 3.3 item 5, R-S8). */
const SPUR_RE = new RegExp(`^Spur(?: (\\d*)((?:${ELEMENT_GLYPHS})*))?(?:, lose (\\d+) life)?:\\s*`, 'u');

export interface SpurLine {
  /** The energy cost (generic and element pips); zero when the Spur costs no energy. */
  cost: Cost;
  /** Life paid, 0 for none. */
  life: number;
  /** What the Spur does. */
  effect: string;
}

/** A rules line read as a Spur (AU-02: its cost becomes a chip), or null when it is no Spur line. */
export function parseSpurLine(text: string): SpurLine | null {
  const m = SPUR_RE.exec(text);
  if (!m) return null;
  const pips: Element[] = [];
  for (const g of (m[2] ?? '').match(new RegExp(ELEMENT_GLYPHS, 'gu')) ?? []) {
    const e = GLYPH_ELEMENT.get(g);
    if (e) pips.push(e);
  }
  return { cost: { generic: Number(m[1] || 0), pips }, life: Number(m[3] ?? 0), effect: text.slice(m[0].length) };
}

/**
 * The Spur cost chip (AU-02): the rowel, the energy (a number and element icons) and any life
 * paid, as one chip ahead of the effect. Spoken as the printed cost ("Spur 1 Ember, lose 2 life").
 */
export function SpurChip({ spur }: { spur: SpurLine }) {
  const { cost, life } = spur;
  const spoken = [
    'Spur',
    cost.generic > 0 ? String(cost.generic) : '',
    ...cost.pips.map((e) => ELEMENT_INFO[e].name),
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <span class="spur-chip" data-testid="spur-chip" role="img" aria-label={`${spoken}${life ? `, lose ${life} life` : ''}:`}>
      <Icon name="spur" class="spur-chip-rowel" />
      {cost.generic > 0 && <span class="spur-chip-num">{cost.generic}</span>}
      {cost.pips.map((e, i) => (
        <span key={i} class={`spur-chip-pip el-grad el-${e}`}>
          <ElementIcon e={e} />
        </span>
      ))}
      {life > 0 && (
        <span class="spur-chip-life">
          −{life}
          <Icon name="life" />
        </span>
      )}
    </span>
  );
}

function RulesLine({ text }: { text: string }) {
  const spur = parseSpurLine(text);
  if (spur) {
    return (
      <p class="card-rule card-spur-line">
        <SpurChip spur={spur} /> {spur.effect}
      </p>
    );
  }
  const m = TRIGGER_RE.exec(text);
  if (!m) return <p class="card-rule">{text}</p>;
  return (
    <p class="card-rule">
      <b>{m[1]}:</b> {text.slice(m[0].length)}
    </p>
  );
}

/** A card's timing frame (AU-02): Windsown (rites and spirits with the keyword), Handsown (rites), or none. */
export type CardTiming = 'windsown' | 'handsown' | null;

export function cardTiming(def: CardDef): CardTiming {
  if (def.type === 'rite') return speedOf(def);
  if (def.type === 'spirit' && (def.keywords ?? []).includes('windsown')) return 'windsown';
  return null;
}

/** The icon of a timing frame (a dandelion seed for Windsown, the sun for Handsown). */
const TIMING_ICON: Record<'windsown' | 'handsown', IconName> = { windsown: 'windsown', handsown: 'handsown' };
const TIMING_NAME: Record<'windsown' | 'handsown', string> = { windsown: 'Windsown', handsown: 'Handsown' };

/**
 * The type line. A multi-element card shows its elements as dots after the type
 * ("Spirit ●●", plan LR-13), and so does any card whose element name doesn't fit
 * (`dots`, measured: "Windsown rite ●" on a narrow card). The names stay for
 * screen readers and as the tooltip.
 */
function TypeLine({ def, dots, typeRef }: { def: CardDef; dots: boolean; typeRef: Ref<HTMLSpanElement> }) {
  const full = cardTypeLine(def);
  if (def.elements.length < 2 && !dots) {
    return (
      <span class="card-type-text" ref={typeRef}>
        {full}
      </span>
    );
  }
  const shown = def.elements.length ? def.elements : (['none'] as const);
  return (
    <span class="card-type-text has-dots" title={full} ref={typeRef}>
      {cardTypeLabel(def)}{' '}
      <span class="card-type-dots" aria-hidden="true">
        {shown.map((e) => (
          <span key={e} class={`card-el-dot el-${e}`} />
        ))}
      </span>
      <span class="sr-only">{elementNames(def.elements)}</span>
    </span>
  );
}

function resolveDef(card: CardDef | string): CardDef | undefined {
  if (typeof card !== 'string') return card;
  try {
    return tryGetCardDef(card);
  } catch {
    return undefined;
  }
}

function statClass(current: number, printed: number): string {
  if (current > printed) return 'stat-up';
  if (current < printed) return 'stat-down';
  return '';
}

/** The sm corner mark of a card without power/toughness (AU-02, AU-03): its timing, or a talisman's charm. */
function smMark(def: CardDef, timing: CardTiming): { icon: IconName; name: string } | null {
  if (def.type === 'spirit') return null;
  if (timing) return { icon: TIMING_ICON[timing], name: `${TIMING_NAME[timing]} rite` };
  if (def.type === 'talisman') return { icon: 'talisman', name: 'Talisman' };
  return null;
}

/** The mythic crest (AU-04): a lotus silhouette on the frame's top edge. */
function MythicCrest() {
  return (
    <span class="card-crest" aria-hidden="true">
      <svg viewBox="0 0 40 16" focusable="false">
        <path d="M20 1.2C22.6 3.8 23.4 7.4 20 12.2C16.6 7.4 17.4 3.8 20 1.2Z M20 12.2C16.2 11.8 12.6 9.6 11.2 5.6C14.8 5.8 17.8 8 20 12.2Z M20 12.2C23.8 11.8 27.4 9.6 28.8 5.6C25.2 5.8 22.2 8 20 12.2Z M20 12.8C14.6 14.6 8.6 13.8 4.4 10.4C8.6 9.2 12.4 9.6 15.2 11.2Z M20 12.8C25.4 14.6 31.4 13.8 35.6 10.4C31.4 9.2 27.6 9.6 24.8 11.2Z" />
      </svg>
    </span>
  );
}

/**
 * A full card face: an element-tinted engraved frame dressed by rarity (AU-04: lacquered
 * wood, silver corners, gold leaf with a glint, the mythic lotus crest and iridescent border),
 * a name banner in the display face (AU-06), a procedural illustration (see ../art) that
 * grows into the rules box's spare room (LR-11; full art for mythics and one-line cards), a
 * type bar that shows the card's timing (AU-02: a leaf banner with a dandelion seed for
 * Windsown, a flat bar with the sun for Handsown), a parchment rules box with keyword chips,
 * Spur cost chips and flavour, and a power/toughness shield. Mythic cards get a foil sheen.
 * sm shows only the art, name, cost, keyword icons, its timing mark and power/toughness; an md
 * face below 150 px that may turn compact shows the compact face (plan LR-12: art, name, cost,
 * P/T, keyword icons and a one-line summary), and at 150 px and wider no text is under 11 px
 * (card.css). Long-press (or right-click / the ⓘ button) opens the CardDetailSheet.
 */
export function CardFace(props: CardFaceProps) {
  const {
    card,
    size = 'md',
    width,
    selected,
    disabled,
    glow,
    onClick,
    onLongPress,
    info,
    damage = 0,
    exhausted,
    count,
    children,
    class: cls,
    style,
    noFoil,
    compact,
  } = props;
  const def = resolveDef(card);
  // Compact (LR-12): known from the width, or left to the card's container query (no width).
  const knownCompact = isCompactFace(size, width, compact);
  const canCompact = mayCompact(size, width, compact);

  const openDetail = () => {
    if (!def) return;
    showCardDetail(def, {
      power: props.power,
      toughness: props.toughness,
      damage: props.damage,
      keywords: props.keywords,
    });
  };
  const longPress = onLongPress === false ? null : (onLongPress ?? openDetail);
  const lp = useLongPress(longPress, { onClick: disabled || !onClick ? undefined : () => onClick() });

  // Measured fit (plan LR-13, cardFit.ts): after layout, step past the estimate while the
  // rules box or the type line still overflows, then (LR-11) give the box's spare height to
  // the art. Reads only; a step re-renders the card. A fit with an explicit width is measured
  // once per session (then seeded from the cache), and a face that content-visibility is
  // skipping waits until it nears the viewport.
  const bodyRef = useRef<HTMLDivElement>(null);
  const typeRef = useRef<HTMLSpanElement>(null);
  const shownKeywords = props.keywords ?? def?.keywords ?? [];
  // A compact face has no rules box: nothing to fit, so no measuring (key '' starts settled).
  const key = knownCompact ? '' : fitKey(def?.id, size, width, shownKeywords);
  const cacheable = width !== undefined;
  const [fitState, setFitState] = useState<FitState>(() => startFit(key, cacheable));
  const fit = fitState.key === key ? fitState : startFit(key, cacheable);
  /** The fit level this render used (set below, once the estimate is known). */
  const levelRef = useRef(0);
  /** The face has neared the viewport once: later steps measure at once (forcing one face's layout at most). */
  const nearRef = useRef(false);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (fit.settled || !body) return undefined;
    let stop: (() => void) | null = null;
    const measure = () => {
      const type = typeRef.current;
      const reading = { ...readBody(body), typeOver: !!type && type.scrollWidth > type.clientWidth };
      // AU-06: a layout in the fallback face would settle a fit the display face then breaks.
      if (fontsPending()) {
        stop = afterFonts(measure);
        return;
      }
      const next = stepFit(fit, levelRef.current, reading, cacheable);
      // Settling changes nothing on screen: no re-render for it.
      if (next.steps !== fit.steps || next.dots !== fit.dots || next.cut !== fit.cut || next.grow !== fit.grow || next.full !== fit.full) setFitState(next);
    };
    // PF-01: measured before the next paint, not inside the task that rendered the face; in a
    // frame that is already long it waits for the next one (`canWait`).
    const cancel = beforePaint(() => {
      const wait = nearRef.current ? null : deferTarget(body);
      if (!wait) {
        measure();
        return;
      }
      stop = whenNear(wait, () => {
        nearRef.current = true;
        measure();
      });
    }, true);
    return () => {
      cancel();
      stop?.();
    };
  }, [key, fit.steps, fit.dots, fit.cut, fit.settled, fit.grow, fit.full]);

  if (!def) {
    return (
      <div class={`card card-${size} card-missing ${cls ?? ''}`} style={style}>
        <div class="card-inner">?</div>
      </div>
    );
  }

  const isSpirit = def.type === 'spirit';
  const printedP = def.power ?? 0;
  const printedT = def.toughness ?? 0;
  const power = props.power ?? printedP;
  const toughness = props.toughness ?? printedT;
  const shownT = toughness - damage;
  const keywords = orderedKeywords(shownKeywords);
  const timing = cardTiming(def);

  // Rules text; the printed keyword line is drawn as chips instead.
  let lines = describeCard(def);
  if (def.type !== 'shrine' && def.keywords?.length) {
    const kwLine = orderedKeywords(def.keywords).map((k) => KEYWORD_INFO[k].name).join(', ');
    lines = lines.filter((l) => l !== kwLine);
  }

  // At md the parchment holds ~4 short lines: only print the flavor when it fits whole.
  const estLines = (text: string, perLine: number) => Math.ceil(text.length / perLine);
  const kwText = keywords.map((k) => `${KEYWORD_INFO[k].name}   `).join('');
  const textLines = (keywords.length ? estLines(kwText, 20) : 0) + lines.reduce((n, l) => n + estLines(l, 17), 0);
  const flavorFits = !!def.flavor && textLines + estLines(def.flavor, 19) <= 4;
  // Long rules text steps the md font down (CSS) so the last line isn't cut on narrow cards.
  // lg prints the flavour whenever it fits; md only when the estimate says so.
  const estimate = size === 'lg' || flavorFits ? 0 : textLines >= 7 ? 3 : textLines >= 4 ? 2 : 1;
  const level = Math.min(LAST_FIT_LEVEL, estimate + fit.steps);
  levelRef.current = level;
  const fitAt = FIT_LEVELS[level];
  const density = fitAt.density ? ` ${fitAt.density}` : '';

  // Long single words ("Lanternbearer") can't wrap: shrink the name a little instead of breaking mid-word.
  const longestWord = def.name.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
  const nameFit = longestWord >= 11 ? 'name-xl' : longestWord >= 9 || def.name.length >= 18 ? 'name-long' : '';
  const mythic = def.rarity === 'mythic';
  const foil = mythic && !noFoil;
  // LR-11: mythics and one-line cards (measured) take the full-art frame; never the compact or sm face.
  const fullArt = size !== 'sm' && !knownCompact && (mythic || fit.full);
  // Free spirits/rites/talismans show a "0" gem; shrines have no cost at all.
  const freeShown = def.type !== 'shrine';

  const classes = [
    'card',
    `card-${size}`,
    nameFit,
    `card-type-${def.type}`,
    `rarity-${def.rarity}`,
    timing ? `timing-${timing}` : '',
    elementClasses(def.elements),
    def.token ? 'card-token' : '',
    size !== 'sm' && !knownCompact ? fitAt.art : '',
    fullArt ? 'frame-full' : '',
    canCompact ? 'can-compact' : '',
    knownCompact ? 'is-compact' : '',
    selected ? 'is-selected' : '',
    disabled ? 'is-disabled' : '',
    glow ? 'is-glow' : '',
    exhausted ? 'is-exhausted' : '',
    onClick && !disabled ? 'is-clickable' : '',
    cls ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const vars: Record<string, string> = {};
  if (width) vars['--cw'] = `${width}px`;
  if (fit.grow > 0 && size !== 'sm' && !knownCompact) vars['--art-grow'] = `${fit.grow}px`;
  const cssVars = Object.keys(vars).length ? (vars as JSX.CSSProperties) : undefined;
  const mergedStyle = cssVars || style ? { ...(cssVars ?? {}), ...((style as object) ?? {}) } : undefined;

  const pt = isSpirit && (
    <span class="card-pt" aria-label={`Power ${power}, toughness ${shownT}`}>
      <span class="card-pt-face">
        <span class={statClass(power, printedP)}>{power}</span>
        <span class="card-pt-sep">/</span>
        <span class={damage > 0 ? 'stat-hurt' : statClass(toughness, printedT)}>{shownT}</span>
      </span>
    </span>
  );

  const infoBtn = info && (
    <button
      type="button"
      class="card-info"
      aria-label={`Details: ${def.name}`}
      onClick={(e) => {
        e.stopPropagation();
        openDetail();
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      i
    </button>
  );

  const role = onClick && !disabled ? 'button' : undefined;
  const keyProps = role
    ? {
        tabIndex: 0,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick?.();
          }
        },
      }
    : {};

  const foilLayer = foil && <span class="card-foil" aria-hidden="true" />;
  const crest = mythic && size !== 'sm' && <MythicCrest />;

  if (size === 'sm') {
    const mark = smMark(def, timing);
    // AU-02: a Windsown spirit's seed leads its keyword icons, set on the Windsown disc.
    const seed = def.type === 'spirit' && timing === 'windsown';
    const miniKws = seed ? keywords.filter((k) => k !== 'windsown') : keywords;
    return (
      <div class={classes} style={mergedStyle} role={role} aria-label={def.name} aria-disabled={disabled || undefined} {...keyProps} {...lp}>
        <div class="card-inner">
          <div class="card-art">
            <CardArt def={def} variant="portrait" />
          </div>
          <div class="card-top">
            <CostPips cost={def.cost} size="sm" showZero={freeShown} />
            {keywords.length > 0 && (
              <span class="card-kw-mini" aria-label={keywords.map((k) => KEYWORD_INFO[k].name).join(', ')}>
                {seed && (
                  <span class="card-seed-mark" data-testid="card-timing-mark" data-timing="windsown">
                    <Icon name="windsown" />
                  </span>
                )}
                {miniKws.slice(0, seed ? 2 : 3).map((k) => (
                  <KeywordIcon key={k} k={k} />
                ))}
              </span>
            )}
          </div>
          <div class="card-name">{def.name}</div>
          {mark && (
            <span class={`card-type-mark mark-${mark.icon}`} data-testid="card-timing-mark" data-timing={timing ?? undefined} role="img" aria-label={mark.name}>
              <Icon name={mark.icon} />
            </span>
          )}
          {foilLayer}
        </div>
        <span class="card-notch" aria-hidden="true" />
        {pt}
        {count !== undefined && <span class="card-count">×{count}</span>}
        {infoBtn}
        {children}
      </div>
    );
  }

  // Compact pieces (LR-12): keyword icons and the rarity gem over the art, a one-line summary.
  // The compact face has no type line, so a rite shows its timing icon first (5.5, AU-02).
  const icons: Array<{ key: string; icon: IconName; name: string }> = [];
  if (canCompact) {
    if (def.type === 'rite' && timing) icons.push({ key: 'speed', icon: TIMING_ICON[timing], name: `${TIMING_NAME[timing]} rite` });
    for (const k of keywords) icons.push({ key: k, icon: keywordIconName(k), name: KEYWORD_INFO[k].name });
  }
  const shownIcons = icons.length > 4 ? icons.slice(0, 3) : icons;
  const compactBits = canCompact && (
    <>
      {icons.length > 0 && (
        <span class="card-kw-icons" role="img" aria-label={icons.map((i) => i.name).join(', ')}>
          {shownIcons.map((i) => (
            <span key={i.key} class={`card-kw-icon ${i.key === 'speed' ? `is-${timing}` : ''}`} aria-hidden="true">
              <Icon name={i.icon} />
            </span>
          ))}
          {icons.length > shownIcons.length && (
            <span class="card-kw-icon card-kw-more" aria-hidden="true">
              +{icons.length - shownIcons.length}
            </span>
          )}
        </span>
      )}
      <span class={`card-gem card-gem-art gem-${def.rarity}`} aria-hidden="true" />
    </>
  );
  // The compact summary (LR-12): a Spur summary leads with its cost chip and any glyph is an
  // icon (AU-02, AU-03), as on the full face.
  const summaryText = canCompact ? compactSummary(def) : '';
  const summarySpur = canCompact ? parseSpurLine(summaryText) : null;
  const summary = canCompact && (
    <p class="card-summary" title={fullRules(def)}>
      {summarySpur ? (
        <>
          <SpurChip spur={summarySpur} /> {summarySpur.effect}
        </>
      ) : (
        <IconText text={summaryText} />
      )}
    </p>
  );

  if (knownCompact) {
    return (
      <div class={classes} style={mergedStyle} role={role} aria-label={def.name} aria-disabled={disabled || undefined} {...keyProps} {...lp}>
        <div class="card-inner">
          <div class="card-head">
            <span class="card-name">{def.name}</span>
          </div>
          <div class="card-art">
            <CardArt def={def} />
            <CostPips cost={def.cost} size="sm" class="card-cost" showZero={freeShown} />
            {compactBits}
          </div>
          {summary}
          {foilLayer}
        </div>
        {crest}
        {pt}
        {count !== undefined && <span class="card-count">×{count}</span>}
        {infoBtn}
        {children}
      </div>
    );
  }

  return (
    <div class={classes} style={mergedStyle} role={role} aria-label={def.name} aria-disabled={disabled || undefined} {...keyProps} {...lp}>
      <div class="card-inner">
        {fullArt && (
          <div class="card-art-full" aria-hidden="true">
            <CardArt def={def} />
          </div>
        )}
        <div class="card-head">
          <span class="card-name">{def.name}</span>
        </div>
        <div class="card-art">
          {!fullArt && <CardArt def={def} />}
          <CostPips cost={def.cost} size={size === 'lg' ? 'md' : 'sm'} class="card-cost" showZero={freeShown} />
          {compactBits}
        </div>
        <div class="card-typeline" data-timing={timing ?? undefined}>
          {timing && (
            <span class="card-timing" data-testid="card-timing" role="img" aria-label={TIMING_NAME[timing]}>
              <Icon name={TIMING_ICON[timing]} />
            </span>
          )}
          <TypeLine def={def} dots={fit.dots} typeRef={typeRef} />
          <span class={`card-gem gem-${def.rarity}`} title={def.rarity} aria-label={def.rarity} />
        </div>
        <div class={`card-text${isSpirit ? ' has-pt' : ''}${fitAt.flavor ? ' flavor-fits' : ' no-flavor'}${density}${fit.cut ? ' text-cut' : ''}`}>
          <div class="card-text-body" ref={bodyRef}>
            {isSpirit && <span class="card-pt-space" aria-hidden="true" />}
            {keywords.length > 0 && (
              <p class="card-rule card-kw-line">
                {keywords.map((k) => (
                  <span key={k} class="card-kw" title={KEYWORD_INFO[k].text}>
                    <span class="kw-glyph">
                      <KeywordIcon k={k} />
                    </span>
                    {KEYWORD_INFO[k].name}
                  </span>
                ))}
              </p>
            )}
            {lines.map((l, i) => (
              <RulesLine key={i} text={l} />
            ))}
            {def.flavor && <p class="card-flavor">{def.flavor}</p>}
          </div>
        </div>
        {summary}
        {foilLayer}
      </div>
      {crest}
      {pt}
      {count !== undefined && <span class="card-count">×{count}</span>}
      {infoBtn}
      {children}
    </div>
  );
}

/**
 * One reading of a laid-out rules box (cardFit's FitReading, without the type line): whether it
 * overflows, and (LR-11) the spare height under its last line, clear of the P/T shield's corner,
 * and whether its rules are one line or none.
 */
function readBody(body: HTMLElement): { laidOut: boolean; over: boolean; slack: number; oneLine: boolean } {
  const laidOut = body.clientHeight > 0;
  const over = body.scrollHeight > body.clientHeight;
  if (!laidOut || over) return { laidOut, over, slack: 0, oneLine: false };
  const box = body.getBoundingClientRect();
  // Screen px to layout px: a face read mid-pop (its entrance scales it from 0.82) is smaller on
  // screen than in layout, and the growth is set in layout px. A rotated face reads wider, so
  // it grows less, never more.
  const layoutW = parseFloat(getComputedStyle(body).width);
  const scale = layoutW > 0 && box.width > 0 ? box.width / layoutW : 1;
  const top = box.top;
  let bottom = 0;
  let rulesTop = Infinity;
  let rulesBottom = 0;
  let lineH = 0;
  for (const p of Array.from(body.children)) {
    if (!(p instanceof HTMLElement) || p.classList.contains('card-pt-space')) continue;
    const r = p.getBoundingClientRect();
    if (r.height === 0) continue;
    bottom = Math.max(bottom, (r.bottom - top) / scale + parseFloat(getComputedStyle(p).marginBottom || '0'));
    if (p.classList.contains('card-rule')) {
      rulesTop = Math.min(rulesTop, r.top / scale);
      rulesBottom = Math.max(rulesBottom, r.bottom / scale);
      if (!lineH) lineH = parseFloat(getComputedStyle(p).lineHeight) || r.height / scale;
    }
  }
  const shield = body.querySelector<HTMLElement>('.card-pt-space');
  const reserve = shield ? shield.offsetHeight : 0;
  // The box's real height (clientHeight rounds), less a pixel so a grown box never rounds into an overflow.
  const slack = Math.max(0, box.height / scale - bottom - reserve - 1);
  const oneLine = rulesBottom === 0 || rulesBottom - rulesTop <= lineH * 1.5;
  return { laidOut, over, slack, oneLine };
}

/** The icon name of a keyword (for lists that mix keyword and timing icons). */
function keywordIconName(k: Keyword): IconName {
  return KEYWORD_ICON[k];
}

/** Face-down card (enemy hand, deck piles). Same sizes as CardFace. */
export function CardBack({ size = 'sm', width, class: cls, children }: {
  size?: CardSize;
  width?: number;
  class?: string;
  children?: ComponentChildren;
}) {
  const style = width ? ({ '--cw': `${width}px` } as JSX.CSSProperties) : undefined;
  return (
    <div class={`card card-${size} card-back ${cls ?? ''}`} style={style} aria-label="Face-down card">
      <div class="card-inner">
        <span class="card-back-mark" aria-hidden="true">
          <Icon name="lotus" />
        </span>
      </div>
      {children}
    </div>
  );
}
