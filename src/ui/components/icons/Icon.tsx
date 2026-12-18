import type { ComponentChildren, JSX } from 'preact';
import { ICON_STROKE, ICON_TINT, ICONS } from './iconData';
import type { IconName } from './iconData';
import { ELEMENT_ICON, glyphIcon, iconParts, KEYWORD_ICON } from './glyphs';
import type { Element, Keyword } from '../../../engine/types';

export interface IconProps {
  name: IconName;
  /** Size in px; default 1em (the size of the text around it). */
  size?: number;
  class?: string;
  /** A spoken name. Without one the icon is decorative (aria-hidden). */
  label?: string;
  style?: JSX.CSSProperties;
}

/**
 * One icon of the set (AU-03): an inline SVG in the current text colour, 1em square unless
 * `size` is given. Decorative unless it has a `label`.
 */
export function Icon({ name, size, class: cls, label, style }: IconProps) {
  const d = ICONS[name];
  const dim = size === undefined ? '1em' : `${size}px`;
  return (
    <svg
      class={`icon icon-${name}${cls ? ` ${cls}` : ''}`}
      viewBox="0 0 24 24"
      width={dim}
      height={dim}
      style={style}
      fill="none"
      stroke="currentColor"
      stroke-width={ICON_STROKE}
      stroke-linecap="round"
      stroke-linejoin="round"
      focusable="false"
      data-icon={name}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' })}
    >
      {'t' in d && d.t && <path d={d.t} fill="currentColor" fill-opacity={ICON_TINT} stroke="none" />}
      {'s' in d && d.s && <path d={d.s} />}
      {'f' in d && d.f && <path d={d.f} fill="currentColor" stroke="none" />}
    </svg>
  );
}

/**
 * A glyph from game data or copy (an emoji such as "🥀" or "🌬️"): the set's icon when there
 * is one, else the glyph itself as text (relic and opponent glyphs, which keep their emoji).
 */
export function Glyph({ g, size, class: cls, label }: { g: string; size?: number; class?: string; label?: string }) {
  const name = glyphIcon(g);
  if (name) return <Icon name={name} size={size} class={cls} label={label} />;
  return (
    <span class={`glyph-text${cls ? ` ${cls}` : ''}`} aria-hidden={label ? undefined : 'true'} aria-label={label} role={label ? 'img' : undefined}>
      {g}
    </span>
  );
}

/**
 * A line of copy with its glyphs drawn as icons ("Elk falls 🥀 · Old Ruo −4"). Text without
 * a known glyph renders unchanged, so callers can wrap any string. `tint` gives the icons
 * their emoji's colour cue (styles.css).
 */
export function IconText({ text, tint }: { text: string; tint?: boolean }): JSX.Element {
  const parts = iconParts(text);
  if (parts.length === 1 && typeof parts[0] === 'string') return <>{parts[0]}</>;
  const cls = tint ? 'icon-inline tint' : 'icon-inline';
  const out: ComponentChildren[] = parts.map((p, i) => (typeof p === 'string' ? p : <Icon key={i} name={p.icon} class={cls} />));
  return <>{out}</>;
}

/** A keyword's icon (the 18 of AU-03), labelled with the keyword's name when `label` is set. */
export function KeywordIcon({ k, size, class: cls, label }: { k: Keyword; size?: number; class?: string; label?: string }) {
  return <Icon name={KEYWORD_ICON[k]} size={size} class={cls} label={label} />;
}

/** An element's icon. */
export function ElementIcon({ e, size, class: cls, label }: { e: Element; size?: number; class?: string; label?: string }) {
  return <Icon name={ELEMENT_ICON[e]} size={size} class={cls} label={label} />;
}

/** An icon as SVG markup, for code that builds DOM by hand (the flying card back of motionDom). */
export function iconMarkup(name: IconName, cls = ''): string {
  const d = ICONS[name] as { t?: string; s?: string; f?: string };
  return (
    `<svg class="icon icon-${name}${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor"` +
    ` stroke-width="${ICON_STROKE}" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true" data-icon="${name}">` +
    (d.t ? `<path d="${d.t}" fill="currentColor" fill-opacity="${ICON_TINT}" stroke="none"/>` : '') +
    (d.s ? `<path d="${d.s}"/>` : '') +
    (d.f ? `<path d="${d.f}" fill="currentColor" stroke="none"/>` : '') +
    '</svg>'
  );
}
