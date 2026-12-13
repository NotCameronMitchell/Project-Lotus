import type { CombatState, DuelState, PlayerState, RakeSplit } from './types';

/**
 * Deep copy of everything applyAction may mutate. CardInstance and LogEntry
 * objects are never mutated by the engine (cards are moved between arrays, log
 * entries are append-only), so they are shared between states; every array and
 * every shrine/talisman/spirit object is copied. Much faster than structuredClone, which
 * matters because the AI calls applyAction thousands of times per turn.
 * `events` is reset (it only holds the events of the latest action).
 *
 * The Bud and the choices are copied shallowly: Bud items and choices are
 * immutable once created (an `aim` answer replaces the item object instead of
 * setting its target; a choice is replaced, never mutated). `priority`,
 * `passedBy`, `lastAdd`, `freshEnemyBud`, `lastUnfurled`, `resume` and
 * `turnTriggers` are primitives and copy with the spread.
 */
export function cloneState(s: DuelState): DuelState {
  return {
    ...s,
    players: { player: clonePlayer(s.players.player), enemy: clonePlayer(s.players.enemy) },
    combat: s.combat ? cloneCombat(s.combat) : null,
    events: [],
    log: s.log.slice(),
    bud: s.bud.slice(),
    choices: s.choices.slice(),
  };
}

/** Combat, including `blocked`, every Rake split (its `blockers` object too) and `second`. */
export function cloneCombat(c: CombatState): CombatState {
  const rake: Record<string, RakeSplit> = {};
  for (const a of Object.keys(c.rake)) {
    const r = c.rake[a];
    rake[a] = { blockers: { ...r.blockers }, toPlayer: r.toPlayer };
  }
  return {
    attackers: c.attackers.slice(),
    blocks: { ...c.blocks },
    blocked: c.blocked.slice(),
    rake,
    second: c.second ? c.second.slice() : null,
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
