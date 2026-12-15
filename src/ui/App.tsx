import { Component } from 'preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { RunState } from '../engine';
import { installBackNav, setScreenBack } from './backNav';
import { actions, useStore } from './store';
import type { Screen } from './store';
import { Button } from './components/Button';
import { Gallery, isGalleryRequested } from './art/Gallery';
import { CardDetailHost, closeCardDetail } from './components/CardDetailSheet';
import { applyFeelSettings, installFeelListeners, prefersReducedMotion, watchReducedMotion } from './feel';
import { Toast } from './components/Toast';
import { CodexScreen } from './screens/CodexScreen';
import { DeckScreen } from './screens/DeckScreen';
import { DraftScreen } from './screens/DraftScreen';
import { DuelScreen } from './screens/DuelScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LadderScreen } from './screens/LadderScreen';
import { LotusTreeScreen } from './screens/LotusTreeScreen';
import { RewardScreen } from './screens/RewardScreen';
import { RunEndScreen } from './screens/RunEndScreen';
import { SettingsScreen } from './screens/SettingsScreen';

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
const SHOW_GALLERY = isGalleryRequested();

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

  return (
    <div class="app-root">
      <div class="screen-host" key={`${stageKey}#${syncRev}`} inert={showDeck} aria-hidden={showDeck || undefined}>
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
      <CardDetailHost />
    </div>
  );
}
