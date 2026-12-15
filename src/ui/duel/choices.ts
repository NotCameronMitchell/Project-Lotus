/**
 * The round-2 choice surfaces and Bud rows of the duel screen (plan 5.4a–5.4d; FC-29), as pure
 * models: the Bud sheet's ability rows (copies collapsed, batch brackets, the static lines), the
 * order sheet ("Which unfurls first?": ↑, `Split`, the locked enemy row), the stake prompt (the
 * question, the payment preview, where it anchors) and re-aim. Everything reads the engine API
 * only (`budView`, `choiceView`, `copyKey`, `planStakePayment`), so it is unit-tested without a DOM.
 */
import { budView, choiceView, copyKey, getCardDef, planStakePayment } from '../../engine';
import type { BudItem, BudRow, DuelState, PlayerId, TargetRef } from '../../engine';
import { CHOICE, ROUND2 } from './copy';
import { refKey, triggerLabel, uiLabel } from './logic';

// ---------------------------------------------------------------------------
// The Bud sheet (5.4, 5.4a)
// ---------------------------------------------------------------------------

/** A Bud sheet row: one item, or identical copies collapsed into one "×N" row. */
export interface BudSheetRow {
  /** The first (topmost) row of the group. */
  row: BudRow;
  /** Every item id of the group, top first (copies: more than one). */
  ids: string[];
  /** An ability (trigger) row: dashed mini, ribbon, "ability" in the cost column. */
  ability: boolean;
  /** The ribbon's short trigger label. */
  label: string;
  /** The target label in the UI's words ("their Ashtail Fox"). */
  target?: string;
  /** The bracket of its batch: where it starts and ends, and the owner label at an owner change. */
  bracket: { first: boolean; last: boolean; owner?: string } | null;
}

export interface BudSheetModel {
  rows: BudSheetRow[];
  /** Any ability row: the "ability" reminder line (5.4a). */
  abilityReminder: boolean;
  /** A bracket holding both owners' abilities: the APNAP tip (5.4a). */
  apnapTip: boolean;
}

/** Two items are copies of each other (the engine's `copyKey`: same batch, source, kind and target). */
function copyKeyOf(s: DuelState, id: string): string | null {
  const item = s.bud.find((b: BudItem) => b.id === id);
  return item ? copyKey(item) : null;
}

/**
 * The Bud sheet's rows (5.4a): newest first, identical copies collapsed into one "×N" row (the
 * sheet expands it on tap), rows of the same batch bracketed, and labelled by owner when both
 * sides budded at once (the player whose turn it isn't sits on top).
 */
export function budSheetModel(s: DuelState, enemyName: string): BudSheetModel {
  const view = budView(s);
  const rows: BudSheetRow[] = [];
  for (const r of view) {
    const prev = rows[rows.length - 1];
    const key = r.kind === 'trigger' ? copyKeyOf(s, r.id) : null;
    if (prev && key && prev.row.kind === 'trigger' && copyKeyOf(s, prev.row.id) === key) {
      prev.ids.push(r.id);
      continue;
    }
    rows.push({
      row: r,
      ids: [r.id],
      ability: r.kind === 'trigger',
      label: r.kind === 'trigger' ? triggerLabel(r.on, r.builtin) : '',
      target: uiLabel(r.targetLabel, enemyName),
      bracket: null,
    });
  }
  let apnapTip = false;
  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (j + 1 < rows.length && rows[j + 1].row.batch === rows[i].row.batch) j++;
    const members = rows.slice(i, j + 1);
    const count = members.reduce((n, m) => n + m.ids.length, 0);
    if (count >= 2 && members.some((m) => m.ability)) {
      const owners = new Set(members.map((m) => m.row.controller));
      const both = owners.size > 1;
      if (both) apnapTip = true;
      members.forEach((m, k) => {
        const ownerChange = k === 0 || members[k - 1].row.controller !== m.row.controller;
        m.bracket = {
          first: k === 0,
          last: k === members.length - 1,
          ...(both && ownerChange ? { owner: m.row.controller === 'player' ? CHOICE.bracketYours : CHOICE.bracketTheirs(enemyName) } : {}),
        };
      });
    }
    i = j + 1;
  }
  return { rows, abilityReminder: rows.some((r) => r.ability), apnapTip };
}

// ---------------------------------------------------------------------------
// The order sheet (5.4b)
// ---------------------------------------------------------------------------

/** One row of the order sheet: an ability, or identical copies ("×N") that unfurl together. */
export interface OrderRow {
  ids: string[];
  defId: string;
  name: string;
  /** "On arrival → their Ashtail Fox" (the second line). */
  line: string;
}

export interface OrderModel {
  rows: OrderRow[];
  /** The enemy's abilities of the same moment, locked: "Old Ruo's abilities ×2 · unfurl before yours". */
  locked: { text: string; count: number; position: 'top' | 'bottom' } | null;
}

/**
 * The order sheet's rows, pre-filled in the R-G7 order (the engine's `choiceView`), identical
 * copies collapsed. The enemy's same-moment abilities form one locked row: at the top on your
 * turn ("unfurl before yours": the player whose turn it isn't goes first), at the bottom on theirs.
 */
export function orderModel(s: DuelState, enemyName: string): OrderModel | null {
  const v = choiceView(s);
  if (!v || v.kind !== 'order' || v.player !== 'player') return null;
  const rows: OrderRow[] = [];
  let lastKey: string | null = null;
  for (const r of v.rows) {
    const key = copyKeyOf(s, r.id);
    const prev = rows[rows.length - 1];
    if (prev && key && key === lastKey) {
      prev.ids.push(r.id);
      continue;
    }
    lastKey = key;
    const label = triggerLabel(r.on, r.builtin);
    const target = uiLabel(r.targetLabel, enemyName);
    rows.push({ ids: [r.id], defId: r.defId, name: getCardDef(r.defId).name, line: target ? `${label} → ${target}` : label });
  }
  const n = v.others.length;
  const before = s.active === 'player';
  return { rows, locked: n > 0 ? { text: ROUND2.lockedRow(enemyName, n, before), count: n, position: before ? 'top' : 'bottom' } : null };
}

/** ↑: move row `i` up one place (5.4b). */
export function moveUp(rows: readonly OrderRow[], i: number): OrderRow[] {
  if (i <= 0 || i >= rows.length) return rows.slice();
  const out = rows.slice();
  [out[i - 1], out[i]] = [out[i], out[i - 1]];
  return out;
}

/** `Split`: peel one copy off a "×N" row into its own row directly below (5.4b; repeatable). */
export function splitRow(rows: readonly OrderRow[], i: number): OrderRow[] {
  const r = rows[i];
  if (!r || r.ids.length < 2) return rows.slice();
  const out = rows.slice();
  out.splice(i, 1, { ...r, ids: r.ids.slice(0, -1) }, { ...r, ids: r.ids.slice(-1) });
  return out;
}

/** The `orderTriggers` ids of the sheet (first = unfurls first). */
export function orderIds(rows: readonly OrderRow[]): string[] {
  return rows.flatMap((r) => r.ids);
}

// ---------------------------------------------------------------------------
// Re-aim (5.4c)
// ---------------------------------------------------------------------------

export interface AimModel {
  id: string;
  name: string;
  targets: TargetRef[];
  /** refKeys of the legal targets: they glow on the board. */
  keys: Set<string>;
}

/** The open re-aim choice of yours (5.4c), if any. */
export function aimModel(s: DuelState): AimModel | null {
  const v = choiceView(s);
  if (!v || v.kind !== 'aim' || v.player !== 'player') return null;
  return { id: v.id, name: v.item.name, targets: v.targets, keys: new Set(v.targets.map(refKey)) };
}

// ---------------------------------------------------------------------------
// The stake prompt (5.4d)
// ---------------------------------------------------------------------------

export interface StakeModel {
  amount: number;
  /** The item facing the Stake (its mini). */
  defId: string;
  question: string;
  subline: string;
  /** The energy sources (shrines, talismans) the planner would exhaust: outlined on the board. */
  sources: string[];
  /** Pool energy it would spend, and sources exhausted, for the preview pips. */
  poolPips: number;
  /** The item's target, when it is one of your spirits (the prompt must not cover it). */
  target?: TargetRef;
}

/** The stake prompt of yours (5.4d), from public facts only (and the Nip named from `nipDefId`). */
export function stakeModel(s: DuelState): StakeModel | null {
  const v = choiceView(s);
  if (!v || v.kind !== 'stake' || v.player !== 'player') return null;
  const name = getCardDef(v.item.defId).name;
  const itemName = v.item.kind === 'trigger' ? `${name}'s ability` : v.item.kind === 'spur' ? `${name}'s Spur` : name;
  const plan = planStakePayment(s, 'player', v.amount);
  return {
    amount: v.amount,
    defId: v.item.defId,
    question: ROUND2.stakeQuestion(v.amount, itemName),
    subline: ROUND2.stakeSubline(v.nipName),
    sources: plan ? plan.sources.map((x) => x.uid) : [],
    poolPips: plan ? plan.pool.length : 0,
    ...(v.item.target ? { target: v.item.target } : {}),
  };
}

/** Whose choice is open: the player's own surfaces show; the enemy's shows "considers…". */
export function choiceOwner(s: DuelState): PlayerId | null {
  return s.choices[0]?.player ?? null;
}
