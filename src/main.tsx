import { render } from 'preact';
import { chooseAiAction } from './ai';
import { initGameDb } from './data';
import { canBlock, getCardDef, getLegalActions, getOpponentDef, validateAction, whoMustAct } from './engine';
import { OPEN_DRAFT_PICKS, UPGRADES, draftLean, upgradeCost } from './run';
import { App } from './ui/App';
import { fitStats } from './ui/components/cardFit';
import { applyFeelSettings, cue, cuesSince, feelActivity, installFeelListeners, music, prefersReducedMotion } from './ui/feel';
import { installNavGate } from './ui/feel/transitions';
import { checkForUpdate, installAppUpdates, updateState } from './ui/screens/parts/appUpdate';
import { actions, getState, subscribe } from './ui/store';
import './ui/styles.css';

/**
 * Test/debug hook (used by the Playwright smoke test; handy in the console).
 * Reading state is harmless; game changes still go through the store actions.
 */
const debugHook = {
  store: { getState, actions, subscribe },
  ai: { chooseAiAction },
  engine: { whoMustAct, getLegalActions, validateAction, getCardDef, getOpponentDef, canBlock },
  /** draftLean: the smoke run checks the Sowing's "leaning" hint against the offer's own lean. */
  run: { UPGRADES, upgradeCost, OPEN_DRAFT_PICKS, draftLean },
  /** Card text fit counters (plan LR-13): the smoke run checks a Herbarium re-open measures nothing. */
  ui: { fitStats },
  /** The service worker client (FC-08): scripts/offline.mjs asks for an update check. */
  pwa: { checkForUpdate, updateState },
  /** The cue ids asked for since a mark (SH-05): the smoke run checks each meta cue fires once. */
  feel: { mark: () => feelActivity().cues, cuesSince, cue },
  /** The ambient bed (SH-07): smoke checks it is off by default, plays when on and ducks under a cue. */
  music: { stats: () => music.stats() },
};

declare global {
  interface Window {
    __lotus?: typeof debugHook;
  }
}

initGameDb();

// iOS Safari applies :active (the press squash, AF-13) only on pages with a touch listener.
document.addEventListener('touchstart', () => undefined, { passive: true });

window.__lotus = debugHook;

// Smoke builds only (`vite build --mode smoke`): the duel fixture hooks of plan 5.12
// (duel/devHooks.ts). In any other mode this branch is dropped at build time, so the
// production bundle holds neither the module nor the name.
if (import.meta.env.MODE === 'smoke') {
  void import('./ui/duel/devHooks').then((m) => m.installDevHooks());
  // The Almanac notes tour's switch and probes (WP-18): `window.__lotusNotes`.
  void import('./ui/almanac/smokeHooks').then((m) => m.installNotesHooks());
}

if (new URLSearchParams(location.search).has('sfx')) {
  // `?sfx`: the sound board (every cue and haptic pattern, its own chunk), with the saved
  // settings applied and the sound unlock listener (App installs its own for the game).
  installFeelListeners();
  applyFeelSettings(getState().meta.settings, prefersReducedMotion());
  void import('./ui/feel/SoundBoard').then(({ SoundBoard }) => render(<SoundBoard />, document.getElementById('app')!));
} else {
  // Screen transitions (AF-11) hold Preact's render queue until the old screen is captured.
  installNavGate();
  render(<App />, document.getElementById('app')!);
}

// Offline support and update notices (FC-07, FC-08): only in production builds (the dev
// server must not be cached). This module is the entry chunk, so its URL names the build.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const sw = navigator.serviceWorker;
  window.addEventListener('load', () => {
    void installAppUpdates({
      sw,
      pageEntry: new URL(import.meta.url).pathname,
      reload: () => window.location.reload(),
      now: () => Date.now(),
      later: (cb, ms) => window.setTimeout(cb, ms),
      onForeground: (cb) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') cb();
        });
        window.addEventListener('online', cb);
      },
    });
  });
}
