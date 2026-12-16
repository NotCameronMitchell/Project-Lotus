/**
 * Combat helpers of the duel screen (plan 5.6; FC-02, FC-05, LR-22): Thicket block planning,
 * the Glimpse markers and summary, and the Rake sheet's model. Pure: everything reads the
 * engine API only (`blockReason`, `glimpseCombat`, `defaultRake`, `lethalFor`, …), so it is
 * unit-tested without a DOM.
 */
import {
  blockReason,
  canAttack,
  canBlock,
  currentBlockers,
  defaultRake,
  findSpirit,
  getCardDef,
  getSpiritView,
  glimpseCombat,
  lethalFor,
  rakeOpen,
  validRake,
} from '../../engine';
import type { Action, DuelState, GlimpseResult, PlayerId, RakeSplit } from '../../engine';
import { GLIMPSE, SHORT } from './copy';

const defenderOf = (s: DuelState): PlayerId => (s.active === 'player' ? 'enemy' : 'player');

// ---------------------------------------------------------------------------
// Thickets (5.6): any number of blockers per attacker (R-K1)
// ---------------------------------------------------------------------------

export interface BlockPlan {
  /** blocker uid -> attacker uid (several blockers may share an attacker: a Thicket). */
  blocks: Record<string, string>;
  /** A blocker tapped first, waiting for an attacker. */
  pendingBlocker: string | null;
  /** An attacker tapped first, waiting for a blocker. */
  pendingAttacker: string | null;
}

export const EMPTY_BLOCK_PLAN: BlockPlan = { blocks: {}, pendingBlocker: null, pendingAttacker: null };

/** Spirits of the defending player that could block at least one current attacker. */
export function possibleBlockers(state: DuelState): string[] {
  const c = state.combat;
  if (!c || state.phase !== 'declareBlockers') return [];
  return state.players[defenderOf(state)].spirits.filter((s) => c.attackers.some((a) => canBlock(state, s.uid, a))).map((s) => s.uid);
}

/** `blocker` blocks `attacker` (joining its Thicket if others already do); the pending taps clear. */
function assign(plan: BlockPlan, blocker: string, attacker: string): BlockPlan {
  return { blocks: { ...plan.blocks, [blocker]: attacker }, pendingBlocker: null, pendingAttacker: null };
}

/** Why `blocker` can't block `attacker`, worded as 5.9 (the engine's `blockReason`). */
export function blockError(state: DuelState, blocker: string, attacker: string): string {
  return blockReason(state, blocker, attacker) ?? SHORT.cantBlock;
}

/**
 * The defending player tapped a spirit while assigning blocks (5.6). `mine` = one of the
 * defender's spirits, otherwise an attacker (enemy side).
 * - Tap a blocker, then an attacker (or the other way round) to pair them; a second blocker
 *   paired with the same attacker joins its Thicket.
 * - Tapping an assigned blocker (with no attacker waiting) unassigns it.
 * - An illegal pairing leaves the plan as it is and returns the reason (the tile shakes).
 */
export function tapForBlock(state: DuelState, plan: BlockPlan, uid: string, mine: boolean): { plan: BlockPlan; error?: string } {
  const c = state.combat;
  if (!c) return { plan };
  if (mine) {
    // An attacker was tapped first: pair (moving this blocker if it was blocking another).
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
      const first = c.attackers.find((a) => findSpirit(state, a));
      return { plan, error: first ? blockError(state, uid, first) : SHORT.cantBlock };
    }
    // A single attacker? Pair right away.
    if (c.attackers.length === 1) return { plan: assign(plan, uid, c.attackers[0]) };
    return { plan: { ...plan, pendingBlocker: uid, pendingAttacker: null } };
  }
  // Tapped an enemy spirit.
  if (!c.attackers.includes(uid)) return { plan, error: SHORT.notAttacking };
  if (plan.pendingBlocker) {
    if (canBlock(state, plan.pendingBlocker, uid)) return { plan: assign(plan, plan.pendingBlocker, uid) };
    return { plan, error: blockError(state, plan.pendingBlocker, uid) };
  }
  if (plan.pendingAttacker === uid) return { plan: { ...plan, pendingAttacker: null } };
  return { plan: { ...plan, pendingAttacker: uid, pendingBlocker: null } };
}

/**
 * Drag-to-join (5.6, P4-PROD-07): one of your spirits dragged onto an attacker pairs with it,
 * joining its Thicket when it already has blockers, or moves there from the attacker it was
 * blocking. Dropped on the attacker it already blocks, nothing changes. An illegal pairing
 * leaves the plan as it is and returns the reason, as a tap does.
 */
export function dragForBlock(state: DuelState, plan: BlockPlan, blocker: string, attacker: string): { plan: BlockPlan; error?: string } {
  if (plan.blocks[blocker] === attacker) return { plan: { ...plan, pendingBlocker: null, pendingAttacker: null } };
  const res = tapForBlock(state, { ...plan, pendingAttacker: attacker, pendingBlocker: null }, blocker, true);
  return res.error ? { plan, error: res.error } : res;
}

/** Drop assignments that are no longer legal (after a reload or a state change). Thickets stay. */
export function sanitizeBlocks(state: DuelState, blocks: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [b, a] of Object.entries(blocks)) if (canBlock(state, b, a)) out[b] = a;
  return out;
}

/** The blockers of `attacker` in a plan, in battlefield order. */
export function blockersOf(state: DuelState, blocks: Record<string, string>, attacker: string): string[] {
  return state.players[defenderOf(state)].spirits.filter((s) => blocks[s.uid] === attacker).map((s) => s.uid);
}

/** The blocks to show: the plan while you declare, else the declared ones (the enemy's included). */
export function shownBlocks(state: DuelState, planned: Record<string, string> | null): Record<string, string> {
  if (planned) return planned;
  return state.combat && state.phase !== 'declareAttackers' ? state.combat.blocks : {};
}

export interface ThicketChip {
  attacker: string;
  /** Blockers in battlefield order. */
  blockers: string[];
  power: number;
  /** Total toughness left (toughness minus damage) of the blockers. */
  toughness: number;
  text: string;
}

/** The `Thicket ×2 · 5 vs 4` chip of an attacker with two or more blockers (5.6). */
export function thicketChip(state: DuelState, blocks: Record<string, string>, attacker: string): ThicketChip | null {
  const blockers = blockersOf(state, blocks, attacker);
  if (blockers.length < 2 || !findSpirit(state, attacker)) return null;
  const power = Math.max(0, getSpiritView(state, attacker).power);
  let toughness = 0;
  for (const b of blockers) {
    const v = getSpiritView(state, b);
    toughness += Math.max(0, v.toughness - v.damage);
  }
  return { attacker, blockers, power, toughness, text: GLIMPSE.thicket(blockers.length, power, toughness) };
}

export interface IncomingDamage {
  /** Damage the defending player would take with these blocks (combat damage only). */
  total: number;
  /** Per attacker uid: damage it would deal to the defending player. */
  byAttacker: Record<string, number>;
  unblocked: number;
}

/**
 * A quick preview of combat damage to the defending player (blocks only: the Glimpse adds the
 * Bud, tricks and abilities). Overgrow carries the excess over the Thicket's lethal damage.
 */
export function incomingDamage(state: DuelState, blocks: Record<string, string>): IncomingDamage {
  const out: IncomingDamage = { total: 0, byAttacker: {}, unblocked: 0 };
  const c = state.combat;
  if (!c) return out;
  for (const a of c.attackers) {
    if (!findSpirit(state, a)) continue;
    const av = getSpiritView(state, a);
    const power = Math.max(0, av.power);
    const blockers = blockersOf(state, blocks, a);
    let dmg = 0;
    if (blockers.length === 0) {
      dmg = power;
      out.unblocked++;
    } else if (av.keywords.includes('overgrow')) {
      let lethal = 0;
      for (const b of blockers) lethal += av.keywords.includes('venom') ? 1 : Math.max(1, getSpiritView(state, b).toughness - getSpiritView(state, b).damage);
      dmg = Math.max(0, power - lethal);
    }
    out.byAttacker[a] = dmg;
    out.total += dmg;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Attack pre-selection (FC-05)
// ---------------------------------------------------------------------------

/** Spirits of yours that could attack now (pre-selection in main1, or the declaration). */
export function ableAttackers(state: DuelState): string[] {
  if (state.active !== 'player') return [];
  return state.players.player.spirits.filter((s) => canAttack(state, s.uid)).map((s) => s.uid);
}

/** Toggle one planned attacker (5.6); only able attackers can be planned. */
export function toggleAttacker(state: DuelState, planned: readonly string[], uid: string): string[] {
  if (planned.includes(uid)) return planned.filter((x) => x !== uid);
  return canAttack(state, uid) ? [...planned, uid] : planned.slice();
}

/** The planned attackers still able to attack, in battlefield order (stale ones drop out). */
export function plannedAttackers(state: DuelState, planned: readonly string[]): string[] {
  const set = new Set(planned);
  return ableAttackers(state).filter((uid) => set.has(uid));
}

/**
 * After `goToCombat` with attackers planned, the declaration is sent on its own once you
 * reach the declaration step, unless something budded during Rustle (5.6): then the
 * selection stays and you re-confirm. `rustleBudded` is whether anything was added since.
 */
export function autoDeclare(state: DuelState, planned: readonly string[], rustleBudded: boolean): Action | null {
  if (rustleBudded || state.phase !== 'declareAttackers' || state.active !== 'player' || state.priority !== null) return null;
  const attackers = plannedAttackers(state, planned);
  return attackers.length > 0 ? { type: 'declareAttackers', player: 'player', attackers } : null;
}

/**
 * `autoDeclare`'s `rustleBudded`, updated with each new state (one engine action; `prev` is
 * the state before it). It is read from the action's events, not only from the resting
 * state: when you hold no option, an enemy cast at your Rustle buds, unfurls and Rustle
 * closes inside one action, so no resting state ever shows it budding (P4-RULES-01).
 * Only public facts count (`budAdded` events, the Bud), never whether the engine stopped
 * for the enemy, so the outcome is the same whether or not it held another option (K4).
 * Cleared in main1 and on their turn.
 */
export function nextRustleBudded(flag: boolean, prev: DuelState | null, next: DuelState): boolean {
  if (next.active !== 'player' || next.phase === 'main1') return false;
  if (next.phase === 'rustle' && next.bud.length > 0) return true;
  // Was the action taken inside your Rustle? Closing Rustle always stops at your declaration,
  // so every item added after the action entered Rustle was added during it.
  let inRustle = !!prev && prev.active === 'player' && prev.turn === next.turn && prev.phase === 'rustle';
  for (const e of next.events ?? []) {
    if (e.type === 'windowOpened') inRustle = e.phase === 'rustle';
    else if (e.type === 'attack') inRustle = false;
    else if (inRustle && e.type === 'budAdded') return true;
  }
  return flag;
}

// ---------------------------------------------------------------------------
// The Glimpse (5.6, FC-02)
// ---------------------------------------------------------------------------

export interface GlimpseMark {
  /** It falls (🥀). */
  falls: boolean;
  /** Damage taken (`−N`). */
  damage: number;
  /** A random pick decides it (`?`). */
  uncertain: boolean;
}

export interface GlimpseView {
  marks: Record<string, GlimpseMark>;
  /** Each player's life change (negative = loss), and whether a random pick decides it. */
  life: Record<PlayerId, { delta: number; uncertain: boolean }>;
  raw: GlimpseResult;
}

/** When the Glimpse shows (5.6): declareBlockers and Brink, never in a trigger-only say. */
export function glimpseShown(s: DuelState): boolean {
  return !s.winner && s.resume === null && !!s.combat && (s.phase === 'declareBlockers' || s.phase === 'brink') && s.combat.attackers.length > 0;
}

/**
 * The Glimpse of the moment (5.6): at declareBlockers the planned blocks (`planned`) are applied
 * to a copy; at Brink the declared ones are read. `preview` is the trick being dragged or aimed.
 * Null when hidden (outside those steps, in a trigger-only say, or with nothing in combat).
 */
export function glimpseFor(s: DuelState, planned?: Record<string, string> | null, preview?: Action): GlimpseView | null {
  if (!glimpseShown(s)) return null;
  const c = s.combat!;
  const st: DuelState = s.phase === 'declareBlockers' && planned ? { ...s, combat: { ...c, blocks: { ...planned } } } : s;
  let raw: GlimpseResult;
  try {
    raw = glimpseCombat(st, preview);
  } catch {
    return null;
  }
  const marks: Record<string, GlimpseMark> = {};
  const unsure = new Set(raw.uncertain);
  const fell = new Set(raw.falls);
  const touched = new Set<string>([...raw.falls, ...Object.keys(raw.damage), ...raw.uncertain.filter((u) => u !== 'player' && u !== 'enemy')]);
  for (const uid of touched) {
    marks[uid] = { falls: fell.has(uid), damage: raw.damage[uid] ?? 0, uncertain: unsure.has(uid) };
  }
  return {
    marks,
    life: {
      player: { delta: raw.life.player, uncertain: unsure.has('player') },
      enemy: { delta: raw.life.enemy, uncertain: unsure.has('enemy') },
    },
    raw,
  };
}

/** The marker text of a spirit's predicted outcome: 🥀, `−N` or `?` (5.6). */
export function glimpseMarkText(m: GlimpseMark): string {
  if (m.uncertain) return GLIMPSE.unsure;
  if (m.falls) return GLIMPSE.fallMark;
  return m.damage > 0 ? `−${m.damage}` : '';
}

/** A life chip's delta: `−4`, `+2`, `?` or '' (5.6). */
export function glimpseLifeText(l: { delta: number; uncertain: boolean }): string {
  if (l.uncertain) return GLIMPSE.unsure;
  if (l.delta === 0) return '';
  return l.delta < 0 ? `−${-l.delta}` : `+${l.delta}`;
}

/**
 * The Brink hint (5.2): "Elk falls 🥀 · Old Ruo −4", marked "if nothing changes" (5.6). At most
 * two falls are named; more read "3 spirits fall 🥀".
 */
/** The longest spirit name the Glimpse hint spells out ("Elk in the Bracken falls 🥀"). */
const GLIMPSE_NAME_MAX = 20;

export function glimpseSummary(s: DuelState, g: GlimpseView, enemyName: string): string {
  const parts: string[] = [];
  const fallers = g.raw.falls.filter((uid) => !g.marks[uid]?.uncertain);
  const nameOf = (uid: string) => {
    const sp = findSpirit(s, uid);
    return sp ? getCardDef(sp.defId).name : '';
  };
  // One faller is named (if its name is short enough to keep the hint whole, LR-22); more are
  // counted: the tiles mark each one 🥀.
  if (fallers.length > 1) parts.push(GLIMPSE.manyFall(fallers.length));
  else if (fallers.length === 1) {
    const name = nameOf(fallers[0]);
    parts.push(name.length <= GLIMPSE_NAME_MAX ? GLIMPSE.falls(name) : GLIMPSE.oneFalls);
  }
  const who = (p: PlayerId) => (p === 'player' ? GLIMPSE.you : enemyName);
  for (const p of ['enemy', 'player'] as const) {
    const text = glimpseLifeText(g.life[p]);
    if (text) parts.push(`${who(p)} ${text}`);
  }
  if (parts.length === 0) parts.push(GLIMPSE.nothing);
  return GLIMPSE.hint(parts.join(' · '));
}

/** Lethal for you (the "Lethal!" chip on your life badge, LR-22): the Glimpse's loss reaches your life. */
export function lethalToYou(s: DuelState, g: GlimpseView | null): boolean {
  if (!g || g.life.player.uncertain) return false;
  return -g.life.player.delta >= s.players.player.life && g.life.player.delta < 0;
}

// ---------------------------------------------------------------------------
// The Rake sheet (5.6)
// ---------------------------------------------------------------------------

export interface RakeRow {
  uid: string;
  name: string;
  /** Damage that is lethal to it (R-K4). */
  needs: number;
  /** It has Nettle: pricks the attacker if dealt damage (the 🌵 warning). */
  nettle: boolean;
  assigned: number;
}

export interface RakeModel {
  attacker: string;
  power: number;
  rows: RakeRow[];
  /** Overgrow: the `→ Old Ruo` row exists. */
  overgrow: boolean;
  /** Overgrow damage to the player; enabled only once every blocker has lethal. */
  toPlayer: number;
  playerEnabled: boolean;
  left: number;
  valid: boolean;
}

/**
 * Your attackers whose Rake matters at your Brink (5.6), or whose stored split is still valid
 * (`rakeOpen`): the `Rake` chip shows.
 */
export function rakeAttackers(s: DuelState): string[] {
  if (s.phase !== 'brink' || s.active !== 'player' || s.resume !== null || !s.combat) return [];
  return s.combat.attackers.filter((a) => findSpirit(s, a) && rakeOpen(s, a));
}

/** The split the sheet starts from: the attacker's chosen one, else `defaultRake`. */
export function rakeStart(s: DuelState, attacker: string): RakeSplit {
  return s.combat?.rake[attacker] ?? defaultRake(s, attacker);
}

/** The Rake sheet's rows and totals for a split (5.6). */
export function rakeModel(s: DuelState, attacker: string, split: RakeSplit): RakeModel {
  const av = getSpiritView(s, attacker);
  const power = Math.max(0, av.power);
  const rows: RakeRow[] = currentBlockers(s, attacker).map((uid) => {
    const v = getSpiritView(s, uid);
    return { uid, name: v.def.name, needs: lethalFor(s, uid, attacker), nettle: v.keywords.includes('thorns'), assigned: split.blockers[uid] ?? 0 };
  });
  const overgrow = av.keywords.includes('overgrow');
  const used = rows.reduce((n, r) => n + r.assigned, 0) + split.toPlayer;
  const playerEnabled = overgrow && rows.every((r) => r.assigned >= r.needs);
  return { attacker, power, rows, overgrow, toPlayer: split.toPlayer, playerEnabled, left: power - used, valid: validRake(s, attacker, split) };
}

/** Tap a row: +1 there if power is left (5.6). `to` is a blocker uid or 'player'. */
export function rakeAdd(s: DuelState, attacker: string, split: RakeSplit, to: string): RakeSplit {
  const m = rakeModel(s, attacker, split);
  if (m.left <= 0) return split;
  if (to === 'player') return m.playerEnabled ? { ...split, toPlayer: split.toPlayer + 1 } : split;
  return { ...split, blockers: { ...split.blockers, [to]: (split.blockers[to] ?? 0) + 1 } };
}

/** Long-press a row: clear it (5.6). Clearing a blocker below lethal also clears the player row. */
export function rakeClear(split: RakeSplit, to: string): RakeSplit {
  if (to === 'player') return { ...split, toPlayer: 0 };
  const blockers = { ...split.blockers };
  delete blockers[to];
  return { blockers, toPlayer: 0 };
}

/** The `rake` action of a split (5.6). */
export function rakeAction(attacker: string, split: RakeSplit): Action {
  const blockers: Record<string, number> = {};
  for (const [uid, n] of Object.entries(split.blockers)) if (n > 0) blockers[uid] = n;
  return { type: 'rake', player: 'player', attacker, blockers, toPlayer: split.toPlayer };
}
