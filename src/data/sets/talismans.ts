import type { CardDef } from '../../engine/types';
import { TI, SH, EM, ST, ANY_ELEMENT, cost, fx, on, spur, anthem, talisman } from '../builders';

/*
 * Expansion cards: talismans (v0.2).
 *
 * Talismans are permanent objects: they can't attack, block or be damaged, and
 * nothing removes them, so their abilities are kept small and slow. A few are
 * colorless (any deck can use them); the rest carry one element's pip.
 * Bloom gets none on purpose: it already has two in its own set and is the
 * element being toned down this release.
 */

const PEBBLE = 'token_pebble';

export const TALISMAN_SET: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Colorless
  // ---------------------------------------------------------------------------
  talisman({
    id: 'ta_fivefold_prism',
    name: 'Fivefold Prism',
    cost: cost(3),
    rarity: 'uncommon',
    produces: ANY_ELEMENT,
    glyph: '🌈',
    flavor: 'Hold it to any light and it shows you the colour of home.',
  }),
  talisman({
    id: 'ta_patient_water_clock',
    name: 'Patient Water-Clock',
    cost: cost(2),
    rarity: 'common',
    abilities: [on('dawn', fx.heal(1, 'you')), spur({ cost: cost(3) }, fx.draw(1), fx.loseLife(1))],
    glyph: '🕰️',
    flavor: 'One drop for every morning. The garden has never once been in a hurry.',
  }),
  talisman({
    id: 'ta_wanderers_satchel',
    name: 'Wanderer’s Satchel',
    cost: cost(1),
    rarity: 'common',
    abilities: [on('arrive', fx.search('shrine'))],
    glyph: '🎒',
    flavor: 'Somewhere at the bottom, under the rice cakes, is a map to the next shrine.',
  }),

  // ---------------------------------------------------------------------------
  // Tide
  // ---------------------------------------------------------------------------
  talisman({
    id: 'ta_teapot_of_second_steeping',
    name: 'Teapot of Second Steeping',
    cost: cost(2, TI),
    rarity: 'rare',
    abilities: [on('riteCast', fx.addEnergy(1, TI))],
    glyph: '🫖',
    flavor: 'Pour once for the rite, and the pot quietly fills itself again.',
  }),
  talisman({
    id: 'ta_drowsing_moon_charm',
    name: 'Drowsing Moon Charm',
    cost: cost(3, TI),
    rarity: 'rare',
    abilities: [on('dawn', fx.exhaust('randomEnemySpirit'))],
    glyph: '🌛',
    flavor: 'Each morning it hums a lullaby, and some poor guard nods off at its post.',
  }),

  // ---------------------------------------------------------------------------
  // Shade
  // ---------------------------------------------------------------------------
  talisman({
    id: 'ta_web_of_last_breaths',
    name: 'Web of Last Breaths',
    cost: cost(2, SH),
    rarity: 'uncommon',
    abilities: [on('allyFall', fx.drain(1))],
    glyph: '🕸️',
    flavor: 'Every final sigh in the garden catches on its threads and trembles there.',
  }),
  talisman({
    id: 'ta_mourners_ledger',
    name: 'Mourner’s Ledger',
    cost: cost(3, SH),
    rarity: 'rare',
    abilities: [on('dawn', fx.loseLife(1), fx.recall())],
    glyph: '📒',
    flavor: 'Read one name aloud each dawn, and one old friend comes walking back.',
  }),

  // ---------------------------------------------------------------------------
  // Ember
  // ---------------------------------------------------------------------------
  talisman({
    id: 'ta_warbanner_of_the_pyre',
    name: 'Warbanner of the Pyre',
    cost: cost(2, EM),
    rarity: 'uncommon',
    abilities: [anthem(1, 0, EM)],
    glyph: '🚩',
    flavor: 'It is always smouldering at the edges, and so is everyone who marches under it.',
  }),
  talisman({
    id: 'ta_ember_kite',
    name: 'Ember Kite',
    cost: cost(2, EM),
    rarity: 'rare',
    abilities: [on('dawn', fx.damage(1, 'opponent'))],
    glyph: '🪁',
    flavor: 'It rises with the morning wind and rains a few sparks on whoever stands below.',
  }),
  talisman({
    id: 'ta_emberglass_alembic',
    name: 'Emberglass Alembic',
    cost: cost(1, EM),
    rarity: 'uncommon',
    abilities: [on('riteCast', fx.damage(1, 'opponent'))],
    glyph: '⚗️',
    flavor: 'Every spoken rite leaves a drop of fire behind, and the glass knows where to send it.',
  }),

  // ---------------------------------------------------------------------------
  // Stone
  // ---------------------------------------------------------------------------
  talisman({
    id: 'ta_doorstone_of_welcome',
    name: 'Doorstone of Welcome',
    cost: cost(1, ST),
    rarity: 'uncommon',
    abilities: [on('allyArrive', fx.heal(1, 'you'))],
    glyph: '🚪',
    flavor: 'Every newcomer steps over it, and every one of them is a little safer for it.',
  }),
  talisman({
    id: 'ta_pilgrims_cairn',
    name: 'Pilgrim’s Cairn',
    cost: cost(3, ST),
    rarity: 'rare',
    abilities: [on('dawn', fx.summon(PEBBLE, 1))],
    glyph: '🏔️',
    flavor: 'Each pilgrim adds a stone at sunrise. The cairn has long since become a wall.',
  }),
];
