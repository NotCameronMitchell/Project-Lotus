import type { ComponentChildren } from 'preact';
import { withPress } from '../feel/press';
import { useStore } from '../store';
import { Icon } from './icons';

export interface TopBarProps {
  title?: ComponentChildren;
  /** Shows a ‹ back button when set. */
  onBack?: () => void;
  backLabel?: string;
  /** Petal count to show; defaults to the banked total (meta.petals). Pass false to hide. */
  petals?: number | false;
  /** Extra content on the right (before the petal count). */
  right?: ComponentChildren;
  class?: string;
}

/** Sticky screen header: back button, centered title, petal count. Respects the top safe area. */
export function TopBar({ title, onBack, backLabel = 'Back', petals, right, class: cls }: TopBarProps) {
  const banked = useStore((s) => s.meta.petals);
  const shown = petals === false ? null : (petals ?? banked);
  return (
    <header class={`topbar ${cls ?? ''}`}>
      <div class="topbar-side topbar-left">
        {onBack && (
          <button type="button" class="icon-btn topbar-back" aria-label={backLabel} title={backLabel} onClick={withPress(onBack, { sound: 'ui.back' })} data-testid="topbar-back">
            <span aria-hidden="true">‹</span>
          </button>
        )}
      </div>
      <h1 class="topbar-title">{title}</h1>
      <div class="topbar-side topbar-right">
        {right}
        {shown !== null && <PetalCount value={shown} />}
      </div>
    </header>
  );
}

/** The petal count pill (the lotus icon and the number). */
export function PetalCount({ value, class: cls }: { value: number; class?: string }) {
  return (
    <span class={`petals ${cls ?? ''}`} title="Petals" aria-label={`${value} petals`}>
      <span class="petals-glyph" aria-hidden="true">
        <Icon name="lotus" />
      </span>
      <span class="petals-value">{value}</span>
    </span>
  );
}
