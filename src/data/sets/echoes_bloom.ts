import type { CardDef } from '../../engine/types';
import { BL, cost, fx, on, tgt, spirit, rite } from '../builders';

/*
 * Echoes set: Bloom 🌸 (v0.2).
 *
 * Original cards that capture the feel of the genre's iconic green staples, told
 * in the language of the lotus garden: the one-energy dawn spirit and the
 * any-element fixer, the cheap pump rite, a team overrun, a spirit tutor, a
 * thorny wall, gardens that keep coming back (Perennial), a value beast that
 * leaves saplings behind, a seed-raining ancient and an unfellable titan.
 *
 * Bloom is being toned down this release, so nothing here reaches the full
 * vanilla stat budget once it has a keyword or ability. Weaknesses kept on
 * purpose: no removal, no card draw and no Drift/Phantom evasion.
 */

const SPROUT = 'token_sprout';

export const ECHOES_BLOOM: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Commons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_bl_seedcheek_hamster',
    name: 'Seedcheek Hamster',
    cost: cost(0, BL),
    rarity: 'common',
    power: 0,
    toughness: 1,
    abilities: [on('dawn', fx.addEnergy(1, BL))],
    glyph: '🐹',
    flavor: 'Every dawn it empties its cheeks, and somehow there is always more than it stored.',
  }),
  spirit({
    id: 'ec_bl_needlecrown_saguaro',
    name: 'Needlecrown Saguaro',
    cost: cost(1, BL),
    rarity: 'common',
    power: 1,
    toughness: 3,
    keywords: ['thorns'],
    glyph: '🌵',
    flavor: 'It has guarded the dry corner of the garden for a century. Nothing leans on it twice.',
  }),
  spirit({
    id: 'ec_bl_hedgerow_rose',
    name: 'Hedgerow Rose',
    cost: cost(1, BL),
    rarity: 'common',
    power: 2,
    toughness: 1,
    keywords: ['perennial'],
    glyph: '🌹',
    flavor: 'Cut it to the root in autumn; it will be climbing the gate again by spring.',
  }),
  spirit({
    id: 'ec_bl_seedhoard_dormouse',
    name: 'Seedhoard Dormouse',
    cost: cost(1, BL),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('fall', fx.ramp(true))],
    glyph: '🐭',
    flavor: 'It buries shrine-seeds all over the garden and forgets every one. The garden never forgets.',
  }),
  spirit({
    id: 'ec_bl_mossback_silverback',
    name: 'Mossback Silverback',
    cost: cost(3, BL),
    rarity: 'common',
    power: 3,
    toughness: 3,
    keywords: ['thorns'],
    glyph: '🦍',
    flavor: 'The troop follows it without a sound. Whatever grabs its mossy coat lets go fast.',
  }),
  spirit({
    id: 'ec_bl_grovestride_palmwalker',
    name: 'Grovestride Palmwalker',
    cost: cost(4, BL),
    rarity: 'common',
    power: 4,
    toughness: 5,
    keywords: ['canopy'],
    glyph: '🌴',
    flavor: 'When it walks, the birds nesting in its crown never even wake.',
  }),
  rite({
    id: 'ec_bl_overnight_bamboo',
    name: 'Overnight Bamboo',
    cost: cost(0, BL),
    rarity: 'common',
    effects: [fx.buff(3, 3, 'target', 'turn')],
    target: tgt.friendlySpirit(),
    glyph: '🎍',
    flavor: 'Plant it at dusk, and by dawn it stands taller than the gate.',
  }),
  rite({
    id: 'ec_bl_trailfinders_call',
    name: 'Trailfinder’s Call',
    cost: cost(0, BL),
    rarity: 'common',
    effects: [fx.search('spirit')],
    glyph: '🥾',
    flavor: 'One low whistle at the edge of the thicket, and something large whistles back.',
  }),

  // ---------------------------------------------------------------------------
  // Uncommons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_bl_prismplume_parrot',
    name: 'Prismplume Parrot',
    cost: cost(1, BL),
    rarity: 'uncommon',
    power: 0,
    toughness: 1,
    keywords: ['canopy'],
    abilities: [on('dawn', fx.addEnergy(1))],
    glyph: '🦜',
    flavor: 'Each of its feathers holds a different sunrise, and it shares them all.',
    unlock: 'bloom_seeds',
  }),
  spirit({
    id: 'ec_bl_ringcap_toadstool',
    name: 'Ringcap Toadstool',
    cost: cost(2, BL),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    keywords: ['perennial'],
    abilities: [on('arrive', fx.summon(SPROUT, 1))],
    glyph: '🍄',
    flavor: 'Kick down the mushroom ring, and by morning it has grown back in a wider circle.',
    unlock: 'bloom_seeds',
  }),
  spirit({
    id: 'ec_bl_bramblecoat_sloth',
    name: "Wasn't There Yesterday",
    cost: cost(3, BL),
    rarity: 'uncommon',
    power: 2,
    toughness: 5,
    keywords: ['windsown', 'canopy', 'thorns'],
    glyph: '🦥',
    flavor: 'Moss grew on it, then brambles, then a family of wrens. It has not noticed any of them.',
  }),
  rite({
    id: 'ec_bl_wildvine_garland',
    name: 'Wildvine Garland',
    cost: cost(0, BL),
    rarity: 'uncommon',
    effects: [fx.buff(2, 0, 'target', 'permanent'), fx.grant('overgrow', 'target', 'permanent')],
    target: tgt.friendlySpirit(),
    glyph: '🍇',
    flavor: 'The vine chooses its wearer, and it never lets go.',
    unlock: 'bloom_seeds',
  }),
  rite({
    id: 'ec_bl_rootswell_season',
    name: 'Rootswell Season',
    cost: cost(3, BL),
    rarity: 'uncommon',
    effects: [fx.ramp(true), fx.ramp(true)],
    glyph: '🌦️',
    flavor: 'One warm rain, and the roots drink deep enough to wake two shrines at once.',
  }),

  // ---------------------------------------------------------------------------
  // Rares
  // ---------------------------------------------------------------------------
  rite({
    id: 'ec_bl_hornblast_of_the_wild',
    name: 'Hornblast of the Wild',
    cost: cost(3, BL, BL),
    rarity: 'rare',
    effects: [fx.buff(3, 3, 'allFriendlySpirits', 'turn'), fx.grant('overgrow', 'allFriendlySpirits', 'turn')],
    glyph: '🎺',
    flavor: 'One long note from the old horn, and the whole garden remembers it was once a wilderness.',
  }),
  spirit({
    id: 'ec_bl_mossmother_bison',
    name: 'Mossmother Bison',
    cost: cost(3, BL, BL),
    rarity: 'rare',
    power: 3,
    toughness: 4,
    abilities: [on('arrive', fx.heal(2, 'you')), on('fall', fx.summon(SPROUT, 2))],
    glyph: '🦬',
    flavor: 'Where she lies down for the last time, the moss on her back stands up and keeps walking.',
  }),
  spirit({
    id: 'ec_bl_thousand_autumn_maple',
    name: 'Thousand-Autumn Maple',
    cost: cost(4, BL, BL),
    rarity: 'rare',
    power: 4,
    toughness: 5,
    keywords: ['canopy'],
    abilities: [on('arrive', fx.summon(SPROUT, 3))],
    glyph: '🍁',
    flavor: 'Each autumn its winged seeds spin down by the thousand, and a few always take root.',
    unlock: 'elder_spirits',
  }),

  // ---------------------------------------------------------------------------
  // Mythic
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_bl_grandmother_neverfell',
    name: 'Grandmother Neverfell',
    cost: cost(4, BL, BL),
    rarity: 'mythic',
    power: 5,
    toughness: 5,
    keywords: ['everlasting'],
    abilities: [
      on('arrive', fx.buff(1, 1, 'otherFriendlySpirits', 'turn'), fx.grant('overgrow', 'otherFriendlySpirits', 'turn')),
    ],
    glyph: '👵',
    flavor: 'Axes, storms and centuries have all tried. She remembers each of them fondly.',
  }),
];
