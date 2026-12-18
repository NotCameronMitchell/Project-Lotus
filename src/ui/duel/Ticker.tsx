/**
 * LR-07: effect notices as one ticker line in a fixed slot under the enemy bar. The newest
 * notice replaces the one showing (a replaced one never comes back), "+2 more" opens the log,
 * and a badge pops on the source tile (fx.ts adds it as a `badge` mark).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { Glyph, IconText } from '../components/icons';
import type { NoticeFx } from './fx';

export interface TickerPick {
  current: NoticeFx | null;
  /** Other notices that started no later than the current one (it replaced them). */
  more: number;
  /** Ids the current one replaced (never shown again). */
  replaced: number[];
}

/**
 * The line to show at `now`: the notice that started last (`starts`: id → start time), among
 * those not replaced before. Pure.
 */
export function pickTicker(notices: readonly NoticeFx[], starts: ReadonlyMap<number, number>, retired: ReadonlySet<number>, now: number): TickerPick {
  const started = notices
    .filter((n) => (starts.get(n.id) ?? Infinity) <= now)
    .sort((a, b) => (starts.get(a.id) ?? 0) - (starts.get(b.id) ?? 0) || a.id - b.id);
  const live = started.filter((n) => !retired.has(n.id));
  const current = live.length ? live[live.length - 1] : null;
  if (!current) return { current: null, more: 0, replaced: [] };
  const replaced = started.filter((n) => n !== current).map((n) => n.id);
  return { current, more: replaced.length, replaced };
}

export function Ticker({ notices, onMore }: { notices: readonly NoticeFx[]; onMore: () => void }) {
  const starts = useRef(new Map<number, number>());
  const retired = useRef(new Set<number>());
  const frozen = useRef(new Map<number, number>());
  const [, setTick] = useState(0);
  const now = Date.now();
  for (const n of notices) if (!starts.current.has(n.id)) starts.current.set(n.id, now + n.delay);
  // Forget notices that have played.
  if (starts.current.size > notices.length) {
    const ids = new Set(notices.map((n) => n.id));
    for (const id of [...starts.current.keys()]) {
      if (ids.has(id)) continue;
      starts.current.delete(id);
      retired.current.delete(id);
      frozen.current.delete(id);
    }
  }
  const pick = pickTicker(notices, starts.current, retired.current, now);
  for (const id of pick.replaced) retired.current.add(id);
  const cur = pick.current;
  // "+N more" is counted once, when the line appears (it doesn't count down as others end).
  if (cur && !frozen.current.has(cur.id)) frozen.current.set(cur.id, pick.more);
  const more = cur ? (frozen.current.get(cur.id) ?? 0) : 0;

  // Re-render when the next notice starts.
  const next = Math.min(...notices.map((n) => starts.current.get(n.id) ?? Infinity).filter((t) => t > now), Infinity);
  useEffect(() => {
    if (!Number.isFinite(next)) return undefined;
    const tm = setTimeout(() => setTick((x) => x + 1), Math.max(0, next - Date.now()) + 5);
    return () => clearTimeout(tm);
  }, [next]);

  return (
    <div class="ticker" data-testid="ticker" role="status" aria-live="polite">
      {cur && (
        <div
          key={cur.id}
          class={`ticker-line ${cur.tone ? `is-${cur.tone}` : ''}`}
          data-testid="ticker-line"
          style={{ '--life': `${cur.life ?? 1800}ms` } as JSX.CSSProperties}
        >
          {cur.icon && (
            <span class="ticker-icon" aria-hidden="true">
              <Glyph g={cur.icon} class="tint" />
            </span>
          )}
          <span class="ticker-text">
            <IconText text={cur.text} />
          </span>
          {more > 0 && (
            <button type="button" class="ticker-more" data-testid="ticker-more" onClick={onMore} aria-label={`${more} more: open the duel log`}>
              +{more} more
            </button>
          )}
        </div>
      )}
    </div>
  );
}
