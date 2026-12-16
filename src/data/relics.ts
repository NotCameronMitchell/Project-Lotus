import type { RelicDef } from '../engine/types';

/*
 * Relics: run-level passives held by the player, plus boss/elite-only passives.
 * Each `text` is hand-written and must describe `effects` exactly (data.test.ts
 * checks that every number and element in the effects shows up in the text).
 */

const PLAYER_RELICS: RelicDef[] = [
  // --- common ---
  {
    id: 'dewdrop_locket',
    name: 'Dewdrop Locket',
    glyph: '💧',
    text: 'Start each duel with 3 extra life.',
    effects: [{ kind: 'startingLife', amount: 3 }],
    rarity: 'common',
  },
  {
    id: 'mossweave_bracelet',
    name: 'Mossweave Bracelet',
    glyph: '🧶',
    text: 'Your Bloom spirits get +0/+1.',
    effects: [{ kind: 'elementAnthem', element: 'bloom', power: 0, toughness: 1 }],
    rarity: 'common',
  },
  {
    id: 'pearl_of_currents',
    name: 'Pearl of Currents',
    glyph: '🦪',
    text: 'Your Tide spirits get +1/+0.',
    effects: [{ kind: 'elementAnthem', element: 'tide', power: 1, toughness: 0 }],
    rarity: 'common',
  },
  {
    id: 'nightglass_shard',
    name: 'Nightglass Shard',
    glyph: '🔮',
    text: 'Your Shade spirits get +1/+0.',
    effects: [{ kind: 'elementAnthem', element: 'shade', power: 1, toughness: 0 }],
    rarity: 'common',
  },
  {
    id: 'ember_torc',
    name: 'Ember Torc',
    glyph: '📿',
    text: 'Your Ember spirits get +1/+0.',
    effects: [{ kind: 'elementAnthem', element: 'ember', power: 1, toughness: 0 }],
    rarity: 'common',
  },
  {
    id: 'cairnstone_ring',
    name: 'Cairnstone Ring',
    glyph: '💍',
    text: 'Your Stone spirits get +0/+1.',
    effects: [{ kind: 'elementAnthem', element: 'stone', power: 0, toughness: 1 }],
    rarity: 'common',
  },
  {
    id: 'first_light_seed',
    name: 'Seed of First Light',
    glyph: '🌅',
    text: 'The first spirit you cast each duel gets +1/+1 permanently.',
    effects: [{ kind: 'firstSpiritBuff', power: 1, toughness: 1 }],
    rarity: 'common',
  },
  {
    id: 'sprout_satchel',
    name: 'Sprout Satchel',
    glyph: '👝',
    text: 'Start each duel with 1 Greenling token in play.',
    effects: [{ kind: 'startToken', token: 'token_sprout', count: 1 }],
    rarity: 'common',
  },
  // --- uncommon ---
  {
    id: 'heartwood_charm',
    name: 'Heartwood Charm',
    glyph: '🪵',
    text: 'Start each duel with 5 extra life.',
    effects: [{ kind: 'startingLife', amount: 5 }],
    rarity: 'uncommon',
  },
  {
    id: 'wishing_koi_scale',
    name: 'Wishing Koi Scale',
    glyph: '🐠',
    text: 'Draw 1 extra card for your opening hand.',
    effects: [{ kind: 'openingHand', amount: 1 }],
    rarity: 'uncommon',
  },
  {
    id: 'morning_dew_chalice',
    name: 'Morning Dew Chalice',
    glyph: '🏆',
    text: 'At each of your dawns, heal 1 life.',
    effects: [{ kind: 'dawnHeal', amount: 1 }],
    rarity: 'uncommon',
  },
  {
    id: 'kindling_charm',
    name: 'Kindling Charm',
    glyph: '🪄',
    text: 'Damage dealt by your rites and abilities is increased by 1.',
    effects: [{ kind: 'effectDamageBonus', amount: 1 }],
    rarity: 'uncommon',
  },
  {
    id: 'withering_bell',
    name: 'Withering Bell',
    glyph: '🛎️',
    text: 'Your opponent starts each duel with 3 less life.',
    effects: [{ kind: 'opponentStartDamage', amount: 3 }],
    rarity: 'uncommon',
  },
  // --- rare ---
  {
    id: 'little_stone_lantern',
    name: 'Little Stone Lantern',
    glyph: '🏮',
    text: 'Start each duel with an extra shrine in play.',
    effects: [{ kind: 'startingShrine' }],
    rarity: 'rare',
  },
  {
    id: 'moon_dial',
    name: 'Moon Dial',
    glyph: '🌓',
    text: 'Draw an extra card at your dawn on every 3rd turn of yours.',
    effects: [{ kind: 'extraDraw', every: 3 }],
    rarity: 'rare',
  },
  // --- ancient relics (unlock) ---
  {
    id: 'elderbark_heart',
    name: 'Elderbark Heart',
    glyph: '🌳',
    text: 'Start each duel with 4 extra life. At each of your dawns, heal 1 life.',
    effects: [
      { kind: 'startingLife', amount: 4 },
      { kind: 'dawnHeal', amount: 1 },
    ],
    rarity: 'rare',
    unlock: 'ancient_relics',
  },
  {
    id: 'pebble_reliquary',
    name: 'Pebble Reliquary',
    glyph: '🥌',
    text: 'Start each duel with 2 Pebble tokens in play.',
    effects: [{ kind: 'startToken', token: 'token_pebble', count: 2 }],
    rarity: 'uncommon',
    unlock: 'ancient_relics',
  },
  {
    id: 'wisp_lantern',
    name: 'Wisp Lantern',
    glyph: '🎐',
    text: 'Start each duel with 1 Wisp token in play.',
    effects: [{ kind: 'startToken', token: 'token_wisp', count: 1 }],
    rarity: 'uncommon',
    unlock: 'ancient_relics',
  },
  {
    id: 'petal_crown',
    name: 'Crown of a Thousand Petals',
    glyph: '👑',
    text: 'Your spirits get +0/+1.',
    effects: [{ kind: 'elementAnthem', power: 0, toughness: 1 }],
    rarity: 'rare',
    unlock: 'ancient_relics',
  },
  {
    id: 'emberheart_censer',
    name: 'Emberheart Censer',
    glyph: '♨️',
    text: 'Damage dealt by your rites and abilities is increased by 1. Your opponent starts each duel with 2 less life.',
    effects: [
      { kind: 'effectDamageBonus', amount: 1 },
      { kind: 'opponentStartDamage', amount: 2 },
    ],
    rarity: 'rare',
    unlock: 'ancient_relics',
  },
  {
    id: 'tidewater_hourglass',
    name: 'Tidewater Hourglass',
    glyph: '⏳',
    text: 'Draw an extra card at your dawn on every 2nd turn of yours.',
    effects: [{ kind: 'extraDraw', every: 2 }],
    rarity: 'rare',
    unlock: 'ancient_relics',
  },
];

/**
 * Boss- and elite-only passives (never offered to the player). They are only
 * ever held by the enemy, so their texts are written from the player's side
 * ("Enemy spirits get…", "You start each duel with…").
 */
const BOSS_RELICS: RelicDef[] = [
  // Thorn difficulty passives (applied by the run module at Thorn 2 and 4).
  {
    id: 'thorn_vigor',
    name: 'Thorn of Vigor',
    glyph: '🌹',
    text: 'The enemy starts each duel with an extra shrine in play.',
    effects: [{ kind: 'startingShrine' }],
    rarity: 'rare',
    bossOnly: true,
  },
  {
    id: 'thorn_fury',
    name: 'Thorn of Fury',
    glyph: '🗡️',
    text: 'Enemy spirits get +1/+0.',
    effects: [{ kind: 'elementAnthem', power: 1, toughness: 0 }],
    rarity: 'rare',
    bossOnly: true,
  },
  // Opponent passives.
  {
    id: 'crown_of_blight',
    name: 'Crown of Blight',
    glyph: '🥀',
    text: "The enemy's rites and abilities deal 1 extra damage. You start each duel with 2 less life.",
    effects: [
      { kind: 'effectDamageBonus', amount: 1 },
      { kind: 'opponentStartDamage', amount: 2 },
    ],
    rarity: 'rare',
    bossOnly: true,
  },
  {
    id: 'deepwater_mirror',
    name: 'Deepwater Mirror',
    glyph: '🪞',
    text: 'The enemy draws an extra card at its dawn on every 2nd turn of its own.',
    effects: [{ kind: 'extraDraw', every: 2 }],
    rarity: 'rare',
    bossOnly: true,
  },
  {
    id: 'abbots_great_bell',
    name: "Abbot's Great Bell",
    glyph: '🔔',
    text: 'The enemy starts each duel with 2 Pebble tokens in play.',
    effects: [{ kind: 'startToken', token: 'token_pebble', count: 2 }],
    rarity: 'rare',
    bossOnly: true,
  },
  {
    id: 'granite_aegis',
    name: 'Granite Aegis',
    glyph: '🛡️',
    text: 'Enemy Stone spirits get +0/+1. The enemy heals 1 life at each of its dawns.',
    effects: [
      { kind: 'elementAnthem', element: 'stone', power: 0, toughness: 1 },
      { kind: 'dawnHeal', amount: 1 },
    ],
    rarity: 'rare',
    bossOnly: true,
  },
  {
    id: 'ferrymans_lantern',
    name: "Ferryman's Lantern",
    glyph: '🛶',
    text: 'The enemy draws an extra card at its dawn on every 3rd turn of its own.',
    effects: [{ kind: 'extraDraw', every: 3 }],
    rarity: 'uncommon',
    bossOnly: true,
  },
  {
    id: 'kiln_brand',
    name: 'Kiln Brand',
    glyph: '🔱',
    text: 'Enemy Ember spirits get +1/+0.',
    effects: [{ kind: 'elementAnthem', element: 'ember', power: 1, toughness: 0 }],
    rarity: 'uncommon',
    bossOnly: true,
  },
  {
    id: 'orchard_blessing',
    name: 'Orchard Blessing',
    glyph: '🍎',
    text: 'The enemy starts each duel with 1 Greenling token in play. The first spirit it casts each duel gets +1/+1 permanently.',
    effects: [
      { kind: 'startToken', token: 'token_sprout', count: 1 },
      { kind: 'firstSpiritBuff', power: 1, toughness: 1 },
    ],
    rarity: 'uncommon',
    bossOnly: true,
  },
];

export const RELICS: RelicDef[] = [...PLAYER_RELICS, ...BOSS_RELICS];
