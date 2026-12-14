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
import type { CardDef, CombatState, DuelState, PlayerId, SpiritInPlay, TargetRef } from './types';
import { computeStats, currentPower, findSpirit, hasKeyword } from './views';

/** A fresh combat (plan R-T3): no attackers, blocks, blocked attackers or Rake splits yet. */
export function newCombat(attackers: string[] = []): CombatState {
  return { attackers, blocks: {}, blocked: [], rake: {}, second: null };
}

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
 * Phantom: never. Drift: only by Drift or Canopy. Looming: only by a spirit whose
 * current power is at least the attacker's current power.
 */
export function couldBlock(state: DuelState, blockerUid: string, attackerUid: string): boolean {
  const b = findSpirit(state, blockerUid);
  const a = findSpirit(state, attackerUid);
  if (!a || !b || a.owner === b.owner || b.exhausted) return false;
  const ad = getCardDef(a.defId);
  if (hasKeyword(a, ad, 'phantom')) return false;
  if (hasKeyword(a, ad, 'drift')) {
    const bd = getCardDef(b.defId);
    if (!hasKeyword(b, bd, 'drift') && !hasKeyword(b, bd, 'canopy')) return false;
  }
  if (hasKeyword(a, ad, 'dread') && currentPower(state, b) < currentPower(state, a)) return false;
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

/** Some defending spirit could legally block some attacker now (plan R-T5). */
export function anyBlockPossible(state: DuelState): boolean {
  const c = state.combat;
  if (!c) return false;
  for (const b of state.players[opponentOf(state.active)].spirits) {
    for (const a of c.attackers) if (canBlock(state, b.uid, a)) return true;
  }
  return false;
}

/** Combat is over: main2, with no combat state (plan R-T3). */
export function enterMain2(ctx: Ctx): void {
  if (ctx.state.phase === 'ended') return;
  ctx.state.phase = 'main2';
  ctx.state.combat = null;
}

/**
 * Handle a (validated) declareAttackers action: an empty list goes to main2; otherwise the
 * attackers exhaust (unless Unbowed) and their attack abilities resolve (v0.2 timing until
 * WP-05 makes them bud, R-T4). The caller then applies R-T5 (`afterAttacks` in bud.ts).
 */
export function doDeclareAttackers(ctx: Ctx, attackers: readonly string[]): void {
  const st = ctx.state;
  const active = st.active;
  if (attackers.length === 0) {
    enterMain2(ctx);
    return;
  }
  const order = battlefieldOrder(st, attackers);
  st.combat = newCombat(order.slice());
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
  ctx.steps = 0;
  processPending(ctx);
  checkGameOver(ctx);
}

/** Handle a (validated) declareBlockers action: record the blocks and `blocked` (R-T6); the caller opens Brink. */
export function doDeclareBlockers(ctx: Ctx, blocks: Record<string, string>): void {
  const st = ctx.state;
  const c = st.combat!;
  c.blocks = { ...blocks };
  // Attackers with a blocker at declaration (plan R-K3): they stay blocked even if the blocker leaves.
  c.blocked = c.attackers.filter((a) => Object.values(blocks).includes(a));
  const keys = Object.keys(blocks);
  if (keys.length > 0) {
    ctx.emit({ type: 'block', player: opponentOf(st.active), blocks: { ...blocks } });
    for (const b of battlefieldOrder(st, keys)) {
      const bs = findSpirit(st, b)!;
      const as = findSpirit(st, blocks[b])!;
      ctx.log(`${spiritLabel(bs)} blocks ${spiritLabel(as, false)}.`);
    }
  }
}

interface Hit {
  source: string;
  sourceDefId: string;
  sourceOwner: PlayerId;
  venom: boolean;
  target: Extract<TargetRef, { kind: 'player' | 'spirit' }>;
  amount: number;
}

/**
 * Combat damage. Without Whipcrack or Shears in combat this is one
 * simultaneous step. Otherwise spirits with Whipcrack or Shears (attackers
 * and blockers) deal their damage in a first step; then spirits without
 * Whipcrack that are still in combat (Shears included: again) deal theirs.
 * Who strikes when is fixed as damage begins. Each step: simultaneous damage,
 * Nettle, Heartsap, deaths, game-over check, then strike triggers before fall
 * triggers (game over checked per effect). Then main 2. Runs when Brink closes (R-P6).
 */
export function resolveCombatDamage(ctx: Ctx): void {
  const st = ctx.state;
  const c = st.combat;
  if (!c) {
    enterMain2(ctx);
    return;
  }
  const blocked = blockedSet(st, c);

  // quick: deals damage in the first step only; twin: in both steps.
  const quick = new Set<string>();
  const twin = new Set<string>();
  const inCombat = [...c.attackers, ...Object.keys(c.blocks)];
  for (const uid of inCombat) {
    const s = findSpirit(st, uid);
    if (!s) continue;
    const def = getCardDef(s.defId);
    if (hasKeyword(s, def, 'twinstrike')) twin.add(uid);
    else if (hasKeyword(s, def, 'quickstrike')) quick.add(uid);
  }
  if (quick.size > 0 || twin.size > 0) {
    // Who strikes in step 2 is fixed as damage begins (R-K5).
    c.second = inCombat.filter((uid) => !quick.has(uid));
    if (damageStep(ctx, blocked, (uid) => quick.has(uid) || twin.has(uid))) return;
    finishCombatDamage(ctx);
    return;
  }
  if (damageStep(ctx, blocked, () => true)) return;
  enterMain2(ctx);
}

/**
 * Attackers that count as blocked (plan R-K3): those with a blocker at declaration
 * (`combat.blocked`) or now. If their blocker leaves before they deal damage, they deal
 * none (Overgrow: all of it goes to the player).
 */
function blockedSet(st: DuelState, c: CombatState): Set<string> {
  const blocked = new Set<string>(c.blocked);
  for (const [b, a] of Object.entries(c.blocks)) if (findSpirit(st, b) && findSpirit(st, a)) blocked.add(a);
  return blocked;
}

/** Damage step 2 of two-step damage (the spirits in `combat.second`), then main2. */
export function finishCombatDamage(ctx: Ctx): void {
  const st = ctx.state;
  const c = st.combat;
  if (!c) {
    enterMain2(ctx);
    return;
  }
  const second = new Set(c.second ?? []);
  if (damageStep(ctx, blockedSet(st, c), (uid) => second.has(uid))) return;
  enterMain2(ctx);
}

/** One combat damage step for the spirits `deals` accepts. Returns true if the duel ended. */
function damageStep(ctx: Ctx, blocked: ReadonlySet<string>, deals: (uid: string) => boolean): boolean {
  const st = ctx.state;
  const c = st.combat!;
  const attackerSide = st.active;
  const defender = opponentOf(attackerSide);
  const blockerOf = new Map<string, string>();
  for (const [b, a] of Object.entries(c.blocks)) if (findSpirit(st, b) && findSpirit(st, a)) blockerOf.set(a, b);

  // Snapshot stats before any damage of this step is dealt.
  const hits: Hit[] = [];
  const lifebond: LifebondTotals = new Map();
  for (const a of c.attackers) {
    const as = findSpirit(st, a);
    if (!as) continue;
    const b = blockerOf.get(a);
    if (deals(a)) {
      const ast = computeStats(st, as);
      const aPow = Math.max(0, ast.power);
      const aVenom = hasKeyword(as, ast.def, 'venom');
      const aOvergrow = hasKeyword(as, ast.def, 'overgrow');
      if (hasKeyword(as, ast.def, 'lifebond')) lifebond.set(a, { owner: as.owner, total: 0, label: spiritLabel(as) });
      const hit = (target: Hit['target'], amount: number): void => {
        hits.push({ source: a, sourceDefId: as.defId, sourceOwner: as.owner, venom: aVenom, target, amount });
      };
      if (b) {
        const bs = findSpirit(st, b)!;
        const bst = computeStats(st, bs);
        let toBlocker = aPow;
        let excess = 0;
        if (aOvergrow) {
          const lethal = aVenom && aPow >= 1 ? 1 : Math.max(0, bst.toughness - bs.damage);
          toBlocker = Math.min(aPow, lethal);
          excess = aPow - toBlocker;
        }
        hit({ kind: 'spirit', uid: b }, toBlocker);
        if (excess > 0) hit({ kind: 'player', player: defender }, excess);
      } else if (!blocked.has(a) || aOvergrow) {
        // Unblocked, or blocked but its blocker is gone and it has Overgrow.
        hit({ kind: 'player', player: defender }, aPow);
      }
    }
    if (b && deals(b)) {
      const bs = findSpirit(st, b)!;
      const bst = computeStats(st, bs);
      if (hasKeyword(bs, bst.def, 'lifebond')) lifebond.set(b, { owner: bs.owner, total: 0, label: spiritLabel(bs) });
      hits.push({
        source: b,
        sourceDefId: bs.defId,
        sourceOwner: bs.owner,
        venom: hasKeyword(bs, bst.def, 'venom'),
        target: { kind: 'spirit', uid: a },
        amount: Math.max(0, bst.power),
      });
    }
  }

  // 1. All damage of this step at once.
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

  // 2. Nettle (internal `thorns`): each spirit with Nettle that a spirit just dealt combat
  //    damage to deals 1 damage back to that spirit. This is not combat damage (no strike,
  //    no Nettle in return); the Nettle spirit's Blightsting and Heartsap apply. It
  //    happens before deaths, so a Nettle spirit dealt lethal damage still pricks.
  for (const h of hits) {
    if (h.amount <= 0 || h.target.kind !== 'spirit') continue;
    const thorny = findSpirit(st, h.target.uid);
    if (!thorny) continue;
    const td = getCardDef(thorny.defId);
    if (!hasKeyword(thorny, td, 'thorns')) continue;
    const victim = findSpirit(st, h.source);
    if (victim) prick(ctx, thorny, td, victim, lifebond);
  }

  // 3. Heartsap (internal `lifebond`).
  for (const lb of lifebond.values()) gainLife(ctx, lb.owner, lb.total, lb.label);

  // 4. Deaths (fall triggers are only queued here).
  runStateChecks(ctx);

  // 5. Game over is checked right after the simultaneous damage (and lifebond),
  //    before any strike or fall trigger resolves: a fall trigger can't revive a
  //    player who is already at 0, nor turn a lethal attack into a loss. If both
  //    players are at 0 or less at this moment, the player (human) loses.
  if (checkGameOver(ctx)) return true;

  // 6. Strike triggers before fall triggers. From here on the normal rule applies:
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
  return checkGameOver(ctx);
}

type LifebondTotals = Map<string, { owner: PlayerId; total: number; label: string }>;

/** Nettle: `thorny` deals 1 (non-combat) damage to `victim`. Blightsting marks it; Heartsap adds to `lifebond`. */
function prick(ctx: Ctx, thorny: SpiritInPlay, td: CardDef, victim: SpiritInPlay, lifebond: LifebondTotals): void {
  victim.damage += 1;
  if (hasKeyword(thorny, td, 'venom')) victim.venomed = true;
  ctx.emit({ type: 'damage', target: { kind: 'spirit', uid: victim.uid }, amount: 1, source: thorny.uid });
  // ui/duel/fx.ts (prick animation and notice) and ui/duel/Sheets.tsx (log icon) read the "(Nettle)" tag.
  ctx.log(`${spiritLabel(thorny)} pricks ${spiritLabel(victim, false)} for 1 damage (Nettle).`);
  if (hasKeyword(thorny, td, 'lifebond')) {
    let lb = lifebond.get(thorny.uid);
    if (!lb) {
      lb = { owner: thorny.owner, total: 0, label: spiritLabel(thorny) };
      lifebond.set(thorny.uid, lb);
    }
    lb.total += 1;
  }
}
