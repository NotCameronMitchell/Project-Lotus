import type { CardDef } from '../../engine/types';
import { BL, cost, fx, on, tgt, spirit, rite, talisman } from '../builders';

/*
 * Expansion cards: Bloom 🌸 (v0.2).
 *
 * Bloom is being toned down this release, so these cards are costed fairly
 * (at or under the stat curve). Their strength is synergy rather than raw
 * stats: Sprout token makers, "whenever another spirit arrives" payoffs
 * (allyArrive), shrine ramp and temporary energy (addEnergy), and Canopy.
 * Weaknesses kept on purpose: no removal, no card draw, no evasion.
 */

const SPROUT = 'token_sprout';

export const BLOOM_SET: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Spirits
  // ---------------------------------------------------------------------------
  spirit({
    id: 'bl_acornkeeper_squirrel',
    name: 'Acornkeeper Squirrel',
    cost: cost(0, BL),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('fall', fx.summon(SPROUT, 1))],
    glyph: '🐿️',
    flavor: 'It buried a thousand acorns, and every one of them remembers it.',
  }),
  spirit({
    id: 'bl_pathfinder_hedgehog',
    name: 'Pathfinder Hedgehog',
    cost: cost(1, BL),
    rarity: 'common',
    power: 2,
    toughness: 1,
    abilities: [on('arrive', fx.search('shrine'))],
    glyph: '🦔',
    flavor: 'It snuffles under every root until it finds the warm spot where a shrine once stood.',
  }),
  spirit({
    id: 'bl_nectar_forager',
    name: 'Nectar Forager',
    cost: cost(1, BL),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('dawn', fx.addEnergy(1, BL))],
    glyph: '🐝',
    flavor: 'It comes home every morning heavy with gold.',
  }),
  spirit({
    id: 'bl_dewtrail_snail',
    name: 'Dewtrail Snail',
    cost: cost(1, BL),
    rarity: 'common',
    power: 1,
    toughness: 3,
    keywords: ['canopy'],
    abilities: [on('allyArrive', fx.heal(1, 'you'))],
    glyph: '🐌',
    flavor: 'It leaves a silver path, and every newcomer follows it home.',
  }),
  spirit({
    id: 'bl_sunflower_choir',
    name: 'Sunflower Choir',
    cost: cost(2, BL),
    rarity: 'common',
    power: 1,
    toughness: 2,
    abilities: [on('arrive', fx.summon(SPROUT, 2))],
    glyph: '🌻',
    flavor: 'They turn to face the sun together, and the soil answers with seedlings.',
    unlock: 'bloom_seeds',
  }),
  spirit({
    id: 'bl_lichenback_boar',
    name: 'Lichenback Boar',
    cost: cost(2, BL),
    rarity: 'common',
    power: 3,
    toughness: 3,
    keywords: ['canopy'],
    glyph: '🐗',
    flavor: 'Birds nest in the lichen on its back and scold anything that flies too close.',
  }),
  spirit({
    id: 'bl_burlhide_rhino',
    name: 'Burlhide Rhino',
    cost: cost(3, BL),
    rarity: 'common',
    power: 4,
    toughness: 4,
    glyph: '🦏',
    flavor: 'Its hide is knotted like an old oak, and just as hard to argue with.',
  }),
  spirit({
    id: 'bl_grovewarden_badger',
    name: 'Grovewarden Badger',
    cost: cost(1, BL),
    rarity: 'uncommon',
    power: 1,
    toughness: 2,
    abilities: [on('allyArrive', fx.buff(1, 1, 'self', 'permanent'))],
    glyph: '🦡',
    flavor: 'Every friend who joins the den makes it a little fiercer.',
    unlock: 'bloom_seeds',
  }),
  spirit({
    id: 'bl_hillhorn_mammoth',
    name: 'Hillhorn Mammoth',
    cost: cost(3, BL, BL),
    rarity: 'uncommon',
    power: 5,
    toughness: 4,
    keywords: ['canopy'],
    abilities: [on('arrive', fx.summon(SPROUT, 1))],
    glyph: '🦣',
    flavor: 'Seeds sleep in its shaggy coat and wake wherever it lies down.',
  }),
  spirit({
    id: 'bl_sapwell_dryad',
    name: 'Sapwell Dryad',
    cost: cost(1, BL, BL),
    rarity: 'rare',
    power: 2,
    toughness: 3,
    abilities: [on('allyArrive', fx.addEnergy(1, BL))],
    glyph: '🧝',
    flavor: 'Each new root she welcomes into the grove feeds the well beneath it.',
  }),
  spirit({
    id: 'bl_thousandroot_banyan',
    name: 'Thousandroot Banyan',
    cost: cost(4, BL, BL),
    rarity: 'rare',
    power: 5,
    toughness: 6,
    keywords: ['canopy'],
    abilities: [on('dawn', fx.summon(SPROUT, 1))],
    glyph: '🌳',
    flavor: 'Every root it lowers to the ground becomes another trunk, and another, and another.',
    unlock: 'elder_spirits',
  }),

  // ---------------------------------------------------------------------------
  // Rites
  // ---------------------------------------------------------------------------
  rite({
    id: 'bl_morning_nectar',
    name: 'Morning Nectar',
    cost: cost(0, BL),
    rarity: 'common',
    effects: [fx.addEnergy(2, BL)],
    glyph: '🍯',
    flavor: 'One sweet sip, and the whole garden wakes at once.',
  }),
  rite({
    id: 'bl_seedfall_shower',
    name: 'Seedfall Shower',
    cost: cost(1, BL),
    rarity: 'common',
    effects: [fx.summon(SPROUT, 2)],
    glyph: '🌧️',
    flavor: 'The clouds carried more than rain this time.',
  }),
  rite({
    id: 'bl_mantle_of_moss',
    name: 'Mantle of Moss',
    cost: cost(1, BL),
    rarity: 'uncommon',
    effects: [fx.buff(1, 1, 'target', 'permanent'), fx.grant('canopy', 'target', 'permanent')],
    target: tgt.friendlySpirit(),
    glyph: '🧥',
    flavor: 'Soft as a blanket, stubborn as a forest floor.',
  }),
  rite({
    id: 'bl_twin_seed_planting',
    name: 'Twin Seed Planting',
    cost: cost(2, BL),
    rarity: 'uncommon',
    effects: [fx.ramp(true), fx.search('shrine')],
    glyph: '🫘',
    flavor: 'One seed for this spring, and one saved for the next.',
  }),
  rite({
    id: 'bl_wildbloom_stampede',
    name: 'Wildbloom Stampede',
    cost: cost(2, BL),
    rarity: 'uncommon',
    effects: [fx.buff(2, 1, 'allFriendlySpirits', 'turn')],
    glyph: '🐾',
    flavor: 'The meadow does not charge often. When it does, it charges all at once.',
  }),
  rite({
    id: 'bl_blossom_homecoming',
    name: 'Blossom Homecoming',
    cost: cost(1, BL),
    rarity: 'uncommon',
    effects: [fx.recall(), fx.heal(2, 'you')],
    glyph: '🌷',
    flavor: 'What withered in autumn is waiting by the gate in spring.',
  }),
  rite({
    id: 'bl_meadow_awakening',
    name: 'Meadow Awakening',
    cost: cost(2, BL, BL),
    rarity: 'rare',
    effects: [fx.summon(SPROUT, 3), fx.heal(3, 'you')],
    glyph: '🌼',
    flavor: 'Overnight, the bare field remembered every flower it had ever held.',
    unlock: 'bloom_seeds',
  }),

  // ---------------------------------------------------------------------------
  // Talismans
  // ---------------------------------------------------------------------------
  talisman({
    id: 'bl_verdant_seedpod',
    name: 'Verdant Seedpod',
    cost: cost(1, BL),
    rarity: 'uncommon',
    produces: [BL],
    glyph: '🌰',
    flavor: 'Crack it open and green light spills out like sap.',
  }),
  talisman({
    id: 'bl_evergreen_cradle',
    name: 'Evergreen Cradle',
    cost: cost(3, BL),
    rarity: 'rare',
    abilities: [on('dawn', fx.summon(SPROUT, 1))],
    glyph: '🧺',
    flavor: 'Each dawn, something new is found sleeping in it.',
  }),
];
