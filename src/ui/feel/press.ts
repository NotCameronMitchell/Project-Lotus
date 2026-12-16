/**
 * The press language's sound and touch (plan AF-13, 6.10, 6.11): a tap plays
 * `ui.tap` (or the cue its control names, such as `ui.back`), and a primary
 * button adds a light haptic, inside the tap's own handler so iOS ticks. A tap
 * whose action already asked for a sound (or a haptic) gets no generic one on
 * top: drawing a card says `draft.take`, not `draft.take` and `ui.tap`. A press a
 * script made (`el.click()`) still sounds but adds no haptic: it is outside any gesture.
 *
 * The visual half (the 80 ms squash, the selection lift-and-glow) is CSS:
 * styles.css, "press language".
 */
import { buzz } from './haptics';
import type { HapticPattern } from './haptics';
import { playCue } from './audio';
import type { CueId } from './sfx';
import { feelActivity, noteCue } from './state';
import type { FeelActivity } from './state';

export interface PressFeel {
  /** The tap's sound; null for none. Default `ui.tap`. */
  sound?: CueId | null;
  /** The tap's haptic; null (the default) for none. Primary buttons pass `light`. */
  haptic?: HapticPattern | null;
}

/** What a tap adds after its handler ran: only what the handler didn't already ask for. */
export function pressFeedback(before: FeelActivity, after: FeelActivity, feel: PressFeel): { sound: CueId | null; haptic: HapticPattern | null } {
  const sound = feel.sound === undefined ? 'ui.tap' : feel.sound;
  return {
    sound: sound && after.cues === before.cues ? sound : null,
    haptic: feel.haptic && after.buzzes === before.buzzes ? feel.haptic : null,
  };
}

/**
 * Whether a press came from a person: false only for an event a script made or
 * dispatched (`el.click()`, `isTrusted` false). Such a press is outside any
 * gesture, where iOS drops the tick, so it gets no haptic.
 */
export function pressedByPerson(e: unknown): boolean {
  return !(typeof e === 'object' && e !== null && (e as { isTrusted?: unknown }).isTrusted === false);
}

/** Wrap a tap handler with the press language's sound and haptic. */
export function withPress<E>(handler: ((e: E) => void) | undefined, feel: PressFeel = {}): (e: E) => void {
  return (e: E) => {
    const before = feelActivity();
    try {
      handler?.(e);
    } finally {
      const add = pressFeedback(before, feelActivity(), feel);
      if (add.sound) {
        noteCue(add.sound);
        playCue(add.sound);
      }
      if (add.haptic && pressedByPerson(e)) buzz(add.haptic);
    }
  };
}
