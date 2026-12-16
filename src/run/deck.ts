/**
 * Deck analysis and shrine attunement (DESIGN.md 6.4).
 *
 * run.deck holds the drafted cards (spirits, rites, talismans, dual shrines);
 * basic shrines are not drafted but attuned: run.shrines holds a count per element.
 * Drafted dual shrines count toward the shrine target (fewer basic shrines are
 * attuned). Energy talismans (talismans that `produce` energy) are extra energy
 * sources on top of it: they are not spells (they don't raise the target) and
 * they don't replace a basic shrine, so they add ramp like real acceleration.
 */
import { GAME_DB } from '../data';
import { ELEMENTS } from '../engine/types';
import type { CardDef, Element, RunState } from '../engine/types';

/**
 * The fewest shrines a deck is attuned to, so a pruned deck keeps a draft-like
 * shrine count (23 spells → 17; pruned down to 21 or fewer → still 16; WP-21).
 */
export const MIN_SHRINES = 16;
/** Shrines per spell: 23 spells → 17 shrines, a 40-card deck. */
export const SHRINES_PER_SPELL = 0.75;

const elementIndex = (e: Element): number => ELEMENTS.indexOf(e);

export const zeroShrines = (): Record<Element, number> =>
  Object.fromEntries(ELEMENTS.map((e) => [e, 0])) as Record<Element, number>;

export function cardDef(id: string): CardDef | undefined {
  return GAME_DB.cards[id];
}

const isShrine = (id: string): boolean => cardDef(id)?.type === 'shrine';

/**
 * A dual shrine: any non-basic shrine card with two elements (allied or not).
 * Detected from the card data, so new duals (e.g. in sets/multi.ts) just work.
 */
export function isDualShrine(def: CardDef | undefined): boolean {
  return !!def && def.type === 'shrine' && !def.basic && !def.token && def.elements.length === 2;
}

/** Every dual shrine card in the game (from all cards). */
export function dualShrineIds(): string[] {
  return Object.values(GAME_DB.cards)
    .filter(isDualShrine)
    .map((c) => c.id);
}

/** A talisman that produces energy (an energy source like a shrine). */
export function isEnergyTalisman(def: CardDef | undefined): boolean {
  return !!def && def.type === 'talisman' && (def.produces?.length ?? 0) > 0;
}

/** Element pips of the non-shrine cards in a deck list (spirits, rites and talismans). */
export function pipCounts(deck: readonly string[]): Record<Element, number> {
  const out = zeroShrines();
  for (const id of deck) {
    const def = cardDef(id);
    if (!def || def.type === 'shrine') continue;
    for (const p of def.cost.pips) out[p] += 1;
  }
  return out;
}

/**
 * Number of spells in run.deck: spirits, rites and talismans that don't produce
 * energy (energy talismans count as energy sources instead, see energyTalismanCount).
 */
export function spellCount(run: RunState): number {
  return run.deck.filter((id) => {
    const def = cardDef(id);
    return def !== undefined && def.type !== 'shrine' && !isEnergyTalisman(def);
  }).length;
}

/** Number of drafted (dual) shrines in run.deck. */
export function dualShrineCount(run: RunState): number {
  return run.deck.filter(isShrine).length;
}

/** Number of energy talismans in run.deck (extra energy sources on top of the shrine target). */
export function energyTalismanCount(run: RunState): number {
  return run.deck.filter((id) => isEnergyTalisman(cardDef(id))).length;
}

/**
 * The run's main elements, most first: elements with pips on its spirits, rites
 * and talismans, ordered by pip count. Drafted dual shrines and the energy
 * talismans' `produces` only break ties among those elements (they alone never
 * make an element "main"; a talisman that makes any element breaks no tie); ties
 * after that keep the wheel order of ELEMENTS. A deck with no pips at all (only
 * dual shrines / energy talismans so far) falls back to their elements.
 */
export function deckElements(run: RunState): Element[] {
  const pips = pipCounts(run.deck);
  const duals = zeroShrines();
  for (const id of run.deck) {
    const def = cardDef(id);
    if (isDualShrine(def)) for (const e of def!.elements) duals[e] += 1;
    else if (isEnergyTalisman(def) && def!.produces!.length < ELEMENTS.length) for (const e of def!.produces!) duals[e] += 1;
  }
  const hasPips = ELEMENTS.some((e) => pips[e] > 0);
  const primary = hasPips ? pips : duals;
  return ELEMENTS.filter((e) => primary[e] > 0).sort(
    (a, b) => primary[b] - primary[a] || duals[b] - duals[a] || elementIndex(a) - elementIndex(b),
  );
}

/** Target total shrine count for the current deck: max(MIN_SHRINES, round(spells × 0.75)), i.e. max(16, …). */
export function shrineTarget(run: RunState): number {
  return Math.max(MIN_SHRINES, Math.round(spellCount(run) * SHRINES_PER_SPELL));
}

/**
 * Basic shrines auto-attunement aims for: shrineTarget minus the drafted dual
 * shrines, min 0. Energy talismans don't replace basic shrines (they are extra
 * sources), so drafting one never costs the deck a free shrine.
 */
export function basicShrineTarget(run: RunState): number {
  return Math.max(0, shrineTarget(run) - dualShrineCount(run));
}

/**
 * Split `total` across the elements with weight > 0, proportional to weight
 * (largest-remainder method), giving every weighted element at least 1 when
 * total allows. Deterministic; ties go to the heavier element, then wheel order.
 */
export function distribute(total: number, weights: Record<Element, number>): Record<Element, number> {
  const out = zeroShrines();
  const elems = ELEMENTS.filter((e) => weights[e] > 0);
  if (total <= 0 || elems.length === 0) return out;
  const heavierFirst = (a: Element, b: Element): number => weights[b] - weights[a] || elementIndex(a) - elementIndex(b);

  if (total < elems.length) {
    for (const e of [...elems].sort(heavierFirst).slice(0, total)) out[e] = 1;
    return out;
  }

  const sum = elems.reduce((s, e) => s + weights[e], 0);
  const quota = (e: Element): number => (total * weights[e]) / sum;
  for (const e of elems) out[e] = Math.floor(quota(e));
  let left = total - elems.reduce((s, e) => s + out[e], 0);
  const byRemainder = [...elems].sort((a, b) => {
    const ra = quota(a) - Math.floor(quota(a));
    const rb = quota(b) - Math.floor(quota(b));
    return rb - ra || heavierFirst(a, b);
  });
  for (let i = 0; left > 0; i++, left--) out[byRemainder[i % byRemainder.length]] += 1;

  // Every weighted element gets at least one shrine: take from the largest pile.
  for (const e of elems) {
    if (out[e] > 0) continue;
    const donor = elems
      .filter((d) => out[d] > 1)
      .sort((a, b) => out[b] - out[a] || weights[a] - weights[b] || elementIndex(a) - elementIndex(b))[0];
    if (!donor) break;
    out[donor] -= 1;
    out[e] = 1;
  }
  return out;
}

/** Weights used by auto-attunement: pips, else 2 deck elements, else all 5 (empty deck). */
function attunementWeights(run: RunState): Record<Element, number> {
  const pips = pipCounts(run.deck);
  if (ELEMENTS.some((e) => pips[e] > 0)) return pips;
  const w = zeroShrines();
  if (run.deck.length === 0) {
    for (const e of ELEMENTS) w[e] = 1;
    return w;
  }
  const pair = deckElements(run).slice(0, 2);
  for (const e of ELEMENTS) if (pair.length < 2 && !pair.includes(e)) pair.push(e);
  for (const e of pair) w[e] = 1;
  return w;
}

/** Recompute basic shrine counts from pips (only changes counts in 'auto' mode). */
export function attune(run: RunState): RunState {
  if (run.attunement !== 'auto') return run;
  const shrines = distribute(basicShrineTarget(run), attunementWeights(run));
  if (ELEMENTS.every((e) => run.shrines?.[e] === shrines[e])) return run;
  return { ...run, shrines };
}

/** Full duel deck: run.deck + basic shrine card ids per run.shrines. */
export function fullDeck(run: RunState): string[] {
  const out = [...run.deck];
  for (const e of ELEMENTS) {
    const n = Math.max(0, Math.floor(run.shrines?.[e] ?? 0));
    for (let i = 0; i < n; i++) out.push(`shrine_${e}`);
  }
  return out;
}

/**
 * Auto mode whose shrines no longer follow today's rule: a run saved before the rule
 * changed (WP-21's floor of 16) keeps its old count until its deck changes. The deck view
 * offers one tap to attune it (`attune`), since tapping the already-active Auto does nothing.
 */
export function canReattune(run: RunState): boolean {
  return run.attunement === 'auto' && attune(run) !== run;
}

export function setAttunementMode(run: RunState, mode: 'auto' | 'manual'): RunState {
  const next: RunState = run.attunement === mode ? run : { ...run, attunement: mode };
  return mode === 'auto' ? attune(next) : next;
}

/** Manual mode: adjust one element's basic shrine count by delta (min 0). Switches to manual. */
export function adjustShrine(run: RunState, element: Element, delta: number): RunState {
  if (!ELEMENTS.includes(element)) return run;
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  const current = Math.max(0, Math.floor(run.shrines?.[element] ?? 0));
  return {
    ...run,
    attunement: 'manual',
    shrines: { ...zeroShrines(), ...run.shrines, [element]: Math.max(0, current + step) },
  };
}

/** Basic shrines currently attuned (sum of run.shrines). */
export function basicShrineCount(run: RunState): number {
  return ELEMENTS.reduce((s, e) => s + Math.max(0, Math.floor(run.shrines?.[e] ?? 0)), 0);
}
