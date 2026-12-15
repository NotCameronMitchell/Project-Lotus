import type { ComponentChildren, JSX, Ref } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cardTypeLabel, cardTypeLine, describeCard, orderedKeywords, speedOf } from '../../data';
import { KEYWORD_INFO, tryGetCardDef } from '../../engine';
import type { CardDef, Keyword } from '../../engine';
import { CardArt } from '../art/CardArt';
import { CostPips } from './CostPips';
import { elementClasses, elementNames } from './elements';
import { showCardDetail } from './CardDetailSheet';
import { useLongPress } from './useLongPress';
import { deferTarget, fitKey, FIT_LEVELS, LAST_FIT_LEVEL, startFit, stepFit, whenNear } from './cardFit';
import type { FitState } from './cardFit';
import { beforePaint } from './beforePaint';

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

/** Rules lines that start with a trigger or Spur label ("On arrival:", "Whenever …:", "After each rite you cast unfurls:", "Spur 2🔥:"). */
const TRIGGER_RE = /^((?:On|When|Whenever|At|After)\b[^:]{0,70}|Spur\b[^:]{0,40}):\s*/;

function RulesLine({ text }: { text: string }) {
  const m = TRIGGER_RE.exec(text);
  if (!m) return <p class="card-rule">{text}</p>;
  return (
    <p class="card-rule">
      <b>{m[1]}:</b> {text.slice(m[0].length)}
    </p>
  );
}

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

/** Small type marks for small cards without power/toughness. */
const TYPE_MARK: Partial<Record<CardDef['type'], string>> = { rite: '✦', talisman: '◈' };

/**
 * A full card face: an element-tinted engraved frame with corner filigree, a name
 * banner with cost gems, a procedural illustration (see ../art), a type bar with
 * the rarity gem, a parchment rules box with keyword chips and flavor, and a
 * power/toughness shield. Mythic cards get an animated foil sheen.
 * sm shows only the art, name, cost, keyword glyphs and power/toughness; an md face
 * below 150 px that may turn compact shows the compact face (plan LR-12: art, name,
 * cost, P/T, keyword icons and a one-line summary), and at 150 px and wider no text
 * is under 11 px (card.css).
 * Long-press (or right-click / the ⓘ button) opens the CardDetailSheet.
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
  // rules box or the type line still overflows. Reads only; a step re-renders the card.
  // A fit with an explicit width is measured once per session (then seeded from the cache),
  // and a face that content-visibility is skipping waits until it nears the viewport.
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
    const measure = () => {
      const type = typeRef.current;
      const next = stepFit(
        fit,
        levelRef.current,
        {
          laidOut: body.clientHeight > 0,
          over: body.scrollHeight > body.clientHeight,
          typeOver: !!type && type.scrollWidth > type.clientWidth,
        },
        cacheable,
      );
      // Settling changes nothing on screen: no re-render for it.
      if (next.steps !== fit.steps || next.dots !== fit.dots || next.cut !== fit.cut) setFitState(next);
    };
    // PF-01: measured before the next paint, not inside the task that rendered the face; in a
    // frame that is already long it waits for the next one (`canWait`).
    let stop: (() => void) | null = null;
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
  }, [key, fit.steps, fit.dots, fit.cut, fit.settled]);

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
  const foil = def.rarity === 'mythic' && !noFoil;
  // Free spirits/rites/talismans show a "0" gem; shrines have no cost at all.
  const freeShown = def.type !== 'shrine';

  const classes = [
    'card',
    `card-${size}`,
    nameFit,
    `card-type-${def.type}`,
    `rarity-${def.rarity}`,
    elementClasses(def.elements),
    def.token ? 'card-token' : '',
    size !== 'sm' && !knownCompact ? fitAt.art : '',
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

  const cssVars = width ? ({ '--cw': `${width}px` } as JSX.CSSProperties) : undefined;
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

  if (size === 'sm') {
    const typeMark = TYPE_MARK[def.type];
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
                {keywords.slice(0, 3).map((k) => (
                  <span key={k}>{KEYWORD_INFO[k].glyph}</span>
                ))}
              </span>
            )}
          </div>
          <div class="card-name">{def.name}</div>
          {typeMark && (
            <span class="card-type-mark" aria-hidden="true">
              {typeMark}
            </span>
          )}
          {foilLayer}
        </div>
        {pt}
        {count !== undefined && <span class="card-count">×{count}</span>}
        {infoBtn}
        {children}
      </div>
    );
  }

  // Compact pieces (LR-12): keyword icons and the rarity gem over the art, a one-line summary.
  // A Windsown rite shows its 🌬️ too, since the compact face has no type line (5.5, AU-02).
  const icons: Array<{ key: string; glyph: string; name: string }> = [];
  if (canCompact) {
    if (def.type === 'rite' && speedOf(def) === 'windsown') icons.push({ key: 'speed', glyph: KEYWORD_INFO.windsown.glyph, name: 'Windsown rite' });
    for (const k of keywords) icons.push({ key: k, glyph: KEYWORD_INFO[k].glyph, name: KEYWORD_INFO[k].name });
  }
  const shownIcons = icons.length > 4 ? icons.slice(0, 3) : icons;
  const compactBits = canCompact && (
    <>
      {icons.length > 0 && (
        <span class="card-kw-icons" role="img" aria-label={icons.map((i) => i.name).join(', ')}>
          {shownIcons.map((i) => (
            <span key={i.key} class="card-kw-icon" aria-hidden="true">
              {i.glyph}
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
  const summary = canCompact && (
    <p class="card-summary" title={fullRules(def)}>
      {compactSummary(def)}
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
        <div class="card-head">
          <span class="card-name">{def.name}</span>
        </div>
        <div class="card-art">
          <CardArt def={def} />
          <CostPips cost={def.cost} size={size === 'lg' ? 'md' : 'sm'} class="card-cost" showZero={freeShown} />
          {compactBits}
        </div>
        <div class="card-typeline">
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
                    <span class="kw-glyph">{KEYWORD_INFO[k].glyph}</span>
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
      {pt}
      {count !== undefined && <span class="card-count">×{count}</span>}
      {infoBtn}
      {children}
    </div>
  );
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
          🪷
        </span>
      </div>
      {children}
    </div>
  );
}
