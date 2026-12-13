/**
 * Read-only queries over a DuelState: spirit lookup and computed stats
 * (base + permanent + temporary + anthems + relic anthems).
 */
import { getCardDef, getRelicDef } from './db';
import type { CardDef, DuelState, Element, Keyword, PlayerId, RelicEffect, SpiritInPlay, TalismanInPlay } from './types';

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
