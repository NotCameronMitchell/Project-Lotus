/**
 * Responses and choices (plan 4.2, 4.2b): what the AI does when it holds the say, and how it
 * answers its own `order`, `aim` and `stake` choices (R-P10).
 *
 * Every decision here is a pure function of the planning view, the AI's own hand and its
 * reseeded RNG. It lists legal actions only for its own seat, never evaluates the human's
 * options, and scores quiet states from `sim()` (`assumePass: 'both'`, R-A5) under fixed
 * sim caps (`limits.ts`), so the same position always gives the same answer and the same
 * sim count, however long anyone took.
 *
 * The moment decides the rule (4.2's table):
 *  - an ability on top: its own → pass, 0 sims; an enemy one that harms neither its spirits
 *    nor its life → pass, 0 sims; a harmful one → protect, pump or nip it (The Bell Left Unrung);
 *  - an enemy card or Spur on top → nip, protect or pump; its own card or Spur → pass;
 *  - trigger-only says (`resume` set) use only those Bud rows, never the window rows;
 *  - empty Bud: Rustle defending (greedy attack prediction), Rustle attacking (clear a
 *    blocker), Brink (pumps, protection, removal), the enemy's Dusk (Spurs, Windsown spirits,
 *    draw, removal worth its card) and its own Dusk (free Spurs);
 *  - the block step's ambush (Windsown spirits as blockers, removal on an attacker) before
 *    `chooseBlocks`.
 * An answer is used only if it beats passing by the style's margin; a Nip also needs a swing of
 * at least NIP_SWING, or the item would kill the AI, or it aims at the AI's best spirit.
 */
import { canAttack, canPayCost, copyKey, couldBlock, findSpirit, getCardDef, getLegalActions, harmsLife, harmsSide, opponentOf, targetLegal } from '../engine';
import type { Action, BudItem, Choice, DuelState, Effect, PlayerId, TargetRef } from '../engine';
import { clash, modelBlocks, unitOf } from './combat';
import { evaluate, holdValue, type EvalCtx } from './eval';
import { MAX_RESPONSE_CANDIDATES, NIP_SWING, ORDER_MARGIN, RESPONSE_MARGIN, STAKE_MARGIN, type Limits } from './limits';
import { castEffects, isHarmful, playInfo, rankTarget, type PlayInfo } from './main';
import { Budget, settleQuiet, sim } from './sim';

/**
 * Which rule decided (the decision trace's row, plan 4.5). Say rows: `own-ability`,
 * `harmless-ability`, `harmful-ability`, `enemy-item`, `own-item`, `rustle-defend`,
 * `rustle-attack`, `brink`, `enemy-dusk`, `own-dusk`, `say`; choice rows: `order`, `aim`,
 * `stake`; step rows (index.ts): `ambush`, `mulligan`, `main`, `attack`, `block`.
 */
export type Row = string;

export interface Decision {
  action: Action;
  row: Row;
}

/** Free value at a Dusk (plan 4.2): a Spur or a Windsown spirit is used if it gains this much. */
const DUSK_GAIN = 0.2;

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------

/** What a candidate does, for the moment's filter. */
type Kind = 'nip' | 'help' | 'harm' | 'spirit' | 'draw' | 'spur';

const HELPFUL = (e: Effect): boolean =>
  (e.kind === 'buff' && e.power >= 0 && e.toughness >= 0 && e.power + e.toughness > 0) || e.kind === 'grantKeyword' || e.kind === 'heal';

function kindsOf(info: PlayInfo): Set<Kind> {
  const out = new Set<Kind>();
  if (info.effects.some((e) => e.kind === 'nip')) {
    out.add('nip');
    return out;
  }
  if (info.spur) out.add('spur');
  else if (info.def.type === 'spirit') out.add('spirit');
  for (const e of info.effects) {
    if (isHarmful(e)) out.add('harm');
    else if (HELPFUL(e)) out.add('help');
    else if (e.kind === 'draw') out.add('draw');
  }
  return out;
}

interface Cand {
  action: Action;
  info: PlayInfo;
  kinds: Set<Kind>;
  /** Pre-simulation order: Nips on the top item, then answers that touch the focus, then value. */
  pre: number;
}

interface CandOpts {
  /** Kinds this moment allows. */
  allow: ReadonlySet<Kind>;
  /** The top item a Nip may hit (only the top, plan 4.2). */
  nipTop?: BudItem;
  /** Spirits the answer is about: my threatened spirits (to help), enemy combatants (to harm). */
  focus?: ReadonlySet<string>;
  /** Extra per-candidate filter. */
  keep?: (c: Cand) => boolean;
}

/** The effects of a play that use its chosen target. */
const targeted = (effs: readonly Effect[]): Effect[] => effs.filter((e) => 'to' in e && e.to === 'target');

/**
 * At most MAX_RESPONSE_CANDIDATES − 1 plays (pass is the last candidate): each castable card or
 * usable Spur of the allowed kinds, with its best target by `chooseCast`'s target scorer
 * (`rankTarget`), the focus spirits first. Copies of one card share one candidate.
 */
function candidates(state: DuelState, me: PlayerId, opts: CandOpts): Cand[] {
  const best = new Map<string, { c: Cand; rank: number }>();
  const keys: string[] = [];
  for (const a of getLegalActions(state, me)) {
    if (a.type !== 'cast' && a.type !== 'spur') continue;
    const info = playInfo(state, me, a);
    if (!info) continue;
    const kinds = kindsOf(info);
    if (![...kinds].some((k) => opts.allow.has(k))) continue;
    const t = a.target;
    if (kinds.has('nip')) {
      if (!opts.nipTop || t?.kind !== 'bud' || t.id !== opts.nipTop.id) continue;
    } else if (t?.kind === 'bud') {
      continue;
    }
    const key = a.type === 'cast' ? info.def.id : `spur:${info.def.id}:${a.index}`;
    const effs = targeted(info.effects);
    const harmful = effs.some(isHarmful);
    const onFocus = t?.kind === 'spirit' && !!opts.focus?.has(t.uid) && (findSpirit(state, t.uid)?.owner === me) !== harmful;
    const rank = rankTarget(state, me, effs, t) + (onFocus ? 500 : 0);
    const c: Cand = {
      action: a,
      info,
      kinds,
      pre: (kinds.has('nip') ? 1000 : 0) + (onFocus ? 500 : 0) + (info.spur ? 1 : holdValue(info.def)),
    };
    if (opts.keep && !opts.keep(c)) continue;
    const prev = best.get(key);
    if (!prev) {
      keys.push(key);
      best.set(key, { c, rank });
    } else if (rank > prev.rank) {
      best.set(key, { c, rank });
    }
  }
  return keys
    .map((k) => best.get(k)!.c)
    .map((c, i) => ({ c, i }))
    .sort((x, y) => y.c.pre - x.c.pre || x.i - y.i)
    .slice(0, MAX_RESPONSE_CANDIDATES - 1)
    .map((x) => x.c);
}

// ---------------------------------------------------------------------------
// The say
// ---------------------------------------------------------------------------

const pass = (me: PlayerId): Action => ({ type: 'pass', player: me });

const HELP_KINDS: ReadonlySet<Kind> = new Set(['nip', 'help']);
const NIP_ONLY: ReadonlySet<Kind> = new Set(['nip']);
const BRINK_KINDS: ReadonlySet<Kind> = new Set(['help', 'harm']);
const RUSTLE_DEFEND_KINDS: ReadonlySet<Kind> = new Set(['harm', 'spirit']);
const RUSTLE_ATTACK_KINDS: ReadonlySet<Kind> = new Set(['harm']);
const ENEMY_DUSK_KINDS: ReadonlySet<Kind> = new Set(['spur', 'spirit', 'draw', 'harm']);
const OWN_DUSK_KINDS: ReadonlySet<Kind> = new Set(['spur']);
const AMBUSH_KINDS: ReadonlySet<Kind> = new Set(['spirit', 'harm']);

/** Decide with the say (plan 4.2). `state` is the planning view; `ctx.me` holds the say. */
export function decideResponse(state: DuelState, ctx: EvalCtx, lim: Limits): Decision {
  const me = ctx.me;
  const opp = opponentOf(me);
  const top = state.bud[state.bud.length - 1];
  if (top) return answerTop(state, ctx, lim, top);
  // Trigger-only says use only the Bud rows (R-P11): with nothing budding there is nothing to answer.
  if (state.resume !== null) return { action: pass(me), row: 'say' };
  const margin = RESPONSE_MARGIN[ctx.style];
  switch (state.phase) {
    case 'rustle':
      if (state.active === opp) return rustleDefence(state, ctx, lim);
      return respond(state, ctx, lim, 'rustle-attack', { allow: RUSTLE_ATTACK_KINDS }, margin);
    case 'brink':
      return respond(state, ctx, lim, 'brink', { allow: BRINK_KINDS, focus: combatants(state) }, margin);
    case 'dusk':
      if (state.active === opp) {
        // Removal only if its target is worth at least the card (a Spur costs no card).
        const keep = (c: Cand): boolean => {
          if (!c.kinds.has('harm') || c.info.spur || c.kinds.has('spirit')) return true;
          const t = (c.action as { target?: TargetRef }).target;
          if (t?.kind !== 'spirit') return false;
          const sp = findSpirit(state, t.uid);
          return !!sp && sp.owner === opp && unitOf(state, t.uid).value >= holdValue(c.info.def);
        };
        return respond(state, ctx, lim, 'enemy-dusk', { allow: ENEMY_DUSK_KINDS, keep }, DUSK_GAIN);
      }
      return respond(state, ctx, lim, 'own-dusk', { allow: OWN_DUSK_KINDS }, DUSK_GAIN);
    default:
      return { action: pass(me), row: 'say' };
  }
}

/** The Bud rows (plan 4.2), by the top item. */
function answerTop(state: DuelState, ctx: EvalCtx, lim: Limits, top: BudItem): Decision {
  const me = ctx.me;
  if (top.controller === me) return { action: pass(me), row: top.source.kind === 'trigger' ? 'own-ability' : 'own-item' };
  const ability = top.source.kind === 'trigger';
  // A harmless enemy ability is passed at once, even with an ability Nip in hand (R-A1's public rule).
  if (ability && !harmsSide(state, top, me) && !harmsLife(state, top, me)) return { action: pass(me), row: 'harmless-ability' };
  const focus = threatened(state, top, me);
  if (state.phase === 'brink' && !state.resume) for (const uid of combatants(state)) focus.add(uid);
  // An enemy spirit or talisman card does its harm through its arrival ability, which buds aimed
  // at the cast-time target and gets its own say: protect then, when protection makes it drop
  // (R-D1), not now, when it would only re-aim at another spirit. Now only a Nip answers it.
  const permanent = top.source.kind === 'card' && getCardDef(top.source.card.defId).type !== 'rite';
  const allow = permanent ? NIP_ONLY : HELP_KINDS;
  return respond(state, ctx, lim, ability ? 'harmful-ability' : 'enemy-item', { allow, nipTop: top, focus }, RESPONSE_MARGIN[ctx.style]);
}

/** My spirits an item aims at or pricks. */
function threatened(state: DuelState, item: BudItem, me: PlayerId): Set<string> {
  const out = new Set<string>();
  const src = item.source;
  if (src.kind === 'trigger' && src.prick && findSpirit(state, src.prick.hit)?.owner === me) out.add(src.prick.hit);
  const t = item.target;
  if (t?.kind === 'spirit' && findSpirit(state, t.uid)?.owner === me) out.add(t.uid);
  return out;
}

/** Spirits in combat (attackers and blockers), both sides. */
function combatants(state: DuelState): Set<string> {
  const out = new Set<string>();
  const c = state.combat;
  if (!c) return out;
  for (const a of c.attackers) out.add(a);
  for (const b of Object.keys(c.blocks)) out.add(b);
  return out;
}

/** My most valuable spirit (what a Nip protects regardless of the swing), or null. */
function bestSpirit(state: DuelState, me: PlayerId): string | null {
  let best: string | null = null;
  let bestV = -Infinity;
  for (const sp of state.players[me].spirits) {
    const v = unitOf(state, sp.uid).value;
    if (v > bestV) {
      bestV = v;
      best = sp.uid;
    }
  }
  return best;
}

/**
 * Score pass and each candidate on its quiet outcome and take the best play if it beats pass
 * by `threshold` (and a Nip passes the Nip test). `outcome` turns a quiet state into a score
 * (Rustle defending plays the predicted attack first).
 */
function respond(
  state: DuelState,
  ctx: EvalCtx,
  lim: Limits,
  row: Row,
  opts: CandOpts,
  threshold: number,
  outcome?: (s: DuelState, budget: Budget) => number,
): Decision {
  const me = ctx.me;
  const cands = candidates(state, me, opts);
  if (cands.length === 0) return { action: pass(me), row };
  const budget = new Budget(lim.responseBudget);
  const score = (s: DuelState | null): number => (!s ? -Infinity : outcome ? outcome(s, budget) : evaluate(s, ctx));
  const passState = settleQuiet(state, budget);
  if (!passState) return { action: pass(me), row };
  const base = score(passState);
  const opp = opponentOf(me);
  const lethal = passState.phase === 'ended' && passState.winner === opp;
  const top = opts.nipTop;
  const best = top ? bestSpirit(state, me) : null;
  const aimsAtBest =
    !!top && !!best && ((top.target?.kind === 'spirit' && top.target.uid === best) || (top.source.kind === 'trigger' && top.source.prick?.hit === best));
  let pick: Cand | null = null;
  let pickV = -Infinity;
  for (const c of cands) {
    if (budget.exhausted) break;
    const v = score(sim(state, c.action, budget));
    const gain = v - base;
    if (gain < threshold) continue;
    if (c.kinds.has('nip') && !(gain >= NIP_SWING || lethal || aimsAtBest)) continue;
    if (v > pickV + 1e-9) {
      pick = c;
      pickV = v;
    }
  }
  return { action: pick ? pick.action : pass(me), row };
}

/**
 * Rustle, defending (plan 4.2): an answer is used only if it prevents an attack worth more
 * than the card. The attack is predicted greedily, with no sims on the human's hand and no
 * `planAttack`: every spirit of theirs that can attack and survives my best single block
 * (or can't be blocked at all) attacks; I block it by the one-to-one model.
 */
function rustleDefence(state: DuelState, ctx: EvalCtx, lim: Limits): Decision {
  const me = ctx.me;
  const opp = opponentOf(me);
  const outcome = (s: DuelState, budget: Budget): number => {
    if (s.phase !== 'declareAttackers' || s.active !== opp || s.priority !== null) return evaluate(s, ctx);
    const attackers = predictAttackers(s, opp, me);
    const s2 = sim(s, { type: 'declareAttackers', player: opp, attackers }, budget);
    if (!s2) return evaluate(s, ctx);
    if (s2.phase !== 'declareBlockers' || s2.priority !== null || s2.choices.length > 0) return evaluate(s2, ctx);
    const s3 = sim(s2, { type: 'declareBlockers', player: me, blocks: modelBlocks(s2, me, ctx.w) }, budget);
    return evaluate(s3 ?? s2, ctx);
  };
  return respond(state, ctx, lim, 'rustle-defend', { allow: RUSTLE_DEFEND_KINDS }, RESPONSE_MARGIN[ctx.style], outcome);
}

/**
 * The greedy attack prediction (plan 4.2): `attacker`'s spirits that can attack now and that
 * none of `defender`'s spirits would kill blocking alone. Public board only.
 */
export function predictAttackers(state: DuelState, attacker: PlayerId, defender: PlayerId): string[] {
  const out: string[] = [];
  const mine = state.players[defender].spirits;
  for (const x of state.players[attacker].spirits) {
    if (!canAttack(state, x.uid)) continue;
    const ux = unitOf(state, x.uid);
    let stopped = false;
    for (const b of mine) {
      if (!couldBlock(state, b.uid, x.uid)) continue;
      if (clash(ux, unitOf(state, b.uid)).attackerDies) {
        stopped = true;
        break;
      }
    }
    if (!stopped) out.push(x.uid);
  }
  return out;
}

/**
 * The block step's ambush (plan 4.2): before declaring, a Windsown spirit cast as an extra
 * blocker or removal on an attacker, if it beats blocking now by the margin. Both sides of the
 * comparison block by the one-to-one model; the real blocks then come from `chooseBlocks`.
 * Null = declare blocks now.
 */
export function decideAmbush(state: DuelState, ctx: EvalCtx, lim: Limits): Action | null {
  const me = ctx.me;
  if (!state.combat || state.combat.attackers.length === 0) return null;
  const attackers = new Set(state.combat.attackers);
  const cands = candidates(state, me, { allow: AMBUSH_KINDS, focus: attackers });
  if (cands.length === 0) return null;
  const budget = new Budget(lim.responseBudget);
  const blocked = (s: DuelState | null): number => {
    if (!s) return -Infinity;
    if (s.phase !== 'declareBlockers' || s.priority !== null || s.choices.length > 0) return evaluate(s, ctx);
    const s2 = sim(s, { type: 'declareBlockers', player: me, blocks: modelBlocks(s, me, ctx.w) }, budget);
    return evaluate(s2 ?? s, ctx);
  };
  const base = blocked(state);
  const margin = RESPONSE_MARGIN[ctx.style];
  let pick: Action | null = null;
  let pickV = -Infinity;
  for (const c of cands) {
    if (budget.exhausted) break;
    const v = blocked(sim(state, c.action, budget));
    if (v - base >= margin && v > pickV + 1e-9) {
      pick = c.action;
      pickV = v;
    }
  }
  return pick;
}

// ---------------------------------------------------------------------------
// Choices (plan 4.2b)
// ---------------------------------------------------------------------------

/** Answer an open choice of `ctx.me` (R-P10) by its kind. */
export function decideChoice(state: DuelState, choice: Choice, ctx: EvalCtx, lim: Limits): Decision {
  switch (choice.kind) {
    case 'order':
      return { action: orderOwnTriggers(state, choice, ctx, new Budget(lim.orderBudget)), row: 'order' };
    case 'aim':
      return { action: chooseAim(state, choice, ctx, new Budget(lim.aimBudget)), row: 'aim' };
    case 'stake':
      return { action: decideStake(state, choice, ctx, new Budget(lim.stakeBudget)), row: 'stake' };
  }
}

/** All orders of `n` rows, the identity first (lexicographic). */
function permutations(n: number): number[][] {
  const out: number[][] = [];
  const walk = (prefix: number[], rest: number[]): void => {
    if (rest.length === 0) {
      out.push(prefix);
      return;
    }
    for (let i = 0; i < rest.length; i++) walk([...prefix, rest[i]], [...rest.slice(0, i), ...rest.slice(i + 1)]);
  };
  walk([], Array.from({ length: n }, (_, i) => i));
  return out;
}

/**
 * An `order` choice (R-G8, plan 4.2b). Rows are the batch with identical copies kept together.
 * The pre-filled R-G7 order is the default; with 2–4 distinct rows every other order of the
 * rows is scored too (at most `orderBudget` sims, the default included) and one is used only
 * if it beats the default by ORDER_MARGIN. With 1 row, or 5 or more, the default at once.
 */
export function orderOwnTriggers(state: DuelState, choice: Extract<Choice, { kind: 'order' }>, ctx: EvalCtx, budget: Budget): Action {
  const me = ctx.me;
  const dflt: Action = { type: 'orderTriggers', player: me, ids: choice.ids.slice() };
  const rows: string[][] = [];
  const rowOf = new Map<string, number>();
  for (const id of choice.ids) {
    const item = state.bud.find((b) => b.id === id);
    const key = (item && copyKey(item)) ?? `id:${id}`;
    const r = rowOf.get(key);
    if (r === undefined) {
      rowOf.set(key, rows.length);
      rows.push([id]);
    } else {
      rows[r].push(id);
    }
  }
  if (rows.length < 2 || rows.length > 4) return dflt;
  const scoreOf = (ids: string[]): number => {
    const s = sim(state, { type: 'orderTriggers', player: me, ids }, budget);
    return s ? evaluate(s, ctx) : -Infinity;
  };
  const base = scoreOf(choice.ids.slice());
  const dkey = choice.ids.join(',');
  let best: string[] | null = null;
  let bestV = -Infinity;
  for (const perm of permutations(rows.length)) {
    if (budget.exhausted) break;
    const ids = perm.flatMap((i) => rows[i]);
    if (ids.join(',') === dkey) continue;
    const v = scoreOf(ids);
    if (v > bestV + 1e-9) {
      bestV = v;
      best = ids;
    }
  }
  return best && bestV >= base + ORDER_MARGIN ? { type: 'orderTriggers', player: me, ids: best } : dflt;
}

/**
 * An `aim` choice (R-G9, plan 4.2b): the cast-time target scorer applied to the remaining legal
 * targets, the best-ranked `aimBudget` of them scored by simulation; ties take the first in list
 * order. One legal target: no sims.
 */
export function chooseAim(state: DuelState, choice: Extract<Choice, { kind: 'aim' }>, ctx: EvalCtx, budget: Budget): Action {
  const me = ctx.me;
  const item = state.bud.find((b) => b.id === choice.id);
  const def = item?.source.kind === 'trigger' ? getCardDef(item.source.defId) : null;
  const spec = def?.target;
  const legal = choice.targets.map((t, i) => ({ t, i })).filter(({ t }) => !spec || targetLegal(state, me, spec, t));
  const answer = (t: TargetRef): Action => ({ type: 'aim', player: me, id: choice.id, target: t });
  if (legal.length === 0) return answer(choice.targets[0]);
  if (legal.length === 1) return answer(legal[0].t);
  const effs = def ? targeted(castEffects(def)) : [];
  const ranked = legal
    .map((x) => ({ ...x, r: rankTarget(state, me, effs, x.t) }))
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .slice(0, budget.limit);
  let best = ranked[0];
  let bestV = -Infinity;
  for (const x of ranked) {
    if (budget.exhausted) break;
    const s = sim(state, answer(x.t), budget);
    const v = s ? evaluate(s, ctx) : -Infinity;
    if (v > bestV + 1e-9 || (Math.abs(v - bestV) <= 1e-9 && x.i < best.i)) {
      best = x;
      bestV = v;
    }
  }
  return answer(best.t);
}

/**
 * A `stake` choice (R-N3, plan 4.2b): pay iff paying beats declining by the style's Stake
 * margin. The held-options term of `evaluate` counts the Windsown cards the energy would
 * otherwise carry, so a held lethal card keeps the energy. If it can't pay (the engine never
 * asks then), decline without a sim.
 */
export function decideStake(state: DuelState, choice: Extract<Choice, { kind: 'stake' }>, ctx: EvalCtx, budget: Budget): Action {
  const me = ctx.me;
  const decline: Action = { type: 'stake', player: me, pay: false };
  if (!canPayCost(state, me, { generic: choice.amount, pips: [] })) return decline;
  const payAction: Action = { type: 'stake', player: me, pay: true };
  const paid = sim(state, payAction, budget);
  const declined = sim(state, decline, budget);
  if (!paid) return decline;
  if (!declined) return payAction;
  return evaluate(paid, ctx) - evaluate(declined, ctx) >= STAKE_MARGIN[ctx.style] ? payAction : decline;
}
