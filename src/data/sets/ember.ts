import type { CardDef } from '../../engine/types';
import { EM, cost, fx, on, tgt, spirit, rite, talisman } from '../builders';

/*
 * Expansion cards: Ember 🔥 (v0.2).
 *
 * Ember is the fast, reckless element: burn to spirits and players, Swift and
 * Whipcrack attackers, "whenever you cast a rite" payoffs (riteCast) that
 * heat up with every spell, letting your own spirits fall to fuel damage
 * (sacrifice), Cinder tokens and Overgrow. Weaknesses kept on purpose:
 * fragile bodies (toughness 4 at most), no card draw, no healing and no way
 * to destroy or return a spirit outright: big blockers have to be burned down.
 */

const CINDER = 'token_cinder';

export const EMBER_SET: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Spirits
  // ---------------------------------------------------------------------------
  spirit({
    id: 'em_pyre_dancer',
    name: 'Pyre Dancer',
    cost: cost(0, EM),
    rarity: 'common',
    power: 1,
    toughness: 2,
    abilities: [on('riteCast', fx.buff(2, 0, 'self', 'turn'))],
    glyph: '💃',
    flavor: 'Every chant is a drumbeat, and every drumbeat makes her spin faster.',
  }),
  spirit({
    id: 'em_flarecrest_rooster',
    name: 'Flarecrest Rooster',
    cost: cost(1, EM),
    rarity: 'common',
    power: 2,
    toughness: 1,
    keywords: ['quickstrike', 'swift'],
    glyph: '🐓',
    flavor: 'It crows before dawn, and pecks before anyone else is awake.',
  }),
  spirit({
    id: 'em_cinderspot_beetle',
    name: 'Cinderspot Beetle',
    cost: cost(1, EM),
    rarity: 'common',
    power: 2,
    toughness: 2,
    abilities: [on('fall', fx.damage(2, 'randomEnemySpirit'))],
    glyph: '🐞',
    flavor: 'Each spot on its shell is a coal. Crack the shell and see where they land.',
  }),
  spirit({
    id: 'em_firecracker_macaque',
    name: 'Firecracker Macaque',
    cost: cost(1, EM),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    abilities: [on('riteCast', fx.damage(1, 'opponent'))],
    glyph: '🐒',
    flavor: 'It claps along to every rite and throws the sparks at whoever is not clapping.',
  }),
  spirit({
    id: 'em_blazemane_stallion',
    name: 'Blazemane Stallion',
    cost: cost(2, EM),
    rarity: 'common',
    power: 4,
    toughness: 2,
    keywords: ['swift'],
    glyph: '🐎',
    flavor: 'It leaves hoofprints of ash, and they are still warm when you find them.',
  }),
  spirit({
    id: 'em_ashcloak_zealot',
    name: 'Ashcloak Zealot',
    cost: cost(2, EM),
    rarity: 'uncommon',
    power: 2, // WP-09: was 1 (the Ember spread, 8.4)
    toughness: 2,
    abilities: [on('arrive', fx.sacrifice(1), fx.damage(3, 'target'))],
    target: tgt.enemy(),
    glyph: '🥷',
    flavor: 'It carries no torch. It asks a friend to be one.',
  }),
  spirit({
    id: 'em_flameblade_duelist',
    name: 'Flameblade Duelist',
    cost: cost(1, EM, EM),
    rarity: 'uncommon',
    power: 3,
    toughness: 3,
    keywords: ['quickstrike'],
    abilities: [on('riteCast', fx.buff(1, 1, 'self', 'turn'))],
    glyph: '🤺',
    flavor: 'She bows once, and the duel is already over.',
  }),
  spirit({
    id: 'em_bonfire_hound',
    name: 'Smoke-Pointer',
    cost: cost(2, EM),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    abilities: [on('allyFall', fx.damage(1, 'opponent'))],
    glyph: '🐕',
    flavor: 'It howls at every pyre, and the smoke goes where it points.',
    unlock: 'ember_seeds',
  }),
  spirit({
    id: 'em_scorchhorn_bison',
    name: 'Scorchhorn Bison',
    cost: cost(3, EM),
    rarity: 'common',
    power: 5,
    toughness: 3,
    keywords: ['overgrow'],
    glyph: '🦬',
    flavor: 'The herd crosses the burnt plain once a year, and the plain stays burnt.',
  }),
  spirit({
    id: 'em_sunflare_tiger',
    name: 'Sunflare Tiger',
    cost: cost(3, EM, EM),
    rarity: 'rare',
    power: 5,
    toughness: 3,
    keywords: ['quickstrike', 'swift'],
    glyph: '🐅',
    flavor: 'Its stripes are the shadows the noon sun forgot to cast.',
  }),
  spirit({
    id: 'em_cinderjaw_tyrant',
    name: 'Cinderjaw Tyrant',
    cost: cost(4, EM, EM),
    rarity: 'rare',
    power: 6,
    toughness: 4,
    keywords: ['quickstrike', 'overgrow'],
    abilities: [on('strike', fx.damage(2, 'randomEnemySpirit'))],
    glyph: '🦖',
    flavor: 'It slept beneath the volcano for an age, and woke up hungry for exactly that long.',
    unlock: 'elder_spirits',
  }),

  // ---------------------------------------------------------------------------
  // Rites
  // ---------------------------------------------------------------------------
  rite({
    id: 'em_firepepper_tonic',
    name: 'Firepepper Tonic',
    cost: cost(0, EM),
    rarity: 'common',
    effects: [fx.buff(2, 0, 'target', 'turn'), fx.grant('quickstrike', 'target', 'turn')],
    target: tgt.friendlySpirit(),
    glyph: '🌶️',
    flavor: 'One gulp and your eyes water, your ears ring, and your hands move first.',
  }),
  rite({
    id: 'em_stoke_the_coals',
    name: 'Stoke the Coals',
    cost: cost(0, EM),
    rarity: 'uncommon',
    effects: [fx.addEnergy(2, EM)],
    glyph: '♨️',
    flavor: 'A breath on old embers, and the whole hearth roars awake.',
    unlock: 'ember_seeds',
  }),
  rite({
    id: 'em_sparkfall_drizzle',
    name: 'Sparkfall Drizzle',
    cost: cost(0, EM),
    rarity: 'common',
    effects: [fx.damage(1, 'allEnemySpirits')],
    glyph: '🌠',
    flavor: 'A gentle rain of sparks. Gentle, that is, for anyone larger than a moth.',
  }),
  rite({
    id: 'em_bellows_breath',
    name: 'Bellows Breath',
    cost: cost(1, EM),
    rarity: 'common',
    effects: [fx.summon(CINDER, 2)],
    glyph: '💨',
    flavor: 'Blow on the coals and two of them get up and run.',
  }),
  rite({
    id: 'em_forked_flare',
    name: 'Forked Flare',
    cost: cost(1, EM), // WP-09: was cost(2, EM) (the Ember spread, 8.4)
    rarity: 'common',
    effects: [fx.damage(2, 'target'), fx.damage(2, 'opponent')],
    target: tgt.enemySpirit(),
    glyph: '🌩️',
    flavor: 'The flame splits at the last moment, as if it could not decide whom it disliked more.',
  }),
  rite({
    id: 'em_feed_the_bonfire',
    name: 'Feed the Bonfire',
    cost: cost(2, EM),
    rarity: 'uncommon',
    effects: [fx.sacrifice(1), fx.damage(4, 'target')],
    target: tgt.enemy(),
    glyph: '🪵',
    flavor: 'Every fire needs something to burn. The bigger the gift, the higher the flames.',
  }),
  rite({
    id: 'em_cinderstorm_revel',
    name: 'Cinderstorm Revel',
    cost: cost(2, EM, EM),
    rarity: 'rare',
    effects: [fx.summon(CINDER, 2), fx.buff(1, 0, 'allFriendlySpirits', 'turn')],
    glyph: '🎊',
    flavor: 'The festival starts with a spark, and nobody remembers how it ends.',
  }),

  // ---------------------------------------------------------------------------
  // Talismans
  // ---------------------------------------------------------------------------
  talisman({
    id: 'em_cinderstar_charm',
    name: 'Cinderstar Charm',
    cost: cost(1, EM),
    rarity: 'uncommon',
    produces: [EM],
    glyph: '🌟',
    flavor: 'A fallen spark that refused to go out, strung on a red cord.',
  }),
  talisman({
    id: 'em_dawnflare_horn',
    name: 'Dawnflare Horn',
    cost: cost(2, EM),
    rarity: 'rare',
    abilities: [on('allyArrive', fx.buff(1, 0, 'allFriendlySpirits', 'turn'), fx.grant('swift', 'allFriendlySpirits', 'turn'))],
    glyph: '📯',
    flavor: 'Whoever answers its call arrives already running.',
    unlock: 'ember_seeds',
  }),
];
