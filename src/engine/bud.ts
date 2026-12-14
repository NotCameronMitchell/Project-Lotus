/**
 * The Bud (plan 1.3–1.6, 1.9, 1.10, 1.12): timing, adding cards and Spurs, passing and
 * unfurling, windows, drops, Nips and the Stake, choices, auto-pass and the option queries.
 *
 * WP-03 scope: abilities keep their v0.2 timing here (they resolve inside the action that
 * caused them, first in first out, through `settle` → `processPending`), so no ability ever
 * buds and no `order` or `aim` choice ever opens from play. WP-05 moves abilities onto the
 * Bud (triggers.ts) and replaces the inline paths marked "WP-05" below.
 */
import { anyBlockPossible, enterMain2, finishCombatDamage, resolveCombatDamage } from './combat';
import { getCardDef } from './db';
import { cleanup, dawnDraw, whoMustAct } from './duel';
import { EngineError, IllegalActionError } from './errors';
import { canPayCost, energySources, handCosts, planPlayerPayment, planPoolFirst, type PaymentPlan } from './payment';
import {
  budItemDefId,
  budItemName,
  battlefieldOrder,
  cardName,
  Ctx,
  does,
  hasTrigger,
  killSpirits,
  loseLife,
  newSpirit,
  queueAllyArrive,
  queueRiteCast,
  refLabel,
  resolveEffects,
  resolveTrigger,
  settle,
  spiritLabel,
  type Source,
} from './resolve';
import { MAX_AUTO_PASSES, MAX_BUD, opponentOf, WINDOW_PHASES } from './types';
import type {
  Ability,
  Action,
  BudItem,
  CardDef,
  CardInstance,
  Choice,
  Cost,
  DuelState,
  Effect,
  PlayerId,
  PlayerState,
  ResumeStep,
  SpiritInPlay,
  StopPolicy,
  TalismanInPlay,
  TargetRef,
  TargetSpec,
  WindowPhase,
} from './types';
import { computeStats, currentPower, findSpirit, findTalisman, hasKeyword, relicEffects, sourceElements } from './views';

type SpurAbility = Extract<Ability, { kind: 'spur' }>;

/** Player-facing reasons shared with the UI (plan 5.9; the first nine are its exact wording). */
export const REASONS = {
  chooseFirst: 'Choose first.',
  budFirst: 'Let everything budding unfurl first.',
  handsown: 'Handsown rites wait for your main phase, with nothing budding.',
  mainOnly: 'This waits for your main phase, with nothing budding.',
  sick: 'It just arrived: it can Spur after your next Dawn.',
  exhausted: "It's exhausted: it readies at your Dawn.",
  budFull: 'The Bud can hold no more.',
  notYourSay: 'Not now — tap Slip in to answer at your next chance.',
  life: 'Not enough life to pay for this Spur.',
  nothingToUnfurl: 'Nothing is budding and no window is open.',
  nothingToChoose: 'There is nothing to choose.',
  notYet: 'Not available yet.',
  energy: 'Not enough energy.',
} as const;

// ---------------------------------------------------------------------------
// Small queries
// ---------------------------------------------------------------------------

export const isWindow = (phase: DuelState['phase']): phase is WindowPhase => (WINDOW_PHASES as readonly string[]).includes(phase);
const isMain = (s: DuelState): boolean => s.phase === 'main1' || s.phase === 'main2';

/**
 * Windsown timing (plan R-S1, R-W1): a rite whose `speed` is 'windsown', or a spirit with the
 * printed keyword `windsown`. Talismans, shrines and rites without `speed` are Handsown.
 */
export function isWindsown(def: CardDef): boolean {
  if (def.type === 'rite') return def.speed === 'windsown';
  return def.type === 'spirit' && (def.keywords ?? []).includes('windsown');
}

/** Cards and Spurs in the Bud: what the cap of 12 counts (abilities don't, plan R-P9). */
export function budCount(s: DuelState): number {
  let n = 0;
  for (const b of s.bud) if (b.source.kind !== 'trigger') n++;
  return n;
}

/** Adding one more card or Spur would break the cap (plan R-P9). */
export const budFull = (s: DuelState): boolean => budCount(s) >= MAX_BUD;

/**
 * Nothing holds play: no choice is open, nobody holds the say and nothing is budding.
 * Only then can Handsown cards, shrines and step actions be used (plan R-S1, R-P7).
 */
export const quiet = (s: DuelState): boolean => s.choices.length === 0 && s.priority === null && s.bud.length === 0;

/**
 * Timing of a cast (plan R-S1): `p` is the actor, no choice is open and the duel is under
 * way; then a Windsown card may be cast at any such moment, anything else only in `p`'s own
 * main phase with nobody holding the say and an empty Bud. Ignores cost, targets and the cap.
 */
export function canCastNow(s: DuelState, p: PlayerId, def: CardDef): boolean {
  if (s.phase === 'mulligan' || s.phase === 'ended' || s.choices.length > 0) return false;
  if (whoMustAct(s) !== p) return false;
  if (def.type === 'shrine') return false;
  if (isWindsown(def)) return true;
  return isMain(s) && s.active === p && s.priority === null && s.bud.length === 0;
}

/** A spirit that arrived this turn can't Spur unless it has Swift (plan R-S9). Talismans never are. */
export function isSick(s: DuelState, uid: string): boolean {
  const sp = findSpirit(s, uid);
  if (!sp || !sp.arrivedThisTurn) return false;
  return !hasKeyword(sp, getCardDef(sp.defId), 'swift');
}

// ---------------------------------------------------------------------------
// Targets (plan R-D1)
// ---------------------------------------------------------------------------

/** The kind a Bud item counts as for a Nip's `budTypes` (plan R-N1, R-N6). */
function budKind(item: BudItem): 'rite' | 'spirit' | 'talisman' | 'spur' | 'trigger' {
  const src = item.source;
  if (src.kind === 'spur') return 'spur';
  if (src.kind === 'trigger') return 'trigger';
  const t = getCardDef(src.card.defId).type;
  return t === 'spirit' || t === 'talisman' ? t : 'rite';
}

const CARD_KINDS: NonNullable<TargetSpec['budTypes']> = ['rite', 'spirit', 'talisman'];

/**
 * Is `ref` a legal target of `spec` for `controller` right now (plan R-D1)? Existence (a spirit
 * that left and returned has a new uid), side, kind, Veiled against the opponent, `maxPower`,
 * `exhaustedOnly`; for Bud refs: still budding, and matching `budTypes` (omitted = any card),
 * `maxCost` (cards only) and `budAimedAtYours`. Shared by casts, Spurs and the unfurl re-check.
 */
export function targetLegal(s: DuelState, controller: PlayerId, spec: TargetSpec, ref: TargetRef): boolean {
  const sideOk = (owner: PlayerId): boolean =>
    spec.side === 'any' || (spec.side === 'friendly' ? owner === controller : owner !== controller);
  switch (ref.kind) {
    case 'player':
      return spec.kinds.includes('player') && sideOk(ref.player);
    case 'spirit': {
      if (!spec.kinds.includes('spirit')) return false;
      const sp = findSpirit(s, ref.uid);
      if (!sp || !sideOk(sp.owner)) return false;
      if (spec.exhaustedOnly && !sp.exhausted) return false;
      if (spec.maxPower !== undefined && currentPower(s, sp) > spec.maxPower) return false;
      if (sp.owner !== controller && hasKeyword(sp, getCardDef(sp.defId), 'ward')) return false;
      return true;
    }
    case 'bud': {
      if (!spec.kinds.includes('bud')) return false;
      const item = s.bud.find((b) => b.id === ref.id);
      if (!item || !sideOk(item.controller)) return false;
      if (!(spec.budTypes ?? CARD_KINDS).includes(budKind(item))) return false;
      if (spec.maxCost !== undefined) {
        if (item.source.kind !== 'card') return false;
        const c = getCardDef(item.source.card.defId).cost;
        if (Math.max(0, c.generic) + c.pips.length > spec.maxCost) return false;
      }
      if (spec.budAimedAtYours) {
        const t = item.target;
        if (!t || t.kind !== 'spirit') return false;
        const sp = findSpirit(s, t.uid);
        if (!sp || sp.owner !== controller) return false;
      }
      return true;
    }
  }
}

/**
 * Legal targets for a target spec from `player`'s point of view, in a fixed order: the
 * opponent's side first (its spirits in battlefield order, then the opponent), then
 * `player`'s own side, then Bud items top first. Every candidate passes `targetLegal`.
 */
export function targetsForSpec(s: DuelState, player: PlayerId, spec: TargetSpec): TargetRef[] {
  const out: TargetRef[] = [];
  const opp = opponentOf(player);
  const sides: PlayerId[] = spec.side === 'enemy' ? [opp] : spec.side === 'friendly' ? [player] : [opp, player];
  const spirits = spec.kinds.includes('spirit');
  const players = spec.kinds.includes('player');
  for (const side of sides) {
    if (spirits) {
      for (const sp of s.players[side].spirits) {
        const ref: TargetRef = { kind: 'spirit', uid: sp.uid };
        if (targetLegal(s, player, spec, ref)) out.push(ref);
      }
    }
    if (players) out.push({ kind: 'player', player: side });
  }
  if (spec.kinds.includes('bud')) {
    for (let i = s.bud.length - 1; i >= 0; i--) {
      const ref: TargetRef = { kind: 'bud', id: s.bud[i].id };
      if (targetLegal(s, player, spec, ref)) out.push(ref);
    }
  }
  return out;
}

export const sameRef = (a: TargetRef, b: TargetRef): boolean => {
  switch (a.kind) {
    case 'player':
      return b.kind === 'player' && a.player === b.player;
    case 'spirit':
      return b.kind === 'spirit' && a.uid === b.uid;
    case 'bud':
      return b.kind === 'bud' && a.id === b.id;
  }
};

// ---------------------------------------------------------------------------
// Costs (plan R-B3, R-B8)
// ---------------------------------------------------------------------------

/**
 * Spirits a rite must offer up (its sacrifice effects): an offering is a cost paid at cast
 * (plan R-B3), so the rite can only be cast while that many can be offered.
 */
export function riteOfferCount(def: CardDef): number {
  if (def.type !== 'rite') return 0;
  let n = 0;
  for (const e of def.effects ?? []) if (e.kind === 'sacrifice') n += Math.max(0, e.count);
  return n;
}

/**
 * The automatic offering (plan R-B3): `count` of `p`'s spirits, tokens first, then the lowest
 * power + toughness (ties: battlefield order), never the rite's own target. Null if too few.
 */
export function chooseOfferings(s: DuelState, p: PlayerId, count: number, target?: TargetRef): string[] | null {
  if (count <= 0) return [];
  const cands: Array<{ uid: string; i: number; token: number; v: number }> = [];
  s.players[p].spirits.forEach((sp, i) => {
    if (target?.kind === 'spirit' && target.uid === sp.uid) return;
    const st = computeStats(s, sp);
    cands.push({ uid: sp.uid, i, token: sp.isToken ? 0 : 1, v: Math.max(0, st.power) + st.toughness });
  });
  if (cands.length < count) return null;
  cands.sort((a, b) => a.token - b.token || a.v - b.v || a.i - b.i);
  return cands.slice(0, count).map((c) => c.uid);
}

/** The Spur abilities a permanent's card has: [index, ability]. A card has at most one (R-S5). */
function spursOf(def: CardDef): Array<[number, SpurAbility]> {
  const out: Array<[number, SpurAbility]> = [];
  def.abilities?.forEach((ab, i) => {
    if (ab.kind === 'spur') out.push([i, ab]);
  });
  return out;
}

/** `p`'s spirits and talismans (battlefield order), the permanents that can carry a Spur. */
function permanentsOf(ps: PlayerState): Array<SpiritInPlay | TalismanInPlay> {
  return ps.talismans.length === 0 ? ps.spirits : [...ps.spirits, ...ps.talismans];
}

/**
 * The planner's look-ahead for a payment by `p` now (plan R-B8): on `p`'s own turn the costs
 * of the other hand cards (as in v0.2); on the opponent's turn only the Windsown cards in hand
 * plus `p`'s ready, unsick Spurs, because everything readies at `p`'s Dawn anyway.
 * `skipHand` / `skipSpur` leave out the card being cast or the Spur being used.
 */
export function lookahead(s: DuelState, p: PlayerId, skipHand?: string, skipSpur?: { uid: string; index: number }): Cost[] {
  const ps = s.players[p];
  const hand = skipHand === undefined ? ps.hand : ps.hand.filter((c) => c.uid !== skipHand);
  if (s.active === p) return handCosts(hand);
  const out: Cost[] = [];
  for (const c of hand) {
    const def = getCardDef(c.defId);
    if (isWindsown(def)) out.push(def.cost);
  }
  for (const perm of permanentsOf(ps)) {
    if (perm.exhausted || isSick(s, perm.uid)) continue;
    for (const [i, ab] of spursOf(getCardDef(perm.defId))) {
      if (skipSpur && skipSpur.uid === perm.uid && skipSpur.index === i) continue;
      out.push(ab.cost);
    }
  }
  return out;
}

/** Spend a payment plan: exhaust its sources and remove its pool entries. */
function spend(ps: PlayerState, plan: PaymentPlan): void {
  for (const src of plan.sources) src.exhausted = true;
  if (plan.pool.length) {
    const spent = new Set(plan.pool);
    ps.pool = ps.pool.filter((_, k) => !spent.has(k));
  }
}

/** Pay an energy cost with the planner and the given look-ahead; throws if it can't be paid. */
function payEnergy(ctx: Ctx, p: PlayerId, cost: Cost, look: readonly Cost[]): void {
  const ps = ctx.state.players[p];
  const plan = planPlayerPayment(ps, cost, look);
  if (!plan) throw new IllegalActionError(REASONS.energy);
  spend(ps, plan);
}

/**
 * Every legal aim for casting `def` (ignoring timing, cost and the cap): its legal targets
 * for which the offering can still be paid, `[undefined]` for an untargeted card, or for a
 * spirit or talisman with no legal target (it may be cast with none); `[]` when it can't be cast.
 */
export function castAims(s: DuelState, p: PlayerId, def: CardDef): Array<TargetRef | undefined> {
  const n = riteOfferCount(def);
  if (!def.target) return chooseOfferings(s, p, n) ? [undefined] : [];
  const targets = targetsForSpec(s, p, def.target);
  if (targets.length === 0) return def.type === 'rite' ? [] : [undefined];
  return n === 0 ? targets : targets.filter((t) => chooseOfferings(s, p, n, t) !== null);
}

/** Why `p` can't use the Spur `ab` of `perm` now, ignoring timing and targets; null if it can. */
function spurBlock(s: DuelState, p: PlayerId, perm: SpiritInPlay | TalismanInPlay, ab: SpurAbility): string | null {
  if (perm.exhausted) return REASONS.exhausted;
  if (isSick(s, perm.uid)) return REASONS.sick;
  if (ab.life !== undefined && ab.life > 0 && !(s.players[p].life > ab.life)) return REASONS.life;
  if (!canPayCost(s, p, ab.cost)) return REASONS.energy;
  return null;
}

/** A usable Spur and its legal targets (`[]` for a Spur that takes no target). */
export interface SpurOption {
  uid: string;
  index: number;
  targets: TargetRef[];
}

/**
 * `p`'s usable Spurs (plan R-S6–R-S9): ready, not sick, energy payable, life above the life
 * cost, a legal target if it targets, and room in the Bud. Ignores whose say it is; none while
 * a choice is open (R-P10).
 */
export function spurOptions(s: DuelState, p: PlayerId): SpurOption[] {
  if (s.phase === 'mulligan' || s.phase === 'ended' || s.choices.length > 0 || budFull(s)) return [];
  const out: SpurOption[] = [];
  for (const perm of permanentsOf(s.players[p])) {
    for (const [index, ab] of spursOf(getCardDef(perm.defId))) {
      if (spurBlock(s, p, perm, ab) !== null) continue;
      const targets = ab.target ? targetsForSpec(s, p, ab.target) : [];
      if (ab.target && targets.length === 0) continue;
      out.push({ uid: perm.uid, index, targets });
    }
  }
  return out;
}

/** Is any Spur of the permanent `uid` usable by its controller now (timing aside)? */
export function spurUsable(s: DuelState, uid: string): boolean {
  const owner = findSpirit(s, uid)?.owner ?? findTalisman(s, uid)?.owner;
  if (!owner) return false;
  return spurOptions(s, owner).some((o) => o.uid === uid);
}

/** A Windsown hand card `p` could cast at any moment it has a say: affordable, aimable, under the cap. */
function windsownCastable(s: DuelState, p: PlayerId, c: CardInstance): boolean {
  const def = getCardDef(c.defId);
  if (!isWindsown(def) || !canPayCost(s, p, def.cost)) return false;
  return castAims(s, p, def).length > 0;
}

const totalCost = (c: Cost): number => Math.max(0, c.generic) + c.pips.length;

/** A ready energy source or floating pool energy. */
function holdsEnergy(ps: PlayerState): boolean {
  if (ps.pool.length > 0) return true;
  for (const src of energySources(ps)) if (!src.exhausted && sourceElements(getCardDef(src.defId)).length > 0) return true;
  return false;
}

/**
 * The public fast path of `hasOptions` (plan R-A2): `p` has a ready energy source or pool
 * energy, or controls a usable Spur that costs no energy. Reads nothing hidden.
 */
export function couldAct(s: DuelState, p: PlayerId): boolean {
  if (holdsEnergy(s.players[p])) return true;
  return spurOptions(s, p).some((o) => {
    const perm = findSpirit(s, o.uid) ?? findTalisman(s, o.uid)!;
    const ab = getCardDef(perm.defId).abilities![o.index] as SpurAbility;
    return totalCost(ab.cost) === 0;
  });
}

/**
 * Exact (plan R-A2): `p` holds a castable Windsown card (affordable, enough offerings, a legal
 * target if a rite targets, room in the Bud) or a usable Spur. False while a choice is open.
 * It never judges whether a play is good, and reads only `p`'s own cards.
 */
export function hasOptions(s: DuelState, p: PlayerId): boolean {
  if (s.phase === 'mulligan' || s.phase === 'ended' || s.choices.length > 0 || budFull(s)) return false;
  const ps = s.players[p];
  if (!holdsEnergy(ps)) {
    // Fast path: only plays that cost no energy at all could still be made.
    let free = false;
    for (const c of ps.hand) {
      const def = getCardDef(c.defId);
      if (isWindsown(def) && totalCost(def.cost) === 0) free = true;
    }
    if (!free && !couldAct(s, p)) return false;
  }
  for (const c of ps.hand) if (windsownCastable(s, p, c)) return true;
  return spurOptions(s, p).length > 0;
}

/** Every play `p` holds for the stop filter: each castable Windsown card and usable Spur, with its aims. */
function heldPlays(s: DuelState, p: PlayerId): Array<{ kind: 'spirit' | 'rite' | 'spur'; aims: Array<TargetRef | undefined> }> {
  const out: Array<{ kind: 'spirit' | 'rite' | 'spur'; aims: Array<TargetRef | undefined> }> = [];
  for (const c of s.players[p].hand) {
    if (!windsownCastable(s, p, c)) continue;
    const def = getCardDef(c.defId);
    out.push({ kind: def.type === 'spirit' ? 'spirit' : 'rite', aims: castAims(s, p, def) });
  }
  for (const o of spurOptions(s, p)) out.push({ kind: 'spur', aims: o.targets.length ? o.targets : [undefined] });
  return out;
}

/**
 * The human's stop filter (plan R-A3), evaluated only when the human holds the say and has
 * options. Wide awake wakes; Slip in wakes on the enemy's turn; Light sleep follows the table
 * top to bottom. WP-05 adds the two ability rows and Wide awake's copy rule.
 */
export function shouldWake(s: DuelState, stops: StopPolicy): boolean {
  if (stops.wake === 'wide') return true;
  if (stops.slipIn && s.active === 'enemy') return true;
  if (s.lastAdd === 'enemy') return true;
  // Any other moment with a non-empty Bud, and every trigger-only say, sleeps.
  if (s.bud.length > 0 || s.resume !== null) return false;
  const theirTurn = s.active === 'enemy';
  switch (s.phase) {
    case 'rustle':
      return (
        theirTurn &&
        heldPlays(s, 'player').some((pl) =>
          pl.aims.some((t) => t?.kind === 'spirit' && findSpirit(s, t.uid)?.owner === 'enemy'),
        )
      );
    case 'brink':
      return true;
    case 'dusk':
      return (
        theirTurn &&
        heldPlays(s, 'player').some((pl) => pl.kind === 'spirit' || pl.kind === 'spur' || (pl.kind === 'rite' && pl.aims.every((t) => t === undefined)))
      );
    default:
      return false;
  }
}

/**
 * The Rake stop (plan R-A4): owned by WP-05 (Thickets and Rake). Until then no attacker can
 * have more than one blocker, so no Rake ever matters.
 */
export function rakeStop(_s: DuelState): boolean {
  return false;
}

/**
 * Whether play stops at the defender's block step when no legal block exists (plan R-T5).
 * The enemy, or anyone when no stop settings are given: `hasOptions`. The human with stops:
 * never under Till dawn (on the enemy's turn), `hasOptions` under Wide awake or Slip in, and
 * under Light sleep only while holding a castable Windsown spirit (an ambush blocker).
 */
export function blockStepWakes(s: DuelState, p: PlayerId, stops?: StopPolicy): boolean {
  if (p === 'enemy' || !stops) return hasOptions(s, p);
  if (stops.tillDawn && s.active === 'enemy') return false;
  if (stops.wake === 'wide' || (stops.slipIn && s.active === 'enemy')) return hasOptions(s, p);
  if (!hasOptions(s, p)) return false;
  return s.players[p].hand.some((c) => getCardDef(c.defId).type === 'spirit' && windsownCastable(s, p, c));
}

/**
 * Whether the AI passes at once without being asked (plan R-A1): the top item is an ability
 * the enemy controls. WP-05 replaces this with the full rule in triggers.ts (harmless human
 * abilities too). No ability buds before WP-05, so it is false in play.
 */
function aiPassesAtOnce(s: DuelState): boolean {
  const top = s.bud[s.bud.length - 1];
  return !!top && top.source.kind === 'trigger' && top.controller === 'enemy';
}

// ---------------------------------------------------------------------------
// Assumed players, choices
// ---------------------------------------------------------------------------

/** `assumePass` covers `p` (plan R-A5), or the context is the quiet Glimpse. */
export function isAssumed(ctx: Ctx, p: PlayerId): boolean {
  const a = ctx.opts.assumePass;
  return ctx.quiet || a === 'both' || a === p;
}

/** The ability item's target spec: its source card's `target` (only arrival abilities aim, R-G9). */
function abilitySpec(item: BudItem): TargetSpec | undefined {
  return item.source.kind === 'trigger' ? getCardDef(item.source.defId).target : undefined;
}

/**
 * The assumed answer to a choice (plan R-P10): the pre-filled order (R-G7), the first legal
 * target (targetsForSpec order), and for a Stake, pay iff its player can pay it (R-N3 step 3).
 * What assumed players, the quiet Glimpse and (until WP-07) the AI answer. Pure.
 */
export function assumedAnswer(s: DuelState, choice: Choice): Action {
  switch (choice.kind) {
    case 'order':
      return { type: 'orderTriggers', player: choice.player, ids: choice.ids.slice() };
    case 'aim': {
      const item = s.bud.find((b) => b.id === choice.id);
      const spec = item && abilitySpec(item);
      const legal = spec ? choice.targets.find((t) => targetLegal(s, choice.player, spec, t)) : undefined;
      return { type: 'aim', player: choice.player, id: choice.id, target: legal ?? choice.targets[0] };
    }
    case 'stake':
      return { type: 'stake', player: choice.player, pay: canPayCost(s, choice.player, { generic: choice.amount, pips: [] }) };
  }
}

/** Every legal answer to the head choice, the "nothing new" answer last (plan R-P10). */
export function choiceAnswers(s: DuelState, choice: Choice): Action[] {
  switch (choice.kind) {
    case 'order':
      return [assumedAnswer(s, choice)];
    case 'aim': {
      const first = assumedAnswer(s, choice) as Extract<Action, { type: 'aim' }>;
      const item = s.bud.find((b) => b.id === choice.id);
      const spec = item && abilitySpec(item);
      const out: Action[] = [];
      for (const t of choice.targets) {
        if (sameRef(t, first.target)) continue;
        if (spec && !targetLegal(s, choice.player, spec, t)) continue;
        out.push({ type: 'aim', player: choice.player, id: choice.id, target: t });
      }
      out.push(first);
      return out;
    }
    case 'stake': {
      const out: Action[] = [];
      if (canPayCost(s, choice.player, { generic: choice.amount, pips: [] })) out.push({ type: 'stake', player: choice.player, pay: true });
      out.push({ type: 'stake', player: choice.player, pay: false });
      return out;
    }
  }
}

/** Why an answer to the head choice is illegal (plan R-P10), or null. */
export function validateAnswer(s: DuelState, choice: Choice, action: Action): string | null {
  if (action.player !== choice.player) return REASONS.chooseFirst;
  switch (choice.kind) {
    case 'order': {
      if (action.type !== 'orderTriggers' || !Array.isArray(action.ids)) return REASONS.chooseFirst;
      if (action.ids.length !== choice.ids.length || new Set(action.ids).size !== action.ids.length) return REASONS.chooseFirst;
      return action.ids.every((id) => choice.ids.includes(id)) ? null : REASONS.chooseFirst;
    }
    case 'aim': {
      if (action.type !== 'aim' || action.id !== choice.id || !action.target) return REASONS.chooseFirst;
      if (!choice.targets.some((t) => sameRef(t, action.target))) return REASONS.chooseFirst;
      const item = s.bud.find((b) => b.id === choice.id);
      const spec = item && abilitySpec(item);
      return !spec || targetLegal(s, choice.player, spec, action.target) ? null : REASONS.chooseFirst;
    }
    case 'stake': {
      if (action.type !== 'stake' || typeof action.pay !== 'boolean') return REASONS.chooseFirst;
      if (action.pay && !canPayCost(s, choice.player, { generic: choice.amount, pips: [] })) return REASONS.energy;
      return null;
    }
  }
}

/** Apply a validated answer to the head choice (plan R-P10, R-N3 step 5). */
export function answerChoice(ctx: Ctx, action: Action): void {
  const st = ctx.state;
  const choice = st.choices[0];
  if (!choice) throw new EngineError('No choice is open.');
  st.choices = st.choices.slice(1);
  switch (choice.kind) {
    case 'order': {
      const ids = (action as Extract<Action, { type: 'orderTriggers' }>).ids;
      // The run's slots, bottom → top, get the items in reverse unfurl order (the first id ends on top).
      const slots = choice.ids.map((id) => st.bud.findIndex((b) => b.id === id)).sort((a, b) => a - b);
      const byId = new Map(st.bud.map((b) => [b.id, b]));
      const bud = st.bud.slice();
      slots.forEach((slot, k) => {
        bud[slot] = byId.get(ids[ids.length - 1 - k])!;
      });
      st.bud = bud;
      ctx.emit({ type: 'reordered', player: choice.player, ids: ids.slice() });
      return;
    }
    case 'aim': {
      const target = (action as Extract<Action, { type: 'aim' }>).target;
      // Items are immutable once pushed (2.2): the aimed item replaces the unaimed one.
      st.bud = st.bud.map((b) => (b.id === choice.id ? { ...b, target } : b));
      ctx.emit({ type: 'aimed', id: choice.id, target });
      return;
    }
    case 'stake': {
      const pay = (action as Extract<Action, { type: 'stake' }>).pay;
      const item = st.bud.find((b) => b.id === choice.id);
      if (item) {
        if (pay) stakePaid(ctx, item, choice.amount, lookahead(st, choice.player));
        else stakeDeclined(ctx, item, choice.amount, choice.by, false);
      }
      finishNipUnfurl(ctx, choice.by);
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Adding to the Bud (plan R-P3, R-B3, R-B6)
// ---------------------------------------------------------------------------

/** Push an item on top of the Bud and announce it. */
export function pushItem(ctx: Ctx, item: BudItem): void {
  ctx.state.bud.push(item);
  ctx.emit({ type: 'budAdded', item, player: item.controller });
}

/**
 * R-P3 steps 3–4 after `p` added a card or Spur: settle (the offering's fall abilities resolve
 * inline until WP-05), then the opponent gets the say; the adder never keeps it.
 */
function afterAdd(ctx: Ctx, p: PlayerId): void {
  const st = ctx.state;
  st.freshEnemyBud = false;
  st.lastUnfurled = null;
  settle(ctx);
  if (st.phase === 'ended') return;
  st.priority = opponentOf(p);
  st.passedBy = p;
  st.lastAdd = p;
}

/** Offer up spirits at cast (plan R-B3): they fall now; their abilities follow the item. */
function offerUp(ctx: Ctx, p: PlayerId, uids: readonly string[]): void {
  const st = ctx.state;
  const order = battlefieldOrder(st, uids);
  for (const uid of order) {
    const sp = findSpirit(st, uid)!;
    ctx.emit({ type: 'offered', uid, defId: sp.defId, owner: sp.owner });
    ctx.log(`${does(p, 'offer')} up ${cardName(sp.defId)}.`);
  }
  killSpirits(ctx, order);
}

/** Cast a (validated) hand card: pay, record the offering, bud it, then the opponent's say. */
export function castToBud(ctx: Ctx, p: PlayerId, uid: string, target: TargetRef | undefined): void {
  const st = ctx.state;
  const ps = st.players[p];
  const i = ps.hand.findIndex((c) => c.uid === uid);
  const [card] = ps.hand.splice(i, 1);
  const def = getCardDef(card.defId);
  const n = riteOfferCount(def);
  const offered = n > 0 ? chooseOfferings(st, p, n, target) : null;
  if (n > 0 && !offered) throw new IllegalActionError('You have too few spirits to offer up.');
  payEnergy(ctx, p, def.cost, lookahead(st, p));
  const id = ctx.newBudId();
  const item: BudItem = {
    id,
    batch: id,
    controller: p,
    source: { kind: 'card', card },
    ...(target ? { target } : {}),
    ...(offered ? { offeringPaid: offered } : {}),
  };
  ctx.emit({ type: 'cast', player: p, uid, defId: card.defId, ...(target ? { target } : {}) });
  ctx.log(`${does(p, 'cast')} ${def.name}${target ? ` targeting ${refLabel(st, target)}` : ''}.`);
  pushItem(ctx, item);
  if (offered && offered.length) offerUp(ctx, p, offered);
  afterAdd(ctx, p);
}

/** Use a (validated) Spur: exhaust its card, pay energy and life, bud it, then the opponent's say. */
export function spurToBud(ctx: Ctx, p: PlayerId, uid: string, index: number, target: TargetRef | undefined): void {
  const st = ctx.state;
  const perm = (findSpirit(st, uid) ?? findTalisman(st, uid))!;
  const def = getCardDef(perm.defId);
  const ab = def.abilities![index] as SpurAbility;
  perm.exhausted = true;
  payEnergy(ctx, p, ab.cost, lookahead(st, p, undefined, { uid, index }));
  ctx.log(`${does(p, 'use')} ${def.name}'s Spur${target ? ` targeting ${refLabel(st, target)}` : ''}.`);
  if (ab.life) loseLife(ctx, p, ab.life);
  const id = ctx.newBudId();
  pushItem(ctx, { id, batch: id, controller: p, source: { kind: 'spur', uid, defId: perm.defId, index }, ...(target ? { target } : {}) });
  afterAdd(ctx, p);
}

// ---------------------------------------------------------------------------
// Passing, windows (plan R-P4, R-P6, 1.2)
// ---------------------------------------------------------------------------

/** Open a window: Rustle and Dusk give NAP the first say, Brink AP (plan 1.2). */
export function openWindow(ctx: Ctx, phase: WindowPhase): void {
  const st = ctx.state;
  st.phase = phase;
  const first = phase === 'brink' ? st.active : opponentOf(st.active);
  st.priority = first;
  st.passedBy = phase === 'brink' ? null : st.active;
  st.lastAdd = null;
  ctx.emit({ type: 'windowOpened', phase, player: first });
}

/** `pass` for `p` (plan R-P4): the second pass in a row unfurls the top item or closes the window. */
export function doPass(ctx: Ctx, p: PlayerId): void {
  const st = ctx.state;
  st.lastAdd = null;
  if (p === 'player') st.freshEnemyBud = false;
  ctx.emit({ type: 'passed', player: p });
  if (st.passedBy === opponentOf(p)) {
    if (st.bud.length > 0) resolveTop(ctx);
    else closeWindow(ctx);
    return;
  }
  st.passedBy = p;
  st.priority = opponentOf(p);
}

/** Two passes with an empty Bud close a window (plan R-P6). */
export function closeWindow(ctx: Ctx): void {
  const st = ctx.state;
  if (!isWindow(st.phase) || st.resume !== null) throw new EngineError(`No window to close in ${st.phase}.`);
  st.priority = null;
  st.passedBy = null;
  st.lastAdd = null;
  ctx.steps = 0;
  switch (st.phase) {
    case 'rustle':
      st.phase = 'declareAttackers';
      return;
    case 'brink':
      resolveCombatDamage(ctx);
      return;
    case 'dusk':
      cleanup(ctx);
      return;
  }
}

/**
 * After attackers are declared and their abilities are done (plan R-T4, R-T5): main2 if no
 * attacker is left; the block step if a legal block exists or the defender would be woken
 * there; otherwise straight to Brink. Skipping the step changes no outcome.
 */
export function afterAttacks(ctx: Ctx): void {
  const st = ctx.state;
  if (st.phase === 'ended') return;
  if (!st.combat || st.combat.attackers.length === 0) {
    enterMain2(ctx);
    return;
  }
  const defender = opponentOf(st.active);
  st.priority = null;
  st.passedBy = null;
  if (anyBlockPossible(st) || blockStepWakesIn(ctx, defender)) st.phase = 'declareBlockers';
  else openWindow(ctx, 'brink');
}

/** `blockStepWakes` inside an action: false for an assumed player, who is never evaluated (R-A5). */
function blockStepWakesIn(ctx: Ctx, p: PlayerId): boolean {
  if (isAssumed(ctx, p)) return false;
  ctx.opts.onOptionsCheck?.(p);
  return blockStepWakes(ctx.state, p, ctx.opts.stops);
}

// ---------------------------------------------------------------------------
// Unfurling (plan R-B4, R-D1, R-D2, R-P5)
// ---------------------------------------------------------------------------

/** The Stake N of a rite's nip effect, if any (a Stake Nip's nip is its only effect, R-N6). */
function stakeOf(effects: readonly Effect[] | undefined): number {
  for (const e of effects ?? []) if (e.kind === 'nip' && e.stake) return e.stake;
  return 0;
}

/** Unfurl the top item (plan R-B4), then settle and R-P5, unless a Stake choice paused it (R-N3). */
export function resolveTop(ctx: Ctx): void {
  const st = ctx.state;
  const item = st.bud.pop();
  if (!item) throw new EngineError('Nothing is budding.');
  st.lastAdd = null;
  st.freshEnemyBud = false;
  st.lastUnfurled = null;
  ctx.steps = 0;
  ctx.stakeOpened = false;
  switch (item.source.kind) {
    case 'card':
      unfurlCard(ctx, item, item.source.card);
      break;
    case 'spur':
      unfurlSpur(ctx, item, item.source);
      break;
    case 'trigger':
      unfurlAbility(ctx, item, item.source);
      break;
  }
  if (ctx.stakeOpened) return;
  settle(ctx);
  afterUnfurl(ctx);
}

function unfurlCard(ctx: Ctx, item: BudItem, card: CardInstance): void {
  const st = ctx.state;
  const def = getCardDef(card.defId);
  const p = item.controller;
  if (def.type === 'rite') {
    // Read the Fallen pile when the card lands: a wheel replaces the list meanwhile.
    const toFallen = (): void => {
      st.players[card.owner].graveyard.push(card);
    };
    if (item.target && (!def.target || !targetLegal(st, p, def.target, item.target))) {
      // R-D2: nothing happens (its untargeted riders included), no riteCast; the card falls.
      toFallen();
      ctx.emit({ type: 'dropped', id: item.id, player: p, defId: card.defId });
      ctx.log(`${def.name} drops: its target is gone.`);
      return;
    }
    ctx.emit({ type: 'unfurled', id: item.id, player: p, defId: card.defId });
    ctx.log(`${def.name} unfurls.`);
    // A Stake Nip goes to the Fallen pile first, so the prompt can name it after a reload (R-N3 step 1).
    const staking = stakeOf(def.effects) > 0;
    if (staking) toFallen();
    const src: Source = { controller: p, uid: card.uid, defId: card.defId, target: item.target, offeringPaid: item.offeringPaid };
    if (def.effects) resolveEffects(ctx, def.effects, src);
    if (ctx.stakeOpened) return;
    if (!staking) toFallen();
    // "After each rite you cast unfurls": Riteflare and riteCast (R-G2; inline until WP-05).
    if (st.phase !== 'ended') queueRiteCast(ctx, p);
    return;
  }
  ctx.emit({ type: 'unfurled', id: item.id, player: p, defId: card.defId });
  ctx.log(`${def.name} unfurls.`);
  // A spirit or talisman arrives as a new object, with a fresh uid (R-B4).
  const uid = ctx.newUid();
  const ps = st.players[p];
  if (def.type === 'spirit') {
    const sp = newSpirit(uid, card.defId, p, false, true);
    if (!ps.hasCastSpirit) {
      for (const e of relicEffects(st, p)) {
        if (e.kind === 'firstSpiritBuff') {
          sp.permPower += e.power;
          sp.permToughness += e.toughness;
          ctx.emit({ type: 'buff', uid, power: e.power, toughness: e.toughness });
        }
      }
    }
    ps.hasCastSpirit = true;
    ps.spirits.push(sp);
    ctx.emit({ type: 'spiritArrived', player: p, uid, defId: card.defId, fromUid: card.uid });
    queueAllyArrive(ctx, p, [uid]);
  } else {
    // Talismans arrive ready; they are not spirits (no firstSpiritBuff, no allyArrive).
    ps.talismans.push({ uid, defId: card.defId, owner: p, exhausted: false });
    ctx.emit({ type: 'talismanArrived', player: p, uid, defId: card.defId, fromUid: card.uid });
  }
  arrivalAbility(ctx, item, def, uid);
}

/**
 * The arrival ability of a spirit or talisman that just arrived. WP-03 keeps v0.2's timing: it
 * resolves at once, inside the unfurl (WP-05 makes it bud, R-G9). All or nothing: cast with no
 * legal target, or with a cast-time aim that is no longer legal (R-D1), none of it happens.
 */
function arrivalAbility(ctx: Ctx, item: BudItem, def: CardDef, uid: string): void {
  const st = ctx.state;
  if (!def.abilities || !hasTrigger(def, 'arrive')) return;
  if (def.target !== undefined && item.target === undefined) {
    ctx.log(`${def.name} has no target: its arrival ability does nothing.`);
    return;
  }
  if (def.target && item.target && !targetLegal(st, item.controller, def.target, item.target)) {
    ctx.log(`${def.name}'s ability drops: its target is gone.`);
    return;
  }
  const src: Source = { controller: item.controller, uid, defId: def.id, selfUid: uid, target: item.target };
  for (const ab of def.abilities) {
    if (st.phase === 'ended') return;
    if (ab.kind === 'trigger' && ab.on === 'arrive') resolveEffects(ctx, ab.effects, src);
  }
}

function unfurlSpur(ctx: Ctx, item: BudItem, src: Extract<BudItem['source'], { kind: 'spur' }>): void {
  const st = ctx.state;
  const def = getCardDef(src.defId);
  const ab = def.abilities?.[src.index];
  if (!ab || ab.kind !== 'spur') throw new EngineError(`${def.name} has no Spur at ${src.index}.`);
  if (item.target && (!ab.target || !targetLegal(st, item.controller, ab.target, item.target))) {
    ctx.emit({ type: 'dropped', id: item.id, player: item.controller, defId: src.defId });
    ctx.log(`${def.name}'s Spur drops: its target is gone.`);
    return;
  }
  ctx.emit({ type: 'unfurled', id: item.id, player: item.controller, defId: src.defId });
  ctx.log(`${def.name}'s Spur unfurls.`);
  // The effect happens even if the card has left play; `self` then selects nothing (R-S11).
  resolveEffects(ctx, ab.effects, { controller: item.controller, uid: src.uid, defId: src.defId, selfUid: src.uid, target: item.target });
}

/**
 * An ability item. None buds before WP-05 (abilities resolve inline); this minimal unfurl
 * serves hand-built states only and is replaced by WP-05's `resolveTriggerItem` (R-G10).
 */
function unfurlAbility(ctx: Ctx, item: BudItem, src: Extract<BudItem['source'], { kind: 'trigger' }>): void {
  const st = ctx.state;
  const name = budItemName(item);
  const spec = abilitySpec(item);
  if (item.target && (!spec || !targetLegal(st, item.controller, spec, item.target))) {
    ctx.emit({ type: 'dropped', id: item.id, player: item.controller, defId: src.defId });
    ctx.log(`${name} drops: its target is gone.`);
    return;
  }
  ctx.emit({ type: 'unfurled', id: item.id, player: item.controller, defId: src.defId });
  ctx.log(`${name} unfurls.`);
  if (src.builtin === 'thorns') {
    const victim = src.prick && findSpirit(st, src.prick.hit);
    if (!victim) return;
    victim.damage += 1;
    if (src.prick!.venom) victim.venomed = true;
    ctx.emit({ type: 'prick', uid: victim.uid, amount: 1 });
    ctx.emit({ type: 'damage', target: { kind: 'spirit', uid: victim.uid }, amount: 1, source: src.uid });
    ctx.log(`${cardName(src.defId)} pricks ${spiritLabel(victim, false)} for 1 damage (Nettle).`);
    return;
  }
  if (src.on === 'prick') return;
  resolveTrigger(ctx, {
    kind: src.on,
    sourceUid: src.uid,
    defId: src.defId,
    controller: item.controller,
    target: item.target,
    requirePresent: false,
    builtin: src.builtin === 'kindle' || src.builtin === 'perennial' ? src.builtin : undefined,
  });
}

/**
 * R-P5, after an unfurl and its settle: an empty Bud with `resume` set continues the step
 * (R-P11); a non-empty Bud, or an empty one in a window, gives AP the say; an empty Bud in a
 * free step lets the phase actor act freely again.
 */
export function afterUnfurl(ctx: Ctx): void {
  const st = ctx.state;
  if (st.phase === 'ended') return;
  if (st.bud.length === 0 && st.resume !== null) {
    const step = st.resume;
    st.resume = null;
    st.priority = null;
    st.passedBy = null;
    resumeStep(ctx, step);
    return;
  }
  if (st.bud.length > 0 || isWindow(st.phase)) {
    st.priority = st.active;
    st.passedBy = null;
    return;
  }
  st.priority = null;
  st.passedBy = null;
}

/**
 * Continue the step a trigger-only say interrupted (plan R-P11). Nothing sets `resume` before
 * WP-05 (abilities resolve inline), so in WP-03 this runs only for hand-built states.
 */
export function resumeStep(ctx: Ctx, step: ResumeStep): void {
  switch (step) {
    case 'draw':
      dawnDraw(ctx);
      return;
    case 'blocks':
      afterAttacks(ctx);
      return;
    case 'damage2':
      finishCombatDamage(ctx);
      return;
    case 'main2':
      enterMain2(ctx);
      return;
    case 'cleanup':
      cleanup(ctx);
      return;
  }
}

// ---------------------------------------------------------------------------
// Nips and the Stake (plan R-N1–R-N3)
// ---------------------------------------------------------------------------

/** Take `item` out of the Bud without effect (R-N2): a card goes to its owner's Fallen pile. */
function removeNipped(ctx: Ctx, item: BudItem, by: PlayerId): void {
  const st = ctx.state;
  st.bud = st.bud.filter((b) => b !== item);
  if (item.source.kind === 'card') st.players[item.source.card.owner].graveyard.push(item.source.card);
  ctx.emit({ type: 'nipped', id: item.id, by, defId: budItemDefId(item) });
}

/** The controller pays the Stake (R-N3 steps 3 and 5): pool first, then the planner. */
function stakePaid(ctx: Ctx, item: BudItem, amount: number, look: readonly Cost[]): void {
  const x = item.controller;
  const ps = ctx.state.players[x];
  const plan = planPoolFirst(ps, amount, look);
  if (!plan) throw new IllegalActionError(REASONS.energy);
  spend(ps, plan);
  ctx.emit({ type: 'staked', id: item.id, player: x, amount });
  ctx.log(`${x === 'player' ? 'You stake' : 'Enemy stakes'} ${amount}: ${budItemName(item)} keeps budding.`);
}

/** The Stake is not paid (R-N3 steps 2 and 5): the item is nipped. */
function stakeDeclined(ctx: Ctx, item: BudItem, amount: number, by: PlayerId, cannot: boolean): void {
  const x = item.controller;
  const name = budItemName(item);
  if (x === 'player') ctx.log(`You ${cannot ? "can't" : "don't"} stake ${amount}: Enemy nips ${name}.`);
  else ctx.log(`Enemy doesn't stake ${amount}: you nip ${name}.`);
  ctx.emit({ type: 'stakeDeclined', id: item.id, player: x, amount });
  removeNipped(ctx, item, by);
}

/**
 * The `nip` effect (R-N1–R-N3), called by `applyEffect` with the Nip's source. Without a stake
 * the target item is nipped. With `stake: N`: a controller who can't pay has it nipped at once;
 * an assumed controller pays (planner with an empty look-ahead, so no hidden hand is read);
 * otherwise the `stake` choice opens and the Nip's unfurl pauses (`ctx.stakeOpened`).
 */
export function nipEffect(ctx: Ctx, eff: Extract<Effect, { kind: 'nip' }>, src: Source): void {
  const st = ctx.state;
  const t = src.target;
  if (!t || t.kind !== 'bud') return;
  const item = st.bud.find((b) => b.id === t.id);
  if (!item) return;
  const by = src.controller;
  const n = eff.stake ?? 0;
  if (n <= 0) {
    ctx.log(`${does(by, 'nip')} ${budItemName(item)}.`);
    removeNipped(ctx, item, by);
    return;
  }
  const x = item.controller;
  if (!canPayCost(st, x, { generic: n, pips: [] })) {
    stakeDeclined(ctx, item, n, by, true);
    return;
  }
  if (isAssumed(ctx, x)) {
    stakePaid(ctx, item, n, []);
    return;
  }
  const choice: Choice = { kind: 'stake', player: x, id: item.id, amount: n, by, nipUid: src.uid, nipDefId: src.defId };
  st.choices = [...st.choices, choice];
  ctx.emit({ type: 'choice', choice });
  ctx.stakeOpened = true;
}

/** The rest of a Stake Nip's unfurl after the answer (R-N3 step 6): riteCast for `by`, settle, R-P5. */
export function finishNipUnfurl(ctx: Ctx, by: PlayerId): void {
  const st = ctx.state;
  ctx.stakeOpened = false;
  ctx.steps = 0;
  if (st.phase !== 'ended') queueRiteCast(ctx, by);
  settle(ctx);
  afterUnfurl(ctx);
}

// ---------------------------------------------------------------------------
// Auto-pass (plan R-A1)
// ---------------------------------------------------------------------------

/** Does `h`, holding the say, get to decide (stop) rather than pass at once? (R-A1 `wakes`) */
function wakes(ctx: Ctx, h: PlayerId): boolean {
  const st = ctx.state;
  const options = (): boolean => {
    ctx.opts.onOptionsCheck?.(h);
    return hasOptions(st, h);
  };
  if (h === 'enemy') return options() && !aiPassesAtOnce(st);
  const stops = ctx.opts.stops;
  if (!stops) return options();
  if (stops.tillDawn && st.active === 'enemy') return false;
  return (options() && shouldWake(st, stops)) || rakeStop(st);
}

/**
 * After every action (plan R-A1): assumed choices are answered and passes are made for every
 * player who is assumed or wouldn't be woken, until a choice of a non-assumed player is open,
 * someone is woken, play rests in a free step, or the duel ends.
 */
export function autoAdvance(ctx: Ctx): void {
  const st = ctx.state;
  for (;;) {
    if (st.phase === 'ended') return;
    const choice = st.choices[0];
    if (choice) {
      if (!isAssumed(ctx, choice.player)) return;
      if (++ctx.passes > MAX_AUTO_PASSES) throw new EngineError(`autoAdvance: over ${MAX_AUTO_PASSES} steps in one action.`);
      answerChoice(ctx, assumedAnswer(st, choice));
      continue;
    }
    const h = st.priority;
    if (h === null) return;
    if (!isAssumed(ctx, h) && wakes(ctx, h)) return;
    if (++ctx.passes > MAX_AUTO_PASSES) throw new EngineError(`autoAdvance: over ${MAX_AUTO_PASSES} passes in one action.`);
    doPass(ctx, h);
  }
}
