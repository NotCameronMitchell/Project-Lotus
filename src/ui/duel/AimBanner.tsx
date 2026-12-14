/**
 * Re-aiming an ability (plan 5.4c, R-G9): your ability budded, its target is gone and two or
 * more legal targets remain. The legal targets glow, this banner reads "Its target is gone:
 * choose another", and the phase bar's primary stays disabled; tapping a glowing target sends
 * `aim{id, target}`. There is no cancel. A tap elsewhere shakes the banner (`ui.invalid`).
 */
import type { TargetRef } from '../../engine';
import { ROUND2 } from './copy';

/**
 * Where the banner sits: at the bottom of the board when every target is his (spirits or
 * portrait), else at the top, so it covers none of the glowing targets' faces.
 */
export function aimBannerAt(targets: readonly TargetRef[], enemyUids: ReadonlySet<string>): 'top' | 'bottom' {
  const theirs = (t: TargetRef) => (t.kind === 'spirit' && enemyUids.has(t.uid)) || (t.kind === 'player' && t.player === 'enemy');
  return targets.length > 0 && targets.every(theirs) ? 'bottom' : 'top';
}

export function AimBanner({ shake, at = 'top' }: { shake: number; at?: 'top' | 'bottom' }) {
  return (
    <div class={`aim-banner is-${at}`} role="status" data-testid="aim-banner" data-at={at}>
      <span key={shake} class={`aim-banner-text ${shake > 0 ? 'is-shaking' : ''}`}>
        {ROUND2.reaim}
      </span>
    </div>
  );
}
