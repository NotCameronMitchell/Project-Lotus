import type { CardDef } from '../../engine/types';
import { BL, TI, SH, EM, ST, cost, fx, on, tgt, spirit, rite, dualShrine } from '../builders';

/*
 * Expansion cards: two-element cards (v0.2).
 *
 * - The five dual shrines for the non-allied pairs (the allied ones are in
 *   cards.ts), so any two elements can share a deck.
 * - Two cards for each of the ten element pairs, blending both identities.
 *   Costed at or under the curve: gold cards are not a way around the rebalance.
 */

const SPROUT = 'token_sprout';
const PEBBLE = 'token_pebble';
const CINDER = 'token_cinder';

// ---------------------------------------------------------------------------
// Dual shrines for the non-allied pairs (ids: shrine_<a>_<b>)
// ---------------------------------------------------------------------------

const SHRINES: CardDef[] = [
  dualShrine(BL, SH, 'Overgrown Barrow', '🪦', 'Ivy has covered every name here, and the flowers grow best of all.'),
  dualShrine(TI, EM, 'Dawnfire Shallows', '🌅', 'At sunrise the lagoon catches fire and never once stops being water.'),
  dualShrine(SH, ST, 'Pillared Crypt', '🏛️', 'The pillars hold up the hill. What sleeps beneath holds up the pillars.'),
  dualShrine(EM, BL, 'Emberrose Glade', '🌹', 'The roses here bloom red-hot, and no frost has ever touched them.'),
  dualShrine(ST, TI, 'Gorge of Falling Water', '🏞️', 'The river has carved the stone for ten thousand years. The stone has never complained.'),
];

// ---------------------------------------------------------------------------
// Two-element cards: two per pair
// ---------------------------------------------------------------------------

const DUO: CardDef[] = [
  // --- Bloom + Tide: growth and flow (ramp, draw, Canopy meets Drift) ---
  spirit({
    id: 'mu_duckweed_drifter',
    name: 'Duckweed Drifter',
    cost: cost(1, BL, TI),
    rarity: 'uncommon',
    power: 3,
    toughness: 3,
    keywords: ['drift', 'canopy'],
    glyph: '🦆',
    flavor: 'It floats wherever it likes, and the lilies follow it like ducklings.',
  }),
  rite({
    id: 'mu_monsoon_blessing',
    name: 'Monsoon Blessing',
    cost: cost(2, BL, TI),
    rarity: 'rare',
    effects: [fx.ramp(true), fx.draw(2)],
    glyph: '☔',
    flavor: 'The rains came early, and the whole garden drank its fill.',
  }),

  // --- Tide + Shade: trickery and decay (discard, drawing at a price) ---
  spirit({
    id: 'mu_inkshroud_squid',
    name: 'Inkshroud Squid',
    cost: cost(1, TI, SH),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    keywords: ['drift'],
    abilities: [on('arrive', fx.discard(1))],
    glyph: '🦑',
    flavor: 'Its ink blots out the moonlight, and with it whatever you were about to say.',
  }),
  rite({
    id: 'mu_sunken_well_whispers',
    name: 'Sunken Well Whispers',
    cost: cost(1, TI, SH),
    rarity: 'rare',
    effects: [fx.draw(2), fx.discard(1), fx.loseLife(2)],
    glyph: '🕳️',
    flavor: 'Lean over the old well and it tells you two secrets. It takes one of theirs in payment.',
  }),

  // --- Shade + Ember: venom and fire (aggression that profits from falling) ---
  spirit({
    id: 'mu_ashwing_mosquito',
    name: 'Ashwing Mosquito',
    cost: cost(0, SH, EM),
    rarity: 'uncommon',
    power: 1,
    toughness: 2,
    keywords: ['venom', 'swift'],
    glyph: '🦟',
    flavor: 'One hot, tiny bite, and the giant simply lies down.',
  }),
  spirit({
    id: 'mu_gourdflame_specter',
    name: 'Gourdflame Specter',
    cost: cost(2, SH, EM),
    rarity: 'rare',
    power: 4,
    toughness: 3,
    keywords: ['swift'],
    abilities: [on('allyFall', fx.damage(1, 'opponent'))],
    glyph: '🎃',
    flavor: 'Every spirit that falls beside it becomes another candle burning in its grin.',
  }),

  // --- Ember + Stone: the forge (Quickstrike, Swift, tempered blades) ---
  spirit({
    id: 'mu_forgefist_gorilla',
    name: 'Forgefist Gorilla',
    cost: cost(1, EM, ST),
    rarity: 'uncommon',
    power: 3,
    toughness: 2,
    keywords: ['quickstrike', 'swift'],
    glyph: '🦍',
    flavor: 'It learned to work the anvil by watching. It learned to punch on its own.',
  }),
  rite({
    id: 'mu_tempering_of_blades',
    name: 'Tempering of Blades',
    cost: cost(1, EM, ST),
    rarity: 'rare',
    effects: [
      fx.damage(1, 'allEnemySpirits'),
      fx.buff(2, 0, 'allFriendlySpirits', 'turn'),
      fx.grant('quickstrike', 'allFriendlySpirits', 'turn'),
    ],
    glyph: '⚒️',
    flavor: 'Heat, hammer, quench. The blade comes out of the water already moving.',
  }),

  // --- Stone + Bloom: walls and gardens (tokens of both kinds) ---
  spirit({
    id: 'mu_dambuilder_beaver',
    name: 'Dambuilder Beaver',
    cost: cost(1, ST, BL),
    rarity: 'uncommon',
    power: 2,
    toughness: 3,
    abilities: [on('arrive', fx.summon(PEBBLE, 1), fx.summon(SPROUT, 1))],
    glyph: '🦫',
    flavor: 'It builds with whatever the river brings: stones, sticks and the occasional seedling.',
  }),
  rite({
    id: 'mu_hedge_and_cairn',
    name: 'Hedge and Cairn',
    cost: cost(1, ST, BL),
    rarity: 'uncommon',
    effects: [fx.summon(SPROUT, 1), fx.summon(PEBBLE, 2)],
    glyph: '🏡',
    flavor: 'A wall to keep the wind out, and a hedge to keep the wall company.',
  }),

  // --- Bloom + Shade: rot and renewal (what falls feeds what grows) ---
  spirit({
    id: 'mu_gravegarden_hare',
    name: 'Gravegarden Hare',
    cost: cost(1, BL, SH),
    rarity: 'rare',
    power: 2,
    toughness: 2,
    keywords: ['canopy'],
    abilities: [on('allyFall', fx.buff(1, 1, 'self', 'permanent'), fx.heal(1, 'you'))],
    glyph: '🐇',
    flavor: 'It nibbles the clover that grows over the barrows, and grows fat on other spirits’ endings.',
  }),
  rite({
    id: 'mu_seeds_from_the_fallen',
    name: 'Seeds from the Fallen',
    cost: cost(1, BL, SH),
    rarity: 'uncommon',
    effects: [fx.recall(), fx.summon(SPROUT, 1)],
    glyph: '💮',
    flavor: 'Plant a memory in the dark soil and see what comes up in spring.',
  }),

  // --- Tide + Ember: steam (rites that burn, burn that draws) ---
  spirit({
    id: 'mu_scaldfin_pufferfish',
    name: 'Scaldfin Pufferfish',
    cost: cost(1, TI, EM),
    rarity: 'uncommon',
    power: 2,
    toughness: 3,
    abilities: [on('riteCast', fx.damage(1, 'opponent'))],
    glyph: '🐡',
    flavor: 'Every chant makes it swell a little hotter, until it hisses at whoever is closest.',
  }),
  rite({
    id: 'mu_boiling_rain',
    name: 'Boiling Rain',
    cost: cost(0, TI, EM),
    rarity: 'uncommon',
    effects: [fx.damage(2, 'target'), fx.draw(1)],
    target: tgt.anySpirit(),
    glyph: '⛈️',
    flavor: 'The clouds gathered over the hot springs and came down scalding.',
  }),

  // --- Shade + Stone: the tomb (Blightsting guards, Lifebond, sealing away) ---
  spirit({
    id: 'mu_barrowcat_sentinel',
    name: 'Barrowcat Sentinel',
    cost: cost(2, SH, ST),
    rarity: 'rare',
    power: 2,
    toughness: 4,
    keywords: ['venom', 'lifebond'],
    abilities: [on('fall', fx.drain(2))],
    glyph: '🐈',
    flavor: 'It has guarded the old barrow for nine lives, and it means to guard it for a tenth.',
  }),
  rite({
    id: 'mu_seal_the_barrow',
    name: 'Seal the Barrow',
    cost: cost(1, SH, ST),
    rarity: 'uncommon',
    effects: [fx.destroy('target'), fx.heal(2, 'you')],
    target: tgt.enemySpirit({ maxPower: 3 }),
    glyph: '🔐',
    flavor: 'One last stone rolled across the door, and the garden breathes easier.',
  }),

  // --- Ember + Bloom: wildfire growth (big, fast, trampling bodies) ---
  spirit({
    id: 'mu_firebloom_charger',
    name: 'Firebloom Charger',
    cost: cost(2, EM, BL),
    rarity: 'uncommon',
    power: 4,
    toughness: 3,
    keywords: ['swift', 'overgrow'],
    glyph: '🦄',
    flavor: 'Flowers spring up in its hoofprints, already burning.',
  }),
  rite({
    id: 'mu_sparkseed_festival',
    name: 'Sparkseed Festival',
    cost: cost(1, EM, BL),
    rarity: 'rare',
    effects: [fx.summon(SPROUT, 1), fx.summon(CINDER, 1), fx.buff(1, 0, 'allFriendlySpirits', 'turn')],
    glyph: '🎉',
    flavor: 'One night a year the garden dances, and some of the dancers are made of sparks.',
  }),

  // --- Stone + Tide: the breakwater (Veiled, exhausting, steady draw) ---
  spirit({
    id: 'mu_breakwater_hippo',
    name: 'Breakwater Hippo',
    cost: cost(2, ST, TI),
    rarity: 'rare',
    power: 3,
    toughness: 3,
    keywords: ['ward'],
    abilities: [on('arrive', fx.exhaust('target'), fx.draw(1))],
    target: tgt.enemySpirit(),
    glyph: '🦛',
    flavor: 'It settles into the river mouth, and the whole current has to go around.',
  }),
  rite({
    id: 'mu_mist_and_mortar',
    name: 'Mist and Mortar',
    cost: cost(1, ST, TI),
    rarity: 'uncommon',
    effects: [fx.summon(PEBBLE, 2), fx.draw(1)],
    glyph: '🌫️',
    flavor: 'The masons work by the river at dawn, when the fog hides how slowly the wall grows.',
  }),
];

export const MULTI_SET: CardDef[] = [...SHRINES, ...DUO];
