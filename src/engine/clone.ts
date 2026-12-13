import type { DuelState, PlayerState } from './types';

/**
 * Deep copy of everything applyAction may mutate. CardInstance and LogEntry
 * objects are never mutated by the engine (cards are moved between arrays, log
 * entries are append-only), so they are shared between states; every array and
 * every shrine/talisman/spirit object is copied. Much faster than structuredClone, which
 * matters because the AI calls applyAction thousands of times per turn.
 * `events` is reset (it only holds the events of the latest action).
 */
export function cloneState(s: DuelState): DuelState {
  return {
    ...s,
    players: { player: clonePlayer(s.players.player), enemy: clonePlayer(s.players.enemy) },
    combat: s.combat ? { attackers: s.combat.attackers.slice(), blocks: { ...s.combat.blocks } } : null,
    events: [],
    log: s.log.slice(),
  };
}

function clonePlayer(p: PlayerState): PlayerState {
  return {
    ...p,
    deck: p.deck.slice(),
    hand: p.hand.slice(),
    graveyard: p.graveyard.slice(),
    shrines: p.shrines.map((x) => ({ ...x })),
    talismans: p.talismans.map((x) => ({ ...x })),
    pool: p.pool.slice(),
    spirits: p.spirits.map((x) => ({ ...x, permKeywords: x.permKeywords.slice(), tempKeywords: x.tempKeywords.slice() })),
    relics: p.relics.slice(),
  };
}
