/**
 * FC-10: the enemy's recent plays (cards and Spurs; never abilities, which are echoes, not
 * plays), newest first, at most 4. A card that was nipped or dropped keeps its place with a
 * badge. Built from each action's events; pure.
 */
import type { DuelState, PlayerId } from '../../engine';

export interface RecentPlay {
  /** The Bud item's id (unique per play). */
  id: string;
  defId: string;
  kind: 'card' | 'spur';
  status: 'played' | 'nipped' | 'dropped';
}

export const RECENT_PLAYS = 4;

/** The list after one engine action (`next.events`), for `player`'s plays. */
export function nextRecentPlays(list: readonly RecentPlay[], next: DuelState, player: PlayerId = 'enemy'): readonly RecentPlay[] {
  const events = next.events ?? [];
  if (events.length === 0) return list;
  let out = list;
  for (const e of events) {
    if (e.type === 'budAdded') {
      const it = e.item;
      if (it.controller !== player || it.source.kind === 'trigger') continue;
      const defId = it.source.kind === 'card' ? it.source.card.defId : it.source.defId;
      if (out.some((p) => p.id === it.id)) continue;
      out = [{ id: it.id, defId, kind: it.source.kind, status: 'played' as const }, ...out].slice(0, RECENT_PLAYS);
    } else if (e.type === 'nipped' || e.type === 'dropped') {
      const status = e.type === 'nipped' ? 'nipped' : 'dropped';
      if (out.some((p) => p.id === e.id)) out = out.map((p) => (p.id === e.id ? { ...p, status } : p));
    }
  }
  return out;
}
