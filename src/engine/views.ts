/**
 * Read-only queries over a DuelState: spirit lookup and computed stats
 * (base + permanent + temporary + anthems + relic anthems).
 */
import { getCardDef, getRelicDef } from './db';
import { whoMustAct } from './duel';
import { canPayCost } from './payment';
import { budItemDefId, budItemName, refLabel } from './resolve';
import type {
  BudItem,
  CardDef,
  Cost,
  DuelState,
  Element,
  Keyword,
  PlayerId,
  RelicEffect,
  SpiritInPlay,
  TalismanInPlay,
  TargetRef,
  TriggerKind,
} from './types';

/** Computed (current) view of a spirit on the battlefield, including anthems, relics and buffs. */
export interface SpiritView {
  uid: string;
  defId: string;
  def: CardDef;
  owner: PlayerId;
  power: number;
  toughness: number;
  damage: number;
  keywords: Keyword[];
  exhausted: boolean;
  arrivedThisTurn: boolean;
  isToken: boolean;
}

/**
 * Energy available to a player right now, counting every source: ready shrines,
 * ready energy talismans and the floating pool. Each source/pool entry is 1 energy.
 */
export interface EnergySummary {
  /** Energy that can only be of this element: ready single-element shrines/talismans and pool entries of it. */
  byElement: Record<Element, number>;
  /**
   * Energy that can be of more than one element (counted once here, not in byElement):
   * ready dual shrines, ready multi-element talismans and 'any' pool entries.
   */
  flexible: number;
  /** All energy available (ready shrines + ready energy talismans + pool). */
  total: number;
  /** Floating pool entries (included in byElement/flexible/total). */
  pool: number;
  /** Ready energy talismans (included in byElement/flexible/total). */
  talismans: number;
}

/** Elements an energy source produces: a shrine's elements, a talisman's `produces` (empty: no energy). */
export function sourceElements(def: CardDef): readonly Element[] {
  if (def.type === 'talisman') return def.produces ?? [];
  if (def.type === 'shrine') return def.elements;
  return [];
}

export function findTalisman(state: DuelState, uid: string): TalismanInPlay | undefined {
  for (const t of state.players.player.talismans) if (t.uid === uid) return t;
  for (const t of state.players.enemy.talismans) if (t.uid === uid) return t;
  return undefined;
}

/** A spirit or talisman with this uid is on the battlefield. */
export function isOnBattlefield(state: DuelState, uid: string): boolean {
  return findSpirit(state, uid) !== undefined || findTalisman(state, uid) !== undefined;
}

export function findSpirit(state: DuelState, uid: string): SpiritInPlay | undefined {
  for (const s of state.players.player.spirits) if (s.uid === uid) return s;
  for (const s of state.players.enemy.spirits) if (s.uid === uid) return s;
  return undefined;
}

/** All relic effects held by a player, flattened. */
export function relicEffects(state: DuelState, player: PlayerId): RelicEffect[] {
  const relics = state.players[player].relics;
  if (relics.length === 0) return [];
  const out: RelicEffect[] = [];
  for (const id of relics) for (const e of getRelicDef(id).effects) out.push(e);
  return out;
}

export interface Stats {
  def: CardDef;
  /** Raw computed power (may be negative). */
  power: number;
  toughness: number;
}

/** Current power/toughness of a spirit in play. */
export function computeStats(state: DuelState, s: SpiritInPlay): Stats {
  const def = getCardDef(s.defId);
  let power = (def.power ?? 0) + s.permPower + s.tempPower;
  let toughness = (def.toughness ?? 0) + s.permToughness + s.tempToughness;
  const owner = state.players[s.owner];
  // Spirit anthems: other spirits you control.
  for (const o of owner.spirits) {
    if (o.uid === s.uid) continue;
    const od = getCardDef(o.defId);
    if (!od.abilities) continue;
    for (const ab of od.abilities) {
      if (ab.kind === 'anthem' && (ab.element === undefined || def.elements.includes(ab.element))) {
        power += ab.power;
        toughness += ab.toughness;
      }
    }
  }
  // Talisman anthems: all spirits you control (there is no "other").
  for (const t of owner.talismans) {
    const td = getCardDef(t.defId);
    if (!td.abilities) continue;
    for (const ab of td.abilities) {
      if (ab.kind === 'anthem' && (ab.element === undefined || def.elements.includes(ab.element))) {
        power += ab.power;
        toughness += ab.toughness;
      }
    }
  }
  for (const id of owner.relics) {
    for (const e of getRelicDef(id).effects) {
      if (e.kind === 'elementAnthem' && (e.element === undefined || def.elements.includes(e.element))) {
        power += e.power;
        toughness += e.toughness;
      }
    }
  }
  return { def, power, toughness };
}

export function hasKeyword(s: SpiritInPlay, def: CardDef, kw: Keyword): boolean {
  return (def.keywords?.includes(kw) ?? false) || s.permKeywords.includes(kw) || s.tempKeywords.includes(kw);
}

export function keywordsOf(s: SpiritInPlay, def: CardDef): Keyword[] {
  const out: Keyword[] = [];
  const add = (k: Keyword) => {
    if (!out.includes(k)) out.push(k);
  };
  def.keywords?.forEach(add);
  s.permKeywords.forEach(add);
  s.tempKeywords.forEach(add);
  return out;
}

/** Current power used for dealing damage and power checks (floors at 0). */
export function currentPower(state: DuelState, s: SpiritInPlay): number {
  return Math.max(0, computeStats(state, s).power);
}

export function viewOf(state: DuelState, s: SpiritInPlay): SpiritView {
  const st = computeStats(state, s);
  return {
    uid: s.uid,
    defId: s.defId,
    def: st.def,
    owner: s.owner,
    power: Math.max(0, st.power),
    toughness: st.toughness,
    damage: s.damage,
    keywords: keywordsOf(s, st.def),
    exhausted: s.exhausted,
    arrivedThisTurn: s.arrivedThisTurn,
    isToken: s.isToken,
  };
}

export function getSpiritView(state: DuelState, uid: string): SpiritView {
  const s = findSpirit(state, uid);
  if (!s) throw new Error(`No spirit on the battlefield with uid ${uid}`);
  return viewOf(state, s);
}

export function getSpiritViews(state: DuelState, player: PlayerId): SpiritView[] {
  return state.players[player].spirits.map((s) => viewOf(state, s));
}

// ---------------------------------------------------------------------------
// The Bud and choices, for the UI (plan 2.2; WP-03)
// ---------------------------------------------------------------------------

/** One Bud row for the UI (plan 5.4): what is budding, whose it is, what it aims at and what it cost. */
export interface BudRow {
  /** The item id (`b…`). */
  id: string;
  /** Items budded by the same flush share a batch (2.1); a card or Spur is its own batch. */
  batch: string;
  controller: PlayerId;
  kind: 'rite' | 'spirit' | 'talisman' | 'spur' | 'trigger';
  /** The card cast, the Spur's card or the ability's source card. */
  defId: string;
  /** Log-style name: "Cinder Arrow", "Standing Order's Spur", "The Gleaner's ability". */
  name: string;
  /** The hand uid of a cast card; the source permanent's uid for a Spur or an ability. */
  sourceUid: string;
  target?: TargetRef;
  /** "your Elk in the Bracken", "Enemy's Cinder Arrow", "you", "Enemy" (5.9 wording). */
  targetLabel?: string;
  /** Energy paid: the card's cost, or the Spur's energy cost. Absent for abilities. */
  cost?: Cost;
  /** A Spur's life cost. */
  life?: number;
  /** Spirit uids offered at cast (R-B3). */
  offeringPaid?: string[];
  /** Abilities only: the trigger kind and keyword builtin, for the trigger-label ribbon (5.4a). */
  on?: TriggerKind | 'prick';
  builtin?: 'kindle' | 'perennial' | 'thorns';
}

function budRowOf(state: DuelState, item: BudItem): BudRow {
  const src = item.source;
  const defId = budItemDefId(item);
  const row: BudRow = {
    id: item.id,
    batch: item.batch,
    controller: item.controller,
    kind: 'trigger',
    defId,
    name: budItemName(item),
    sourceUid: src.kind === 'card' ? src.card.uid : src.uid,
  };
  if (src.kind === 'card') {
    const def = getCardDef(defId);
    row.kind = def.type === 'spirit' || def.type === 'talisman' ? def.type : 'rite';
    row.cost = def.cost;
  } else if (src.kind === 'spur') {
    row.kind = 'spur';
    const ab = getCardDef(defId).abilities?.[src.index];
    if (ab?.kind === 'spur') {
      row.cost = ab.cost;
      if (ab.life) row.life = ab.life;
    }
  } else {
    row.on = src.on;
    if (src.builtin) row.builtin = src.builtin;
  }
  if (item.target) {
    row.target = item.target;
    row.targetLabel = refLabel(state, item.target);
  }
  if (item.offeringPaid) row.offeringPaid = item.offeringPaid.slice();
  return row;
}

/** The Bud as UI rows, top first (the first row unfurls next). */
export function budView(state: DuelState): BudRow[] {
  const out: BudRow[] = [];
  for (let i = state.bud.length - 1; i >= 0; i--) out.push(budRowOf(state, state.bud[i]));
  return out;
}

/** The open (head) choice as the UI shows it (plan 5.4b–5.4d). */
export type ChoiceView =
  | {
      kind: 'stake';
      player: PlayerId;
      /** The budding item facing the Stake. */
      id: string;
      item: BudRow;
      amount: number;
      /** The Nip's controller and card (already in their Fallen pile, so this reads the same after a reload). */
      by: PlayerId;
      nipUid: string;
      nipDefId: string;
      nipName: string;
      /** Whether paying is possible (always true when the engine asks, R-N3 step 2). */
      canPay: boolean;
    }
  | {
      kind: 'order';
      player: PlayerId;
      /** The player's abilities in the pre-filled unfurl order (first = unfurls first). */
      rows: BudRow[];
      /** The other player's abilities of the same batch (the locked row), top first. */
      others: BudRow[];
    }
  | {
      kind: 'aim';
      player: PlayerId;
      id: string;
      item: BudRow;
      targets: TargetRef[];
      targetLabels: string[];
    };

/** The head choice for the UI, or null when none is open. */
export function choiceView(state: DuelState): ChoiceView | null {
  const c = state.choices[0];
  if (!c) return null;
  const rowOf = (id: string): BudRow | null => {
    const item = state.bud.find((b) => b.id === id);
    return item ? budRowOf(state, item) : null;
  };
  switch (c.kind) {
    case 'stake': {
      const item = rowOf(c.id);
      if (!item) return null;
      return {
        kind: 'stake',
        player: c.player,
        id: c.id,
        item,
        amount: c.amount,
        by: c.by,
        nipUid: c.nipUid,
        nipDefId: c.nipDefId,
        nipName: getCardDef(c.nipDefId).name,
        canPay: canPayCost(state, c.player, { generic: c.amount, pips: [] }),
      };
    }
    case 'order': {
      const rows = c.ids.map(rowOf).filter((r): r is BudRow => r !== null);
      const batch = rows[0]?.batch;
      const others = budView(state).filter((r) => r.batch === batch && r.controller !== c.player);
      return { kind: 'order', player: c.player, rows, others };
    }
    case 'aim': {
      const item = rowOf(c.id);
      if (!item) return null;
      return { kind: 'aim', player: c.player, id: c.id, item, targets: c.targets.slice(), targetLabels: c.targets.map((t) => refLabel(state, t)) };
    }
  }
}

/**
 * `p` has a say (plan 2.2): no choice is open and `p` acts now. The UI uses it, not
 * `priority`, for hand glow, Spur gems, Slip in and the pass Till dawn sends, because
 * `priority` keeps its value while a choice is open (R-P10).
 */
export function hasSay(state: DuelState, p: PlayerId): boolean {
  return state.choices.length === 0 && state.phase !== 'ended' && whoMustAct(state) === p;
}
