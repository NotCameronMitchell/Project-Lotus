/** Combat: attack/block legality and damage resolution. */
import { getCardDef } from './db';
import {
  battlefieldOrder,
  checkGameOver,
  Ctx,
  gainLife,
  hasTrigger,
  processPending,
  runStateChecks,
  spiritLabel,
  type PendingTrigger,
} from './resolve';
import { opponentOf } from './types';
import type { DuelState, PlayerId, TargetRef } from './types';
import { computeStats, findSpirit, hasKeyword } from './views';

/** Can this spirit be declared as an attacker right now (ignores phase)? */
export function canAttack(state: DuelState, uid: string): boolean {
  if (state.phase === 'ended') return false;
  const s = findSpirit(state, uid);
  if (!s || s.owner !== state.active || s.exhausted) return false;
  const def = getCardDef(s.defId);
  if (hasKeyword(s, def, 'rooted')) return false;
  if (s.arrivedThisTurn && !hasKeyword(s, def, 'swift')) return false;
  return true;
}

/**
 * Could `blockerUid` block `attackerUid` if it were attacking (ignores phase and
 * whether the attacker is actually in combat)? Useful for AI attack planning.
 */
export function couldBlock(state: DuelState, blockerUid: string, attackerUid: string): boolean {
  const b = findSpirit(state, blockerUid);
  const a = findSpirit(state, attackerUid);
  if (!a || !b || a.owner === b.owner || b.exhausted) return false;
  const ad = getCardDef(a.defId);
  if (hasKeyword(a, ad, 'drift')) {
    const bd = getCardDef(b.defId);
    if (!hasKeyword(b, bd, 'drift') && !hasKeyword(b, bd, 'canopy')) return false;
  }
  return true;
}

/** Can `blockerUid` legally block `attackerUid` (ignores phase / other assignments)? */
export function canBlock(state: DuelState, blockerUid: string, attackerUid: string): boolean {
  if (state.phase === 'ended') return false;
  const c = state.combat;
  if (!c || !c.attackers.includes(attackerUid)) return false;
  const b = findSpirit(state, blockerUid);
  if (!b || b.owner !== opponentOf(state.active)) return false;
  return couldBlock(state, blockerUid, attackerUid);
}

function anyBlockPossible(state: DuelState): boolean {
  const c = state.combat;
  if (!c) return false;
  for (const b of state.players[opponentOf(state.active)].spirits) {
    for (const a of c.attackers) if (canBlock(state, b.uid, a)) return true;
  }
  return false;
}

function enterMain2(ctx: Ctx): void {
  if (ctx.state.phase === 'ended') return;
  ctx.state.phase = 'main2';
  ctx.state.combat = null;
}

/** Handle a (validated) declareAttackers action. */
export function doDeclareAttackers(ctx: Ctx, attackers: readonly string[]): void {
  const st = ctx.state;
  const active = st.active;
  if (attackers.length === 0) {
    enterMain2(ctx);
    return;
  }
  const order = battlefieldOrder(st, attackers);
  st.combat = { attackers: order.slice(), blocks: {} };
  for (const uid of order) {
    const s = findSpirit(st, uid)!;
    if (!hasKeyword(s, getCardDef(s.defId), 'vigil')) s.exhausted = true;
    ctx.log(`${spiritLabel(s)} attacks.`);
  }
  ctx.emit({ type: 'attack', player: active, attackers: order.slice() });
  for (const uid of order) {
    const s = findSpirit(st, uid);
    if (s && hasTrigger(getCardDef(s.defId), 'attack')) {
      ctx.pending.push({ kind: 'attack', sourceUid: uid, defId: s.defId, controller: s.owner, requirePresent: true });
    }
  }
  processPending(ctx);
  if (checkGameOver(ctx)) return;
  if (!st.combat || st.combat.attackers.length === 0) {
    enterMain2(ctx);
    return;
  }
  if (anyBlockPossible(st)) {
    st.phase = 'declareBlockers';
    return;
  }
  resolveCombatDamage(ctx);
}

/** Handle a (validated) declareBlockers action. */
export function doDeclareBlockers(ctx: Ctx, blocks: Record<string, string>): void {
  const st = ctx.state;
  const c = st.combat!;
  c.blocks = { ...blocks };
  const keys = Object.keys(blocks);
  if (keys.length > 0) {
    ctx.emit({ type: 'block', player: opponentOf(st.active), blocks: { ...blocks } });
    for (const b of battlefieldOrder(st, keys)) {
      const bs = findSpirit(st, b)!;
      const as = findSpirit(st, blocks[b])!;
      ctx.log(`${spiritLabel(bs)} blocks ${spiritLabel(as, false)}.`);
    }
  }
  resolveCombatDamage(ctx);
}

interface Hit {
  source: string;
  sourceDefId: string;
  sourceOwner: PlayerId;
  venom: boolean;
  target: TargetRef;
  amount: number;
}

/** Simultaneous combat damage, lifebond, game-over check, deaths, strike then fall triggers (checked per effect); then main 2. */
export function resolveCombatDamage(ctx: Ctx): void {
  const st = ctx.state;
  const c = st.combat;
  if (!c) {
    enterMain2(ctx);
    return;
  }
  const attackerSide = st.active;
  const defender = opponentOf(attackerSide);
  const blockerOf = new Map<string, string>();
  for (const [b, a] of Object.entries(c.blocks)) if (findSpirit(st, b) && findSpirit(st, a)) blockerOf.set(a, b);

  // Snapshot stats before any damage is dealt.
  const hits: Hit[] = [];
  const lifebond = new Map<string, { owner: PlayerId; total: number; label: string }>();
  for (const a of c.attackers) {
    const as = findSpirit(st, a);
    if (!as) continue;
    const ast = computeStats(st, as);
    const aPow = Math.max(0, ast.power);
    const aVenom = hasKeyword(as, ast.def, 'venom');
    if (hasKeyword(as, ast.def, 'lifebond')) lifebond.set(a, { owner: as.owner, total: 0, label: spiritLabel(as) });
    const b = blockerOf.get(a);
    if (b) {
      const bs = findSpirit(st, b)!;
      const bst = computeStats(st, bs);
      let toBlocker = aPow;
      let excess = 0;
      if (hasKeyword(as, ast.def, 'overgrow')) {
        const lethal = aVenom && aPow >= 1 ? 1 : Math.max(0, bst.toughness - bs.damage);
        toBlocker = Math.min(aPow, lethal);
        excess = aPow - toBlocker;
      }
      hits.push({ source: a, sourceDefId: as.defId, sourceOwner: as.owner, venom: aVenom, target: { kind: 'spirit', uid: b }, amount: toBlocker });
      if (excess > 0) {
        hits.push({ source: a, sourceDefId: as.defId, sourceOwner: as.owner, venom: aVenom, target: { kind: 'player', player: defender }, amount: excess });
      }
      if (hasKeyword(bs, bst.def, 'lifebond')) lifebond.set(b, { owner: bs.owner, total: 0, label: spiritLabel(bs) });
      hits.push({
        source: b,
        sourceDefId: bs.defId,
        sourceOwner: bs.owner,
        venom: hasKeyword(bs, bst.def, 'venom'),
        target: { kind: 'spirit', uid: a },
        amount: Math.max(0, bst.power),
      });
    } else {
      hits.push({ source: a, sourceDefId: as.defId, sourceOwner: as.owner, venom: aVenom, target: { kind: 'player', player: defender }, amount: aPow });
    }
  }

  // 1. All damage at once.
  const strikers: string[] = [];
  for (const h of hits) {
    if (h.amount <= 0) continue;
    const src = findSpirit(st, h.source)!;
    if (h.target.kind === 'player') {
      st.players[h.target.player].life -= h.amount;
      if (!strikers.includes(h.source)) strikers.push(h.source);
      ctx.log(`${spiritLabel(src)} deals ${h.amount} damage to ${h.target.player === 'player' ? 'you' : 'Enemy'}.`);
    } else {
      const t = findSpirit(st, h.target.uid)!;
      t.damage += h.amount;
      if (h.venom) t.venomed = true;
      ctx.log(`${spiritLabel(src)} deals ${h.amount} damage to ${spiritLabel(t, false)}.`);
    }
    ctx.emit({ type: 'damage', target: h.target, amount: h.amount, source: h.source });
    const lb = lifebond.get(h.source);
    if (lb) lb.total += h.amount;
  }

  // 2. Lifebond.
  for (const lb of lifebond.values()) gainLife(ctx, lb.owner, lb.total, lb.label);

  // 3. Deaths (fall triggers are only queued here).
  runStateChecks(ctx);

  // 4. Game over is checked right after the simultaneous damage (and lifebond),
  //    before any strike or fall trigger resolves: a fall trigger can't revive a
  //    player who is already at 0, nor turn a lethal attack into a loss. If both
  //    players are at 0 or less at this moment, the player (human) loses.
  if (checkGameOver(ctx)) return;

  // 5. Strike triggers before fall triggers. From here on the normal rule applies:
  //    game over is checked after each effect.
  const strikes: PendingTrigger[] = [];
  for (const uid of strikers) {
    const h = hits.find((x) => x.source === uid)!;
    if (hasTrigger(getCardDef(h.sourceDefId), 'strike')) {
      strikes.push({ kind: 'strike', sourceUid: uid, defId: h.sourceDefId, controller: h.sourceOwner, requirePresent: false });
    }
  }
  ctx.pending = [...strikes, ...ctx.pending];
  processPending(ctx);
  runStateChecks(ctx);
  if (checkGameOver(ctx)) return;
  enterMain2(ctx);
}
