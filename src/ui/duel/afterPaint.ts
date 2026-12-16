/**
 * PF-01: work kept off the critical frame. A new duel state's first frame shows the board;
 * what only refines it (the Glimpse's outcome marks, whether you hold an option on their
 * turn) is worked out once that frame has painted (Preact runs effects after paint), then
 * shown. Until then the last value stays, so a refinement never flickers off and on.
 */
import { useEffect, useState } from 'preact/hooks';

/**
 * `compute()` for these `deps`, worked out after the frame that changed them has painted.
 * While `enabled` is false: `off`, at once. Before the first value is ready: `off`.
 */
export function useAfterPaint<T>(compute: () => T, deps: readonly unknown[], enabled: boolean, off: T): T {
  const [value, setValue] = useState<{ v: T } | null>(null);
  useEffect(() => {
    if (!enabled) {
      setValue(null);
      return;
    }
    setValue({ v: compute() });
  }, [enabled, ...deps]);
  return enabled && value ? value.v : off;
}
