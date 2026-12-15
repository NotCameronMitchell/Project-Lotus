/**
 * AF-09: the duel's result card numbers, tallied from each action's events as the duel
 * plays (store.ts feeds every applied action through `tallyAction`): turns, the damage you
 * dealt to the enemy (yours only: never life he loses to his own cards or costs), the cards
 * you played, and your best play (the card or spirit of yours
 * that did the most: damage to the enemy and its spirits, plus 2 for each enemy spirit it
 * felled). Pure, so the tests pin it.
 */
import type { DuelState, GameEvent, PlayerId } from '../../engine';

export interface DuelTally {
  /** Damage you dealt to the enemy's life. */
  dealt: number;
  /** Cards you played (spirits, rites, talismans and shrines). */
  played: number;
  /** Impact per card of yours (defId → points). */
  impact: Record<string, number>;
  /**
   * The tally began after the duel's start, with nothing to carry on from (a reload with no
   * saved tally): its counts would be short, so the result card leaves them out.
   */
  partial?: boolean;
}

export function emptyTally(): DuelTally {
  return { dealt: 0, played: 0, impact: {} };
}

/** A duel at its very start (the opening hands): a tally begun here is whole. */
export function isDuelStart(duel: DuelState): boolean {
  return duel.phase === 'mulligan';
}

/** A new tally for a duel first seen at `duel`: whole at the duel's start, else partial. */
export function freshTally(duel: DuelState): DuelTally {
  return isDuelStart(duel) ? emptyTally() : { ...emptyTally(), partial: true };
}

/**
 * The UI record that keeps the tally across a reload (P5-PROD-04): `localStorage` under this
 * key, with the fingerprint of the duel state it was tallied up to. Not save data: losing it
 * only leaves the counts off the result card.
 */
export const TALLY_KEY = 'lotus.duelTally';

/** Which duel state a saved tally belongs to (a reload restores the same state from the run save). */
export function tallyFingerprint(d: DuelState): string {
  const last = d.log[d.log.length - 1]?.text ?? '';
  return [d.turn, d.phase, d.rng, d.nextUid, d.log.length, d.players.player.life, d.players.enemy.life, d.winner ?? '', last].join('|');
}

/** The saved record for `duel`, if it is the state the tally was saved at. */
export function readSavedTally(raw: string | null, duel: DuelState): DuelTally | null {
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw) as { fp?: unknown; tally?: DuelTally };
    const t = rec.tally;
    if (rec.fp !== tallyFingerprint(duel) || !t || typeof t.dealt !== 'number' || typeof t.played !== 'number' || typeof t.impact !== 'object' || !t.impact) return null;
    return { dealt: t.dealt, played: t.played, impact: { ...t.impact }, ...(t.partial ? { partial: true } : {}) };
  } catch {
    return null;
  }
}

/** The record to save after tallying up to `duel`. */
export function savedTallyText(duel: DuelState, tally: DuelTally): string {
  return JSON.stringify({ fp: tallyFingerprint(duel), tally });
}

/**
 * Which of a player's cards a damage source is: a card cast in this action, a spirit or
 * talisman of theirs, a card of theirs budding (or an ability or Spur of theirs budding from
 * it), or one in their Fallen pile (a rite that has just unfurled).
 */
function sourceOf(p: PlayerId, prev: DuelState, next: DuelState, uid: string | undefined, cast: Map<string, { player: PlayerId; defId: string }>): string | null {
  if (!uid) return null;
  const c = cast.get(uid);
  if (c) return c.player === p ? c.defId : null;
  for (const s of [prev, next]) {
    const me = s.players[p];
    const found =
      me.spirits.find((x) => x.uid === uid) ?? me.talismans.find((x) => x.uid === uid) ?? me.graveyard.find((x) => x.uid === uid);
    if (found) return found.defId;
    for (const b of s.bud) {
      if (b.controller !== p) continue;
      if (b.source.kind === 'card' && b.source.card.uid === uid) return b.source.card.defId;
      if (b.source.kind !== 'card' && b.source.uid === uid) return b.source.defId;
    }
  }
  return null;
}

/**
 * Add one action's events (prev → next) to the tally. Only what you caused counts as dealt: a
 * blow from a card of yours, and life the enemy loses to an effect of yours unfurling (a drain,
 * "Your opponent loses N life"). Life he pays himself (his own rites, his Spurs' life costs)
 * and damage from his own cards are not yours.
 */
export function tallyAction(tally: DuelTally, prev: DuelState, next: DuelState): DuelTally {
  const events: readonly GameEvent[] = next.events ?? [];
  if (events.length === 0) return tally;
  const out: DuelTally = { ...tally, impact: { ...tally.impact } };
  const cast = new Map<string, { player: PlayerId; defId: string }>();
  const yourSource = (uid: string | undefined) => sourceOf('player', prev, next, uid, cast);
  const theirSource = (uid: string | undefined) => sourceOf('enemy', prev, next, uid, cast);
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
        cast.set(e.uid, { player: e.player, defId: e.defId });
        if (e.player === 'player') out.played++;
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
        if (!enemyHit) break;
        // Yours: a card of yours dealt it, or your item is unfurling and no card of his did.
        const who = yourSource(e.source) ?? (unfurling && !theirSource(e.source) ? unfurling : null);
        if (!who) break;
        if (t.kind === 'player') out.dealt += e.amount;
        credit(who, e.amount);
        if (t.kind === 'spirit') lastHit.set(t.uid, who);
        break;
      }
      case 'lifeLoss':
        // Only while your item unfurls (a Spur's life cost is paid as it buds, never in an unfurl).
        if (e.player === 'enemy' && unfurling) {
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
