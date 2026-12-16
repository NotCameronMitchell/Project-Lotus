/**
 * Combat (plan 1.13, R-T3–R-T6, R-K1–R-K9): attack and block legality, Thickets (many
 * blockers on one attacker), damage with the Rake, and the two damage steps.
 *
 * Abilities that combat causes bud (round 2, R-G5): attack abilities after the declaration
 * (a trigger-only say with `resume = 'blocks'`, R-T4), and each damage step's Nettle pricks,
 * strike and fall abilities after its game-over check (`resume = 'damage2'` or `'main2'`,
 * R-K5). In the quiet Glimpse they resolve at once and no `resume` is set.
 */
import { getCardDef } from './db';
import { currentBlockers, defaultRake, validRake } from './rake';
import { battlefieldOrder, checkGameOver, Ctx, gainLife, runStateChecks, settle, spiritLabel } from './resolve';
import { prickTrigger, queueOwn, type PendingTrigger } from './triggers';
import { opponentOf } from './types';
import type { CombatState, DuelState, PlayerId, ResumeStep, TargetRef } from './types';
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
 * Why `blockerUid` couldn't block `attackerUid` if it were attacking (plan R-K2, 5.9 wording),
 * or null if it could. Checked per blocker; any number of blockers may share an attacker (R-K1).
 * Phantom: never. Drift: only by Drift or Canopy. Looming: only by a spirit whose current power
 * is at least the attacker's current power. The blocker must be ready.
 */
export function blockReason(state: DuelState, blockerUid: string, attackerUid: string): string | null {
  const b = findSpirit(state, blockerUid);
  const a = findSpirit(state, attackerUid);
  if (!a || !b || a.owner === b.owner) return 'That spirit cannot block that attacker.';
  if (b.exhausted) return "It's exhausted: it can't block.";
  const ad = getCardDef(a.defId);
  if (hasKeyword(a, ad, 'phantom')) return "Phantoms can't be blocked.";
  if (hasKeyword(a, ad, 'drift')) {
    const bd = getCardDef(b.defId);
    if (!hasKeyword(b, bd, 'drift') && !hasKeyword(b, bd, 'canopy')) return 'Needs Drift or Canopy to block it.';
  }
  if (hasKeyword(a, ad, 'dread') && currentPower(state, b) < currentPower(state, a)) return 'Too small to block a Looming spirit.';
  return null;
}

/**
 * Could `blockerUid` block `attackerUid` if it were attacking (ignores phase and whether the
 * attacker is actually in combat)? Per blocker (R-K2); Thickets allow any number per attacker.
 */
export function couldBlock(state: DuelState, blockerUid: string, attackerUid: string): boolean {
  return blockReason(state, blockerUid, attackerUid) === null;
}

/** Can `blockerUid` legally block `attackerUid` now (ignores phase and the other blockers)? */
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
 * A trigger-only say (plan R-P11) after a combat step that budded abilities: `resume` records
 * what follows once the Bud is empty, and AP gets the say.
 */
export function openSay(ctx: Ctx, step: ResumeStep): void {
  const st = ctx.state;
  st.resume = step;
  st.priority = st.active;
  st.passedBy = null;
  st.lastAdd = null;
}

/**
 * Handle a (validated) declareAttackers action (R-T4): an empty list goes to main2; otherwise
 * the attackers exhaust (unless Unbowed) and their attack abilities bud (attacker order). If
 * any budded, a trigger-only say with `resume = 'blocks'` opens; otherwise the caller applies
 * R-T5 at once (`afterAttacks` in bud.ts).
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
    const t = s && queueOwn('attack', uid, s.defId, s.owner);
    if (t) ctx.pending.push(t);
  }
  if (settle(ctx) > 0) openSay(ctx, 'blocks');
}

/**
 * Handle a (validated) declareBlockers action: record the blocks and `blocked`, the attackers
 * with at least one blocker at declaration (R-K3, R-T6); the caller opens Brink.
 */
export function doDeclareBlockers(ctx: Ctx, blocks: Record<string, string>): void {
  const st = ctx.state;
  const c = st.combat!;
  c.blocks = { ...blocks };
  const blockedAttackers = new Set(Object.values(blocks));
  c.blocked = c.attackers.filter((a) => blockedAttackers.has(a));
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

/**
 * Combat damage begins when Brink closes (R-P6, R-K5). If any spirit in combat has Whipcrack or
 * Shears, there are two steps, and who strikes in step 2 is fixed now in `combat.second` (every
 * spirit in combat without Whipcrack; Shears strikes in both). Each step that buds abilities
 * opens a trigger-only say; otherwise the next part follows at once.
 */
export function startDamage(ctx: Ctx): void {
  const st = ctx.state;
  const c = st.combat;
  if (!c) {
    enterMain2(ctx);
    return;
  }
  const inCombat = [...c.attackers, ...Object.keys(c.blocks)].filter((uid) => findSpirit(st, uid));
  // Step 1: Whipcrack (quickstrike) and Shears (twinstrike); step 2: everyone without Whipcrack.
  const first = new Set<string>();
  const quick = new Set<string>();
  for (const uid of inCombat) {
    const s = findSpirit(st, uid)!;
    const def = getCardDef(s.defId);
    if (hasKeyword(s, def, 'twinstrike')) first.add(uid);
    else if (hasKeyword(s, def, 'quickstrike')) {
      first.add(uid);
      quick.add(uid);
    }
  }
  if (first.size > 0) {
    c.second = inCombat.filter((uid) => !quick.has(uid));
    if (afterStep(ctx, damageStep(ctx, (uid) => first.has(uid), 1), 'damage2')) return;
    finishCombatDamage(ctx);
    return;
  }
  if (afterStep(ctx, damageStep(ctx, () => true, 1), 'main2')) return;
  enterMain2(ctx);
}

/** @deprecated v0.2 name of `startDamage`. */
export const resolveCombatDamage = startDamage;

/** Damage step 2 of two-step damage (the spirits in `combat.second`), then main2. */
export function finishCombatDamage(ctx: Ctx): void {
  const st = ctx.state;
  const c = st.combat;
  if (!c) {
    enterMain2(ctx);
    return;
  }
  const second = new Set(c.second ?? []);
  if (afterStep(ctx, damageStep(ctx, (uid) => second.has(uid), 2), 'main2')) return;
  enterMain2(ctx);
}

/**
 * After a damage step: true if play must wait (the duel ended, or abilities budded and a
 * trigger-only say opened with `resume = next`, R-K5).
 */
function afterStep(ctx: Ctx, budded: number, next: ResumeStep): boolean {
  if (ctx.state.phase === 'ended') return true;
  if (budded > 0) {
    openSay(ctx, next);
    return true;
  }
  return false;
}

interface Hit {
  source: string;
  sourceDefId: string;
  sourceOwner: PlayerId;
  venom: boolean;
  target: Extract<TargetRef, { kind: 'player' | 'spirit' }>;
  amount: number;
}

type HeartsapTotals = Map<string, { owner: PlayerId; total: number; label: string }>;

/**
 * One combat damage step for the spirits `deals` accepts (plan R-K4, R-K5):
 * 1. simultaneous damage: each attacker's damage goes to the player, or is split among its
 *    current blockers by its manual Rake (valid, and not yet used) or the default Rake; a
 *    blocked attacker with no blocker left deals none unless it has Overgrow; each blocker deals
 *    its full power to its attacker;
 * 2. Nettle pricks are collected per hit (before deaths, so a lethal-damaged Nettle spirit still
 *    pricks), Heartsap totals per source, then state checks and the game-over check;
 * 3. the step's pricks, then its strike abilities, then the collected fall abilities bud.
 * `step` is announced first with a `damageStep` event (step 2 of two-step damage is 2).
 * Returns the number of abilities put on the Bud.
 */
function damageStep(ctx: Ctx, deals: (uid: string) => boolean, step: 1 | 2): number {
  const st = ctx.state;
  const c = st.combat!;
  // The UI plays each step as its own beat (AF-01); the step's hits follow this event.
  ctx.emit({ type: 'damageStep', step });
  const defender = opponentOf(st.active);
  const blocked = new Set(c.blocked);
  // Snapshot stats before any damage of this step is dealt.
  const hits: Hit[] = [];
  const heartsap: HeartsapTotals = new Map();
  const noteHeartsap = (uid: string): void => {
    const s = findSpirit(st, uid)!;
    if (hasKeyword(s, getCardDef(s.defId), 'lifebond')) heartsap.set(uid, { owner: s.owner, total: 0, label: spiritLabel(s) });
  };
  for (const a of c.attackers) {
    const as = findSpirit(st, a);
    if (!as) continue;
    const blockers = currentBlockers(st, a);
    if (deals(a)) {
      const ast = computeStats(st, as);
      const aVenom = hasKeyword(as, ast.def, 'venom');
      const aOvergrow = hasKeyword(as, ast.def, 'overgrow');
      const hit = (target: Hit['target'], amount: number): void => {
        hits.push({ source: a, sourceDefId: as.defId, sourceOwner: as.owner, venom: aVenom, target, amount });
      };
      noteHeartsap(a);
      if (blockers.length > 0) {
        const manual = c.rake[a];
        const split = manual && validRake(st, a, manual) ? manual : defaultRake(st, a);
        // A manual Rake applies to the first step in which this attacker deals damage (R-K5).
        if (manual) delete c.rake[a];
        for (const b of blockers) hit({ kind: 'spirit', uid: b }, split.blockers[b] ?? 0);
        if (split.toPlayer > 0) hit({ kind: 'player', player: defender }, split.toPlayer);
      } else if (!blocked.has(a) || aOvergrow) {
        // Unblocked, or blocked with every blocker gone and Overgrow: all of it to the player (R-K3).
        hit({ kind: 'player', player: defender }, Math.max(0, ast.power));
      }
    }
    for (const b of blockers) {
      if (!deals(b)) continue;
      const bs = findSpirit(st, b)!;
      const bst = computeStats(st, bs);
      noteHeartsap(b);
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

  // 1. All damage of this step at once; Nettle pricks are collected with the blow (R-K4).
  const strikers: Array<{ uid: string; defId: string; owner: PlayerId }> = [];
  const pricks: PendingTrigger[] = [];
  for (const h of hits) {
    if (h.amount <= 0) continue;
    const src = findSpirit(st, h.source)!;
    if (h.target.kind === 'player') {
      st.players[h.target.player].life -= h.amount;
      if (!strikers.some((x) => x.uid === h.source)) strikers.push({ uid: h.source, defId: h.sourceDefId, owner: h.sourceOwner });
      ctx.log(`${spiritLabel(src)} deals ${h.amount} damage to ${h.target.player === 'player' ? 'you' : 'Enemy'}.`);
    } else {
      const t = findSpirit(st, h.target.uid)!;
      t.damage += h.amount;
      if (h.venom) t.venomed = true;
      ctx.log(`${spiritLabel(src)} deals ${h.amount} damage to ${spiritLabel(t, false)}.`);
      const td = getCardDef(t.defId);
      if (hasKeyword(t, td, 'thorns')) {
        pricks.push(prickTrigger(t, hasKeyword(t, td, 'venom'), hasKeyword(t, td, 'lifebond'), h.source));
      }
    }
    ctx.emit({ type: 'damage', target: h.target, amount: h.amount, source: h.source });
    const lb = heartsap.get(h.source);
    if (lb) lb.total += h.amount;
  }

  // 2. Heartsap (internal `lifebond`), totals per source.
  for (const lb of heartsap.values()) gainLife(ctx, lb.owner, lb.total, lb.label);

  // 3. Deaths (fall abilities are collected), then game over: checked right after the blows,
  //    before any of the step's abilities bud (R-C2). If both players are at 0 or less, the human loses.
  runStateChecks(ctx);
  if (checkGameOver(ctx)) return 0;

  // 4. The step's abilities bud: pricks (hit order), then strike, then fall (R-K5, R-G7).
  const strikes: PendingTrigger[] = [];
  for (const s of strikers) {
    const t = queueOwn('strike', s.uid, s.defId, s.owner);
    if (t) strikes.push(t);
  }
  ctx.pending = [...pricks, ...strikes, ...ctx.pending];
  return settle(ctx);
}
