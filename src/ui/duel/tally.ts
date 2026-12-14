/**
 * AF-09: the duel's result card numbers, tallied from each action's events as the duel
 * plays (store.ts feeds every applied action through `tallyAction`): turns, the damage you
 * dealt to the enemy, the cards you played, and your best play (the card or spirit of yours
 * that did the most: damage to the enemy and its spirits, plus 2 for each enemy spirit it
 * felled). Pure, so the tests pin it.
 */
import type { DuelState, GameEvent } from '../../engine';

export interface DuelTally {
  /** Damage you dealt to the enemy's life. */
  dealt: number;
  /** Cards you played (spirits, rites, talismans and shrines). */
  played: number;
  /** Impact per card of yours (defId → points). */
  impact: Record<string, number>;
}

export function emptyTally(): DuelTally {
  return { dealt: 0, played: 0, impact: {} };
}

/**
 * Which of your cards a damage source is: a card you cast in this action, a spirit or talisman
 * of yours, a card of yours budding, or one in your Fallen pile (a rite that has just unfurled).
 */
function yourSource(prev: DuelState, next: DuelState, uid: string | undefined, cast: Map<string, string>): string | null {
  if (!uid) return null;
  const c = cast.get(uid);
  if (c) return c;
  for (const s of [prev, next]) {
    const me = s.players.player;
    const found =
      me.spirits.find((x) => x.uid === uid) ?? me.talismans.find((x) => x.uid === uid) ?? me.graveyard.find((x) => x.uid === uid);
    if (found) return found.defId;
    for (const b of s.bud) if (b.controller === 'player' && b.source.kind === 'card' && b.source.card.uid === uid) return b.source.card.defId;
  }
  return null;
}

/** Add one action's events (prev → next) to the tally. */
export function tallyAction(tally: DuelTally, prev: DuelState, next: DuelState): DuelTally {
  const events: readonly GameEvent[] = next.events ?? [];
  if (events.length === 0) return tally;
  const out: DuelTally = { ...tally, impact: { ...tally.impact } };
  const cast = new Map<string, string>();
  const credit = (defId: string | null, n: number) => {
    if (defId && n > 0) out.impact[defId] = (out.impact[defId] ?? 0) + n;
  };
  /** Your item unfurling now (its effects follow it until the next unfurl). */
  let unfurling: string | null = null;
  /** The last of your cards that hit an enemy spirit (who felled it). */
  const lastHit = new Map<string, string>();
  for (const e of events) {
    switch (e.type) {
      case 'cast':
        if (e.player === 'player') {
          out.played++;
          cast.set(e.uid, e.defId);
        }
        break;
      case 'shrinePlayed':
        if (e.player === 'player') out.played++;
        break;
      case 'unfurled':
        unfurling = e.player === 'player' ? e.defId : null;
        break;
      case 'damage': {
        const t = e.target;
        const enemyHit = (t.kind === 'player' && t.player === 'enemy') || (t.kind === 'spirit' && !!next.players.enemy.spirits.concat(prev.players.enemy.spirits).some((s) => s.uid === t.uid));
        if (t.kind === 'player' && t.player === 'enemy') out.dealt += e.amount;
        if (!enemyHit) break;
        const who = yourSource(prev, next, e.source, cast) ?? (e.source ? null : unfurling);
        credit(who, e.amount);
        if (who && t.kind === 'spirit') lastHit.set(t.uid, who);
        break;
      }
      case 'lifeLoss':
        if (e.player === 'enemy') {
          out.dealt += e.amount;
          credit(unfurling, e.amount);
        }
        break;
      case 'spiritFell':
        if (e.owner === 'enemy') credit(lastHit.get(e.uid) ?? unfurling, 2);
        break;
      default:
        break;
    }
  }
  return out;
}

/** The best play: the card of yours with the most impact (null when nothing landed). */
export function bestPlay(tally: DuelTally): { defId: string; points: number } | null {
  let best: { defId: string; points: number } | null = null;
  for (const [defId, points] of Object.entries(tally.impact)) if (!best || points > best.points) best = { defId, points };
  return best;
}
