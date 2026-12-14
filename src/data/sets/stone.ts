import type { CardDef } from '../../engine/types';
import { ST, cost, fx, on, anthem, tgt, spirit, rite, talisman } from '../builders';

/*
 * Expansion cards: Stone 🪨 (v0.2).
 *
 * Stone is the patient element: Whipcrack duelists and gate guardians, Veiled
 * to protect its few key spirits, Unbowed, Pebble walls, anthems and Heartsap.
 * Its one answer to big threats punishes attackers (exhausted spirits only) or
 * shrinks them. Weaknesses kept on purpose: no direct damage or drain (little
 * reach), no evasion, almost no card draw (it searches its deck instead).
 */

const PEBBLE = 'token_pebble';

export const STONE_SET: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Spirits
  // ---------------------------------------------------------------------------
  spirit({
    id: 'st_pebblefist_initiate',
    name: 'Pebblefist Initiate',
    cost: cost(0, ST),
    rarity: 'common',
    power: 1,
    toughness: 2,
    keywords: ['quickstrike'],
    glyph: '🥋',
    flavor: 'Its first lesson took a thousand mornings: strike once, and strike first.',
  }),
  spirit({
    id: 'st_gatelion_guardian',
    name: 'A Snarl Carved in Rock',
    cost: cost(1, ST),
    rarity: 'common',
    power: 2,
    toughness: 3,
    keywords: ['windsown', 'ward'],
    glyph: '🦁',
    flavor: 'Carved to guard the shrine steps, it simply decided one morning to breathe.',
  }),
  spirit({
    id: 'st_packstone_llama',
    name: 'Packstone Llama',
    cost: cost(1, ST),
    rarity: 'common',
    power: 1,
    toughness: 2,
    abilities: [on('arrive', fx.summon(PEBBLE, 1))],
    glyph: '🦙',
    flavor: 'It carries stones up the mountain path and sets each one down exactly where it belongs.',
    unlock: 'stone_seeds',
  }),
  spirit({
    id: 'st_gatehouse_spearman',
    name: 'First Greeting',
    cost: cost(2, ST),
    rarity: 'common',
    power: 3,
    toughness: 2,
    keywords: ['windsown', 'quickstrike'],
    glyph: '💂',
    flavor: 'Its spear has reached the visitor before the visitor has reached the gate.',
  }),
  spirit({
    id: 'st_ledgehorn_goat',
    name: 'Keeper of One Ledge',
    cost: cost(2, ST),
    rarity: 'common',
    power: 3,
    toughness: 3,
    keywords: ['vigil'],
    glyph: '🐐',
    flavor: 'It butts heads with the trespasser, then goes straight back to guarding its ledge.',
  }),
  spirit({
    id: 'st_hillshrine_bear',
    name: 'Hillshrine Bear',
    cost: cost(3, ST),
    rarity: 'common',
    power: 3,
    toughness: 4,
    keywords: ['lifebond'],
    glyph: '🐻',
    flavor: 'The monks leave it honey; it leaves them a mountain no one dares to climb.',
  }),
  spirit({
    id: 'st_ninthgate_bladewarden',
    name: 'Ninth-Gate Bladewarden',
    cost: cost(2, ST, ST),
    rarity: 'uncommon',
    power: 3,
    toughness: 3,
    keywords: ['quickstrike', 'vigil'],
    glyph: '⚔️',
    flavor: 'Eight gates below it have fallen in a thousand years. The ninth never has.',
  }),
  spirit({
    id: 'st_cliffside_drummer',
    name: 'Cliffside Drummer',
    cost: cost(2, ST),
    rarity: 'uncommon',
    power: 2,
    toughness: 3,
    abilities: [anthem(1, 0, ST)],
    glyph: '🪘',
    flavor: 'Its slow beat rolls down the terraces, and every stone answers in time.',
    unlock: 'stone_seeds',
  }),
  spirit({
    id: 'st_peakwatch_eagle',
    name: 'Peakwatch Eagle',
    cost: cost(2, ST),
    rarity: 'uncommon',
    power: 3,
    toughness: 3,
    keywords: ['vigil'],
    abilities: [on('allyArrive', fx.heal(1, 'you'))],
    glyph: '🦅',
    flavor: 'From the highest cairn it sees every pilgrim coming, and greets each one.',
  }),
  spirit({
    id: 'st_stonefist_grandmaster',
    name: 'Stonefist Grandmaster',
    cost: cost(2, ST, ST),
    rarity: 'rare',
    power: 3,
    toughness: 3,
    keywords: ['quickstrike'],
    abilities: [on('attack', fx.grant('quickstrike', 'otherFriendlySpirits', 'turn'))],
    glyph: '🐼',
    flavor: 'It looks sleepy and round, right up until its students move as one.',
  }),
  spirit({
    id: 'st_mountainback_sauropod',
    name: 'Mountainback Sauropod',
    cost: cost(4, ST, ST),
    rarity: 'rare',
    power: 5,
    toughness: 6,
    keywords: ['vigil', 'ward'],
    abilities: [on('arrive', fx.summon(PEBBLE, 2))],
    glyph: '🦕',
    flavor: 'Old cairns ride along its spine. When it lies down, it becomes a mountain range.',
    unlock: 'elder_spirits',
  }),

  // ---------------------------------------------------------------------------
  // Rites
  // ---------------------------------------------------------------------------
  rite({
    id: 'st_pilgrims_warding_charm',
    name: 'Pilgrim’s Warding Charm',
    cost: cost(0, ST),
    rarity: 'common',
    effects: [fx.buff(0, 2, 'target', 'permanent'), fx.grant('ward', 'target', 'permanent')],
    target: tgt.friendlySpirit(),
    glyph: '🧿',
    flavor: 'Tied on with a red string, it turns aside every ill-meant word.',
  }),
  rite({
    id: 'st_call_of_the_mountain_path',
    name: 'Call of the Mountain Path',
    cost: cost(1, ST),
    rarity: 'common',
    effects: [fx.search('spirit'), fx.heal(2, 'you')],
    glyph: '🧗',
    flavor: 'Climb high enough and someone is always waiting at the top.',
  }),
  rite({
    id: 'st_vow_of_shared_breath',
    name: 'Vow of Shared Breath',
    cost: cost(1, ST),
    rarity: 'common',
    effects: [fx.buff(3, 3, 'target', 'turn'), fx.grant('lifebond', 'target', 'turn')],
    target: tgt.friendlySpirit(),
    glyph: '🤝',
    flavor: 'One breath in for the spirit, one breath out for the keeper.',
  }),
  rite({
    id: 'st_the_mountain_answers',
    name: 'The Mountain Answers',
    cost: cost(2, ST),
    rarity: 'uncommon',
    effects: [fx.destroy('target')],
    target: tgt.enemySpirit({ exhaustedOnly: true }),
    glyph: '⚖️',
    flavor: 'Strike at the mountain, and wait for its reply.',
  }),
  rite({
    id: 'st_yoke_of_the_quarry',
    name: 'Yoke of the Quarry',
    cost: cost(1, ST),
    rarity: 'uncommon',
    effects: [fx.buff(-3, 0, 'target', 'permanent')],
    target: tgt.enemySpirit(),
    glyph: '⛓️',
    flavor: 'Stone by stone, the weight settles on its shoulders until it can barely lift its head.',
  }),
  rite({
    id: 'st_banners_on_the_ridge',
    name: 'Banners on the Ridge',
    cost: cost(2, ST),
    rarity: 'uncommon',
    effects: [fx.buff(1, 1, 'allFriendlySpirits', 'turn'), fx.grant('vigil', 'allFriendlySpirits', 'turn')],
    glyph: '🏳️',
    flavor: 'When the banners rise along the ridge, no one on the mountain sleeps.',
  }),
  rite({
    id: 'st_oath_of_ten_thousand_stones',
    name: 'Oath of Ten Thousand Stones',
    cost: cost(3, ST, ST),
    rarity: 'rare',
    effects: [fx.summon(PEBBLE, 3), fx.buff(1, 1, 'allFriendlySpirits', 'permanent')],
    glyph: '🙏',
    flavor: 'Every pilgrim who ever climbed these steps left a stone, and every stone remembers the oath.',
    unlock: 'stone_seeds',
  }),

  // ---------------------------------------------------------------------------
  // Talismans
  // ---------------------------------------------------------------------------
  talisman({
    id: 'st_key_to_the_hermitage',
    name: 'Key to the Hermitage',
    cost: cost(1, ST),
    rarity: 'uncommon',
    produces: [ST],
    glyph: '🗝️',
    flavor: 'Heavy, cold and very old. The door it opens is the mountain itself.',
  }),
  talisman({
    id: 'st_helm_of_the_first_defender',
    name: 'Helm of the First Defender',
    cost: cost(3, ST),
    rarity: 'rare',
    abilities: [anthem(1, 1, ST)],
    glyph: '🪖',
    flavor: 'Whoever wears it stands taller, and so does everyone who stands beside them.',
  }),
];
