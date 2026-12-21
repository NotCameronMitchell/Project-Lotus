/**
 * Rite motifs (plan 7.2 step 4, AU-05): which of the 15 motifs a rite shows on its
 * sigil circle. This file is in the main chunk (a few hundred bytes); the drawings
 * are in the lazy `art-subjects` chunk (motifs.ts).
 */
import type { CardDef, Effect } from '../../../engine/types';

/** The 15 motifs, keyed by effect kind (7.2 step 4). */
export const MOTIF_KINDS = [
  'damage',
  'destroy',
  'drain',
  'heal',
  'draw',
  'bounce',
  'buff',
  'debuff',
  'summon',
  'extraTurn',
  'energy',
  'exhaust',
  'search',
  'wheel',
  'nip',
] as const;

export type MotifKind = (typeof MOTIF_KINDS)[number];

/** The motif one effect asks for, or null for a cost-like effect the next effect should name. */
export function effectMotif(e: Effect): MotifKind | null {
  switch (e.kind) {
    case 'damage':
      return 'damage';
    case 'destroy':
      return 'destroy';
    case 'drain':
      return 'drain';
    case 'loseLife':
      return e.to === 'opponent' ? 'drain' : null;
    case 'heal':
      return 'heal';
    case 'draw':
      return 'draw';
    case 'discard':
      return 'debuff';
    case 'bounce':
      return 'bounce';
    case 'buff':
      return e.power < 0 || e.toughness < 0 ? 'debuff' : 'buff';
    case 'grantKeyword':
      return 'buff';
    case 'summon':
      return 'summon';
    case 'extraTurn':
      return 'extraTurn';
    case 'addEnergy':
    case 'rampShrine':
      return 'energy';
    case 'exhaust':
      return 'exhaust';
    case 'search':
    case 'recall':
      return 'search';
    case 'wheel':
      return 'wheel';
    case 'nip':
      return 'nip';
    case 'sacrifice':
      return null;
  }
}

/**
 * A rite's motif: its first effect that is not a cost (a sacrifice or the caster's own
 * life loss), so "Feed the Bonfire" (sacrifice, then 4 damage) shows the strike.
 */
export function riteMotifKind(def: CardDef): MotifKind {
  const effects = def.effects ?? [];
  for (const e of effects) {
    const k = effectMotif(e);
    if (k) return k;
  }
  if (effects.some((e) => e.kind === 'sacrifice')) return 'destroy';
  if (effects.some((e) => e.kind === 'loseLife')) return 'drain';
  return 'buff';
}
