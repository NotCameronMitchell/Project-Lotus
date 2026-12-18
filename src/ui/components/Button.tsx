import type { ComponentChildren, JSX } from 'preact';
import { withPress } from '../feel/press';
import type { CueId } from '../feel/sfx';
import type { HapticPattern } from '../feel/haptics';
import { Glyph } from './icons';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps {
  variant?: ButtonVariant;
  /** sm = compact (still >= 44px tall touch target), md default, lg = hero button. */
  size?: 'sm' | 'md' | 'lg';
  /** Full width. */
  block?: boolean;
  disabled?: boolean;
  /** Leading icon: a glyph string (drawn from the icon set when it has one, AU-03) or any node. */
  icon?: ComponentChildren;
  /** Second, smaller line under the label. */
  sub?: ComponentChildren;
  onClick?: (e: MouseEvent) => void;
  type?: 'button' | 'submit';
  class?: string;
  title?: string;
  'aria-label'?: string;
  style?: JSX.CSSProperties;
  /** The tap's sound (AF-13): `ui.tap` unless set; null for none. Skipped when the action plays its own. */
  sound?: CueId | null;
  /** The tap's haptic (AF-13): `light` on primary buttons unless set; null for none. */
  haptic?: HapticPattern | null;
  children?: ComponentChildren;
}

/**
 * Standard button (min 44px touch target). Classes: .btn .btn-<variant> .btn-<size> .btn-block.
 * Press language (AF-13): the squash is CSS; a tap plays `ui.tap` and, on a primary, a
 * light haptic, unless its action already played a sound or a haptic of its own.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  block,
  disabled,
  icon,
  sub,
  onClick,
  type = 'button',
  class: cls,
  sound,
  haptic,
  children,
  ...rest
}: ButtonProps) {
  const classes = ['btn', `btn-${variant}`, `btn-${size}`, block ? 'btn-block' : '', cls ?? ''].filter(Boolean).join(' ');
  const click = disabled ? undefined : withPress(onClick, { sound, haptic: haptic === undefined ? (variant === 'primary' ? 'light' : null) : haptic });
  return (
    <button type={type} class={classes} disabled={disabled} onClick={click} {...rest}>
      {icon !== undefined && icon !== null && <span class="btn-icon">{typeof icon === 'string' ? <Glyph g={icon} /> : icon}</span>}
      {sub !== undefined ? (
        <span class="btn-label">
          <span>{children}</span>
          <span class="btn-sub">{sub}</span>
        </span>
      ) : (
        children !== undefined && <span class="btn-label">{children}</span>
      )}
    </button>
  );
}

/** Round icon-only button (44x44), e.g. back, close, info. */
export function IconButton({
  label,
  onClick,
  children,
  class: cls,
  disabled,
  sound,
}: {
  label: string;
  onClick?: (e: MouseEvent) => void;
  children: ComponentChildren;
  class?: string;
  disabled?: boolean;
  /** The tap's sound (AF-13): `ui.tap` unless set; null for none. */
  sound?: CueId | null;
}) {
  return (
    <button
      type="button"
      class={`icon-btn ${cls ?? ''}`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={disabled ? undefined : withPress(onClick, { sound })}
    >
      {children}
    </button>
  );
}
