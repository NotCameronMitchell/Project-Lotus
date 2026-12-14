import type { ComponentChildren, JSX, Ref } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cardTypeLabel, cardTypeLine, describeCard, orderedKeywords } from '../../data';
import { KEYWORD_INFO, tryGetCardDef } from '../../engine';
import type { CardDef, Keyword } from '../../engine';
import { CardArt } from '../art/CardArt';
import { CostPips } from './CostPips';
import { elementClasses, elementNames } from './elements';
import { showCardDetail } from './CardDetailSheet';
import { useLongPress } from './useLongPress';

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

/**
 * How an md or lg face fits its rules box (plan LR-13), loosest first: the flavour
 * line goes first, then the text gets denser, then the illustration window gets
 * shorter. CardFace starts at the level its character-count estimate picks and,
 * once laid out, steps on while the box still overflows.
 */
const FIT_LEVELS = [
  { flavor: true, density: '', art: '' },
  { flavor: false, density: '', art: '' },
  { flavor: false, density: 'text-dense', art: '' },
  { flavor: false, density: 'text-xdense', art: '' },
  { flavor: false, density: 'text-xdense', art: 'art-short' },
  { flavor: false, density: 'text-xdense', art: 'art-shorter' },
] as const;

/** Measured steps past the estimate, for one card, size and width (`key`). */
interface FitState {
  key: string;
  steps: number;
  dots: boolean;
  /** Still overflowing at the last level: the box fades its bottom out (full text: long-press). */
  cut: boolean;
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
 * sm shows only the art, name, cost, keyword glyphs and power/toughness.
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
  } = props;
  const def = resolveDef(card);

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

  // Measured fit (plan LR-13): after layout, step past the estimate while the rules
  // box or the type line still overflows. Reads only; a step re-renders the card.
  const bodyRef = useRef<HTMLDivElement>(null);
  const typeRef = useRef<HTMLSpanElement>(null);
  const shownKeywords = props.keywords ?? def?.keywords ?? [];
  const fitKey = def && size !== 'sm' ? `${def.id}|${size}|${width ?? ''}|${shownKeywords.join(',')}` : '';
  const [fitState, setFitState] = useState<FitState>({ key: fitKey, steps: 0, dots: false, cut: false });
  const fit = fitState.key === fitKey ? fitState : { key: fitKey, steps: 0, dots: false, cut: false };
  /** The fit level this render used (set below, once the estimate is known). */
  const levelRef = useRef(0);
  useLayoutEffect(() => {
    if (!fitKey) return;
    const body = bodyRef.current;
    const type = typeRef.current;
    const over = !!body && body.scrollHeight > body.clientHeight;
    const textOver = over && levelRef.current < FIT_LEVELS.length - 1;
    const cut = over && !textOver;
    const typeOver = !fit.dots && !!type && type.scrollWidth > type.clientWidth;
    if (textOver || typeOver || cut !== fit.cut) {
      setFitState({ key: fitKey, steps: fit.steps + (textOver ? 1 : 0), dots: fit.dots || typeOver, cut });
    }
  }, [fitKey, fit.steps, fit.dots, fit.cut]);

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
  const level = Math.min(FIT_LEVELS.length - 1, estimate + fit.steps);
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
    size !== 'sm' ? fitAt.art : '',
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

  return (
    <div class={classes} style={mergedStyle} role={role} aria-label={def.name} aria-disabled={disabled || undefined} {...keyProps} {...lp}>
      <div class="card-inner">
        <div class="card-head">
          <span class="card-name">{def.name}</span>
        </div>
        <div class="card-art">
          <CardArt def={def} />
          <CostPips cost={def.cost} size={size === 'lg' ? 'md' : 'sm'} class="card-cost" showZero={freeShown} />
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
