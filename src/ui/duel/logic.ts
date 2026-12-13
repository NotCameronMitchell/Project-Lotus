/**
 * Pure duel-screen helpers (no DOM, no Preact): labels, shrine grouping,
 * play/attack reasons, block assignment and incoming-damage preview.
 * Everything reads the engine API only, so it can be unit-tested.
 */
import {
  ELEMENTS,
  ELEMENT_INFO,
  canAttack,
  canBlock,
  findSpirit,
  getCardDef,
  getCastableCards,
  getEnergy,
  getPlayableShrines,
  getRelicDef,
  getSpiritView,
  getValidTargets,
  needsTarget,
  validateAction,
  whoMustAct,
} from '../../engine';
import type { Action, CardDef, DuelState, Element, Phase, PlayerId, ShrineInPlay, TargetRef } from '../../engine';

export const MAX_MULLIGANS = 3;
export const OPENING_HAND = 7;

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export function phaseLabel(phase: Phase): string {
  switch (phase) {
    case 'mulligan':
      return 'Opening hand';
    case 'main1':
      return 'Main phase';
    case 'declareAttackers':
      return 'Attack';
    case 'declareBlockers':
      return 'Blocks';
    case 'main2':
      return 'Second main';
    case 'ended':
      return 'Duel over';
  }
}

/** Short, player-facing name of a target ("you", "the enemy", "your Fernback Elk"). */
export function targetName(state: DuelState, ref: TargetRef | undefined, enemyName = 'the enemy'): string {
  if (!ref) return '';
  if (ref.kind === 'player') return ref.player === 'player' ? 'you' : enemyName;
  const s = findSpirit(state, ref.uid);
  if (!s) return 'a spirit';
  const name = getCardDef(s.defId).name;
  return s.owner === 'player' ? `your ${name}` : `${enemyName === 'the enemy' ? "the enemy's" : `${enemyName}'s`} ${name}`;
}

export const refKey = (ref: TargetRef): string => (ref.kind === 'player' ? `p:${ref.player}` : `s:${ref.uid}`);

// ---------------------------------------------------------------------------
// Shrines
// ---------------------------------------------------------------------------

export interface ShrineGroup {
  /** Element list joined by '+' (dual shrines form their own group). */
  key: string;
  elements: Element[];
  ready: number;
  total: number;
  /** A representative card def id (for details). */
  defId: string;
  uids: string[];
}

/** Group shrines in play by the element(s) they produce: basics in wheel order, then duals. */
export function groupShrines(shrines: readonly ShrineInPlay[]): ShrineGroup[] {
  const map = new Map<string, ShrineGroup>();
  for (const s of shrines) {
    const def = getCardDef(s.defId);
    const elements = def.elements.slice();
    const key = elements.join('+') || 'none';
    let g = map.get(key);
    if (!g) {
      g = { key, elements, ready: 0, total: 0, defId: s.defId, uids: [] };
      map.set(key, g);
    }
    g.total++;
    if (!s.exhausted) g.ready++;
    g.uids.push(s.uid);
  }
  const rank = (g: ShrineGroup): number => {
    const first = g.elements.length ? ELEMENTS.indexOf(g.elements[0]) : 9;
    return (g.elements.length > 1 ? 10 : 0) + first + (g.elements.length > 1 ? ELEMENTS.indexOf(g.elements[1]) / 10 : 0);
  };
  return [...map.values()].sort((a, b) => rank(a) - rank(b));
}

// ---------------------------------------------------------------------------
// Mulligan
// ---------------------------------------------------------------------------

function openingHandBonus(state: DuelState, p: PlayerId): number {
  let n = 0;
  for (const id of state.players[p].relics) {
    try {
      for (const e of getRelicDef(id).effects) if (e.kind === 'openingHand') n += e.amount;
    } catch {
      /* unknown relic: ignore */
    }
  }
  return n;
}

/** Cards the next mulligan would draw (the first `freeMulligans` redraw 7, then one fewer each). */
export function mulliganDrawCount(state: DuelState): number {
  const ps = state.players.player;
  const next = ps.mulligans + 1;
  return Math.max(0, OPENING_HAND - Math.max(0, next - ps.freeMulligans)) + openingHandBonus(state, 'player');
}

export function mulligansLeft(state: DuelState): number {
  return Math.max(0, MAX_MULLIGANS - state.players.player.mulligans);
}

// ---------------------------------------------------------------------------
// Playing cards
// ---------------------------------------------------------------------------

export interface PlayCheck {
  /** 'shrine' → playShrine; 'cast' → cast (maybe with a target). */
  kind: 'shrine' | 'cast';
  ok: boolean;
  /** Why it can't be played right now (when !ok). */
  reason?: string;
  /** Legal targets when the card needs one (cast only). */
  targets: TargetRef[];
  /** True when the player must pick a target before casting. */
  needsChoice: boolean;
  /**
   * The target to use without asking: only when exactly one legal target exists
   * and the card can't target the player's own side by accident (its target side
   * is 'enemy' or 'friendly', never 'any'). Otherwise the player always picks.
   */
  autoTarget?: TargetRef;
}

function costTotal(def: CardDef): number {
  return def.cost.generic + def.cost.pips.length;
}

/** Can the player play this hand card now, and if not, why (player-facing text)? */
export function checkPlay(state: DuelState, uid: string, player: PlayerId = 'player'): PlayCheck {
  const card = state.players[player].hand.find((c) => c.uid === uid);
  if (!card) return { kind: 'cast', ok: false, reason: 'That card is no longer in your hand.', targets: [], needsChoice: false };
  const def = getCardDef(card.defId);
  const kind = def.type === 'shrine' ? 'shrine' : 'cast';
  const fail = (reason: string): PlayCheck => ({ kind, ok: false, reason, targets: [], needsChoice: false });

  if (state.phase === 'ended') return fail('The duel is over.');
  if (state.phase === 'mulligan') return fail('Keep your hand first.');
  if (whoMustAct(state) !== player || state.active !== player) return fail("Wait for your turn.");
  if (state.phase !== 'main1' && state.phase !== 'main2') return fail('Only during your main phase.');

  if (kind === 'shrine') {
    if (getPlayableShrines(state, player).includes(uid)) return { kind, ok: true, targets: [], needsChoice: false };
    if (state.players[player].shrinePlayedThisTurn) return fail('You already played a shrine this turn.');
    return fail(validateAction(state, { type: 'playShrine', player, uid }) ?? "Can't play this shrine now.");
  }

  if (!getCastableCards(state, player).includes(uid)) {
    const energy = getEnergy(state, player).total;
    const need = costTotal(def);
    if (energy < need) return fail(`Needs ${need} energy, you have ${energy} ready.`);
    const reason = validateAction(state, { type: 'cast', player, uid });
    if (reason === 'Not enough energy.') {
      const summary = getEnergy(state, player);
      const missing = ELEMENTS.filter((e) => {
        const need = def.cost.pips.filter((x) => x === e).length;
        return need > 0 && need > summary.byElement[e];
      });
      const names = (missing.length ? missing : def.cost.pips).map((e) => ELEMENT_INFO[e].name);
      return fail(`Needs more ${[...new Set(names)].join(' and ')} energy.`);
    }
    if (reason === 'There is no legal target.') return fail('No valid target right now.');
    return fail(reason ?? "Can't cast this now.");
  }
  const targets = needsTarget(def) ? getValidTargets(state, player, uid) : [];
  const autoTarget = targets.length === 1 && def.target && def.target.side !== 'any' ? targets[0] : undefined;
  return { kind, ok: true, targets, needsChoice: targets.length > 0, ...(autoTarget ? { autoTarget } : {}) };
}

/** The action for playing a hand card (target only when the card takes one). */
export function playAction(state: DuelState, uid: string, target?: TargetRef, player: PlayerId = 'player'): Action {
  const card = state.players[player].hand.find((c) => c.uid === uid);
  const def = card ? getCardDef(card.defId) : null;
  if (def?.type === 'shrine') return { type: 'playShrine', player, uid };
  return target ? { type: 'cast', player, uid, target } : { type: 'cast', player, uid };
}

// ---------------------------------------------------------------------------
// Combat
// ---------------------------------------------------------------------------

/** Spirits of `player` that may attack right now (ignores phase). */
export function readyAttackers(state: DuelState, player: PlayerId = 'player'): string[] {
  if (state.active !== player) return [];
  return state.players[player].spirits.filter((s) => canAttack(state, s.uid)).map((s) => s.uid);
}

/** Why a spirit can't attack (player-facing), or null if it can. */
export function attackBlockedReason(state: DuelState, uid: string): string | null {
  if (canAttack(state, uid)) return null;
  const s = findSpirit(state, uid);
  if (!s) return 'That spirit is gone.';
  const v = getSpiritView(state, uid);
  if (s.owner !== state.active) return 'Only the active player attacks.';
  if (v.keywords.includes('rooted')) return `${v.def.name} is Rooted and can't attack.`;
  if (s.exhausted) return `${v.def.name} is exhausted.`;
  if (s.arrivedThisTurn) return `${v.def.name} just arrived (only Swift spirits attack right away).`;
  return `${v.def.name} can't attack.`;
}

/** Spirits of the defending player that could block at least one current attacker. */
export function possibleBlockers(state: DuelState): string[] {
  const c = state.combat;
  if (!c || state.phase !== 'declareBlockers') return [];
  const defender: PlayerId = state.active === 'player' ? 'enemy' : 'player';
  return state.players[defender].spirits
    .filter((s) => c.attackers.some((a) => canBlock(state, s.uid, a)))
    .map((s) => s.uid);
}

export interface BlockPlan {
  /** blocker uid -> attacker uid */
  blocks: Record<string, string>;
  /** A blocker tapped first, waiting for an attacker. */
  pendingBlocker: string | null;
  /** An attacker tapped first, waiting for a blocker. */
  pendingAttacker: string | null;
}

export const EMPTY_BLOCK_PLAN: BlockPlan = { blocks: {}, pendingBlocker: null, pendingAttacker: null };

function assign(plan: BlockPlan, blocker: string, attacker: string): BlockPlan {
  const blocks: Record<string, string> = {};
  // One blocker per attacker, one attacker per blocker.
  for (const [b, a] of Object.entries(plan.blocks)) if (b !== blocker && a !== attacker) blocks[b] = a;
  blocks[blocker] = attacker;
  return { blocks, pendingBlocker: null, pendingAttacker: null };
}

function blockError(state: DuelState, blocker: string, attacker: string): string {
  const b = getSpiritView(state, blocker);
  const a = getSpiritView(state, attacker);
  if (b.exhausted) return `${b.def.name} is exhausted and can't block.`;
  if (a.keywords.includes('drift')) return `${a.def.name} has Drift: only Drift or Canopy spirits can block it.`;
  return `${b.def.name} can't block ${a.def.name}.`;
}

/**
 * The defending player tapped a spirit while assigning blocks.
 * `mine` = one of the defender's spirits, otherwise an attacker (enemy side).
 * Tap a blocker then an attacker (or the other way round) to pair them; tap a
 * paired blocker again to unassign it.
 */
export function tapForBlock(state: DuelState, plan: BlockPlan, uid: string, mine: boolean): { plan: BlockPlan; error?: string } {
  const c = state.combat;
  if (!c) return { plan };
  if (mine) {
    // An attacker was tapped first: pair (moving this blocker if it was already assigned).
    if (plan.pendingAttacker && plan.blocks[uid] !== plan.pendingAttacker) {
      if (canBlock(state, uid, plan.pendingAttacker)) return { plan: assign(plan, uid, plan.pendingAttacker) };
      return { plan, error: blockError(state, uid, plan.pendingAttacker) };
    }
    if (plan.blocks[uid] !== undefined) {
      const blocks = { ...plan.blocks };
      delete blocks[uid];
      return { plan: { blocks, pendingBlocker: null, pendingAttacker: null } };
    }
    if (plan.pendingBlocker === uid) return { plan: { ...plan, pendingBlocker: null } };
    if (!c.attackers.some((a) => canBlock(state, uid, a))) {
      const v = getSpiritView(state, uid);
      return { plan, error: v.exhausted ? `${v.def.name} is exhausted and can't block.` : `${v.def.name} can't block any attacker.` };
    }
    // A single attacker? Pair right away.
    if (c.attackers.length === 1) return { plan: assign(plan, uid, c.attackers[0]) };
    return { plan: { ...plan, pendingBlocker: uid, pendingAttacker: null } };
  }
  // Tapped an enemy spirit.
  if (!c.attackers.includes(uid)) return { plan, error: 'That spirit is not attacking.' };
  if (plan.pendingBlocker) {
    if (canBlock(state, plan.pendingBlocker, uid)) return { plan: assign(plan, plan.pendingBlocker, uid) };
    return { plan, error: blockError(state, plan.pendingBlocker, uid) };
  }
  if (plan.pendingAttacker === uid) return { plan: { ...plan, pendingAttacker: null } };
  return { plan: { ...plan, pendingAttacker: uid, pendingBlocker: null } };
}

/** Drop assignments that are no longer legal (e.g. after a reload or a state change). */
export function sanitizeBlocks(state: DuelState, blocks: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const used = new Set<string>();
  for (const [b, a] of Object.entries(blocks)) {
    if (used.has(a) || !canBlock(state, b, a)) continue;
    used.add(a);
    out[b] = a;
  }
  return out;
}

export interface IncomingDamage {
  /** Damage the defending player would take with these blocks (combat damage only). */
  total: number;
  /** Per attacker uid: damage it would deal to the defending player. */
  byAttacker: Record<string, number>;
  unblocked: number;
}

/** Preview of combat damage to the defending player for a block assignment. */
export function incomingDamage(state: DuelState, blocks: Record<string, string>): IncomingDamage {
  const out: IncomingDamage = { total: 0, byAttacker: {}, unblocked: 0 };
  const c = state.combat;
  if (!c) return out;
  const blockerOf = new Map<string, string>();
  for (const [b, a] of Object.entries(blocks)) blockerOf.set(a, b);
  for (const a of c.attackers) {
    if (!findSpirit(state, a)) continue;
    const av = getSpiritView(state, a);
    const power = Math.max(0, av.power);
    const b = blockerOf.get(a);
    let dmg = 0;
    if (!b || !findSpirit(state, b)) {
      dmg = power;
      out.unblocked++;
    } else if (av.keywords.includes('overgrow')) {
      const bv = getSpiritView(state, b);
      const lethal = av.keywords.includes('venom') && power >= 1 ? 1 : Math.max(0, bv.toughness - bv.damage);
      dmg = Math.max(0, power - lethal);
    }
    out.byAttacker[a] = dmg;
    out.total += dmg;
  }
  return out;
}

/** Distinct colors for attacker/blocker pair badges (index = attacker order). */
export const PAIR_COLORS = ['#ff8fb8', '#7fe3d6', '#ffd479', '#b9a0ff', '#8fd4ff', '#ffb27a', '#a6f08f', '#f59cff'];
export const pairColor = (i: number): string => PAIR_COLORS[((i % PAIR_COLORS.length) + PAIR_COLORS.length) % PAIR_COLORS.length];
