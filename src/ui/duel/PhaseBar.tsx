/** The phase bar between the two battlefields: turn, phase, whose turn, and the big contextual button. */
import { Button } from '../components/Button';

export interface PhaseButton {
  label: string;
  sub?: string;
  icon?: string;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  testId?: string;
}

export interface PhaseBarProps {
  turn: number;
  /** Headline: "Your turn", "Sprig's turn", "Choose a target"... */
  title: string;
  /** Second line: phase name or a hint. */
  hint: string;
  tone: 'mine' | 'theirs' | 'alert' | 'target';
  primary: PhaseButton;
  secondary?: PhaseButton | null;
  /** Small pulsing dot while the enemy is thinking. */
  thinking?: boolean;
  /** Two buttons with long labels: tighten the main button. */
  wide?: boolean;
  /** Small gold chip after the title (e.g. "⏳+1" for a queued extra turn). */
  badge?: { text: string; label: string } | null;
}

export function PhaseBar({ turn, title, hint, tone, primary, secondary, thinking, wide, badge }: PhaseBarProps) {
  return (
    <div class={`phase-bar tone-${tone} ${wide ? 'is-wide-actions' : ''}`} data-testid="phase-bar">
      <div class="phase-info">
        <div class="phase-title">
          {turn > 0 && <span class="phase-turn">T{turn}</span>}
          <span class="phase-title-text">{title}</span>
          {badge && (
            <span class="extra-turn-chip" title={badge.label} aria-label={badge.label} data-testid="extra-turn-chip">
              {badge.text}
            </span>
          )}
          {thinking && <span class="thinking-dots" aria-hidden="true"><i /><i /><i /></span>}
        </div>
        <div class="phase-hint" aria-live="polite">
          {hint}
        </div>
      </div>
      <div class="phase-actions">
        {secondary && (
          <Button
            variant={secondary.variant ?? 'ghost'}
            size="sm"
            disabled={secondary.disabled}
            onClick={secondary.onClick}
            data-testid={secondary.testId ?? 'secondary-action'}
            class="phase-btn-secondary"
          >
            {secondary.label}
          </Button>
        )}
        <Button
          variant={primary.variant ?? 'primary'}
          disabled={primary.disabled}
          onClick={primary.onClick}
          sub={primary.sub}
          icon={primary.icon}
          data-testid={primary.testId ?? 'main-action'}
          class="phase-btn-main"
        >
          {primary.label}
        </Button>
      </div>
    </div>
  );
}
