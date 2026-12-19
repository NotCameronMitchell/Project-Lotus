/**
 * Home's living pond (plan AF-17): still water under the lotus, rings that spread from its
 * stem, a few petals drifting across, and now and then a koi gliding under the surface.
 *
 * Everything moves by CSS `transform` and `opacity` only (compositor work, no layout or paint
 * per frame), so Home keeps no long task at 4x throttle. The loops pause while the page is
 * hidden (`:root.page-hidden`, set in feel/) and do not run under calm motion
 * (`:root.calm-motion`): screens.css has both rules. Every shape here is drawn for this game.
 */

/** A petal in a 20 x 12 box (a soft almond with a fold line). */
const PETAL_PATH = 'M1 6C4 1.5 11 0.5 19 6C11 11.5 4 10.5 1 6Z';
const PETAL_FOLD = 'M3 6C8 5.2 13 5.2 17 6';

/**
 * The koi, swimming right, in a 64 x 24 box: a tapering body, a split tail, two side fins,
 * a white head patch and two orange saddles. Drawn in plain shapes, seen from above.
 */
function Koi() {
  return (
    <svg class="pond-koi-svg" viewBox="0 0 64 24" width="64" height="24" aria-hidden="true">
      <path d="M14 12C10 8.5 4 6 1.5 7.5C3.5 10 3.5 14 1.5 16.5C4 18 10 15.5 14 12Z" fill="#f08a3c" opacity="0.85" />
      <path d="M22 7.5C18 2.5 13 2.6 12 4C15 6 18 7.6 22 8.6Z M22 16.5C18 21.5 13 21.4 12 20C15 18 18 16.4 22 15.4Z" fill="#f6b27a" opacity="0.8" />
      <path d="M12 12C16 6.6 30 4.8 44 6.2C54 7.2 61 9.6 62.5 12C61 14.4 54 16.8 44 17.8C30 19.2 16 17.4 12 12Z" fill="#fff4ea" />
      <path d="M26 6.3C31 5.4 36 5.6 39 6.4C38.5 9.6 33.5 11.4 28.5 10.6C26.5 9.6 25.6 8 26 6.3Z" fill="#f07a2e" />
      <path d="M18 9.4C20.5 8.2 23 8 24.5 8.6C24 11.2 21.5 12.6 19 12.4C18 11.6 17.6 10.4 18 9.4Z" fill="#f07a2e" />
      <path d="M44 6.4C50 7 55.5 8.6 58 10.6C55 12 50.5 12.2 47 11C45 9.8 44 8.2 44 6.4Z" fill="#e2552a" opacity="0.9" />
      <circle cx="57.4" cy="10" r="0.9" fill="#2a1430" />
      <circle cx="57.4" cy="14" r="0.9" fill="#2a1430" />
    </svg>
  );
}

function Petal({ i }: { i: number }) {
  return (
    <span class={`pond-petal pond-petal-${i}`}>
      <svg viewBox="0 0 20 12" width="20" height="12" aria-hidden="true">
        <path d={PETAL_PATH} fill={i % 2 ? '#f9c6e4' : '#ffd9ef'} />
        <path d={PETAL_FOLD} fill="none" stroke="#e48fc2" stroke-width="0.8" stroke-linecap="round" opacity="0.7" />
      </svg>
    </span>
  );
}

/** The pond under Home's lotus. Decorative: hidden from assistive tech. */
export function HomePond() {
  return (
    <div class="pond" aria-hidden="true" data-testid="home-pond">
      <div class="pond-water" />
      <div class="pond-ripples">
        <span class="pond-ripple pond-ripple-1" />
        <span class="pond-ripple pond-ripple-2" />
        <span class="pond-ripple pond-ripple-3" />
      </div>
      <div class="pond-koi">
        <Koi />
      </div>
      <div class="pond-koi pond-koi-2">
        <Koi />
      </div>
      <Petal i={1} />
      <Petal i={2} />
      <Petal i={3} />
      <Petal i={4} />
    </div>
  );
}
