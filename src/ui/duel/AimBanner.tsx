/**
 * Re-aiming an ability (plan 5.4c, R-G9): your ability budded, its target is gone and two or
 * more legal targets remain. The legal targets glow, this banner reads "Its target is gone:
 * choose another", and the phase bar's primary stays disabled; tapping a glowing target sends
 * `aim{id, target}`. There is no cancel. A tap elsewhere shakes the banner (`ui.invalid`).
 */
import { ROUND2 } from './copy';

export function AimBanner({ shake }: { shake: number }) {
  return (
    <div class="aim-banner" role="status" data-testid="aim-banner">
      <span key={shake} class={`aim-banner-text ${shake > 0 ? 'is-shaking' : ''}`}>
        {ROUND2.reaim}
      </span>
    </div>
  );
}
