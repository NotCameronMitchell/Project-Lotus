import type { CardDef } from '../../engine/types';
import { SH, cost, fx, on, spur, tgt, spirit, rite, talisman } from '../builders';

/*
 * Expansion cards: Shade 🌑 (v0.2).
 *
 * Shade is the "fallen spirits" element: Husk token makers and spirits with
 * fall triggers feed effects that make your own weakest spirit fall
 * (sacrifice), and "whenever another spirit you control falls" payoffs
 * (allyFall) turn every loss into drain, growth or cards. Around that engine:
 * recursion from the Fallen pile (recall), Blightsting, random discard and paying
 * life for power. Weaknesses kept on purpose: no healing beyond drain, no
 * direct damage, no evasion, and modest bodies that often cost life.
 */

const HUSK = 'token_husk';

export const SHADE_SET: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Spirits
  // ---------------------------------------------------------------------------
  spirit({
    id: 'sh_barrowden_rat',
    name: 'Barrowden Rat',
    cost: cost(0, SH),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('fall', fx.summon(HUSK, 1))],
    glyph: '🐀',
    flavor: 'Chase one out of the barrow and its empty skin stays behind to keep the place.',
  }),
  spirit({
    id: 'sh_duskstinger_scorpion',
    name: 'The Thing Underfoot',
    cost: cost(1, SH),
    rarity: 'common',
    power: 1,
    toughness: 3,
    keywords: ['windsown', 'venom'],
    glyph: '🦂',
    flavor: 'It waits under the lantern stones for a footstep that never comes twice.',
  }),
  spirit({
    id: 'sh_hushed_pilferer',
    name: 'Hushed Pilferer',
    cost: cost(1, SH),
    rarity: 'uncommon',
    power: 2,
    toughness: 2, // WP-09: was 1 (the Shade spread, 8.4)
    abilities: [on('arrive', fx.discard(1))],
    glyph: '🦝',
    flavor: 'It washes every stolen secret in the moonlit stream before it eats it.',
  }),
  spirit({
    id: 'sh_restless_revenant',
    name: 'Restless Revenant',
    cost: cost(1, SH),
    rarity: 'uncommon',
    power: 2,
    toughness: 1,
    abilities: [on('fall', fx.recall())],
    glyph: '🧟',
    flavor: 'Lay it to rest as often as you like. It always finds the gate unlatched.',
    unlock: 'shade_seeds',
  }),
  spirit({
    id: 'sh_hushwing_owl',
    name: 'Hushwing Owl',
    cost: cost(1, SH),
    rarity: 'uncommon',
    power: 1,
    toughness: 3, // WP-09: was 2 (the Shade spread, 8.4)
    abilities: [on('allyFall', fx.drain(1))],
    glyph: '🦉',
    flavor: 'It never hunts. It only waits for the garden to grow a little quieter.',
  }),
  spirit({
    id: 'sh_mournscarab',
    name: 'Mournscarab',
    cost: cost(2, SH),
    rarity: 'common',
    power: 2,
    toughness: 3,
    abilities: [
      on('allyFall', fx.buff(1, 1, 'self', 'permanent')),
      spur({ life: 2, target: tgt.enemySpirit() }, fx.buff(-1, -1, 'target', 'turn')),
    ],
    glyph: '🪲',
    flavor: 'Its shell grows one more black ring for every friend it buries.',
  }),
  spirit({
    id: 'sh_gloamfen_leech',
    name: 'Gloamfen Leech',
    cost: cost(2, SH),
    rarity: 'common',
    power: 3, // WP-09: was 2 (the Shade spread, 8.4)
    toughness: 3,
    abilities: [on('strike', fx.drain(2))],
    glyph: '🪱',
    flavor: 'Wade the fen at dusk and you come home lighter than you left.',
  }),
  spirit({
    id: 'sh_pale_lantern_drinker',
    name: 'Pale Lantern-Drinker',
    cost: cost(2, SH),
    rarity: 'uncommon',
    power: 1,
    toughness: 1,
    abilities: [on('arrive', fx.sacrifice(1), fx.draw(2))],
    glyph: '🧛',
    flavor: 'It drinks the light from a companion’s lantern and reads by the last of the glow.',
  }),
  spirit({
    id: 'sh_bogmaw_crocodile',
    name: 'The Expensive Mouth',
    cost: cost(3, SH),
    rarity: 'common',
    power: 5,
    toughness: 4,
    abilities: [on('arrive', fx.loseLife(2))],
    glyph: '🐊',
    flavor: 'Feeding it is expensive. Not feeding it is more expensive.',
  }),
  spirit({
    id: 'sh_masquer_of_stolen_dreams',
    name: 'Masquer of Stolen Dreams',
    cost: cost(2, SH, SH),
    rarity: 'rare',
    power: 3,
    toughness: 3,
    abilities: [on('arrive', fx.discard(2), fx.loseLife(2))],
    glyph: '🎭',
    flavor: 'One mask laughs, one mask weeps, and both of them wear your best ideas.',
    unlock: 'shade_seeds',
  }),
  spirit({
    id: 'sh_widowmother_of_the_hollow',
    name: 'Widowmother of the Hollow',
    cost: cost(3, SH, SH),
    rarity: 'rare',
    power: 3,
    toughness: 3,
    abilities: [on('arrive', fx.summon(HUSK, 2)), on('allyFall', fx.drain(1))],
    glyph: '🕷️',
    flavor: 'Her brood is spun from moonless silk, and every thread that snaps feeds her.',
    unlock: 'elder_spirits',
  }),

  // ---------------------------------------------------------------------------
  // Rites
  // ---------------------------------------------------------------------------
  rite({
    id: 'sh_moonlit_procession',
    name: 'Moonlit Procession',
    cost: cost(0, SH),
    rarity: 'common',
    effects: [fx.recall()],
    glyph: '🎑',
    flavor: 'Walk the lantern path backward and someone always follows you home.',
  }),
  rite({
    id: 'sh_nightshade_anointing',
    name: 'Nightshade Anointing',
    cost: cost(0, SH),
    rarity: 'common',
    effects: [fx.buff(1, 1, 'target', 'turn'), fx.grant('venom', 'target', 'turn')],
    target: tgt.friendlySpirit(),
    glyph: '🧪',
    flavor: 'Three drops on the fang, and a scratch becomes an ending.',
  }),
  rite({
    id: 'sh_unquiet_coffins',
    name: 'Unquiet Coffins',
    cost: cost(1, SH),
    rarity: 'common',
    effects: [fx.summon(HUSK, 2)],
    glyph: '⚰️',
    flavor: 'The lids rattle at midnight. Something inside is ready to be useful.',
  }),
  rite({
    id: 'sh_crimson_offering',
    name: 'Crimson Offering',
    cost: cost(0, SH), // WP-09: was cost(1, SH): its seen lift fell by more than 8 pp (K10)
    rarity: 'common',
    effects: [fx.sacrifice(1), fx.drain(3)],
    glyph: '🩸',
    flavor: 'One small light goes out, and across the garden someone shivers.',
    unlock: 'shade_seeds',
  }),
  rite({
    id: 'sh_stolen_lullaby',
    name: 'Stolen Lullaby',
    cost: cost(1, SH),
    rarity: 'uncommon',
    effects: [fx.discard(2), fx.loseLife(2)],
    glyph: '🎶',
    flavor: 'Hum it once and they forget their plans. Hum it twice and you forget your own name.',
  }),
  rite({
    id: 'sh_moongate_bargain',
    name: 'Moongate Bargain',
    cost: cost(1, SH, SH),
    rarity: 'uncommon',
    effects: [fx.sacrifice(1), fx.destroy('target')],
    target: tgt.enemySpirit(),
    glyph: '🌗',
    flavor: 'The gatekeeper takes one of yours and one of theirs. It thinks that is fair.',
  }),
  rite({
    id: 'sh_moonless_banquet',
    name: 'Moonless Banquet',
    cost: cost(2, SH, SH),
    rarity: 'rare',
    effects: [fx.sacrifice(2), fx.draw(2), fx.drain(2)],
    glyph: '🍽️',
    flavor: 'Two empty chairs at the table, and the host has never eaten better.',
  }),

  // ---------------------------------------------------------------------------
  // Talismans
  // ---------------------------------------------------------------------------
  talisman({
    id: 'sh_obsidian_hourglass',
    name: 'Obsidian Hourglass',
    cost: cost(1, SH),
    rarity: 'uncommon',
    produces: [SH],
    glyph: '⏳',
    flavor: 'Its sand is black, and it only ever runs at night.',
  }),
  talisman({
    id: 'sh_hollow_reliquary',
    name: 'Hollow Reliquary',
    cost: cost(2, SH, SH),
    rarity: 'rare',
    abilities: [on('allyFall', fx.draw(1))],
    glyph: '⚱️',
    flavor: 'Every spirit laid inside whispers one last secret, and asks nothing for it.',
  }),
];
