import type { CardDef } from '../../engine/types';
import { TI, cost, fx, on, tgt, spirit, rite } from '../builders';

/*
 * Echoes set: Tide 🌊 (v0.2).
 *
 * Original cards that capture the feel of the genre's iconic blue staples, told
 * in the language of the lotus garden: Phantom thieves that can't be blocked
 * (one that draws a card when it connects, one that also has Veiled), Riteflare
 * monks that grow with every rite, a cloud-fish that draws two on arrival, the
 * one-energy cantrip, a draw-two rite, a sea-horror with Looming that sends a
 * spirit home, a three-way tempo rite, a rite-fuelled dragon engine and a
 * one-sided mass return as the mythic.
 *
 * Weaknesses kept on purpose: small bodies (power <= 4, never the full vanilla
 * stat budget) and no way to destroy, burn or drain.
 */

export const ECHOES_TIDE: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Commons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_ti_veilfin_minnow',
    name: 'Veilfin Minnow',
    cost: cost(0, TI),
    rarity: 'common',
    power: 1,
    toughness: 1,
    keywords: ['phantom'],
    glyph: '🎣',
    flavor: 'Its fins are as clear as rainwater. Every net swears it was never there.',
  }),
  spirit({
    id: 'ec_ti_bristlepuff_blowfish',
    name: 'Bristlepuff Blowfish',
    cost: cost(1, TI),
    rarity: 'common',
    power: 1,
    toughness: 3,
    keywords: ['thorns'],
    glyph: '🐡',
    flavor: 'Calm as a pebble on the pond floor, right up until something bites.',
  }),
  spirit({
    id: 'ec_ti_rainchant_disciple',
    name: 'Rainchant Disciple',
    cost: cost(1, TI),
    rarity: 'common',
    power: 2,
    toughness: 2,
    keywords: ['kindle'],
    glyph: '🧘',
    flavor: 'Each verse she chants pulls the rain closer, and every drop that lands makes her stronger.',
  }),
  spirit({
    id: 'ec_ti_sandghost_crab',
    name: 'Sandghost Crab',
    cost: cost(2, TI),
    rarity: 'common',
    power: 2,
    toughness: 2,
    keywords: ['phantom'],
    glyph: '🏖️',
    flavor: 'It crosses the beach in broad daylight, and still no one sees it go.',
  }),
  spirit({
    id: 'ec_ti_cloudgill_dreamer',
    name: 'Cloudgill Dreamer',
    cost: cost(4, TI),
    rarity: 'common',
    power: 2,
    toughness: 2,
    keywords: ['drift'],
    abilities: [on('arrive', fx.draw(2))],
    glyph: '☁️',
    flavor: 'It swims through the clouds and leaves behind whatever dreams it caught along the way.',
  }),
  rite({
    id: 'ec_ti_tea_leaf_augury',
    name: 'Tea-Leaf Augury',
    cost: cost(0, TI),
    rarity: 'common',
    effects: [fx.draw(1)],
    glyph: '🍵',
    flavor: 'The leaves settle in the shape of tomorrow, if you drink slowly enough.',
  }),
  rite({
    id: 'ec_ti_seamist_shawl',
    name: 'Seamist Shawl',
    cost: cost(1, TI),
    rarity: 'common',
    effects: [fx.buff(1, 1, 'target', 'permanent'), fx.grant('drift', 'target', 'permanent')],
    target: tgt.friendlySpirit(),
    glyph: '🧣',
    flavor: 'Woven from fog at low tide, it lifts its wearer just above the waves.',
  }),
  rite({
    id: 'ec_ti_petal_card_reading',
    name: 'Petal-Card Reading',
    cost: cost(2, TI),
    rarity: 'common',
    effects: [fx.draw(2), fx.exhaust('randomEnemySpirit')],
    glyph: '🎴',
    flavor: 'Two cards turned, two futures shown, and both of them are yours to keep.',
  }),

  // ---------------------------------------------------------------------------
  // Uncommons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_ti_mistglass_butterfly',
    name: 'Mistglass Butterfly',
    cost: cost(1, TI),
    rarity: 'uncommon',
    power: 1,
    toughness: 1,
    keywords: ['phantom', 'ward'],
    glyph: '🦋',
    flavor: 'Its wings are so clear that charms, blades and glances all pass straight through.',
    unlock: 'tide_seeds',
  }),
  spirit({
    id: 'ec_ti_foamborn_pilgrim',
    name: 'Foamborn Pilgrim',
    cost: cost(1, TI),
    rarity: 'uncommon',
    power: 1, // WP-09: was 2 (the Tide spread, 8.4 and K15)
    toughness: 1,
    keywords: ['drift', 'perennial'],
    glyph: '🚶',
    flavor: 'Break it on the rocks and it is only foam. Wait for the next wave.',
  }),
  spirit({
    id: 'ec_ti_pearlpocket_otter',
    name: 'Pearlpocket Otter',
    cost: cost(2, TI),
    rarity: 'uncommon',
    power: 2,
    toughness: 1,
    keywords: ['phantom'],
    abilities: [on('strike', fx.draw(1))],
    glyph: '🦦',
    flavor: 'It keeps its favorite treasures in a fold of its fur, and its favorites are always yours.',
    unlock: 'tide_seeds',
  }),
  spirit({
    id: 'ec_ti_thunderclaw_shrimp',
    name: 'Thunderclaw Shrimp',
    cost: cost(2, TI),
    rarity: 'uncommon',
    power: 1,
    toughness: 3,
    keywords: ['twinstrike', 'kindle'],
    glyph: '🦐',
    flavor: 'It strikes so fast the water around its claw boils, and then it strikes again.',
    unlock: 'tide_seeds',
  }),
  rite({
    id: 'ec_ti_deepwater_lullaby',
    name: 'Deepwater Lullaby',
    cost: cost(3, TI),
    rarity: 'uncommon',
    effects: [fx.exhaust('allEnemySpirits'), fx.draw(1)],
    glyph: '💤',
    flavor: 'Sung low enough, it reaches every pond, and everything in them begins to yawn.',
  }),

  // ---------------------------------------------------------------------------
  // Rares
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_ti_moondeep_kraken',
    name: 'Moondeep Kraken',
    cost: cost(3, TI, TI),
    rarity: 'rare',
    power: 4,
    toughness: 4,
    keywords: ['dread'],
    abilities: [on('arrive', fx.bounce('target'))],
    target: tgt.enemySpirit(),
    glyph: '🦑',
    flavor: 'Those who look into its eyes swear the bottom of the sea was looking back.',
  }),
  rite({
    id: 'ec_ti_threefold_current',
    name: 'Threefold Current',
    cost: cost(2, TI, TI),
    rarity: 'rare',
    effects: [fx.bounce('target'), fx.exhaust('allEnemySpirits'), fx.draw(1)],
    target: tgt.enemySpirit(),
    glyph: '🔱',
    flavor: 'One current pulls, one current lulls, and the third carries the secrets home.',
  }),
  spirit({
    id: 'ec_ti_rainveil_dragon',
    name: 'Rainveil Dragon',
    cost: cost(4, TI, TI),
    rarity: 'rare',
    power: 4,
    toughness: 5,
    keywords: ['drift', 'ward'],
    abilities: [on('riteCast', fx.draw(1))],
    glyph: '🐲',
    flavor: 'Each spring it climbs the waterfall, and every word spoken by the pool rises with it.',
    unlock: 'elder_spirits',
  }),

  // ---------------------------------------------------------------------------
  // Mythic
  // ---------------------------------------------------------------------------
  rite({
    id: 'ec_ti_the_ebb_before_the_flood',
    name: 'The Ebb Before the Flood',
    cost: cost(4, TI, TI),
    rarity: 'mythic',
    effects: [fx.bounce('allEnemySpirits'), fx.draw(1)],
    glyph: '🌜',
    flavor: 'First the sea draws back and leaves the shore bare. Everyone forgets what always comes next.',
  }),
];
