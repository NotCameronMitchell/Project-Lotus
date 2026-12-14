/**
 * Abilities on the Bud (plan 1.7, R-G2–R-G13; WP-05).
 *
 * Every triggered ability of a card buds: it is collected into `Ctx.pending` when its
 * event happens (the collectors below, in v0.2's queue order, R-G5 step 1), and the last
 * part of every settle (`flushTriggers`) aims it (R-G9), orders each player's batch (R-G7,
 * R-G8, or an `order` choice) and puts AP's batch on the Bud, then NAP's (R-G6). Nothing
 * resolves from the queue any more: an ability unfurls like any Bud item, after two passes
 * (`resolveTriggerItem`, R-G10).
 *
 * The quiet context of the Glimpse is the one exception: there `flushTriggers` resolves the
 * collected abilities at once, in the order they would unfurl from the Bud (2.2).
 *
 * Also here: the R-A3 / R-A1 harm tests (`harmsSide`, `harmsLife`, `aiPassesAtOnce`) and the
 * copy key of Wide awake's copy rule. All queries are pure and read only public state.
 */
import { isAssumed, targetLegal, targetsForSpec } from './bud';
import { getCardDef } from './db';
import {
  budItemName,
  cardName,
  Ctx,
  gainLife,
  hasTrigger,
  poss,
  refLabel,
  resolveEffects,
  settle,
  spiritLabel,
  type Source,
} from './resolve';
import { KEYWORD_INFO, MAX_TRIGGERS_PER_TURN, opponentOf } from './types';
import type { BudItem, CardDef, Choice, DuelState, Effect, PlayerId, Selector, TargetRef, TargetSpec, TriggerKind } from './types';
import { computeStats, findSpirit, hasKeyword } from './views';

/** A collected ability waiting for the next flush (plan 2.1; `requirePresent` is gone, R-G10). */
export interface PendingTrigger {
  kind: TriggerKind | 'prick';
  /** The ability's source: its spirit or talisman (for fall and Perennial, the fallen card's uid). */
  sourceUid: string;
  defId: string;
  controller: PlayerId;
  /** kindle = Riteflare (kind riteCast), perennial = Perennial (kind fall), thorns = a Nettle prick (kind prick). */
  builtin?: 'kindle' | 'perennial' | 'thorns';
  /** An arrival ability's cast-time aim (R-G4); absent when the card was cast with no target. */
  aim?: TargetRef;
  /** A Nettle prick: the spirit it hits and its Nettle spirit's Blightsting and Heartsap at the blow (R-K4). */
  prick?: { hit: string; venom: boolean; heartsap: boolean };
}

type TriggerSource = Extract<BudItem['source'], { kind: 'trigger' }>;

// ---------------------------------------------------------------------------
// Collectors (R-G5 step 1, in v0.2's queue order)
// ---------------------------------------------------------------------------

interface Watcher {
  uid: string;
  defId: string;
}

/** `p`'s spirits (battlefield order), then talismans, that have a `kind` trigger. */
export function watchers(state: DuelState, p: PlayerId, kind: TriggerKind): Watcher[] {
  const out: Watcher[] = [];
  const ps = state.players[p];
  for (const s of ps.spirits) if (hasTrigger(getCardDef(s.defId), kind)) out.push(s);
  for (const t of ps.talismans) if (hasTrigger(getCardDef(t.defId), kind)) out.push(t);
  return out;
}

/** Collect the `kind` abilities of every watcher of `p` (spirits, then talismans), optionally skipping one uid. */
export function queueWatchers(ctx: Ctx, p: PlayerId, kind: TriggerKind, except?: string): void {
  for (const w of watchers(ctx.state, p, kind)) {
    if (w.uid === except) continue;
    ctx.pending.push({ kind, sourceUid: w.uid, defId: w.defId, controller: p });
  }
}

/** A spirit's or talisman's arrival ability, with its cast-time aim (R-B4, R-G4). */
export function queueArrive(ctx: Ctx, owner: PlayerId, uid: string, defId: string, aim?: TargetRef): void {
  if (!hasTrigger(getCardDef(defId), 'arrive')) return;
  ctx.pending.push({ kind: 'arrive', sourceUid: uid, defId, controller: owner, ...(aim ? { aim } : {}) });
}

/**
 * Spirits arrived under `owner`'s control together: collect allyArrive abilities (R-G3).
 * For each arrival (in order), each other spirit (battlefield order) then talisman of
 * `owner` with an allyArrive ability, once; spirits arriving together trigger each other.
 */
export function queueAllyArrive(ctx: Ctx, owner: PlayerId, arrived: readonly string[]): void {
  if (arrived.length === 0) return;
  const ws = watchers(ctx.state, owner, 'allyArrive');
  if (ws.length === 0) return;
  for (const a of arrived) {
    for (const w of ws) {
      if (w.uid === a) continue;
      ctx.pending.push({ kind: 'allyArrive', sourceUid: w.uid, defId: w.defId, controller: owner });
    }
  }
}

/** The allyFall watchers of both players, taken before anything falls (fall looks back, R-G5). */
export function allyFallWatchers(state: DuelState): Record<PlayerId, Watcher[]> {
  return { player: watchers(state, 'player', 'allyFall'), enemy: watchers(state, 'enemy', 'allyFall') };
}

/**
 * A spirit fell: its fall ability, then the allyFall abilities of its owner's other watchers
 * (taken at the moment of the fall), then its Perennial (not tokens).
 */
export function queueFall(
  ctx: Ctx,
  s: { uid: string; defId: string; owner: PlayerId; isToken: boolean },
  perennial: boolean,
  allyWatch: Record<PlayerId, Watcher[]>,
): void {
  if (hasTrigger(getCardDef(s.defId), 'fall')) ctx.pending.push({ kind: 'fall', sourceUid: s.uid, defId: s.defId, controller: s.owner });
  for (const w of allyWatch[s.owner]) {
    if (w.uid === s.uid) continue;
    ctx.pending.push({ kind: 'allyFall', sourceUid: w.uid, defId: w.defId, controller: s.owner });
  }
  if (perennial && !s.isToken) {
    ctx.pending.push({ kind: 'fall', sourceUid: s.uid, defId: s.defId, controller: s.owner, builtin: 'perennial' });
  }
}

/**
 * "After each rite you cast unfurls" (R-G2), once the rite's card is in the Fallen pile: for each
 * of `p`'s spirits in battlefield order, its Riteflare then its riteCast ability; then the riteCast
 * abilities of `p`'s talismans.
 */
export function queueRiteCast(ctx: Ctx, p: PlayerId): void {
  const ps = ctx.state.players[p];
  for (const s of ps.spirits) {
    const def = getCardDef(s.defId);
    if (hasKeyword(s, def, 'kindle')) ctx.pending.push({ kind: 'riteCast', sourceUid: s.uid, defId: s.defId, controller: p, builtin: 'kindle' });
    if (hasTrigger(def, 'riteCast')) ctx.pending.push({ kind: 'riteCast', sourceUid: s.uid, defId: s.defId, controller: p });
  }
  for (const t of ps.talismans) {
    if (hasTrigger(getCardDef(t.defId), 'riteCast')) ctx.pending.push({ kind: 'riteCast', sourceUid: t.uid, defId: t.defId, controller: p });
  }
}

/** A spirit's own attack or strike ability, if its card has one (R-T4, R-K5); the caller places it. */
export function queueOwn(kind: 'attack' | 'strike', uid: string, defId: string, owner: PlayerId): PendingTrigger | null {
  if (!hasTrigger(getCardDef(defId), kind)) return null;
  return { kind, sourceUid: uid, defId, controller: owner };
}

/**
 * The Nettle prick collector (R-K4): `thorny` was dealt combat damage by `victim` in this step.
 * One prick per hit; Blightsting and Heartsap are recorded at the blow (R-G10).
 */
export function prickTrigger(thorny: { uid: string; defId: string; owner: PlayerId }, venom: boolean, heartsap: boolean, victim: string): PendingTrigger {
  return {
    kind: 'prick',
    sourceUid: thorny.uid,
    defId: thorny.defId,
    controller: thorny.owner,
    builtin: 'thorns',
    prick: { hit: victim, venom, heartsap },
  };
}

// ---------------------------------------------------------------------------
// What an ability does (shared by ordering, harm tests and validation)
// ---------------------------------------------------------------------------

const KINDLE_EFFECTS: readonly Effect[] = [{ kind: 'buff', power: 1, toughness: 1, to: 'self', duration: 'turn' }];
const NONE: readonly Effect[] = [];

/** The effects an ability item resolves: its card's abilities of its kind, or a keyword's built-in. */
export function abilityEffects(src: { on: TriggerKind | 'prick'; defId: string; builtin?: string }): readonly Effect[] {
  if (src.builtin === 'kindle') return KINDLE_EFFECTS;
  if (src.builtin || src.on === 'prick') return NONE;
  const out: Effect[] = [];
  for (const ab of getCardDef(src.defId).abilities ?? []) if (ab.kind === 'trigger' && ab.on === src.on) out.push(...ab.effects);
  return out;
}

const usesSelector = (effects: readonly Effect[], sel: Selector): boolean =>
  effects.some((e) => 'to' in e && (e as { to?: unknown }).to === sel);

/**
 * The target spec of an ability that aims (R-G9): in v0.3 content only arrival abilities use the
 * `'target'` selector, and they aim with their card's `target` spec.
 */
export function aimSpec(src: { on: TriggerKind | 'prick'; defId: string; builtin?: string }): TargetSpec | undefined {
  if (src.builtin || src.on !== 'arrive') return undefined;
  const def = getCardDef(src.defId);
  if (!def.target) return undefined;
  return usesSelector(abilityEffects(src), 'target') ? def.target : undefined;
}

/** The trigger source of a Bud item, or null for cards and Spurs. */
const triggerOf = (item: BudItem): TriggerSource | null => (item.source.kind === 'trigger' ? item.source : null);

const refKey = (t: TargetRef | undefined): string =>
  !t ? '' : t.kind === 'player' ? `p:${t.player}` : t.kind === 'spirit' ? `s:${t.uid}` : `b:${t.id}`;

/**
 * The copy key of an ability item (R-A3, Wide awake): batch, source card, trigger kind (with its
 * builtin) and target. Items with equal keys are identical copies in one run (5.4a's "×N" row).
 * Null for cards and Spurs.
 */
export function copyKey(item: BudItem): string | null {
  const src = triggerOf(item);
  if (!src) return null;
  return `${item.batch}|${src.defId}|${src.on}|${src.builtin ?? ''}|${src.prick ? `h:${src.prick.hit}` : refKey(item.target)}`;
}

// ---------------------------------------------------------------------------
// Ordering (R-G7) and the skip rule (R-G8)
// ---------------------------------------------------------------------------

const GROUP_FRIENDLY: ReadonlySet<Selector> = new Set<Selector>(['allFriendlySpirits', 'otherFriendlySpirits']);

/** Gives a group of your spirits a buff (power and toughness >= 0) or a keyword. */
const groupPump = (effects: readonly Effect[]): boolean =>
  effects.some(
    (e) =>
      (e.kind === 'buff' && e.power >= 0 && e.toughness >= 0 && GROUP_FRIENDLY.has(e.to)) ||
      (e.kind === 'grantKeyword' && GROUP_FRIENDLY.has(e.to)),
  );

/**
 * R-G7's rank of an ability: 0 Perennial, 1 summons, 2 group pump, 3 everything else, 4 an
 * offering. (An ability that both summons and offers ranks as an offering: its cost goes last.)
 */
function orderRank(item: BudItem): number {
  const src = triggerOf(item);
  if (!src) return 3;
  if (src.builtin === 'perennial') return 0;
  const effects = abilityEffects(src);
  if (effects.some((e) => e.kind === 'sacrifice')) return 4;
  if (effects.some((e) => e.kind === 'summon')) return 1;
  if (groupPump(effects)) return 2;
  return 3;
}

/**
 * The default order of one player's batch (R-G7), in **unfurl order** (first = top of the Bud =
 * unfurls first): Perennial, abilities that summon, group pumps, everything else (collection
 * order, so strike before fall and arrival before allyArrive), offerings. Ties keep the input
 * (collection) order. Pure and deterministic.
 */
export function defaultTriggerOrder(_s: DuelState, items: readonly BudItem[]): BudItem[] {
  return items
    .map((item, i) => ({ item, i, r: orderRank(item) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.item);
}

/** R-G8 (a): identical copies of one card ability, untargeted, no offering, and `self`-free unless one source. */
function copiesFree(items: readonly BudItem[]): boolean {
  const first = triggerOf(items[0]);
  if (!first || first.builtin) return false;
  const effects = abilityEffects(first);
  if (usesSelector(effects, 'target') || effects.some((e) => e.kind === 'sacrifice')) return false;
  let oneSource = true;
  for (const it of items) {
    const src = triggerOf(it);
    if (!src || src.builtin || src.defId !== first.defId || src.on !== first.on) return false;
    if (src.uid !== first.uid) oneSource = false;
  }
  return oneSource || !(usesSelector(effects, 'self') || usesSelector(effects, 'otherFriendlySpirits'));
}

const SELF_OR_GROUP: ReadonlySet<Selector> = new Set<Selector>(['self', 'allFriendlySpirits', 'otherFriendlySpirits']);

/** One effect allowed in an independent batch (R-G8 (b)). */
function independentEffect(e: Effect): boolean {
  switch (e.kind) {
    case 'heal':
      return e.to === 'you' || SELF_OR_GROUP.has(e.to);
    case 'drain':
    case 'draw':
    case 'addEnergy':
    case 'summon':
      return true;
    case 'damage':
      return e.to === 'opponent';
    case 'buff':
      return e.power >= 0 && e.toughness >= 0 && SELF_OR_GROUP.has(e.to);
    case 'grantKeyword':
      return SELF_OR_GROUP.has(e.to);
    default:
      return false;
  }
}

/** R-G8 (b): Riteflare, Perennial, harmless pricks and untargeted additive abilities, under its four conditions. */
function independentFree(s: DuelState, items: readonly BudItem[]): boolean {
  const controller = items[0].controller;
  let draws = 0;
  let energy: string | null = null;
  let token: string | null = null;
  let summons = false;
  let groupGrants = false;
  const pricks = new Map<string, number>();
  for (const it of items) {
    const src = triggerOf(it);
    if (!src) return false;
    if (src.builtin === 'kindle' || src.builtin === 'perennial') continue;
    if (src.builtin === 'thorns') {
      if (!src.prick || src.prick.venom) return false;
      pricks.set(src.prick.hit, (pricks.get(src.prick.hit) ?? 0) + 1);
      continue;
    }
    if (src.on === 'prick') return false;
    const effects = abilityEffects(src);
    if (usesSelector(effects, 'target')) return false;
    for (const e of effects) {
      if (!independentEffect(e)) return false;
      if (e.kind === 'draw') draws += Math.max(0, e.amount);
      else if (e.kind === 'addEnergy') {
        const el = e.element ?? 'any';
        if (energy !== null && energy !== el) return false;
        energy = el;
      } else if (e.kind === 'summon') {
        if (token !== null && token !== e.token) return false;
        token = e.token;
        summons = true;
      } else if ((e.kind === 'buff' || e.kind === 'grantKeyword') && GROUP_FRIENDLY.has(e.to)) groupGrants = true;
    }
  }
  if (draws > s.players[controller].deck.length) return false;
  if (summons && (groupGrants || watchers(s, controller, 'allyArrive').length > 0)) return false;
  for (const [hit, n] of pricks) {
    const v = findSpirit(s, hit);
    if (v && !(n < computeStats(s, v).toughness - v.damage)) return false;
  }
  return true;
}

/**
 * Whether the order of one player's batch can't matter (R-G8): (a) identical copies, or (b)
 * independent additive abilities. A batch of fewer than two items is trivially order-free.
 * Pure; read by the flush (the sheet is skipped) and by the AI.
 */
export function orderFree(s: DuelState, items: readonly BudItem[]): boolean {
  if (items.length < 2) return true;
  return copiesFree(items) || independentFree(s, items);
}

// ---------------------------------------------------------------------------
// The flush (R-G5 step 2, R-G6, R-G9, R-G12)
// ---------------------------------------------------------------------------

/** A collected ability ready to bud: its item (id and batch set at push), and how it was aimed. */
interface Prepared {
  item: BudItem;
  /** Aimed automatically on a re-aim (one target left, or an assumed player's first target). */
  autoAimed: boolean;
  /** The legal targets of an `aim` choice (two or more, a non-assumed player). */
  aimChoice: TargetRef[] | null;
}

/** A short phrase for the "buds:" log line of an aimed ability (5.9: "deal 1 damage to your Elk in the Bracken"). */
function aimPhrase(effects: readonly Effect[], label: string): string {
  const e = effects.find((x) => 'to' in x && (x as { to?: unknown }).to === 'target');
  if (!e) return `aimed at ${label}`;
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  switch (e.kind) {
    case 'damage':
      return `deal ${e.amount} damage to ${label}`;
    case 'destroy':
      return `destroy ${label}`;
    case 'bounce':
      return `return ${label} to its owner's hand`;
    case 'exhaust':
      return `exhaust ${label}`;
    case 'heal':
      return `heal ${label} by ${e.amount}`;
    case 'buff':
      return `give ${label} ${sign(e.power)}/${sign(e.toughness)}${e.duration === 'turn' ? ' this turn' : ''}`;
    case 'grantKeyword':
      return `give ${label} ${KEYWORD_INFO[e.keyword].name}${e.duration === 'turn' ? ' this turn' : ''}`;
    default:
      return `aimed at ${label}`;
  }
}

/** An unpushed ability item (id and batch are set when it is pushed). */
function draftItem(t: PendingTrigger, target: TargetRef | undefined): BudItem {
  const source: TriggerSource = {
    kind: 'trigger',
    on: t.kind,
    uid: t.sourceUid,
    defId: t.defId,
    ...(t.builtin ? { builtin: t.builtin } : {}),
    ...(t.prick ? { prick: { ...t.prick } } : {}),
  };
  return { id: '', batch: '', controller: t.controller, source, ...(target ? { target } : {}) };
}

/**
 * Aim one collected ability (R-G9). Its cast-time aim binds while legal; otherwise the legal
 * targets minus its own source: none → it finds no target (null), one → aimed, several → an
 * assumed player takes the first, anyone else gets an `aim` choice.
 */
function prepare(ctx: Ctx, t: PendingTrigger): Prepared | null {
  const st = ctx.state;
  const spec = aimSpec({ on: t.kind, defId: t.defId, builtin: t.builtin });
  if (!spec) return { item: draftItem(t, undefined), autoAimed: false, aimChoice: null };
  if (t.aim && targetLegal(st, t.controller, spec, t.aim)) return { item: draftItem(t, t.aim), autoAimed: false, aimChoice: null };
  const legal = targetsForSpec(st, t.controller, spec).filter((r) => !(r.kind === 'spirit' && r.uid === t.sourceUid));
  if (legal.length === 0) {
    ctx.emit({ type: 'noTarget', player: t.controller, defId: t.defId });
    ctx.log(`${cardName(t.defId)}'s ability finds no target.`);
    return null;
  }
  if (legal.length === 1 || isAssumed(ctx, t.controller)) return { item: draftItem(t, legal[0]), autoAimed: true, aimChoice: null };
  return { item: draftItem(t, undefined), autoAimed: false, aimChoice: legal };
}

/** The per-turn valve (R-G12): from the 201st ability of a turn on, a collected ability fades. */
function passesValve(ctx: Ctx, t: PendingTrigger, counted: number): boolean {
  if (ctx.state.turnTriggers + counted < MAX_TRIGGERS_PER_TURN) return true;
  ctx.emit({ type: 'triggerFaded', player: t.controller, defId: t.defId });
  ctx.log(`The Bud can hold no more: ${cardName(t.defId)}'s ability fades.`);
  return false;
}

/**
 * The flush (R-G5 step 2): the last part of every settle. Splits the collected abilities by
 * controller, aims them (R-G9), and puts AP's batch on the Bud, then NAP's (R-G6), each in its
 * controller's order (R-G7), with an `order` choice for a batch of two or more that isn't
 * order-free and whose player isn't assumed (R-G8). Every item of one flush shares one batch
 * id. Emits `budAdded` per item and the choices' `choice` events, counts `turnTriggers` (the
 * valve, R-G12) and sets `freshEnemyBud` (R-A3). Returns the number of items put on the Bud.
 *
 * In the quiet Glimpse nothing buds: the abilities resolve at once, NAP's batch first, each in
 * R-G7 order, with assumed answers (2.2); it then returns 0.
 */
export function flushTriggers(ctx: Ctx): number {
  if (ctx.pending.length === 0) return 0;
  const pend = ctx.pending;
  ctx.pending = [];
  const st = ctx.state;
  if (st.phase === 'ended') return 0;
  const ap = st.active;
  const nap = opponentOf(ap);
  const byPlayer: Record<PlayerId, Prepared[]> = { player: [], enemy: [] };
  let counted = 0;
  for (const p of [ap, nap]) {
    for (const t of pend) {
      if (t.controller !== p) continue;
      const prep = prepare(ctx, t);
      if (!prep) continue;
      if (!passesValve(ctx, t, counted)) continue;
      counted++;
      byPlayer[p].push(prep);
    }
  }
  if (ctx.quiet) {
    resolveQuietly(ctx, byPlayer[nap], byPlayer[ap]);
    return 0;
  }

  // Order each batch (R-G7), then push AP's batch first so NAP's unfurls first (R-G6).
  const ordered: Record<PlayerId, Prepared[]> = { player: [], enemy: [] };
  const needsSheet: Record<PlayerId, boolean> = { player: false, enemy: false };
  for (const p of [ap, nap]) {
    const preps = byPlayer[p];
    const byItem = new Map(preps.map((x) => [x.item, x]));
    ordered[p] = defaultTriggerOrder(st, preps.map((x) => x.item)).map((it) => byItem.get(it)!);
    needsSheet[p] = preps.length >= 2 && !isAssumed(ctx, p) && !orderFree(st, preps.map((x) => x.item));
  }
  let batch = '';
  const pushed: Record<PlayerId, BudItem[]> = { player: [], enemy: [] };
  for (const p of [ap, nap]) {
    // Unfurl order is top first: push from the last to the first.
    for (let i = ordered[p].length - 1; i >= 0; i--) {
      const prep = ordered[p][i];
      const id = ctx.newBudId();
      if (!batch) batch = id;
      const item: BudItem = { ...prep.item, id, batch };
      st.bud.push(item);
      ctx.emit({ type: 'budAdded', item, player: p });
      const label = item.target ? refLabel(st, item.target) : '';
      ctx.log(`${budItemName(item)} buds${label ? `: ${aimPhrase(abilityEffects(item.source as TriggerSource), label)}` : ''}.`);
      if (prep.autoAimed && item.target) ctx.emit({ type: 'aimed', id, target: item.target });
      pushed[p].unshift(item);
      prep.item = item;
    }
  }
  const total = pushed.player.length + pushed.enemy.length;
  if (total === 0) return 0;
  st.turnTriggers += total;
  st.lastUnfurled = null;
  if (pushed.enemy.length > 0) st.freshEnemyBud = true;

  // Choices (R-P10): AP's before NAP's; for each player, its re-aims before its order.
  const opened: Choice[] = [];
  for (const p of [ap, nap]) {
    for (const prep of ordered[p]) {
      if (prep.aimChoice) opened.push({ kind: 'aim', player: p, id: prep.item.id, targets: prep.aimChoice });
    }
    if (needsSheet[p]) opened.push({ kind: 'order', player: p, ids: ordered[p].map((x) => x.item.id) });
  }
  if (opened.length > 0) {
    st.choices = [...st.choices, ...opened];
    for (const choice of opened) ctx.emit({ type: 'choice', choice });
  }
  return total;
}

/**
 * The quiet flush (2.2): resolve the prepared abilities at once, as they would unfurl from the
 * Bud: NAP's batch first, then AP's, each in R-G7 order. Abilities each one causes resolve
 * before the next (they would bud above it), through the nested settle.
 */
function resolveQuietly(ctx: Ctx, first: Prepared[], second: Prepared[]): void {
  const st = ctx.state;
  for (const preps of [first, second]) {
    const order = defaultTriggerOrder(st, preps.map((x) => x.item));
    for (const draft of order) {
      if (st.phase === 'ended') return;
      const id = ctx.newBudId();
      st.turnTriggers++;
      resolveTriggerItem(ctx, { ...draft, id, batch: id });
      settle(ctx);
    }
  }
}

// ---------------------------------------------------------------------------
// Unfurling an ability (R-G10)
// ---------------------------------------------------------------------------

/**
 * Unfurl an ability item (R-G10), already off the Bud. A target is checked again (R-D1): if it
 * is illegal the whole ability drops (R-D2). Otherwise its effects resolve with its source as
 * `self`, whether or not the source is still in play (`self` then selects nothing). Riteflare
 * gives its spirit +1/+1 this turn; Perennial returns its card if it is still in the Fallen
 * pile; a Nettle prick deals 1 damage to the spirit it recorded, with the Blightsting and
 * Heartsap recorded at the blow, and does nothing if that spirit has left play. The caller
 * settles. Sets `lastUnfurled` (R-A3).
 */
export function resolveTriggerItem(ctx: Ctx, item: BudItem): void {
  const st = ctx.state;
  const src = item.source as TriggerSource;
  const name = budItemName(item);
  st.lastUnfurled = copyKey(item);
  if (item.target) {
    const spec = aimSpec(src);
    if (!spec || !targetLegal(st, item.controller, spec, item.target)) {
      ctx.emit({ type: 'dropped', id: item.id, player: item.controller, defId: src.defId });
      ctx.log(`${name} drops: its target is gone.`);
      return;
    }
  }
  ctx.emit({ type: 'unfurled', id: item.id, player: item.controller, defId: src.defId });
  ctx.log(`${name} unfurls.`);
  if (src.builtin === 'thorns' || src.on === 'prick') {
    unfurlPrick(ctx, item, src);
    return;
  }
  if (src.builtin === 'perennial') {
    returnPerennial(ctx, item.controller, src.uid);
    return;
  }
  if (src.builtin === 'kindle') {
    kindle(ctx, src.uid);
    return;
  }
  const source: Source = { controller: item.controller, uid: src.uid, defId: src.defId, selfUid: src.uid, target: item.target };
  resolveEffects(ctx, abilityEffects(src), source);
}

/** A Nettle prick unfurls (R-K4, R-G10): 1 damage, not combat damage, to the spirit it recorded. */
function unfurlPrick(ctx: Ctx, item: BudItem, src: TriggerSource): void {
  const st = ctx.state;
  const pr = src.prick;
  const victim = pr ? findSpirit(st, pr.hit) : undefined;
  if (!pr || !victim) return;
  victim.damage += 1;
  if (pr.venom) victim.venomed = true;
  ctx.emit({ type: 'prick', uid: victim.uid, amount: 1 });
  ctx.emit({ type: 'damage', target: { kind: 'spirit', uid: victim.uid }, amount: 1, source: src.uid });
  const thorny = `${poss(item.controller)} ${cardName(src.defId)}`;
  // ui/duel/fx.ts (prick animation and notice) and ui/duel/Sheets.tsx (log icon) read the "(Nettle)" tag.
  ctx.log(`${thorny} pricks ${spiritLabel(victim, false)} for 1 damage (Nettle).`);
  if (pr.heartsap) gainLife(ctx, item.controller, 1, thorny);
}

/** Riteflare: its spirit gets +1/+1 this turn, if it is still on the battlefield (`self` selects nothing otherwise). */
function kindle(ctx: Ctx, uid: string): void {
  const s = findSpirit(ctx.state, uid);
  if (!s) return;
  s.tempPower += 1;
  s.tempToughness += 1;
  ctx.emit({ type: 'buff', uid: s.uid, power: 1, toughness: 1 });
  // ui/duel/Sheets.tsx (log icon) reads the "(Riteflare)" tag.
  ctx.log(`${spiritLabel(s)} gets +1/+1 this turn (Riteflare).`);
}

/**
 * Perennial: the fallen card goes from its owner's Fallen pile back to their hand, if it is
 * still there (a wheel or recall may have moved it). Emits `recall` (as v0.2 did; the UI's
 * Perennial animation reads it with the "(Perennial)" log tag) and then `returned` (2.1).
 */
function returnPerennial(ctx: Ctx, owner: PlayerId, uid: string): void {
  const ps = ctx.state.players[owner];
  const i = ps.graveyard.findIndex((c) => c.uid === uid);
  if (i < 0) return;
  const [c] = ps.graveyard.splice(i, 1);
  ps.hand.push(c);
  ctx.emit({ type: 'recall', player: c.owner, defId: c.defId });
  ctx.emit({ type: 'returned', player: c.owner, defId: c.defId });
  ctx.log(`${spiritLabel(c)} returns to its owner's hand (Perennial).`);
}

// ---------------------------------------------------------------------------
// Harm tests (R-A3's ability rows, R-A1's aiPassesAtOnce, 4.2)
// ---------------------------------------------------------------------------

/** The effects a Bud item will resolve: a rite's, a Spur's, or an ability's. A cast spirit or talisman has none yet. */
function itemEffects(item: BudItem): readonly Effect[] {
  const src = item.source;
  if (src.kind === 'trigger') return abilityEffects(src);
  if (src.kind === 'spur') {
    const ab = getCardDef(src.defId).abilities?.[src.index];
    return ab?.kind === 'spur' ? ab.effects : NONE;
  }
  const def: CardDef = getCardDef(src.card.defId);
  return def.type === 'rite' ? (def.effects ?? NONE) : NONE;
}

/** damage, destroy, bounce, exhaust, or a buff with a negative power or toughness. */
const harmful = (e: Effect): boolean =>
  e.kind === 'damage' || e.kind === 'destroy' || e.kind === 'bounce' || e.kind === 'exhaust' || (e.kind === 'buff' && (e.power < 0 || e.toughness < 0));

/**
 * Does `item` harm `side`'s spirits (R-A3's harm row, 4.2)? True when it is aimed at one of
 * them, is a Nettle prick on one of them, or deals damage, destroys, bounces, exhausts or gives
 * a negative buff to a random enemy spirit or to a group that includes `side`'s spirits (and
 * `side` has a spirit there). Pure; reads only public state.
 */
export function harmsSide(s: DuelState, item: BudItem, side: PlayerId): boolean {
  const src = item.source;
  if (src.kind === 'trigger' && src.prick) return findSpirit(s, src.prick.hit)?.owner === side;
  const t = item.target;
  if (t?.kind === 'spirit' && findSpirit(s, t.uid)?.owner === side) return true;
  const ctrl = item.controller;
  const mine = s.players[side].spirits;
  if (mine.length === 0) return false;
  const selfUid = src.kind === 'card' ? undefined : src.uid;
  for (const e of itemEffects(item)) {
    if (!harmful(e)) continue;
    const to = (e as { to: Selector }).to;
    if (to === 'allSpirits') return true;
    if ((to === 'allEnemySpirits' || to === 'randomEnemySpirit') && side !== ctrl) return true;
    if (to === 'allFriendlySpirits' && side === ctrl) return true;
    if (to === 'otherFriendlySpirits' && side === ctrl && mine.some((sp) => sp.uid !== selfUid)) return true;
  }
  return false;
}

/** Does `item` make `side` take damage or lose life (4.2's "damage or life loss to the AI")? Pure. */
export function harmsLife(_s: DuelState, item: BudItem, side: PlayerId): boolean {
  const ctrl = item.controller;
  for (const e of itemEffects(item)) {
    if (e.kind === 'damage') {
      if (e.to === 'opponent' && side !== ctrl) return true;
      if (e.to === 'you' && side === ctrl) return true;
      if (e.to === 'target' && item.target?.kind === 'player' && item.target.player === side) return true;
    } else if (e.kind === 'drain') {
      if (side !== ctrl) return true;
    } else if (e.kind === 'loseLife') {
      if ((e.to === 'opponent') === (side !== ctrl)) return true;
    }
  }
  return false;
}

/**
 * Whether the engine passes for the AI at once (R-A1): the top item is an ability, and either the
 * enemy controls it or the human controls it and it neither harms the enemy's spirits nor makes
 * the enemy take damage or lose life (4.2's two "pass at once" rows). Pure, public.
 */
export function aiPassesAtOnce(s: DuelState): boolean {
  const top = s.bud[s.bud.length - 1];
  if (!top || top.source.kind !== 'trigger') return false;
  if (top.controller === 'enemy') return true;
  return !harmsSide(s, top, 'enemy') && !harmsLife(s, top, 'enemy');
}
