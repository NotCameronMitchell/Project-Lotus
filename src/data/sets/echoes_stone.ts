import type { CardDef } from '../../engine/types';
import { ST, cost, fx, on, tgt, spirit, rite } from '../builders';

/*
 * Echoes set: Stone 🪨 (v0.2).
 *
 * Original cards that capture the feel of the genre's iconic "order and
 * endurance" staples, told in the language of the lotus garden: the little
 * keeper who heals as each newcomer arrives, the twice-striking duelist, the
 * spiked wall, the lone pilgrim who brings life, the monk that grows with each
 * rite and the mentor whose rites raise guardians, the lieutenant who lifts the
 * whole line, the swordsmith who teaches a friend to strike twice, the kitten
 * that grows with every arrival, a clean (but Stone-flavoured) answer to
 * attackers, a team-wide "nothing breaks today" rite, an avalanche that clears
 * the board, an unfellable ten-thousand-year tortoise and, as the mythic, a
 * twice-striking, life-giving crane.
 *
 * Stone stays Stone: no burn, drain, card draw, bounce or evasion (Canopy only
 * blocks), and its removal only hits exhausted spirits (those that attacked) or
 * everything at once.
 */

const PEBBLE = 'token_pebble';

export const ECHOES_STONE: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Commons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_st_bellringer_sparrow',
    name: 'Bellringer Sparrow',
    cost: cost(0, ST),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('allyArrive', fx.heal(1, 'you'))],
    glyph: '🐦',
    flavor: 'It tugs the shrine bell once for every newcomer, and the whole hillside breathes a little easier.',
  }),
  spirit({
    id: 'ec_st_twin_palm_hare',
    name: 'Twin-Palm Hare',
    cost: cost(1, ST),
    rarity: 'common',
    power: 2,
    toughness: 2,
    keywords: ['twinstrike'],
    glyph: '🐰',
    flavor: 'Left palm, right palm, and only then the polite little bow.',
  }),
  spirit({
    id: 'ec_st_ironquill_hedgehog',
    name: 'Ironquill Hedgehog',
    cost: cost(1, ST),
    rarity: 'common',
    power: 0,
    toughness: 5,
    keywords: ['rooted', 'thorns'],
    glyph: '🦔',
    flavor: 'It curls up in the middle of the gate path and simply waits for someone foolish.',
  }),
  spirit({
    id: 'ec_st_fleecewarm_ewe',
    name: 'Fleecewarm Ewe',
    cost: cost(1, ST),
    rarity: 'common',
    power: 1,
    toughness: 3,
    abilities: [on('arrive', fx.heal(4, 'you'))],
    glyph: '🐑',
    flavor: 'Pilgrims who reach the high pass half-frozen wake the next morning curled against her wool.',
  }),
  spirit({
    id: 'ec_st_beadcounting_novice',
    name: 'Beadcounting Novice',
    cost: cost(1, ST),
    rarity: 'common',
    power: 1,
    toughness: 3,
    keywords: ['kindle'],
    glyph: '👊',
    flavor: 'One bead for every rite she has witnessed. Her fists grow heavier with each one.',
  }),
  spirit({
    id: 'ec_st_twice_raised_lantern',
    name: 'Twice-Raised Lantern',
    cost: cost(2, ST),
    rarity: 'common',
    power: 3,
    toughness: 3,
    keywords: ['perennial'],
    glyph: '🪔',
    flavor: 'Knock it over, and the next pilgrim up the path will set it upright and light it again.',
    unlock: 'stone_seeds',
  }),
  spirit({
    id: 'ec_st_highbranch_giraffe',
    name: 'Highbranch Giraffe',
    cost: cost(3, ST),
    rarity: 'common',
    power: 2,
    toughness: 5,
    keywords: ['canopy'],
    glyph: '🦒',
    flavor: 'From up there it sees every drifting thing long before it arrives, and simply leans in the way.',
  }),
  rite({
    id: 'ec_st_gold_seam_mending',
    name: 'Gold-Seam Mending',
    cost: cost(0, ST),
    rarity: 'common',
    effects: [fx.buff(2, 2, 'target', 'turn'), fx.grant('everlasting', 'target', 'turn')],
    target: tgt.friendlySpirit(),
    glyph: '🏺',
    flavor: 'Every crack is filled with gold, and the bowl is strongest exactly where it once broke.',
  }),

  // ---------------------------------------------------------------------------
  // Uncommons
  // ---------------------------------------------------------------------------
  rite({
    id: 'ec_st_sent_home_in_peace',
    name: 'Sent Home in Peace',
    cost: cost(0, ST),
    rarity: 'uncommon',
    effects: [fx.destroy('target'), fx.heal(3, 'opponent')],
    target: tgt.enemySpirit({ exhaustedOnly: true }),
    glyph: '🕊️',
    flavor: 'The mountain does not punish a weary warrior. It only shows them the long road home.',
  }),
  rite({
    id: 'ec_st_chant_of_unbroken_stone',
    name: 'Chant of Unbroken Stone',
    cost: cost(1, ST),
    rarity: 'uncommon',
    effects: [fx.buff(1, 1, 'allFriendlySpirits', 'turn'), fx.grant('everlasting', 'allFriendlySpirits', 'turn')],
    glyph: '🛡️',
    flavor: 'For as long as the chant lasts, every spirit on the terrace is as old and as patient as the mountain.',
  }),
  spirit({
    id: 'ec_st_quarry_carver_sage',
    name: 'Quarry-Carver Sage',
    cost: cost(2, ST),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    keywords: ['kindle'],
    abilities: [on('riteCast', fx.summon(PEBBLE, 1))],
    glyph: '🦧',
    flavor: 'Every rite she witnesses, she carves into a stone, and every stone stays behind to keep watch.',
    unlock: 'stone_seeds',
  }),
  spirit({
    id: 'ec_st_lion_dog_banneret',
    name: 'Lion-Dog Banneret',
    cost: cost(1, ST),
    rarity: 'uncommon',
    power: 1,
    toughness: 1,
    abilities: [on('arrive', fx.buff(1, 1, 'otherFriendlySpirits', 'permanent'))],
    glyph: '🐕',
    flavor: 'It is small and it is loud, and when it raises the temple banner every guardian stands a little taller.',
    unlock: 'stone_seeds',
  }),
  spirit({
    id: 'ec_st_whetclaw_badger',
    name: 'Whetclaw Badger',
    cost: cost(2, ST, ST),
    rarity: 'uncommon',
    power: 2,
    toughness: 3,
    abilities: [on('arrive', fx.grant('twinstrike', 'target', 'permanent'))],
    target: tgt.friendlySpirit(),
    glyph: '🦡',
    flavor: 'It sharpens its claws on the temple steps, and every student it trains learns to strike twice.',
  }),

  // ---------------------------------------------------------------------------
  // Rares
  // ---------------------------------------------------------------------------
  rite({
    id: 'ec_st_avalanche_vespers',
    name: 'Avalanche Vespers',
    cost: cost(4, ST, ST),
    rarity: 'rare',
    effects: [fx.destroy('allSpirits'), fx.summon(PEBBLE, 2)],
    glyph: '🌨️',
    flavor: 'The evening bell rang once, the snowfield answered, and by morning only the boulders remained.',
  }),
  spirit({
    id: 'ec_st_gatehouse_kitten',
    name: 'Gatehouse Kitten',
    cost: cost(0, ST),
    rarity: 'rare',
    power: 1,
    toughness: 1,
    abilities: [on('allyArrive', fx.buff(1, 1, 'self', 'permanent'))],
    glyph: '🐱',
    flavor: 'One day it will be a guardian lion. Every new face at the gate convinces it that day is soon.',
  }),
  spirit({
    id: 'ec_st_ten_thousand_year_tortoise',
    name: 'Ten-Thousand-Year Tortoise',
    cost: cost(4, ST, ST),
    rarity: 'rare',
    power: 5,
    toughness: 7,
    keywords: ['everlasting'],
    glyph: '🏘️',
    flavor: 'Kingdoms have risen and crumbled on its shell. It has noticed one or two of them.',
    unlock: 'elder_spirits',
  }),

  // ---------------------------------------------------------------------------
  // Mythic
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_st_thousand_year_crane',
    name: 'Thousand-Year Crane',
    cost: cost(3, ST, ST),
    rarity: 'mythic',
    power: 2,
    toughness: 4,
    keywords: ['twinstrike', 'lifebond', 'vigil'],
    glyph: '🦢',
    flavor: 'It strikes once for the garden and once for the fallen, and every wingbeat gives a little life back.',
  }),
];
