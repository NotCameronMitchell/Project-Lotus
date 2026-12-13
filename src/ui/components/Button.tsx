import type { ComponentChildren, JSX } from 'preact';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps {
  variant?: ButtonVariant;
  /** sm = compact (still >= 44px tall touch target), md default, lg = hero button. */
  size?: 'sm' | 'md' | 'lg';
  /** Full width. */
  block?: boolean;
  disabled?: boolean;
  /** Leading glyph/emoji. */
  icon?: ComponentChildren;
  /** Second, smaller line under the label. */
  sub?: ComponentChildren;
  onClick?: (e: MouseEvent) => void;
  type?: 'button' | 'submit';
  class?: string;
  title?: string;
  'aria-label'?: string;
  style?: JSX.CSSProperties;
  children?: ComponentChildren;
}

/** Standard button (min 44px touch target). Classes: .btn .btn-<variant> .btn-<size> .btn-block. */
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
  children,
  ...rest
}: ButtonProps) {
  const classes = ['btn', `btn-${variant}`, `btn-${size}`, block ? 'btn-block' : '', cls ?? ''].filter(Boolean).join(' ');
  return (
    <button type={type} class={classes} disabled={disabled} onClick={disabled ? undefined : onClick} {...rest}>
      {icon !== undefined && icon !== null && <span class="btn-icon">{icon}</span>}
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
}: {
  label: string;
  onClick?: (e: MouseEvent) => void;
  children: ComponentChildren;
  class?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      class={`icon-btn ${cls ?? ''}`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
    >
      {children}
    </button>
  );
}
