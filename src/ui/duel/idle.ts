/**
 * AF-18: the duel's ambient loops (the idle hand glows, the selectable glows, the Spur gems)
 * pause after 10 s without input, so an idle screen stops repainting. Any press, key or
 * wheel brings them back. Returns whether the screen is idle now (the screen sets
 * `data-idle`, which duel.css reads).
 */
import { useEffect, useState } from 'preact/hooks';

export const IDLE_MS = 10_000;

const INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export function useIdleGlows(ms = IDLE_MS): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), ms);
    };
    const wake = () => {
      setIdle(false);
      arm();
    };
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    for (const ev of INPUT_EVENTS) window.addEventListener(ev, wake, opts);
    arm();
    return () => {
      if (timer) clearTimeout(timer);
      for (const ev of INPUT_EVENTS) window.removeEventListener(ev, wake, opts);
    };
  }, [ms]);
  return idle;
}
