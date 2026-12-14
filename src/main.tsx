import { render } from 'preact';
import { chooseAiAction } from './ai';
import { initGameDb } from './data';
import { canBlock, getCardDef, getLegalActions, getOpponentDef, validateAction, whoMustAct } from './engine';
import { UPGRADES, upgradeCost } from './run';
import { App } from './ui/App';
import { fitStats } from './ui/components/cardFit';
import { applyFeelSettings, installFeelListeners, prefersReducedMotion } from './ui/feel';
import { isSoundBoardRequested, SoundBoard } from './ui/feel/SoundBoard';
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
  run: { UPGRADES, upgradeCost },
  /** Card text fit counters (plan LR-13): the smoke run checks a Herbarium re-open measures nothing. */
  ui: { fitStats },
};

declare global {
  interface Window {
    __lotus?: typeof debugHook;
  }
}

initGameDb();

window.__lotus = debugHook;

// Smoke builds only (`vite build --mode smoke`): the duel fixture hooks of plan 5.12
// (duel/devHooks.ts). In any other mode this branch is dropped at build time, so the
// production bundle holds neither the module nor the name.
if (import.meta.env.MODE === 'smoke') {
  void import('./ui/duel/devHooks').then((m) => m.installDevHooks());
}

if (isSoundBoardRequested()) {
  // `?sfx`: the sound board (every cue and haptic pattern), with the saved settings
  // applied and the sound unlock listener (App installs its own for the game).
  installFeelListeners();
  applyFeelSettings(getState().meta.settings, prefersReducedMotion());
  render(<SoundBoard />, document.getElementById('app')!);
} else {
  render(<App />, document.getElementById('app')!);
}

// Offline support: only in production builds (the dev server must not be cached).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[lotus] service worker registration failed', err);
    });
  });
}
