import { withPress } from '../../feel/press';
import type { ComponentChildren } from 'preact';

export interface SegmentOption<T extends string> {
  value: T;
  label: ComponentChildren;
  testId?: string;
}

export interface SegmentedProps<T extends string> {
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group. */
  label: string;
  /** Stretch to full width (default true). */
  block?: boolean;
  disabled?: boolean;
  class?: string;
}

/** Pill-shaped segmented control (tabs / two-way toggles). Each segment is ≥ 40px tall. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  block = true,
  disabled,
  class: cls,
}: SegmentedProps<T>) {
  return (
    <div class={`segmented ${block ? 'segmented-block' : ''} ${cls ?? ''}`} role="tablist" aria-label={label}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            type="button"
            key={o.value}
            role="tab"
            aria-selected={active}
            data-testid={o.testId}
            class={`segment ${active ? 'is-active' : ''}`}
            disabled={disabled}
            onClick={withPress(() => {
              if (!active) onChange(o.value);
            })}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
