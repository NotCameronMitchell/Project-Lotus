/**
 * Feel: sound, haptics and motion (plan 6.8–6.11).
 *
 * Callers (WP-06, WP-08, WP-10, WP-12, WP-16) use:
 *
 *   import { cue, buzz, buzzFor } from '../feel';
 *   cue('card.land.ember');                       // a sound cue (6.10)
 *   cue('bud.ability', { el: 'tide', batch: 7 }); // once per batch of copies
 *   buzz('medium');                               // a haptic pattern (6.11), inside your tap handler
 *   buzzFor('choice.stake');                      // the pattern 6.11 maps to a moment
 *
 * `App.tsx` calls `applyFeelSettings` whenever the settings or the OS motion
 * preference change, and `installFeelListeners` once.
 */
import type { MetaState } from '../../engine/types';
import { audio, browserAudioPlatform, playCue } from './audio';
import type { CueHandle, PlayOptions } from './audio';
import { haptics, markUserActivation } from './haptics';
import { cssAnimFactor, isCalm, motionVars } from './motion';
import { MusicPlayer } from './music';
import { noteCue, setFeelState } from './state';
import type { FeelState } from './state';
import type { CueId } from './sfx';

export * from './audio';
export * from './haptics';
export * from './motion';
export * from './sfx';
export { cuesSince, feelActivity, feelState, onFeelChange } from './state';
export type { FeelActivity, FeelState } from './state';
export { MOODS, moodFor, MusicPlayer } from './music';
export type { MusicMood, MusicStats } from './music';
export { pressFeedback, withPress } from './press';
export type { PressFeel } from './press';
export { useFeel } from './useFeel';

type Settings = MetaState['settings'];

/**
 * Whether SH-07's music module exists (it does: `music.ts`). The Settings music
 * row shows only while this is true (5.10); set it to false to cut SH-07, which
 * hides the row and keeps the bed silent whatever `music` says.
 */
export const MUSIC_AVAILABLE = true;

/** The app's ambient bed (SH-07), on the audio engine's ducked music bus. Off by default. */
export const music = new MusicPlayer({
  context: () => audio.context(),
  bus: () => audio.music(),
  hidden: browserAudioPlatform.hidden,
  later: browserAudioPlatform.later,
  cancel: browserAudioPlatform.cancel,
});

/** Whether there are tips to turn off. The Tips toggle stays hidden until Drop 2 (5.10). */
export const TIPS_AVAILABLE = false;

/** Play a sound cue. Dropped before the first tap, while hidden and when sound is off. */
export function cue(id: CueId, opts?: PlayOptions): CueHandle | null {
  noteCue(id);
  return playCue(id, opts);
}

/**
 * Push the settings into the audio engine and the haptics helper, and the
 * motion state onto the document root: the `calm-motion` and `fast-anim`
 * classes, the `--t-*` timing tokens and the legacy `--anim` factor.
 */
export function applyFeelSettings(settings: Settings, prefersReduced: boolean, root?: HTMLElement | null): FeelState {
  const calm = isCalm(settings.calmMotion, prefersReduced);
  const fast = settings.fastAnimations;
  audio.setVolume(settings.sfxVolume);
  audio.setCalm(calm);
  music.setCalm(calm);
  music.setEnabled(MUSIC_AVAILABLE && settings.music);
  haptics.setEnabled(settings.haptics);
  const el = root === undefined ? (typeof document !== 'undefined' ? document.documentElement : null) : root;
  if (el) {
    el.classList.toggle('calm-motion', calm);
    el.classList.toggle('fast-anim', fast);
    for (const [k, v] of Object.entries(motionVars({ fast }))) el.style.setProperty(k, v);
    el.style.setProperty('--anim', String(cssAnimFactor({ fast, calm })));
  }
  setFeelState({ calm, fast });
  return { calm, fast };
}

let installed = false;

/**
 * `page-hidden` on the document root while the page is hidden: CSS pauses the ambient loops
 * with it (AF-17; `animation-play-state: paused`).
 */
export function syncPageHidden(doc: Pick<Document, 'visibilityState' | 'documentElement'> | undefined): boolean {
  const hidden = doc?.visibilityState === 'hidden';
  doc?.documentElement?.classList.toggle('page-hidden', hidden);
  return hidden;
}

/**
 * App-wide listeners: the audio unlock (and resume after an interruption) on
 * every `pointerup`/`click`, and the user-activation mark that lets Android
 * vibrate. Capture phase and passive, so no app handler can block them. Also the
 * `page-hidden` root class (syncPageHidden).
 */
export function installFeelListeners(
  target: Window | undefined = typeof window === 'undefined' ? undefined : window,
): () => void {
  if (!target || installed) return () => {};
  installed = true;
  const onGesture = () => {
    markUserActivation();
    audio.unlock();
  };
  const onDown = () => markUserActivation();
  const opts: AddEventListenerOptions = { capture: true, passive: true };
  target.addEventListener('pointerup', onGesture, opts);
  target.addEventListener('click', onGesture, opts);
  target.addEventListener('keydown', onDown, opts);
  // Ambient loops (Home's pond, the emblem) pause while the page is hidden (AF-17).
  const doc = target.document as Document | undefined;
  const onVisibility = () => syncPageHidden(doc);
  doc?.addEventListener('visibilitychange', onVisibility);
  onVisibility();
  return () => {
    installed = false;
    target.removeEventListener('pointerup', onGesture, opts);
    target.removeEventListener('click', onGesture, opts);
    target.removeEventListener('keydown', onDown, opts);
    doc?.removeEventListener('visibilitychange', onVisibility);
  };
}
