import { Component } from 'preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { RunState } from '../engine';
import { installBackNav, setScreenBack } from './backNav';
import { actions, getState, subscribe, useStore } from './store';
import type { AppState, Screen } from './store';
import { Button } from './components/Button';
import { CardDetailHost, closeCardDetail } from './components/CardDetailSheet';
import { applyFeelSettings, feelState, installFeelListeners, moodFor, music, prefersReducedMotion, watchReducedMotion } from './feel';
import { holdRenderUntil, navKind, samePlace, startNavTransition } from './feel/transitions';
import type { NavKind, NavPlace } from './feel/transitions';
import { Toast } from './components/Toast';
import { AlmanacHost, preloadAlmanac } from './almanac/AlmanacHost';
import { HomeScreen } from './screens/HomeScreen';
import { lazyScreen, preloadAtIdle } from './screens/parts/lazyScreen';
import { warmCardFaces } from './screens/parts/warmFaces';
import type { LazyScreen } from './screens/parts/lazyScreen';
// The screens' styles stay in the main stylesheet, in their old place in the cascade
// (before card.css and styles.css, which main.tsx imports after this module), whichever
// screen's chunk loads first: a lazy chunk's CSS would land after styles.css and win ties
// it loses today (checked with a computed-style diff of every screen). The duel's styles
// travel with the duel's own chunk (WP-15's code split; plan 2.5's CSS budget).
import './screens/screens.css';

/** Catches render errors in a screen so one broken screen can't blank the app. */
class ScreenBoundary extends Component<{ children: ComponentChildren }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown) {
    console.error('[lotus] screen crashed', error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div class="screen">
        <div class="panel error-panel stack">
          <div class="h2">A petal fell out of place</div>
          <p class="small muted">This screen hit an error: {error.message}</p>
          <p class="small muted">Your progress is saved.</p>
          <Button
            variant="primary"
            onClick={() => {
              this.setState({ error: null });
              actions.navigate('home');
            }}
          >
            Back to home
          </Button>
        </div>
      </div>
    );
  }
}

// ---------------------------------------------------------------------------
// Screens: Home is in the main chunk; every other screen is its own chunk (2.5).
// ---------------------------------------------------------------------------

const DraftScreen = lazyScreen(() => import('./screens/DraftScreen').then((m) => m.DraftScreen));
const LadderScreen = lazyScreen(() => import('./screens/LadderScreen').then((m) => m.LadderScreen));
const DuelScreen = lazyScreen(() => import('./screens/DuelScreen').then((m) => m.DuelScreen));
const RewardScreen = lazyScreen(() => import('./screens/RewardScreen').then((m) => m.RewardScreen));
const RunEndScreen = lazyScreen(() => import('./screens/RunEndScreen').then((m) => m.RunEndScreen));
const DeckScreen = lazyScreen(() => import('./screens/DeckScreen').then((m) => m.DeckScreen));
const LotusTreeScreen = lazyScreen(() => import('./screens/LotusTreeScreen').then((m) => m.LotusTreeScreen));
const CodexScreen = lazyScreen(() => import('./screens/CodexScreen').then((m) => m.CodexScreen));
const SettingsScreen = lazyScreen(() => import('./screens/SettingsScreen').then((m) => m.SettingsScreen));
/** `?gallery`: the hidden dev card gallery. */
const Gallery = lazyScreen(() => import('./art/Gallery').then((m) => m.Gallery));

/**
 * Idle work after start, in order: warm the card face path (PF-02; most screens
 * draw faces), then each screen's code, where a player most likely goes next from Home.
 */
const PRELOAD: ReadonlyArray<{ preload(): Promise<void> }> = [
  { preload: warmCardFaces },
  LadderScreen,
  DuelScreen,
  DraftScreen,
  RewardScreen,
  DeckScreen,
  CodexScreen,
  SettingsScreen,
  LotusTreeScreen,
  RunEndScreen,
  // The Almanac (FC-01): its own chunk, opened from Home, Settings, the Herbarium and notes.
  { preload: preloadAlmanac },
];

/** The lazy screen a place shows (null for Home, which is always loaded). */
function screenFor(place: NavPlace): LazyScreen<object> | null {
  const stageScreen = (): LazyScreen<object> | null => {
    switch (place.stage) {
      case 'draft':
        return DraftScreen;
      case 'ladder':
        return LadderScreen;
      case 'duel':
        return DuelScreen;
      case 'reward':
        return RewardScreen;
      case 'victory':
      case 'defeat':
        return RunEndScreen;
      default:
        return null;
    }
  };
  switch (place.screen) {
    case 'run':
      return stageScreen();
    case 'deck':
      return DeckScreen;
    case 'tree':
      return LotusTreeScreen;
    case 'codex':
      return CodexScreen;
    case 'settings':
      return SettingsScreen;
    default:
      return null;
  }
}

function placeOf(s: AppState): NavPlace {
  return { screen: s.run || (s.screen !== 'run' && s.screen !== 'deck') ? s.screen : 'home', stage: s.run?.stage ?? null, rev: s.syncRev };
}

function RunScreen({ run }: { run: RunState }) {
  switch (run.stage) {
    case 'draft':
      return <DraftScreen />;
    case 'ladder':
      return <LadderScreen />;
    case 'duel':
      return <DuelScreen />;
    case 'reward':
      return <RewardScreen />;
    case 'victory':
    case 'defeat':
      return <RunEndScreen />;
    default:
      return <HomeScreen />;
  }
}

function MainScreen({ screen, run }: { screen: Screen; run: RunState | null }) {
  switch (screen) {
    case 'run':
    case 'deck':
      return run ? <RunScreen run={run} /> : <HomeScreen />;
    case 'tree':
      return <LotusTreeScreen />;
    case 'codex':
      return <CodexScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'home':
    default:
      return <HomeScreen />;
  }
}

/** `?gallery` opens the hidden dev card gallery instead of the game (constant per page load). */
const SHOW_GALLERY = typeof location !== 'undefined' && new URLSearchParams(location.search).has('gallery');

/**
 * The CSS fallback's transition for the screen that mounts next (browsers without
 * view transitions): set by the store listener, read by the render that follows.
 */
let fallbackNav: NavKind | null = null;

/**
 * Screen changes (AF-11): runs the transition for each navigation from the store
 * listener, before Preact re-renders, and makes sure the next screen's code is in.
 */
function watchNavigation(): () => void {
  let last = placeOf(getState());
  return subscribe(() => {
    const next = placeOf(getState());
    if (samePlace(last, next)) return;
    const kind = navKind(last, next, feelState().calm);
    last = next;
    const target = screenFor(next);
    const prepare = () => target?.preload() ?? Promise.resolve();
    if (kind && startNavTransition(kind, prepare)) {
      fallbackNav = null;
      return;
    }
    fallbackNav = kind;
    if (target && !target.loaded()) holdRenderUntil(prepare());
  });
}

/**
 * Router. 'run' renders by run.stage; 'deck' shows DeckScreen as an overlay
 * above the (still mounted) run screen. Toast and card details are global.
 */
export function App() {
  if (SHOW_GALLERY) return <Gallery />;
  const screen = useStore((s) => s.screen);
  const run = useStore((s) => s.run);
  const settings = useStore((s) => s.meta.settings);
  const syncRev = useStore((s) => s.syncRev);
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);

  // Feel (6.8–6.11): the audio unlock listener, the OS reduced-motion watch, and
  // the settings pushed into sound, haptics and the root's motion class and tokens.
  // A layout effect, so the calm-motion class and --anim are in place before the
  // first paint (the CSS reads only the class, never the OS preference).
  useEffect(() => installFeelListeners(), []);
  useEffect(() => watchReducedMotion(setReducedMotion), []);
  useLayoutEffect(() => {
    applyFeelSettings(settings, reducedMotion);
  }, [settings, reducedMotion]);

  // The ambient bed's mood follows the screen (SH-07; silent unless Music is on).
  const stage = run?.stage ?? null;
  useEffect(() => {
    music.setMood(moodFor(screen, stage));
  }, [screen, stage]);

  // Transitions between screens, and every screen's code loaded at idle moments.
  useLayoutEffect(() => watchNavigation(), []);
  useEffect(() => preloadAtIdle(PRELOAD), []);

  // Android back / browser Back: sheets close themselves (see Sheet); otherwise go
  // up a level (deck → run, any other screen → Home). On Home, Back leaves the app.
  useEffect(() => {
    installBackNav();
  }, []);
  useEffect(() => {
    if (screen === 'home') setScreenBack(null);
    else if (screen === 'deck') setScreenBack(() => actions.closeDeck());
    else setScreenBack(() => actions.navigate('home'));
  }, [screen]);

  // Close any open card details and start at the top when the screen changes.
  // (The deck overlay keeps the run screen underneath mounted: same key as 'run'.)
  const stageKey = screen === 'deck' || screen === 'run' ? `run-${run?.stage ?? 'none'}` : screen;
  useEffect(() => {
    closeCardDetail();
  }, [stageKey, screen]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stageKey]);

  const showDeck = screen === 'deck' && !!run;
  const hostClass = fallbackNav ? `screen-host nav-${fallbackNav}` : 'screen-host';

  return (
    <div class="app-root">
      <div class={hostClass} key={`${stageKey}#${syncRev}`} inert={showDeck} aria-hidden={showDeck || undefined}>
        <ScreenBoundary>
          <MainScreen screen={screen} run={run} />
        </ScreenBoundary>
      </div>
      {showDeck && (
        <div class="overlay-screen" role="dialog" aria-modal="true" aria-label="Deck">
          <ScreenBoundary>
            <DeckScreen />
          </ScreenBoundary>
        </div>
      )}
      <Toast />
      <AlmanacHost />
      <CardDetailHost />
    </div>
  );
}
