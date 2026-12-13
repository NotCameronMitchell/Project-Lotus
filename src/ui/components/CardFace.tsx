import type { ComponentChildren, JSX } from 'preact';
import { cardTypeLine, describeCard } from '../../data';
import { KEYWORD_INFO, tryGetCardDef } from '../../engine';
import type { CardDef, Keyword } from '../../engine';
import { CostPips } from './CostPips';
import { elementClasses } from './elements';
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
}

const TRIGGER_RE = /^(On arrival|On fall|On strike|When attacking|At dawn):\s*/;

function RulesLine({ text }: { text: string }) {
  const m = TRIGGER_RE.exec(text);
  if (!m) return <p class="card-rule">{text}</p>;
  return (
    <p class="card-rule">
      <b>{m[1]}:</b> {text.slice(m[0].length)}
    </p>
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

/**
 * A full card face drawn in CSS: name, cost pips, glyph art on the element
 * gradient, type line, generated rules text, flavor, power/toughness, rarity gem.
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
  const keywords = props.keywords ?? def.keywords ?? [];

  // Rules text; the keyword line (first line when the card has keywords) is drawn as chips.
  let lines = describeCard(def);
  if (def.type !== 'shrine' && def.keywords?.length) lines = lines.slice(1);

  // Long single words ("Lanternbearer") can't wrap: shrink the name a little instead of breaking mid-word.
  const longestWord = def.name.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
  const nameFit = longestWord >= 11 ? 'name-xl' : longestWord >= 9 ? 'name-long' : '';

  const classes = [
    'card',
    `card-${size}`,
    nameFit,
    `card-type-${def.type}`,
    `rarity-${def.rarity}`,
    elementClasses(def.elements),
    def.token ? 'card-token' : '',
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
      <span class={statClass(power, printedP)}>{power}</span>
      <span class="card-pt-sep">/</span>
      <span class={damage > 0 ? 'stat-hurt' : statClass(toughness, printedT)}>{shownT}</span>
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

  if (size === 'sm') {
    return (
      <div class={classes} style={mergedStyle} role={role} aria-label={def.name} aria-disabled={disabled || undefined} {...keyProps} {...lp}>
        <div class="card-inner">
          <div class="card-art">
            <span class="card-glyph" aria-hidden="true">
              {def.glyph}
            </span>
          </div>
          <div class="card-top">
            <CostPips cost={def.cost} size="sm" />
            {keywords.length > 0 && (
              <span class="card-kw-mini" aria-label={keywords.map((k) => KEYWORD_INFO[k].name).join(', ')}>
                {keywords.slice(0, 3).map((k) => (
                  <span key={k}>{KEYWORD_INFO[k].glyph}</span>
                ))}
              </span>
            )}
          </div>
          <div class="card-name">{def.name}</div>
          {pt}
          {def.type === 'rite' && <span class="card-type-mark" aria-hidden="true">✦</span>}
        </div>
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
          <CostPips cost={def.cost} size={size === 'lg' ? 'md' : 'sm'} />
        </div>
        <div class="card-art">
          <span class="card-glyph" aria-hidden="true">
            {def.glyph}
          </span>
        </div>
        <div class="card-typeline">
          <span class="card-type-text">{cardTypeLine(def)}</span>
          <span class={`card-gem gem-${def.rarity}`} title={def.rarity} aria-label={def.rarity} />
        </div>
        <div class="card-text">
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
        {pt}
      </div>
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
