/**
 * Pure duel-screen helpers (no DOM, no Preact): labels, shrine grouping,
 * play/attack reasons, block assignment and incoming-damage preview.
 * Everything reads the engine API only, so it can be unit-tested.
 */
import {
  ELEMENTS,
  ELEMENT_INFO,
  REASONS,
  budView,
  canAttack,
  canBlock,
  canPayCost,
  findSpirit,
  findTalisman,
  hasOptions,
  hasSay,
  isSick,
  isWindsown,
  spurOptions,
  getCardDef,
  getCastableCards,
  getEnergy,
  getEnergySources,
  getPlayableShrines,
  getRelicDef,
  getSpiritView,
  getValidTargets,
  needsTarget,
  sourceElements,
  validateAction,
  whoMustAct,
} from '../../engine';
import type { Action, BudItem, CardDef, Cost, DuelState, Effect, Element, Phase, PlayerId, ShrineInPlay, SpurOption, TargetRef } from '../../engine';
import {
  BUTTON,
  HINT,
  RESUME_HINT,
  SHIM,
  SHORT,
  TITLE,
  aimLine,
  attackN,
  buddingTitle,
  considers,
  considersBlocks,
  enemyBlocks,
  playableHint,
  readyHint,
  slipsIn,
  theirTurn,
} from './copy';
import type { ReasonGlyph, SleptRecap } from './copy';
import { describeAbility } from '../../data';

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
    case 'rustle':
      return 'Rustle';
    case 'declareAttackers':
      return 'Attack';
    case 'declareBlockers':
      return 'Blocks';
    case 'brink':
      return 'Brink';
    case 'main2':
      return 'Second main';
    case 'dusk':
      return 'Dusk';
    case 'ended':
      return 'Duel over';
  }
}

/**
 * Short, player-facing name of a target ("you", "the enemy", "your Fernback Elk";
 * a budding item: "the enemy's Cinder Arrow", "your Standing Order's Spur", "the enemy's The Gleaner's ability").
 */
export function targetName(state: DuelState, ref: TargetRef | undefined, enemyName = 'the enemy'): string {
  if (!ref) return '';
  if (ref.kind === 'player') return ref.player === 'player' ? 'you' : enemyName;
  const whose = (p: PlayerId) => (p === 'player' ? 'your' : enemyName === 'the enemy' ? "the enemy's" : `${enemyName}'s`);
  if (ref.kind === 'bud') {
    const item = state.bud.find((b) => b.id === ref.id);
    return item ? `${whose(item.controller)} ${budItemName(item)}` : 'something budding';
  }
  const s = findSpirit(state, ref.uid);
  if (!s) return 'a spirit';
  return `${whose(s.owner)} ${getCardDef(s.defId).name}`;
}

/** A Bud item's name: the card ("Cinder Arrow"), "Standing Order's Spur" or "The Gleaner's ability". */
export function budItemName(item: BudItem): string {
  const src = item.source;
  const name = getCardDef(src.kind === 'card' ? src.card.defId : src.defId).name;
  return src.kind === 'card' ? name : src.kind === 'spur' ? `${name}'s Spur` : `${name}'s ability`;
}

export const refKey = (ref: TargetRef): string =>
  ref.kind === 'player' ? `p:${ref.player}` : ref.kind === 'spirit' ? `s:${ref.uid}` : `b:${ref.id}`;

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
  /**
   * The same reason in a few words, for a card that snaps back after a drag
   * ("Need 2 more energy", "Need 1 more Ember", "Wait for your turn").
   */
  short?: string;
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

export interface EnergyShortfall {
  /** Energy missing in total (cost total minus all energy available now). */
  total: number;
  /** When the total is enough: element pips no ready source can pay, per element. */
  pips: Partial<Record<Element, number>>;
}

/**
 * What is missing to pay `cost` right now (null when it can be paid). The total
 * comes first; when it is enough, pips are matched to the ready sources (shrines,
 * energy talismans and the floating pool, each paying one pip of an element it
 * makes) and the pips left over are reported per element.
 */
export function energyShortfall(state: DuelState, player: PlayerId, cost: Cost): EnergyShortfall | null {
  if (canPayCost(state, player, cost)) return null;
  const need = cost.generic + cost.pips.length;
  const have = getEnergy(state, player).total;
  if (have < need) return { total: need - have, pips: {} };
  const ps = state.players[player];
  const sources: Array<readonly Element[]> = [];
  for (const s of getEnergySources(ps)) {
    if (s.exhausted) continue;
    const els = sourceElements(getCardDef(s.defId));
    if (els.length) sources.push(els);
  }
  for (const p of ps.pool) sources.push(p === 'any' ? ELEMENTS : [p]);
  // Bipartite matching pip -> source (augmenting paths; a handful of items).
  const owner: number[] = sources.map(() => -1);
  const tryPip = (pip: number, seen: boolean[]): boolean => {
    for (let s = 0; s < sources.length; s++) {
      if (seen[s] || !sources[s].includes(cost.pips[pip])) continue;
      seen[s] = true;
      if (owner[s] < 0 || tryPip(owner[s], seen)) {
        owner[s] = pip;
        return true;
      }
    }
    return false;
  };
  const pips: Partial<Record<Element, number>> = {};
  cost.pips.forEach((e, i) => {
    if (!tryPip(i, sources.map(() => false))) pips[e] = (pips[e] ?? 0) + 1;
  });
  return { total: 0, pips };
}

/** "Need 2 more energy", "Need 1 more Ember and 1 more Tide" (null when payable). */
export function shortfallText(s: EnergyShortfall | null): string | null {
  if (!s) return null;
  if (s.total > 0) return `Need ${s.total} more energy`;
  const parts = ELEMENTS.filter((e) => (s.pips[e] ?? 0) > 0).map((e) => `${s.pips[e]} more ${ELEMENT_INFO[e].name}`);
  if (parts.length === 0) return 'Not enough energy';
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `Need ${list}`;
}

/** Can the player play this hand card now, and if not, why (player-facing text)? */
export function checkPlay(state: DuelState, uid: string, player: PlayerId = 'player'): PlayCheck {
  const card = state.players[player].hand.find((c) => c.uid === uid);
  if (!card) {
    return { kind: 'cast', ok: false, reason: 'That card is no longer in your hand.', short: 'Not in your hand', targets: [], needsChoice: false };
  }
  const def = getCardDef(card.defId);
  const kind = def.type === 'shrine' ? 'shrine' : 'cast';
  const fail = (reason: string, short?: string): PlayCheck => ({
    kind,
    ok: false,
    reason,
    short: short ?? reason.replace(/\.$/, ''),
    targets: [],
    needsChoice: false,
  });

  if (state.phase === 'ended') return fail(SHORT.duelOver);
  if (state.phase === 'mulligan') return fail(SHORT.keepFirst);
  if (state.choices.length > 0) return fail(REASONS.chooseFirst, SHORT.chooseFirst);
  // Timing (R-S1): Windsown cards at any say; everything else in your own quiet main phase.
  const quietMain = isMainPhase(state.phase) && state.active === player && state.priority === null && state.bud.length === 0;
  if (!isWindsown(def) && !quietMain) {
    if (!hasSay(state, player)) return fail(state.active === player ? SHORT.waitTurn : REASONS.mainOnly, state.active === player ? SHORT.notNow : SHORT.mainOnly);
    if (kind === 'shrine' || state.bud.length > 0 || state.priority !== null || state.active !== player) {
      return fail(def.type === 'rite' ? REASONS.handsown : REASONS.mainOnly, SHORT.mainOnly);
    }
    return fail(REASONS.mainOnly, SHORT.mainOnly);
  }
  if (!hasSay(state, player)) {
    // 5.5: outside your say a dragged card snaps back with the Slip in hint.
    return state.active === player ? fail(SHORT.waitTurn, SHORT.notNow) : fail(REASONS.notYourSay, SHORT.notNowSlipIn);
  }

  if (kind === 'shrine') {
    if (getPlayableShrines(state, player).includes(uid)) return { kind, ok: true, targets: [], needsChoice: false };
    if (state.players[player].shrinePlayedThisTurn) return fail('You already played a shrine this turn.', 'One shrine per turn');
    return fail(validateAction(state, { type: 'playShrine', player, uid }) ?? "Can't play this shrine now.");
  }

  if (!getCastableCards(state, player).includes(uid)) {
    if (budFull(state)) return fail(REASONS.budFull, SHORT.budFull);
    const short = shortfallText(energyShortfall(state, player, def.cost)) ?? undefined;
    const energy = getEnergy(state, player).total;
    const need = costTotal(def);
    if (energy < need) return fail(`Needs ${need} energy, you have ${energy} ready.`, short);
    const reason = validateAction(state, { type: 'cast', player, uid });
    if (reason === 'Not enough energy.') {
      const summary = getEnergy(state, player);
      const missing = ELEMENTS.filter((e) => {
        const need = def.cost.pips.filter((x) => x === e).length;
        return need > 0 && need > summary.byElement[e];
      });
      const names = (missing.length ? missing : def.cost.pips).map((e) => ELEMENT_INFO[e].name);
      return fail(`Needs more ${[...new Set(names)].join(' and ')} energy.`, short);
    }
    if (reason === 'There is no legal target.') return fail('No valid target right now.', 'No valid target');
    return fail(reason ?? "Can't cast this now.", short);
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

/** The effects of a card that apply to its chosen target (a rite's effects, a spirit's arrival ability). */
function targetedEffects(def: CardDef): Effect[] {
  const out: Effect[] = [];
  const add = (list: readonly Effect[]) => {
    for (const e of list) if ('to' in e && e.to === 'target') out.push(e);
  };
  if (def.effects) add(def.effects);
  for (const ab of def.abilities ?? []) if (ab.kind === 'trigger' && ab.on === 'arrive') add(ab.effects);
  return out;
}

/**
 * Whether a targeted card hurts its target ('harmful': damage, destroy, return,
 * exhaust, -X/-X), helps it ('helpful': heal, +X/+X, keywords), or both / neither.
 */
export function targetPolarity(def: CardDef): 'harmful' | 'helpful' | 'mixed' {
  let harm = false;
  let help = false;
  for (const e of targetedEffects(def)) {
    switch (e.kind) {
      case 'damage':
      case 'destroy':
      case 'bounce':
      case 'exhaust':
        harm = true;
        break;
      case 'buff':
        if (e.power < 0 || e.toughness < 0) harm = true;
        else help = true;
        break;
      case 'heal':
      case 'grantKeyword':
        help = true;
        break;
      default:
        break;
    }
  }
  return harm && !help ? 'harmful' : help && !harm ? 'helpful' : 'mixed';
}

/**
 * Targets a dragged card may be dropped on: the legal targets, except that a card
 * that may target either side never drops on the side it would hurt by accident
 * (a harmful one on you or your spirits, a helpful one on the enemy's). Those
 * stay reachable by tapping after the drop (targeting mode).
 */
export function dragTargets(state: DuelState, uid: string, player: PlayerId = 'player', check?: PlayCheck): TargetRef[] {
  const c = check ?? checkPlay(state, uid, player);
  if (!c.ok || !c.needsChoice) return [];
  const card = state.players[player].hand.find((x) => x.uid === uid);
  const def = card ? getCardDef(card.defId) : null;
  if (!def || def.target?.side !== 'any') return c.targets;
  const polarity = targetPolarity(def);
  if (polarity === 'mixed') return c.targets;
  const mine = (t: TargetRef): boolean =>
    t.kind === 'player'
      ? t.player === player
      : t.kind === 'spirit'
        ? findSpirit(state, t.uid)?.owner === player
        : state.bud.find((b) => b.id === t.id)?.controller === player;
  return c.targets.filter((t) => (polarity === 'harmful' ? !mine(t) : mine(t)));
}

/** Where a dragged hand card was released. */
export type DropSpot =
  /** Back over the hand (or below it). */
  | { kind: 'hand' }
  /** Anywhere above the hand that is not a valid target. */
  | { kind: 'board' }
  /** On a target (spirit tile or portrait). */
  | { kind: 'target'; ref: TargetRef };

export type DropDecision =
  /** Released over the hand: the card just goes back. */
  | { kind: 'cancel' }
  /** It can't be played now: it snaps back and says why (short text). */
  | { kind: 'reject'; reason: string }
  /** Play it now with this action. */
  | { kind: 'play'; action: Action; target?: TargetRef }
  /** A targeted card released away from a target: enter targeting mode. */
  | { kind: 'choose' };

/**
 * What releasing a dragged hand card does. Cards without a target (spirits,
 * talismans, shrines, untargeted rites) play anywhere on the board; targeted
 * cards cast at the valid drag target (see dragTargets) they are dropped on,
 * otherwise they use their one harmless target (as the Play button does) or ask
 * for one.
 */
export function decideDrop(state: DuelState, uid: string, spot: DropSpot, player: PlayerId = 'player'): DropDecision {
  if (spot.kind === 'hand') return { kind: 'cancel' };
  const check = checkPlay(state, uid, player);
  if (!check.ok) return { kind: 'reject', reason: check.short ?? check.reason ?? "Can't play this now" };
  if (check.kind === 'shrine' || !check.needsChoice) return { kind: 'play', action: playAction(state, uid, undefined, player) };
  if (spot.kind === 'target') {
    const key = refKey(spot.ref);
    // Only drag targets: a damage rite let go over your own portrait asks instead of hitting you.
    const hit = dragTargets(state, uid, player, check).find((t) => refKey(t) === key);
    if (hit) return { kind: 'play', action: playAction(state, uid, hit, player), target: hit };
  }
  if (check.autoTarget) return { kind: 'play', action: playAction(state, uid, check.autoTarget, player), target: check.autoTarget };
  return { kind: 'choose' };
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

// ---------------------------------------------------------------------------
// The Bud, the hand and Spurs (plan 5.4, 5.5, 5.7)
// ---------------------------------------------------------------------------

const isMainPhase = (p: Phase): boolean => p === 'main1' || p === 'main2';

/** The Bud holds 6 cards and Spurs (R-P9); mirrors the engine's cap for the reason glyph. */
export const MAX_BUD_ITEMS = 6;
const budFull = (s: DuelState): boolean => s.bud.filter((b) => b.source.kind !== 'trigger').length >= MAX_BUD_ITEMS;

/** How a hand card shows (5.5, FC-06). */
export interface HandLook {
  /** 🌬️ corner glyph. */
  windsown: boolean;
  /** Castable now, with your say (`hasSay`): it glows. Never while a choice is open. */
  glow: boolean;
  /** Dimmed by 20% with this reason glyph (null: not dimmed). */
  reason: ReasonGlyph | null;
}

/**
 * The look of each hand card (5.5): castable cards glow only while you have a say
 * (`hasSay`, so nothing lights while a choice is open); the others dim with a reason glyph:
 * ☀ main phase only, 💧 energy, 🎯 no target, the bud icon for a full Bud, ✋ not your say.
 */
export function handLook(state: DuelState, uid: string, player: PlayerId = 'player'): HandLook {
  const card = state.players[player].hand.find((c) => c.uid === uid);
  const def = card ? getCardDef(card.defId) : null;
  const windsown = !!def && isWindsown(def);
  if (!def || state.phase === 'mulligan' || state.phase === 'ended') return { windsown, glow: false, reason: null };
  const say = hasSay(state, player);
  const check = checkPlay(state, uid, player);
  if (check.ok && say) return { windsown, glow: true, reason: null };
  if (state.choices.length > 0) return { windsown, glow: false, reason: null };
  const quietMain = isMainPhase(state.phase) && state.active === player && state.priority === null && state.bud.length === 0;
  if (def.type === 'shrine') return { windsown, glow: false, reason: quietMain ? null : 'main' };
  if (!windsown && !quietMain) return { windsown, glow: false, reason: 'main' };
  if (!canPayCost(state, player, def.cost)) return { windsown, glow: false, reason: 'energy' };
  if (needsTarget(def) && getValidTargets(state, player, uid).length === 0 && def.type === 'rite') return { windsown, glow: false, reason: 'target' };
  if (budFull(state)) return { windsown, glow: false, reason: 'budFull' };
  if (!say) return { windsown, glow: false, reason: 'say' };
  return { windsown, glow: false, reason: check.ok ? null : 'target' };
}

/** A Spur gem on a permanent (5.7): lit when usable now, grey 💤 while sick, hidden otherwise. */
export interface SpurGem {
  state: 'ready' | 'sick';
  /** The usable Spurs of this permanent now (with their targets). */
  options: SpurOption[];
}

/**
 * The Spur gem of each of `player`'s permanents that has a Spur (5.7): `ready` when it can
 * be used now (`hasSay` and `spurOptions`: never while a choice is open), `sick` (greyed,
 * 💤) when it arrived this turn without Swift; no gem when it is exhausted or can't be used.
 */
export function spurGems(state: DuelState, player: PlayerId = 'player'): Map<string, SpurGem> {
  const out = new Map<string, SpurGem>();
  if (state.phase === 'mulligan' || state.phase === 'ended') return out;
  const ps = state.players[player];
  const usable = hasSay(state, player) ? spurOptions(state, player) : [];
  for (const perm of [...ps.spirits, ...ps.talismans]) {
    const def = getCardDef(perm.defId);
    if (!def.abilities?.some((a) => a.kind === 'spur') || perm.exhausted) continue;
    const options = usable.filter((o) => o.uid === perm.uid);
    if (options.length > 0) out.set(perm.uid, { state: 'ready', options });
    else if (isSick(state, perm.uid)) out.set(perm.uid, { state: 'sick', options: [] });
  }
  return out;
}

/** The Spur abilities of a card, with their indexes and rules text ("Spur 1🔥: Deal 1 damage…"). */
export function spursOf(def: CardDef): Array<{ index: number; cost: Cost; life?: number; text: string; targeted: boolean }> {
  const out: Array<{ index: number; cost: Cost; life?: number; text: string; targeted: boolean }> = [];
  (def.abilities ?? []).forEach((a, index) => {
    if (a.kind === 'spur') out.push({ index, cost: a.cost, ...(a.life ? { life: a.life } : {}), text: describeAbility(a, def), targeted: !!a.target });
  });
  return out;
}

/** The permanent (spirit or talisman) of a Spur, or null. */
export function spurSource(state: DuelState, uid: string): { def: CardDef; owner: PlayerId } | null {
  const perm = findSpirit(state, uid) ?? findTalisman(state, uid);
  return perm ? { def: getCardDef(perm.defId), owner: perm.owner } : null;
}

/**
 * The step key (5.5): a drag or target mode is cancelled when it changes, but only when
 * the player isn't the one acting (a woken player's drag survives their own say changes).
 */
export function stepKey(s: DuelState): string {
  return `${s.turn}:${s.active}:${s.phase}:${s.bud.length}:${s.priority}:${s.choices[0]?.kind ?? ''}:${s.resume ?? ''}`;
}

/** Whether a step change cancels a drag or target mode now (5.5). */
export function stepCancelsDrag(s: DuelState): boolean {
  return whoMustAct(s) !== 'player' || (s.choices[0]?.player === 'player');
}

/**
 * The enemy's action woke the human (5.1, 5.8): they now hold the say and didn't before.
 * Under Till dawn this never happens on the enemy's turn (R-P8), and the UI plays no wake
 * sound, haptic or banner either way.
 */
export function isWake(prev: DuelState, next: DuelState): boolean {
  if (next.winner) return false;
  const now = hasSay(next, 'player') && next.priority === 'player';
  const before = hasSay(prev, 'player') && prev.priority === 'player';
  return now && !before;
}

/** Whether the human holds an option now (for `Slip in`, 5.8): reads only their own cards. */
export function holdsOption(s: DuelState): boolean {
  return hasOptions(s, 'player');
}

/**
 * Collects the "While you slept" recap (5.3, FC-18) from the enemy turn's events: casts,
 * attackers and life lost. `woken` once the human got a say on that turn.
 */
export interface SleptLog extends SleptRecap {
  woken: boolean;
}

export const EMPTY_SLEPT: SleptLog = { casts: [], attackers: 0, lifeLost: 0, woken: false };

export function addToSlept(log: SleptLog, prev: DuelState, next: DuelState): SleptLog {
  let out = log;
  const edit = (patch: Partial<SleptLog>) => {
    out = { ...out, ...patch };
  };
  for (const e of next.events) {
    if (e.type === 'turnStart') edit(e.player === 'enemy' ? { ...EMPTY_SLEPT } : {});
    if (e.type === 'cast' && e.player === 'enemy') edit({ casts: [...out.casts, getCardDef(e.defId).name] });
    if (e.type === 'attack' && e.player === 'enemy') edit({ attackers: out.attackers + e.attackers.length });
    if (e.type === 'damage' && e.target.kind === 'player' && e.target.player === 'player' && e.amount > 0) edit({ lifeLost: out.lifeLost + e.amount });
    if (e.type === 'lifeLoss' && e.player === 'player' && e.amount > 0) edit({ lifeLost: out.lifeLost + e.amount });
  }
  if (next.active === 'enemy' && hasSay(next, 'player') && next.priority === 'player') edit({ woken: true });
  void prev;
  return out;
}

/** How long the "While you slept" toast shows (5.3, FC-18), whatever the player does meanwhile. */
export const RECAP_MS = 5000;

/**
 * What the action that made `next` does to the recap toast (FC-18): 'show' at your Dawn (the
 * text, if any, comes from the slept log), 'hide' once the enemy's turn begins or the duel
 * ends, otherwise 'keep' (it hides on its own after `RECAP_MS`).
 */
export function recapStep(next: DuelState): 'show' | 'hide' | 'keep' {
  if (next.winner || next.phase === 'ended') return 'hide';
  let step: 'show' | 'hide' | 'keep' = 'keep';
  for (const e of next.events) if (e.type === 'turnStart') step = e.player === 'player' ? 'show' : 'hide';
  return step;
}

// ---------------------------------------------------------------------------
// The phase bar (plan 5.2)
// ---------------------------------------------------------------------------

export type BarAction =
  | 'pass'
  | 'goToCombat'
  | 'endTurn'
  | 'slipIn'
  | 'wait'
  | 'keepHand'
  | 'choice'
  | 'finish';

export interface BarButton {
  action: BarAction;
  label: string;
  disabled?: boolean;
  /** Hold-to-fast-forward is offered on this button (FC-04). */
  fastForward?: boolean;
  /** Slip in pressed (5.8). */
  pressed?: boolean;
}

export interface BarModel {
  title: string;
  hint: string;
  tone: 'mine' | 'theirs' | 'alert' | 'target';
  primary: BarButton;
  secondary?: BarButton | null;
  /** The enemy is thinking (the dots). */
  thinking?: boolean;
  /** The current dot of the day track (FC-13): 0 Dawn, 1 main, 2 Rustle, 3 Brink, 4 main, 5 Dusk. */
  dayDot: number;
}

export interface BarInput {
  state: DuelState;
  enemyName: string;
  /** Slip in is set (5.8). */
  slipIn: boolean;
}

/** The day-track dot of a phase (FC-13); trigger-only says light the nearest dot. */
export function dayDot(s: DuelState): number {
  if (s.resume === 'draw') return 0;
  switch (s.phase) {
    case 'main1':
    case 'mulligan':
      return 1;
    case 'rustle':
    case 'declareAttackers':
      return 2;
    case 'declareBlockers':
    case 'brink':
      return 3;
    case 'main2':
      return 4;
    case 'dusk':
    case 'ended':
      return 5;
  }
}

/** The pass button's label (5.1): Unfurl with something budding, else the window's. */
export function passLabel(s: DuelState): string {
  if (s.bud.length > 0) return BUTTON.unfurl;
  switch (s.phase) {
    case 'rustle':
      return BUTTON.toArms;
    case 'brink':
      return BUTTON.toBlows;
    case 'dusk':
      return BUTTON.toDawn;
    default:
      return BUTTON.unfurl;
  }
}

/** The title of a window or a budding item as the human sees it (unchanged while the enemy considers). */
function momentTitle(s: DuelState, enemyName: string): string | null {
  const rows = budView(s);
  const top = rows[0];
  if (top) return buddingTitle(top.name, top.targetLabel);
  const theirs = s.active === 'enemy';
  switch (s.phase) {
    case 'rustle':
      return theirs ? TITLE.rustleTheirs : TITLE.rustle;
    case 'brink':
      return theirs ? TITLE.brinkTheirs : TITLE.brinkYours;
    case 'dusk':
      return theirs ? TITLE.duskTheirs : TITLE.dusk;
    default:
      return theirs ? theirTurn(enemyName) : null;
  }
}

/**
 * The phase bar for the game's own moments (5.2), from the state alone: mulligan, the end,
 * your say, the enemy acting (its turn, a decision beat, its blocks) and your quiet main.
 * Attack and block modes and the drag overlays are added by the screen.
 */
export function barModel({ state: s, enemyName, slipIn }: BarInput): BarModel {
  const dot = dayDot(s);
  const wait = (label: string = BUTTON.wait): BarButton => ({ action: 'wait', label, disabled: true });
  if (s.winner || s.phase === 'ended') {
    const won = s.winner === 'player';
    return {
      title: won ? TITLE.victory : TITLE.defeat,
      hint: won ? `${enemyName} is beaten` : HINT.duelLost,
      tone: won ? 'mine' : 'alert',
      primary: { action: 'finish', label: BUTTON.continue },
      dayDot: dot,
    };
  }
  if (s.phase === 'mulligan') {
    return { title: TITLE.openingHand, hint: HINT.keepOrReplant, tone: 'mine', primary: { action: 'keepHand', label: BUTTON.keepHand }, dayDot: dot };
  }
  const choice = s.choices[0];
  const actor = whoMustAct(s);
  if (choice && choice.player === 'player') {
    // WP-01's shim until WP-08's surfaces: Continue sends the "nothing new" answer.
    return {
      title: choice.kind === 'order' ? TITLE.whichFirst : choice.kind === 'aim' ? SHIM.targetGone : SHIM.stakeQ(choice.amount),
      hint: choice.kind === 'stake' ? SHIM.continueNoStake : SHIM.keepsSuggested,
      tone: 'mine',
      primary: { action: 'choice', label: BUTTON.continue },
      dayDot: dot,
    };
  }
  if (actor === 'player' && s.priority === 'player') {
    const rows = budView(s);
    const top = rows[0];
    const primary: BarButton = { action: 'pass', label: passLabel(s) };
    if (top && top.controller === 'enemy' && rows[1]?.controller === 'player' && top.kind !== 'trigger') {
      return { title: slipsIn(enemyName), hint: aimLine(top.name, top.targetLabel), tone: 'alert', primary, dayDot: dot };
    }
    if (top) {
      return {
        title: buddingTitle(top.name, top.targetLabel),
        hint: s.resume ? RESUME_HINT[s.resume] : HINT.budding,
        tone: top.controller === 'enemy' ? 'alert' : 'mine',
        primary,
        dayDot: dot,
      };
    }
    const theirs = s.active === 'enemy';
    const hint = s.phase === 'rustle' ? HINT.rustle : s.phase === 'brink' ? HINT.brink : s.phase === 'dusk' ? (theirs ? HINT.duskTheirs : HINT.dusk) : '';
    return { title: momentTitle(s, enemyName) ?? TITLE.yourTurn, hint, tone: theirs ? 'alert' : 'mine', primary, dayDot: dot };
  }
  if (actor === 'enemy') {
    if (s.active === 'player') {
      if (s.phase === 'declareBlockers' && s.priority === null) {
        return { title: enemyBlocks(enemyName), hint: considersBlocks(enemyName), tone: 'theirs', primary: wait(), thinking: true, dayDot: dot };
      }
      return {
        title: momentTitle(s, enemyName) ?? (s.phase === 'main2' ? TITLE.yourTurnAfterCombat : TITLE.yourTurn),
        hint: considers(enemyName),
        tone: 'theirs',
        primary: wait(),
        thinking: true,
        dayDot: dot,
      };
    }
    // Their turn. Slip in when you hold an option (a one-shot stop, 5.8).
    const option = holdsOption(s);
    const primary: BarButton = slipIn
      ? { action: 'slipIn', label: BUTTON.slipIn, pressed: true }
      : option
        ? { action: 'slipIn', label: BUTTON.slipIn }
        : { ...wait(BUTTON.enemyTurn), fastForward: true };
    const atSay = s.priority === 'enemy' || !!choice;
    return {
      title: momentTitle(s, enemyName) ?? theirTurn(enemyName),
      hint: slipIn ? HINT.slipInSet : atSay ? considers(enemyName) : s.phase === 'declareAttackers' ? HINT.choosingAttackers : HINT.casting,
      tone: 'theirs',
      primary,
      thinking: true,
      dayDot: dot,
    };
  }
  // Your quiet main phase (attack and block modes are the screen's).
  const castable = getCastableCards(s, 'player');
  const shrines = getPlayableShrines(s, 'player');
  const ready = s.phase === 'main1' ? readyAttackers(s, 'player') : [];
  const n = castable.length + shrines.length;
  const endTurn: BarButton = { action: 'endTurn', label: BUTTON.endTurn };
  if (s.phase === 'main1' && ready.length > 0) {
    return {
      title: TITLE.yourTurn,
      hint: n > 0 ? playableHint(n) : HINT.attackOrEnd,
      tone: 'mine',
      primary: { action: 'goToCombat', label: BUTTON.attack },
      secondary: endTurn,
      dayDot: dot,
    };
  }
  const hint =
    shrines.length > 0
      ? castable.length > 0
        ? HINT.playShrineAndCast
        : HINT.canPlayShrine
      : castable.length > 0
        ? readyHint(castable.length)
        : HINT.nothingLeft;
  return { title: s.phase === 'main2' ? TITLE.yourTurnAfterCombat : TITLE.yourTurn, hint, tone: 'mine', primary: endTurn, dayDot: dot };
}

/** The Attack primary while choosing attackers (5.1): `Attack ×N`. */
export const attackLabel = (n: number): string => (n > 0 ? attackN(n) : BUTTON.attack);

/** Castable cards that must be played in your main phase (Handsown): Windsown ones can wait. */
function castableHandsown(s: DuelState): string[] {
  return getCastableCards(s, 'player').filter((uid) => {
    const card = s.players.player.hand.find((c) => c.uid === uid);
    return !!card && !isWindsown(getCardDef(card.defId));
  });
}

/**
 * FC-09: End turn arms ("End turn?") before it ends the turn while the shrine drop is unused
 * (a shrine in hand can still be played) or Handsown cards are castable. Windsown cards don't
 * arm it: they can still be cast on the enemy's turn, and FC-11's auto-end ring treats them
 * the same way, so a tap on End turn while the ring runs ends the turn (P3-PROD-03).
 */
export function endTurnNeedsArming(s: DuelState): boolean {
  return getPlayableShrines(s, 'player').length > 0 || castableHandsown(s).length > 0;
}

/**
 * FC-11: the auto-end ring is offered in your quiet main phase when nothing is left to do: no
 * affordable Handsown play (a castable card that isn't Windsown, or a shrine), no ready
 * attacker in main1 and no usable Spur. Windsown cards don't hold it back: they can wait.
 */
export function autoEndOffered(s: DuelState): boolean {
  if (s.winner || whoMustAct(s) !== 'player' || s.active !== 'player' || !isMainPhase(s.phase)) return false;
  if (s.priority !== null || s.bud.length > 0 || s.choices.length > 0) return false;
  if (getPlayableShrines(s, 'player').length > 0) return false;
  if (castableHandsown(s).length > 0) return false;
  if (s.phase === 'main1' && readyAttackers(s, 'player').length > 0) return false;
  return spurOptions(s, 'player').length === 0;
}
