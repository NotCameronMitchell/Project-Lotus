/**
 * Core mutation helpers used by applyAction. Everything here mutates the
 * (already cloned) state held by a Ctx. Never call these on a caller's state.
 */
import { getCardDef } from './db';
import { handDemand } from './payment';
import { Rng } from './rng';
import { ELEMENTS, opponentOf } from './types';
import type {
  CardDef,
  DuelState,
  Effect,
  GameEvent,
  PlayerId,
  Selector,
  SpiritInPlay,
  TargetRef,
  TriggerKind,
} from './types';
import { computeStats, findSpirit, relicEffects } from './views';

export const LOG_CAP = 200;
export const TURN_CAP = 80;
/** Safety valve against runaway trigger loops in bad content. */
const MAX_TRIGGER_STEPS = 500;

export interface PendingTrigger {
  kind: TriggerKind;
  sourceUid: string;
  defId: string;
  controller: PlayerId;
  target?: TargetRef;
  /** Skip the trigger if its spirit has left the battlefield (dawn / attack). */
  requirePresent: boolean;
}

/** Where an effect comes from. */
export interface Source {
  controller: PlayerId;
  /** Card uid (rite) or spirit uid (ability). */
  uid: string;
  defId: string;
  /** The ability's spirit, for the 'self' selector. */
  selfUid?: string;
  target?: TargetRef;
}

export class Ctx {
  pending: PendingTrigger[] = [];
  steps = 0;
  readonly rng: Rng;
  constructor(public state: DuelState) {
    this.rng = new Rng(state.rng);
  }
  emit(e: GameEvent): void {
    this.state.events.push(e);
  }
  log(text: string): void {
    const log = this.state.log;
    log.push({ turn: this.state.turn, text });
    if (log.length > LOG_CAP) log.splice(0, log.length - LOG_CAP);
  }
  newUid(): string {
    return `c${this.state.nextUid++}`;
  }
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/** "You" / "Enemy" (sentence subject). */
export const who = (p: PlayerId): string => (p === 'player' ? 'You' : 'Enemy');
/** Verb agreement: who(p) + verb. */
export const does = (p: PlayerId, verb: string): string =>
  p === 'player' ? `You ${verb}` : `Enemy ${verb.endsWith('s') || verb.endsWith('h') ? `${verb}es` : `${verb}s`}`;
export const poss = (p: PlayerId, capital = true): string =>
  p === 'player' ? (capital ? 'Your' : 'your') : "Enemy's";
export const cardName = (defId: string): string => getCardDef(defId).name;
export const spiritLabel = (s: { owner: PlayerId; defId: string }, capital = true): string =>
  `${poss(s.owner, capital)} ${cardName(s.defId)}`;

export function refLabel(state: DuelState, ref: TargetRef, capital = false): string {
  if (ref.kind === 'player') return ref.player === 'player' ? (capital ? 'You' : 'you') : 'Enemy';
  const s = findSpirit(state, ref.uid);
  return s ? spiritLabel(s, capital) : 'a departed spirit';
}

// ---------------------------------------------------------------------------
// Basic state operations
// ---------------------------------------------------------------------------

export function hasTrigger(def: CardDef, kind: TriggerKind): boolean {
  if (!def.abilities) return false;
  for (const a of def.abilities) if (a.kind === 'trigger' && a.on === kind) return true;
  return false;
}

export function newSpirit(uid: string, defId: string, owner: PlayerId, isToken: boolean, arrived: boolean): SpiritInPlay {
  return {
    uid,
    defId,
    owner,
    exhausted: false,
    arrivedThisTurn: arrived,
    damage: 0,
    venomed: false,
    permPower: 0,
    permToughness: 0,
    tempPower: 0,
    tempToughness: 0,
    permKeywords: [],
    tempKeywords: [],
    isToken,
  };
}

/** Move up to n cards from the top of the deck to hand (no Wilting). Returns cards moved. */
export function moveTop(state: DuelState, p: PlayerId, n: number): number {
  const ps = state.players[p];
  const k = Math.min(n, ps.deck.length);
  if (k <= 0) return 0;
  const drawn = ps.deck.splice(0, k);
  for (const c of drawn) ps.hand.push(c);
  return k;
}

/** Draw n cards; drawing from an empty deck causes Wilting. */
export function drawCards(ctx: Ctx, p: PlayerId, n: number): void {
  const st = ctx.state;
  const ps = st.players[p];
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    const c = ps.deck.shift();
    if (c) {
      ps.hand.push(c);
      drawn++;
    } else {
      ps.wiltCount++;
      ps.life -= ps.wiltCount;
      ctx.emit({ type: 'wilt', player: p, amount: ps.wiltCount });
      ctx.log(`${who(p)} ${p === 'player' ? 'wilt' : 'wilts'} from an empty deck and ${p === 'player' ? 'lose' : 'loses'} ${ps.wiltCount} life.`);
    }
  }
  if (drawn > 0) {
    ctx.emit({ type: 'draw', player: p, count: drawn });
    ctx.log(`${does(p, 'draw')} ${drawn === 1 ? 'a card' : `${drawn} cards`}.`);
  }
}

export function gainLife(ctx: Ctx, p: PlayerId, amount: number, why?: string): void {
  if (amount <= 0) return;
  ctx.state.players[p].life += amount;
  ctx.emit({ type: 'heal', target: { kind: 'player', player: p }, amount });
  ctx.log(`${does(p, 'gain')} ${amount} life${why ? ` (${why})` : ''}.`);
}

export function loseLife(ctx: Ctx, p: PlayerId, amount: number): void {
  if (amount <= 0) return;
  ctx.state.players[p].life -= amount;
  ctx.emit({ type: 'lifeLoss', player: p, amount });
  ctx.log(`${does(p, 'lose')} ${amount} life.`);
}

/** Sort spirit uids: active player's first, then battlefield order. Unknown uids are dropped. */
export function battlefieldOrder(state: DuelState, uids: readonly string[]): string[] {
  const order: string[] = [];
  const set = new Set(uids);
  for (const p of [state.active, opponentOf(state.active)]) {
    for (const s of state.players[p].spirits) if (set.has(s.uid)) order.push(s.uid);
  }
  return order;
}

/** Remove a spirit from the battlefield (and from combat). */
export function removeSpirit(state: DuelState, uid: string): SpiritInPlay | undefined {
  for (const p of ['player', 'enemy'] as const) {
    const list = state.players[p].spirits;
    const i = list.findIndex((s) => s.uid === uid);
    if (i >= 0) {
      const [s] = list.splice(i, 1);
      const c = state.combat;
      if (c) {
        if (c.attackers.includes(uid)) c.attackers = c.attackers.filter((a) => a !== uid);
        for (const b of Object.keys(c.blocks)) if (b === uid || c.blocks[b] === uid) delete c.blocks[b];
      }
      return s;
    }
  }
  return undefined;
}

/** Spirits fall (in the given order): to the owner's Fallen pile (tokens vanish); fall triggers are queued. */
export function killSpirits(ctx: Ctx, uids: readonly string[]): void {
  const st = ctx.state;
  for (const uid of uids) {
    const s = removeSpirit(st, uid);
    if (!s) continue;
    if (!s.isToken) st.players[s.owner].graveyard.push({ uid: s.uid, defId: s.defId, owner: s.owner });
    ctx.emit({ type: 'spiritFell', uid: s.uid, defId: s.defId, owner: s.owner });
    ctx.log(`${spiritLabel(s)} falls.`);
    if (hasTrigger(getCardDef(s.defId), 'fall')) {
      ctx.pending.push({ kind: 'fall', sourceUid: s.uid, defId: s.defId, controller: s.owner, requirePresent: false });
    }
  }
}

export function bounceSpirit(ctx: Ctx, uid: string): void {
  const st = ctx.state;
  const s = removeSpirit(st, uid);
  if (!s) return;
  if (!s.isToken) st.players[s.owner].hand.push({ uid: s.uid, defId: s.defId, owner: s.owner });
  ctx.emit({ type: 'bounced', uid: s.uid, defId: s.defId, owner: s.owner });
  ctx.log(`${spiritLabel(s)} ${s.isToken ? 'vanishes' : "returns to its owner's hand"}.`);
}

/** Put a token onto the battlefield. Arrival triggers of the token are queued. */
export function summonToken(ctx: Ctx, owner: PlayerId, tokenId: string, arrived: boolean, triggers: boolean): SpiritInPlay {
  const def = getCardDef(tokenId);
  const s = newSpirit(ctx.newUid(), tokenId, owner, true, arrived);
  ctx.state.players[owner].spirits.push(s);
  ctx.emit({ type: 'spiritArrived', player: owner, uid: s.uid, defId: tokenId });
  if (triggers && hasTrigger(def, 'arrive')) {
    ctx.pending.push({ kind: 'arrive', sourceUid: s.uid, defId: tokenId, controller: owner, requirePresent: false });
  }
  return s;
}

// ---------------------------------------------------------------------------
// State-based checks & game over
// ---------------------------------------------------------------------------

/** Spirits with lethal damage, toughness <= 0, or venom fall (simultaneously), until stable. */
export function runStateChecks(ctx: Ctx): void {
  const st = ctx.state;
  if (st.phase === 'ended') return;
  for (let guard = 0; guard < 100; guard++) {
    const dead: string[] = [];
    for (const p of [st.active, opponentOf(st.active)]) {
      for (const s of st.players[p].spirits) {
        if (s.venomed) {
          dead.push(s.uid);
          continue;
        }
        const t = computeStats(st, s).toughness;
        if (t <= 0 || s.damage >= t) dead.push(s.uid);
      }
    }
    if (dead.length === 0) return;
    killSpirits(ctx, dead);
  }
}

export function endDuel(ctx: Ctx, winner: PlayerId, reason?: string): void {
  const st = ctx.state;
  if (st.phase === 'ended') return;
  st.phase = 'ended';
  st.winner = winner;
  st.combat = null;
  ctx.pending.length = 0;
  ctx.emit({ type: 'gameOver', winner });
  if (reason) ctx.log(reason);
  ctx.log(winner === 'player' ? 'You win the duel!' : 'You are defeated.');
}

/** Returns true if the duel is over (now or already). */
export function checkGameOver(ctx: Ctx): boolean {
  const st = ctx.state;
  if (st.phase === 'ended') return true;
  const pDead = st.players.player.life <= 0;
  const eDead = st.players.enemy.life <= 0;
  if (!pDead && !eDead) return false;
  endDuel(ctx, pDead ? 'enemy' : 'player');
  return true;
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

function spiritRefs(spirits: readonly SpiritInPlay[], exclude?: string): TargetRef[] {
  const out: TargetRef[] = [];
  for (const s of spirits) if (s.uid !== exclude) out.push({ kind: 'spirit', uid: s.uid });
  return out;
}

export function select(ctx: Ctx, sel: Selector, src: Source): TargetRef[] {
  const st = ctx.state;
  const you = src.controller;
  const opp = opponentOf(you);
  switch (sel) {
    case 'target': {
      const t = src.target;
      if (!t) return [];
      if (t.kind === 'spirit') return findSpirit(st, t.uid) ? [t] : [];
      return [t];
    }
    case 'self':
      return src.selfUid && findSpirit(st, src.selfUid) ? [{ kind: 'spirit', uid: src.selfUid }] : [];
    case 'you':
      return [{ kind: 'player', player: you }];
    case 'opponent':
      return [{ kind: 'player', player: opp }];
    case 'allFriendlySpirits':
      return spiritRefs(st.players[you].spirits);
    case 'otherFriendlySpirits':
      return spiritRefs(st.players[you].spirits, src.selfUid);
    case 'allEnemySpirits':
      return spiritRefs(st.players[opp].spirits);
    case 'allSpirits':
      return [...spiritRefs(st.players[st.active].spirits), ...spiritRefs(st.players[opponentOf(st.active)].spirits)];
    case 'randomEnemySpirit': {
      const list = st.players[opp].spirits;
      if (list.length === 0) return [];
      return [{ kind: 'spirit', uid: ctx.rng.pick(list).uid }];
    }
  }
}

function spiritsOf(ctx: Ctx, refs: TargetRef[]): SpiritInPlay[] {
  const out: SpiritInPlay[] = [];
  for (const r of refs) {
    if (r.kind !== 'spirit') continue;
    const s = findSpirit(ctx.state, r.uid);
    if (s) out.push(s);
  }
  return out;
}

export function effectDamageBonus(state: DuelState, p: PlayerId): number {
  let b = 0;
  for (const e of relicEffects(state, p)) if (e.kind === 'effectDamageBonus') b += e.amount;
  return b;
}

function dealEffectDamage(ctx: Ctx, ref: TargetRef, amount: number, src: Source): void {
  if (amount <= 0) return;
  const st = ctx.state;
  const srcName = cardName(src.defId);
  if (ref.kind === 'player') {
    st.players[ref.player].life -= amount;
  } else {
    const s = findSpirit(st, ref.uid);
    if (!s) return;
    s.damage += amount;
  }
  ctx.emit({ type: 'damage', target: ref, amount, source: src.uid });
  ctx.log(`${srcName} deals ${amount} damage to ${refLabel(st, ref)}.`);
}

function pickRampShrine(ctx: Ctx, p: PlayerId): number {
  const ps = ctx.state.players[p];
  const demand = handDemand(ps.hand);
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < ps.deck.length; i++) {
    const def = getCardDef(ps.deck[i].defId);
    if (def.type !== 'shrine') continue;
    let score = 0;
    for (const e of def.elements) score = Math.max(score, demand[e]);
    // Small tiebreak toward flexible shrines.
    score += Math.max(0, def.elements.length - 1) * 0.1;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

export function applyEffect(ctx: Ctx, eff: Effect, src: Source): void {
  const st = ctx.state;
  const you = src.controller;
  const opp = opponentOf(you);
  switch (eff.kind) {
    case 'damage': {
      const amount = eff.amount > 0 ? eff.amount + effectDamageBonus(st, you) : eff.amount;
      for (const ref of select(ctx, eff.to, src)) dealEffectDamage(ctx, ref, amount, src);
      return;
    }
    case 'heal': {
      if (eff.amount <= 0) return;
      for (const ref of select(ctx, eff.to, src)) {
        if (ref.kind === 'player') {
          gainLife(ctx, ref.player, eff.amount);
        } else {
          const s = findSpirit(st, ref.uid);
          if (!s) continue;
          s.damage = Math.max(0, s.damage - eff.amount);
          ctx.emit({ type: 'heal', target: ref, amount: eff.amount });
        }
      }
      return;
    }
    case 'draw':
      drawCards(ctx, you, eff.amount);
      return;
    case 'discard': {
      const hand = st.players[opp].hand;
      for (let i = 0; i < eff.amount && hand.length > 0; i++) {
        const [c] = hand.splice(ctx.rng.int(hand.length), 1);
        st.players[opp].graveyard.push(c);
        ctx.emit({ type: 'discard', player: opp, defId: c.defId });
        ctx.log(`${does(opp, 'discard')} ${cardName(c.defId)}.`);
      }
      return;
    }
    case 'buff': {
      for (const s of spiritsOf(ctx, select(ctx, eff.to, src))) {
        if (eff.duration === 'permanent') {
          s.permPower += eff.power;
          s.permToughness += eff.toughness;
        } else {
          s.tempPower += eff.power;
          s.tempToughness += eff.toughness;
        }
        ctx.emit({ type: 'buff', uid: s.uid, power: eff.power, toughness: eff.toughness });
        const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
        ctx.log(
          `${spiritLabel(s)} gets ${sign(eff.power)}/${sign(eff.toughness)}${eff.duration === 'turn' ? ' this turn' : ''}.`,
        );
      }
      return;
    }
    case 'grantKeyword': {
      for (const s of spiritsOf(ctx, select(ctx, eff.to, src))) {
        const list = eff.duration === 'permanent' ? s.permKeywords : s.tempKeywords;
        if (!list.includes(eff.keyword)) list.push(eff.keyword);
        ctx.log(`${spiritLabel(s)} gains ${eff.keyword}${eff.duration === 'turn' ? ' this turn' : ''}.`);
      }
      return;
    }
    case 'destroy': {
      const uids = spiritsOf(ctx, select(ctx, eff.to, src)).map((s) => s.uid);
      if (uids.length) killSpirits(ctx, battlefieldOrder(st, uids));
      return;
    }
    case 'bounce': {
      for (const s of spiritsOf(ctx, select(ctx, eff.to, src))) bounceSpirit(ctx, s.uid);
      return;
    }
    case 'exhaust': {
      for (const s of spiritsOf(ctx, select(ctx, eff.to, src))) {
        s.exhausted = true;
        ctx.log(`${spiritLabel(s)} is exhausted.`);
      }
      return;
    }
    case 'summon': {
      for (let i = 0; i < eff.count; i++) summonToken(ctx, you, eff.token, true, true);
      if (eff.count > 0) ctx.log(`${does(you, 'summon')} ${eff.count > 1 ? `${eff.count}× ` : ''}${cardName(eff.token)}.`);
      return;
    }
    case 'drain':
      loseLife(ctx, opp, eff.amount);
      gainLife(ctx, you, eff.amount);
      return;
    case 'loseLife':
      loseLife(ctx, you, eff.amount);
      return;
    case 'rampShrine': {
      const ps = st.players[you];
      const i = pickRampShrine(ctx, you);
      if (i < 0) return;
      const [c] = ps.deck.splice(i, 1);
      ps.shrines.push({ uid: c.uid, defId: c.defId, owner: you, exhausted: eff.exhausted });
      ctx.emit({ type: 'shrinePlayed', player: you, uid: c.uid, defId: c.defId });
      ctx.log(`${does(you, 'call')} ${cardName(c.defId)} from the deck into play.`);
      return;
    }
    case 'recall': {
      const ps = st.players[you];
      const idx: number[] = [];
      ps.graveyard.forEach((c, i) => {
        if (getCardDef(c.defId).type === 'spirit') idx.push(i);
      });
      if (idx.length === 0) return;
      const [c] = ps.graveyard.splice(ctx.rng.pick(idx), 1);
      ps.hand.push(c);
      ctx.emit({ type: 'recall', player: you, defId: c.defId });
      ctx.log(`${does(you, 'recall')} ${cardName(c.defId)} from the Fallen pile.`);
      return;
    }
  }
}

/** Resolve effects in order; state-based checks and the game-over check after each. */
export function resolveEffects(ctx: Ctx, effects: readonly Effect[], src: Source): void {
  for (const eff of effects) {
    if (ctx.state.phase === 'ended') return;
    applyEffect(ctx, eff, src);
    runStateChecks(ctx);
    checkGameOver(ctx);
  }
}

/** Resolve all triggered abilities of `kind` on a spirit def. */
export function resolveTrigger(ctx: Ctx, t: PendingTrigger): void {
  const def = getCardDef(t.defId);
  if (!def.abilities) return;
  const src: Source = { controller: t.controller, uid: t.sourceUid, defId: t.defId, selfUid: t.sourceUid, target: t.target };
  for (const ab of def.abilities) {
    if (ctx.state.phase === 'ended') return;
    if (ab.kind === 'trigger' && ab.on === t.kind) resolveEffects(ctx, ab.effects, src);
  }
}

/** Resolve queued triggers (FIFO) until none remain or the duel ends. */
export function processPending(ctx: Ctx): void {
  while (ctx.pending.length > 0 && ctx.state.phase !== 'ended') {
    if (++ctx.steps > MAX_TRIGGER_STEPS) {
      ctx.pending.length = 0;
      return;
    }
    const t = ctx.pending.shift()!;
    if (t.requirePresent && !findSpirit(ctx.state, t.sourceUid)) continue;
    resolveTrigger(ctx, t);
  }
}

/** State checks, pending triggers, game-over check. */
export function settle(ctx: Ctx): void {
  runStateChecks(ctx);
  processPending(ctx);
  checkGameOver(ctx);
}

/** Element with the most pips over the given card ids (ties: ELEMENTS order); falls back to shrine elements. */
export function mostNeededElement(defIds: readonly string[]): (typeof ELEMENTS)[number] {
  const pips: Record<string, number> = {};
  const shrine: Record<string, number> = {};
  for (const id of defIds) {
    const def = getCardDef(id);
    if (def.type === 'shrine') for (const e of def.elements) shrine[e] = (shrine[e] ?? 0) + 1;
    else for (const e of def.cost.pips) pips[e] = (pips[e] ?? 0) + 1;
  }
  const best = (counts: Record<string, number>) => {
    let el: (typeof ELEMENTS)[number] | null = null;
    let n = 0;
    for (const e of ELEMENTS) {
      if ((counts[e] ?? 0) > n) {
        n = counts[e];
        el = e;
      }
    }
    return el;
  };
  return best(pips) ?? best(shrine) ?? ELEMENTS[0];
}
