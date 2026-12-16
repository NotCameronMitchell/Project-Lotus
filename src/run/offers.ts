/**
 * Card and relic offers: the draft pool, draft offers (DESIGN.md 6.1) and
 * reward offers (6.3). All randomness comes from the caller's Rng.
 */
import { CARDS, RELICS } from '../data';
import { ELEMENTS } from '../engine/types';
import type { CardDef, Element, MetaState, OpponentTier, Rarity, RelicDef, RunState } from '../engine/types';
import type { Rng } from '../engine/rng';
import { cardDef, deckElements, isDualShrine } from './deck';
import { upgradeLevel } from './meta';

export type RarityWeights = Record<Rarity, number>;

/** Max copies of any one (non-mythic) card in run.deck. */
export const MAX_COPIES = 3;
/** Max copies of a mythic card in run.deck. */
export const MYTHIC_MAX_COPIES = 1;

/** How many copies of this card a deck may hold (mythic 1, others 3). */
export function copyLimit(def: CardDef): number {
  return def.rarity === 'mythic' ? MYTHIC_MAX_COPIES : MAX_COPIES;
}
/**
 * Picks in the opening draft: 23 spells, which with 17 attuned shrines make a
 * 40-card deck, the size of a real draft deck and of the hand-built opponent
 * decks (WP-21). Saves keep their own `draft.totalPicks`, so a Sowing saved
 * before the change (14) finishes at its own count.
 */
export const DRAFT_PICKS = 23;
/** Picks (0-based index) before this one are uniform across elements (scaled with DRAFT_PICKS: 2 of 14 → 3 of 23). */
export const OPEN_DRAFT_PICKS = 3;

export const DRAFT_RARITY: RarityWeights = { common: 60, uncommon: 28, rare: 10, mythic: 2 };
export const REWARD_RARITY: Record<OpponentTier, RarityWeights> = {
  normal: { common: 55, uncommon: 32, rare: 11, mythic: 2 },
  elite: { common: 35, uncommon: 40, rare: 20, mythic: 5 },
  // The boss ends the run (no reward); same as elite for completeness.
  boss: { common: 35, uncommon: 40, rare: 20, mythic: 5 },
};
/** Share of offer slots drawn from the deck's top two elements. */
export const DRAFT_BIAS = 0.7;
export const REWARD_BIAS = 0.75;
/** Weight multiplier for dual shrines whose two elements are the deck's top two. */
const DUAL_SHRINE_BOOST = 2;

const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'mythic'];

/** Number of choices per card offer (3, or 4 with Wider Petals). */
export function offerSize(meta: MetaState): number {
  return upgradeLevel(meta, 'wider_petals') > 0 ? 4 : 3;
}

const unlocked = (meta: MetaState, unlock: string | undefined): boolean =>
  unlock === undefined || (meta.unlocks as readonly string[]).includes(unlock);

/**
 * Card ids currently in the draft pool for this meta (base + unlocked; no
 * tokens/basic shrines). Includes dual shrines, talismans and mythics.
 */
export function draftPool(meta: MetaState): string[] {
  return CARDS.filter((c) => !c.token && !c.basic && unlocked(meta, c.unlock)).map((c) => c.id);
}

/** Relics the player can be offered: not boss-only, unlocked. */
export function relicPool(meta: MetaState): RelicDef[] {
  return RELICS.filter((r) => !r.bossOnly && unlocked(meta, r.unlock));
}

/** Elements a relic only helps (its element-specific effects); empty = helps any deck. */
export function relicElements(r: RelicDef): Element[] {
  const out: Element[] = [];
  for (const e of r.effects) if (e.kind === 'elementAnthem' && e.element && !out.includes(e.element)) out.push(e.element);
  return out;
}

/**
 * Common relics Keepsake can grant. With `top` (the deck's main elements), only
 * relics that help the deck: element-free ones, or ones whose elements are all
 * among `top`.
 */
export function keepsakePool(meta: MetaState, top?: readonly Element[]): RelicDef[] {
  const commons = relicPool(meta).filter((r) => r.rarity === 'common');
  if (!top) return commons;
  return commons.filter((r) => relicElements(r).every((e) => top.includes(e)));
}

/**
 * Draft-pool cards the run may still take (fewer copies in the deck than its
 * copyLimit: 1 for mythics, 3 for others).
 * `avoid` ids (e.g. the offer being rerolled) are left out when enough other cards remain.
 */
export function offerableCards(run: RunState, meta: MetaState, avoid: readonly string[] = [], size = 0): CardDef[] {
  const copies = new Map<string, number>();
  for (const id of run.deck) copies.set(id, (copies.get(id) ?? 0) + 1);
  const pool = draftPool(meta)
    .map((id) => cardDef(id))
    .filter((c): c is CardDef => c !== undefined && (copies.get(c.id) ?? 0) < copyLimit(c));
  if (avoid.length === 0) return pool;
  const fresh = pool.filter((c) => !avoid.includes(c.id));
  return fresh.length >= size ? fresh : pool;
}

export interface OfferOptions {
  size: number;
  rarity: RarityWeights;
  /** Elements to favour (the deck's top two); empty = uniform across elements. */
  top: Element[];
  /** Chance that each slot is drawn from `top` (the rest come from other elements). */
  bias: number;
}

const touches = (c: CardDef, els: readonly Element[]): boolean => c.elements.some((e) => els.includes(e));

/**
 * Candidates for a slot drawn for the top elements. Colorless cards (no element)
 * fit every deck, so they can fill such a slot too: at their share of the whole
 * pool (as in an unbiased slot), not lumped in with the top elements' cards,
 * where the many colorless talismans would crowd out the deck's own element
 * cards. Colorless mythics do join the top elements' mythics, so they are
 * offered about as often as an element's mythics.
 */
function topCandidates(rng: Rng, remaining: CardDef[], top: readonly Element[]): CardDef[] {
  const colorless = remaining.filter((c) => c.elements.length === 0);
  if (colorless.length > 0 && rng.next() < colorless.length / remaining.length) return colorless;
  return remaining.filter((c) => touches(c, top) || (c.elements.length === 0 && c.rarity === 'mythic'));
}

/** Rarities present among `items`, keeping only weighted ones when any is (a weight of 0 means "never", if avoidable). */
function presentRarities(items: ReadonlyArray<{ rarity: Rarity }>, weights: RarityWeights): Rarity[] {
  const present = RARITIES.filter((r) => items.some((c) => c.rarity === r));
  const weighted = present.filter((r) => (weights[r] ?? 0) > 0);
  return weighted.length > 0 ? weighted : present;
}

/** Pick a rarity (renormalised over rarities present), then a card of it. */
function pickByRarity(rng: Rng, cands: CardDef[], rarity: RarityWeights, top: Element[]): CardDef {
  const present = presentRarities(cands, rarity);
  const r = rng.weighted(present, (x) => rarity[x] ?? 0);
  const group = cands.filter((c) => c.rarity === r);
  if (top.length < 2) return rng.pick(group);
  return rng.weighted(group, (c) => (isDualShrine(c) && c.elements.every((e) => top.includes(e)) ? DUAL_SHRINE_BOOST : 1));
}

/** Choose an element uniformly (among `elements` with candidates), then its cards. */
function byRandomElement(rng: Rng, remaining: CardDef[], elements: readonly Element[]): CardDef[] {
  const colorless = remaining.filter((c) => c.elements.length === 0);
  if (colorless.length > 0 && rng.next() < colorless.length / remaining.length) return colorless;
  let present = elements.filter((e) => remaining.some((c) => c.elements.includes(e)));
  if (present.length === 0) present = ELEMENTS.filter((e) => remaining.some((c) => c.elements.includes(e)));
  if (present.length === 0) return remaining;
  const e = rng.pick(present);
  return remaining.filter((c) => c.elements.includes(e));
}

/**
 * Build an offer of up to `size` distinct cards from `pool`.
 * Without `top`: each slot picks an element uniformly, then a card by rarity.
 * With `top`: each slot is drawn from the top elements (or, at their share of
 * the pool, colorless cards, which fit any deck) with chance `bias`, otherwise
 * from the other elements (so
 * pivots stay possible); at least one card always touches a top element when
 * the pool allows it.
 */
export function generateOffer(rng: Rng, pool: CardDef[], opts: OfferOptions): string[] {
  const offer: CardDef[] = [];
  const top = opts.top;
  const others = ELEMENTS.filter((e) => !top.includes(e));
  for (let i = 0; i < opts.size; i++) {
    const remaining = pool.filter((c) => !offer.includes(c));
    if (remaining.length === 0) break;
    let cands: CardDef[] = [];
    if (top.length > 0 && rng.next() < opts.bias) cands = topCandidates(rng, remaining, top);
    if (cands.length === 0) cands = byRandomElement(rng, remaining, top.length > 0 ? others : ELEMENTS);
    offer.push(pickByRarity(rng, cands, opts.rarity, top));
  }
  if (top.length > 0 && offer.length > 0 && !offer.some((c) => touches(c, top))) {
    const onTop = pool.filter((c) => !offer.includes(c) && touches(c, top));
    if (onTop.length > 0) offer[rng.int(offer.length)] = pickByRarity(rng, onTop, opts.rarity, top);
  }
  return offer.map((c) => c.id);
}

/**
 * The elements the Sowing offer at pick `pickIndex` (0-based) leans toward: none for the
 * uniform opening picks (`OPEN_DRAFT_PICKS`), then the deck's two main elements. The
 * Sowing screen's "leaning" hint reads this too, so it never claims a lean the offer lacks.
 */
export function draftLean(run: RunState, pickIndex: number): Element[] {
  return pickIndex < OPEN_DRAFT_PICKS ? [] : deckElements(run).slice(0, 2);
}

/** Draft offer for pick `pickIndex` (0-based). */
export function draftOffer(
  run: RunState,
  meta: MetaState,
  rng: Rng,
  pickIndex: number,
  avoid: readonly string[] = [],
): string[] {
  const size = offerSize(meta);
  const top = draftLean(run, pickIndex);
  return generateOffer(rng, offerableCards(run, meta, avoid, size), {
    size,
    rarity: DRAFT_RARITY,
    top,
    bias: DRAFT_BIAS,
  });
}

/** Reward card offer after beating an opponent of `tier`. */
export function rewardCardOffer(
  run: RunState,
  meta: MetaState,
  rng: Rng,
  tier: OpponentTier,
  avoid: readonly string[] = [],
): string[] {
  const size = offerSize(meta);
  return generateOffer(rng, offerableCards(run, meta, avoid, size), {
    size,
    rarity: REWARD_RARITY[tier],
    top: deckElements(run).slice(0, 2),
    bias: REWARD_BIAS,
  });
}

/** Relic offer rarity weights: the first elite, and the later ones (more rares). There are no mythic relics. */
export const RELIC_RARITY: RarityWeights = { common: 60, uncommon: 30, rare: 10, mythic: 0 };
export const LATE_RELIC_RARITY: RarityWeights = { common: 45, uncommon: 35, rare: 20, mythic: 0 };
/** Ladder positions from which relic offers use LATE_RELIC_RARITY. */
const LATE_RELIC_POSITION = 5;

/**
 * Up to 3 distinct unowned, unlocked, non-boss relics. Each slot picks a
 * rarity (weighted, renormalised over rarities still available), then a relic
 * of that rarity uniformly, so rares stay rare however many are unlocked.
 */
export function relicOffer(run: RunState, meta: MetaState, rng: Rng): string[] {
  const weights = run.position >= LATE_RELIC_POSITION ? LATE_RELIC_RARITY : RELIC_RARITY;
  let cands = relicPool(meta).filter((r) => !run.relics.includes(r.id));
  const out: string[] = [];
  while (out.length < 3 && cands.length > 0) {
    const present = presentRarities(cands, weights);
    const rarity = rng.weighted(present, (x) => weights[x] ?? 0);
    const pick = rng.pick(cands.filter((r) => r.rarity === rarity));
    out.push(pick.id);
    cands = cands.filter((r) => r.id !== pick.id);
  }
  return out;
}
