import type { CardDef } from '../../engine/types';
import { EM, cost, fx, on, spur, tgt, spirit, rite } from '../builders';

/*
 * Echoes set: Ember 🔥 (v0.2).
 *
 * Original cards that capture the feel of the genre's iconic red staples, told
 * in the language of the lotus garden: the cheap burn rite, Shears
 * fighters (a lobster with two claws, a lance-rider) and a rite that grants
 * Shears, Riteflare monks that heat up with every rite, a Looming tigress, a
 * first-striking hornet, a rite-fuelled Cinder maker, a scout that fetches a
 * rite, team-wide Swift, a sweeper that burns every spirit, a firebird that
 * keeps coming back (Perennial), a kirin that scorches a spirit on arrival, a
 * big Drift dragon and, as the mythic, a Shears oni that arrives throwing
 * fire.
 *
 * Weaknesses kept on purpose: fragile bodies (toughness 4 at most), no card
 * draw, no healing, and no way to destroy or return a spirit outright.
 */

const CINDER = 'token_cinder';

export const ECHOES_EMBER: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Commons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_em_twinpincer_lobster',
    name: 'Two Claws, No Patience',
    cost: cost(1, EM),
    rarity: 'common',
    power: 1,
    toughness: 3,
    keywords: ['twinstrike'],
    glyph: '🦞',
    flavor: 'It came out of the hot spring bright red and furious, and it has two claws for a reason.',
  }),
  spirit({
    id: 'ec_em_coalknuckle_brawler',
    name: 'Coalknuckle Brawler',
    cost: cost(1, EM),
    rarity: 'common',
    power: 2,
    toughness: 2,
    keywords: ['kindle'],
    glyph: '🥊',
    flavor: 'Every chant from the shrine steps is another round, and she has never lost a round.',
  }),
  spirit({
    id: 'ec_em_ashglare_tigress',
    name: 'Right of Way',
    cost: cost(2, EM),
    rarity: 'common',
    power: 3,
    toughness: 2,
    keywords: ['dread'],
    glyph: '🐯',
    flavor: 'Small spirits do not block her path. They find somewhere else to be.',
  }),
  spirit({
    id: 'ec_em_lanternfair_juggler',
    name: 'Lanternfair Juggler',
    cost: cost(2, EM),
    rarity: 'common',
    power: 2,
    toughness: 3,
    abilities: [
      on('riteCast', fx.damage(1, 'randomEnemySpirit')),
      spur({ cost: cost(2, EM), target: tgt.enemySpirit() }, fx.damage(1, 'target')),
    ],
    glyph: '🤹',
    flavor: 'Seven torches in the air, and one of them always lands somewhere it should not.',
  }),
  spirit({
    id: 'ec_em_embersting_hornet',
    name: 'Sting Before the Buzz',
    cost: cost(2, EM),
    rarity: 'common',
    power: 3,
    toughness: 2,
    keywords: ['windsown', 'quickstrike'],
    glyph: '🐝',
    flavor: 'You never hear it arrive. You only hear it leave.',
  }),
  rite({
    id: 'ec_em_festival_dart',
    name: 'Festival Dart',
    cost: cost(0, EM),
    rarity: 'common',
    effects: [fx.damage(2, 'target')],
    target: tgt.enemy(),
    glyph: '🎯',
    flavor: 'At the summer fair the darts are lit before they are thrown. Nobody has ever asked for a prize.',
  }),
  rite({
    id: 'ec_em_afterimage_of_flame',
    name: 'Afterimage of Flame',
    cost: cost(0, EM),
    rarity: 'common',
    effects: [fx.buff(1, 0, 'target', 'turn'), fx.grant('twinstrike', 'target', 'turn')],
    target: tgt.friendlySpirit(),
    glyph: '👥',
    flavor: 'The blade strikes, and its burning shadow strikes again a heartbeat later.',
  }),
  rite({
    id: 'ec_em_sunrise_charge',
    name: 'Sunrise Charge',
    cost: cost(1, EM),
    rarity: 'common',
    effects: [fx.buff(1, 0, 'allFriendlySpirits', 'turn'), fx.grant('swift', 'allFriendlySpirits', 'turn')],
    glyph: '🌅',
    flavor: 'When the first light hits the lanterns, every rider in the valley is already moving.',
  }),

  // ---------------------------------------------------------------------------
  // Uncommons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_em_cinderstep_adept',
    name: 'Cinderstep Adept',
    cost: cost(0, EM),
    rarity: 'uncommon',
    power: 1,
    toughness: 1,
    keywords: ['swift', 'kindle'],
    glyph: '🙇',
    flavor: 'She bows to the brazier before every bout. The brazier bows back.',
    unlock: 'ember_seeds',
  }),
  spirit({
    id: 'ec_em_hearthbrood_salamander',
    name: 'Hearthbrood Salamander',
    cost: cost(1, EM),
    rarity: 'uncommon',
    power: 3, // WP-09: was 2 (the Ember spread, 8.4)
    toughness: 1,
    abilities: [on('riteCast', fx.summon(CINDER, 1))],
    glyph: '🥚',
    flavor: 'Each chant stirs the coals, and from each stirring a new little spark crawls out to play.',
  }),
  spirit({
    id: 'ec_em_wickmouse_scout',
    name: 'Wickmouse Scout',
    cost: cost(1, EM),
    rarity: 'uncommon',
    power: 2,
    toughness: 1,
    abilities: [on('arrive', fx.search('rite'))],
    glyph: '🐁',
    flavor: 'It runs the length of the temple shelves with a lit wick on its tail, and comes back with a scroll.',
    unlock: 'ember_seeds',
  }),
  spirit({
    id: 'ec_em_twinlance_outrider',
    name: 'Twinlance Outrider',
    cost: cost(1, EM, EM),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    keywords: ['twinstrike', 'swift'],
    glyph: '🏇',
    flavor: 'One lance for the charge, one for the turn, and both of them already burning.',
  }),
  rite({
    id: 'ec_em_wildfire_season',
    name: 'Wildfire Season',
    cost: cost(3, EM, EM),
    rarity: 'uncommon',
    effects: [fx.damage(3, 'allEnemySpirits')],
    glyph: '🏜️',
    flavor: 'Once a generation the dry wind comes, and it always seems to blow toward the other camp.',
  }),

  // ---------------------------------------------------------------------------
  // Rares
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_em_twice_born_sunhawk',
    name: 'Twice-Born Sunhawk',
    cost: cost(1, EM, EM),
    rarity: 'rare',
    power: 2,
    toughness: 2,
    keywords: ['drift', 'swift', 'perennial'],
    glyph: '🦅',
    flavor: 'Each time it burns out, a feather of flame drifts down, and by dusk the feather has wings again.',
    unlock: 'ember_seeds',
  }),
  spirit({
    id: 'ec_em_emberhoof_kirin',
    name: 'Emberhoof Kirin',
    cost: cost(2, EM, EM),
    rarity: 'rare',
    power: 3,
    toughness: 2,
    abilities: [on('arrive', fx.damage(3, 'target'))],
    target: tgt.enemySpirit(),
    glyph: '🦄',
    flavor: 'It walks on burning grass without bending a blade, until it chooses to.',
  }),
  spirit({
    id: 'ec_em_skyscorch_dragon',
    name: 'Skyscorch Dragon',
    cost: cost(4, EM, EM),
    rarity: 'rare',
    power: 5,
    toughness: 4,
    keywords: ['drift', 'kindle'],
    abilities: [on('attack', fx.damage(2, 'randomEnemySpirit'))],
    glyph: '🐉',
    flavor: 'It circles the volcano once at dawn, and wherever its shadow falls the grass turns to smoke.',
    unlock: 'elder_spirits',
  }),

  // ---------------------------------------------------------------------------
  // Mythic
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_em_bonfire_hearted_oni',
    name: 'Bonfire-Hearted Oni',
    cost: cost(3, EM, EM),
    rarity: 'mythic',
    power: 3,
    toughness: 3,
    keywords: ['twinstrike'],
    abilities: [on('arrive', fx.damage(2, 'randomEnemySpirit'), fx.damage(2, 'randomEnemySpirit'))],
    glyph: '👹',
    flavor: 'It bursts from the festival bonfire swinging two blades, and the festival is over.',
  }),
];
