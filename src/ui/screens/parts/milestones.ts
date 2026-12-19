/**
 * Milestone progress (plan FC-23): how far each locked milestone is, for the Lotus Tree's
 * rows, and the nearest ones this run can still reach, for the ladder's chip
 * ("1 win to Tide Seeds"). Pure: it reads the meta and the run, and mirrors the rules in
 * `resolveDuel` (src/run/run.ts) without changing them:
 * - Seeds: a duel won at position 1 or later while the element is one of the deck's two main
 *   elements (so 2 wins from the start of a run, 1 once the first duel is won);
 * - Elder Spirits: beat an elite; Ancient Relics: beat a boss;
 * - Thorn n: win a run (beat its boss) at Thorn n − 1.
 */
import { ELEMENTS } from '../../../engine';
import type { Element, GauntletSlot, MetaState, RunState, UnlockId } from '../../../engine';
import { MAX_THORN, UNLOCKS, deckElements } from '../../../run';

export interface MilestoneProgress {
  id: UnlockId;
  /** Steps done and steps needed (a bar on the row). */
  done: number;
  need: number;
  /** A short counter for the row, e.g. "1 of 2 wins this run". */
  label: string;
}

/** The run fields the progress reads. */
export type RunLike = Pick<RunState, 'stage' | 'position' | 'difficulty' | 'gauntlet'> & { deck: readonly string[] };

const inRun = (run: RunLike | null | undefined): run is RunLike =>
  !!run && (run.stage === 'ladder' || run.stage === 'duel' || run.stage === 'reward');

/** The deck's two main elements (as `resolveDuel` reads them); none on a failure. */
function mainElements(run: RunLike): Element[] {
  try {
    return deckElements(run as RunState).slice(0, 2);
  } catch {
    return [];
  }
}

/** Wins still needed in this run to beat the first slot of `tier` at or after the position (null: none ahead). */
export function winsToTier(gauntlet: readonly GauntletSlot[], position: number, tier: GauntletSlot['tier']): number | null {
  for (let i = position; i < gauntlet.length; i += 1) {
    const slot = gauntlet[i];
    if (slot && !slot.defeated && slot.tier === tier) return i - position + 1;
  }
  return null;
}

/** Wins still needed in this run for an element's Seeds (the element must stay a main one). */
export const winsToSeeds = (position: number): number => (position >= 1 ? 1 : 2);

const wins = (n: number): string => `${n} ${n === 1 ? 'win' : 'wins'}`;

/** Progress of one locked milestone (null when it is already unlocked or unknown). */
export function milestoneProgress(id: UnlockId, meta: MetaState, run: RunLike | null): MilestoneProgress | null {
  if ((meta.unlocks as readonly string[]).includes(id)) return null;
  const live = inRun(run) ? run : null;
  const seeds = /^(\w+)_seeds$/.exec(id);
  if (seeds && (ELEMENTS as readonly string[]).includes(seeds[1] as string)) {
    const el = seeds[1] as Element;
    if (live && mainElements(live).includes(el)) {
      const done = 2 - winsToSeeds(live.position);
      return { id, done, need: 2, label: `${done} of 2 wins this run` };
    }
    return { id, done: 0, need: 2, label: live ? 'Not a main element this run' : '0 of 2 wins in one run' };
  }
  if (id === 'elder_spirits') return { id, done: Math.min(1, meta.stats.elitesBeaten), need: 1, label: `${Math.min(1, meta.stats.elitesBeaten)} of 1 elite beaten` };
  if (id === 'ancient_relics') return { id, done: Math.min(1, meta.stats.bossesBeaten), need: 1, label: `${Math.min(1, meta.stats.bossesBeaten)} of 1 boss beaten` };
  const thorn = /^thorn_(\d)$/.exec(id);
  if (thorn) {
    const n = Number(thorn[1]);
    const need = live?.gauntlet.length ?? 8;
    if (live && live.difficulty === n - 1) {
      const done = live.gauntlet.filter((s) => s.defeated).length;
      return { id, done, need, label: `${done} of ${need} duels this run` };
    }
    const open = n - 1 === 0 || (meta.unlocks as readonly string[]).includes(`thorn_${n - 1}`);
    return { id, done: 0, need, label: open ? `Win a run at Thorn ${n - 1}` : `Unlock Thorn ${n - 1} first` };
  }
  return null;
}

export interface MilestoneChip {
  id: UnlockId;
  name: string;
  /** Wins still needed this run. */
  wins: number;
  /** "1 win to Tide Seeds". */
  text: string;
}

/**
 * The nearest milestones this run can still reach (the ladder chip): Seeds of a main element,
 * Elder Spirits (the next elite), Ancient Relics and the next Thorn (the boss). Locked ones only,
 * nearest first, at most `max`.
 */
export function nearMilestones(meta: MetaState, run: RunLike | null, max = 2): MilestoneChip[] {
  if (!inRun(run)) return [];
  const owned = new Set<string>(meta.unlocks);
  const out: MilestoneChip[] = [];
  const add = (id: UnlockId, n: number | null) => {
    if (n === null || owned.has(id)) return;
    const def = UNLOCKS.find((u) => u.id === id);
    if (!def) return;
    out.push({ id, name: def.name, wins: n, text: `${wins(n)} to ${def.name}` });
  };
  for (const e of mainElements(run)) add(`${e}_seeds` as UnlockId, winsToSeeds(run.position));
  add('elder_spirits', winsToTier(run.gauntlet, run.position, 'elite'));
  const boss = winsToTier(run.gauntlet, run.position, 'boss');
  add('ancient_relics', boss);
  if (run.difficulty < MAX_THORN) add(`thorn_${run.difficulty + 1}` as UnlockId, boss);
  // Nearest first; ties keep the order above (Seeds, Elder Spirits, Ancient Relics, Thorn).
  return out
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.wins - b.c.wins || a.i - b.i)
    .slice(0, max)
    .map((x) => x.c);
}

/**
 * A locked card's unlock condition, short enough for a Herbarium tile (plan LR-20). The
 * card's details keep the full condition from `UNLOCKS`.
 */
export function lockLine(id: UnlockId): string {
  const seeds = /^(\w+)_seeds$/.exec(id);
  if (seeds && (ELEMENTS as readonly string[]).includes(seeds[1]!)) {
    const name = UNLOCKS.find((u) => u.id === id)?.name.replace(/ Seeds$/, '') ?? seeds[1]!;
    return `Win 2 duels in one run with ${name}`;
  }
  if (id === 'elder_spirits') return 'Beat an elite';
  if (id === 'ancient_relics') return 'Beat a Moonpath boss';
  const thorn = /^thorn_(\d)$/.exec(id);
  if (thorn) return `Win a run at Thorn ${Number(thorn[1]) - 1}`;
  return UNLOCKS.find((u) => u.id === id)?.condition ?? 'Locked';
}

/**
 * The lock line for a compact Herbarium face (LR-20, P9 fix): one short line (at most 88 px
 * at 12 px, the width of a 110 px face's plaque), so the plaque stays off the art window.
 * The card's details keep the full condition.
 */
export function lockLineShort(id: UnlockId): string {
  const seeds = /^(\w+)_seeds$/.exec(id);
  if (seeds && (ELEMENTS as readonly string[]).includes(seeds[1]!)) {
    const name = UNLOCKS.find((u) => u.id === id)?.name.replace(/ Seeds$/, '') ?? seeds[1]!;
    return `Win 2 · ${name}`;
  }
  if (id === 'ancient_relics') return 'Beat a boss';
  const thorn = /^thorn_(\d)$/.exec(id);
  if (thorn) return `Win at Thorn ${Number(thorn[1]) - 1}`;
  return lockLine(id);
}
