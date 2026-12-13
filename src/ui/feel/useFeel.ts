import { useEffect, useState } from 'preact/hooks';
import { feelState, onFeelChange } from './state';
import type { FeelState } from './state';
import { animSpeed } from './motion';

/**
 * The current motion state for components: calm motion (the setting, or
 * "System" with the OS asking for reduced motion), fast animations, and the JS
 * duration factor (`speed`: 1, 0.5 fast, 0.2 calm). Duel code can use this in
 * place of `useAnimSpeed`, so the Calm motion setting reaches its timers.
 */
export function useFeel(): FeelState & { speed: number } {
  const [s, setS] = useState<FeelState>(feelState);
  useEffect(() => {
    setS(feelState());
    return onFeelChange(setS);
  }, []);
  return { ...s, speed: animSpeed(s) };
}
