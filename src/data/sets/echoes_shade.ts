import type { CardDef } from '../../engine/types';
import { SH, cost, fx, on, tgt, spirit, rite } from '../builders';

/*
 * Echoes set: Shade 🌑 (v0.2).
 *
 * Original cards that capture the feel of the genre's iconic dark staples, told
 * in the language of the lotus garden: a cat that keeps coming home
 * (Perennial), Looming horrors that small spirits dare not block, a spirit that
 * draws a card for a little life, the cheap shrink rite, the clean removal rite
 * and the removal spirit, random discard, a recursion rite, a two-card search
 * paid in life, a ritual that turns life into energy, a full board wipe, an
 * Everlasting vampire countess, a necromancer that keeps the dead coming back
 * and, as the mythic, a Looming demon that feeds on cards and life.
 *
 * Weaknesses kept on purpose: no healing beyond drain, no direct damage, no
 * evasion besides Looming, and most card advantage costs life.
 */

export const ECHOES_SHADE: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Commons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_sh_ninelife_gravecat',
    name: 'Ninelife Gravecat',
    cost: cost(1, SH),
    rarity: 'common',
    power: 2,
    toughness: 1,
    keywords: ['perennial'],
    glyph: '🐈‍⬛',
    flavor: 'It has been buried eight times. Every time, it was waiting on the doorstep by morning.',
  }),
  spirit({
    id: 'ec_sh_hollowhorn_stalker',
    name: 'Too Tall to Argue With',
    cost: cost(2, SH),
    rarity: 'common',
    power: 3,
    toughness: 3,
    keywords: ['dread'],
    glyph: '🐐',
    flavor: 'Lantern-bearers swear its eyes are just two more lanterns, until they blink.',
  }),
  spirit({
    id: 'ec_sh_dusk_debt_collector',
    name: 'Dusk Debt-Collector',
    cost: cost(2, SH),
    rarity: 'common',
    power: 3,
    toughness: 3, // WP-09: was 2 (the Shade spread, 8.4)
    abilities: [on('arrive', fx.draw(1), fx.loseLife(1))],
    glyph: '🦹',
    flavor: 'He brings you a secret in one hand and a ledger in the other.',
  }),
  spirit({
    id: 'ec_sh_hollowtongue_adder',
    name: 'One Bite, No Hurry',
    cost: cost(2, SH),
    rarity: 'common',
    power: 2,
    toughness: 4, // WP-09: was 3 (the Shade spread, 8.4)
    keywords: ['venom'],
    glyph: '🐍',
    flavor: 'It lies coiled in the roots of the lotus, and the lotus never wilts. Nothing else nearby is so lucky.',
  }),
  rite({
    id: 'ec_sh_blackpetal_kiss',
    name: 'Blackpetal Kiss',
    cost: cost(0, SH),
    rarity: 'common',
    effects: [fx.buff(-2, -2, 'target', 'turn')],
    target: tgt.enemySpirit(),
    glyph: '💋',
    flavor: 'A single dark petal, pressed to the brow. By dusk the strongest stem has bowed.',
  }),
  rite({
    id: 'ec_sh_gnawed_memory',
    name: 'Gnawed Memory',
    cost: cost(0, SH),
    rarity: 'common',
    effects: [fx.discard(1)],
    glyph: '🧠',
    flavor: 'Something small and hungry crept in while they slept, and took the best idea they had.',
  }),
  rite({
    id: 'ec_sh_wake_for_the_unburied',
    name: 'Wake for the Unburied',
    cost: cost(1, SH),
    rarity: 'common',
    effects: [fx.recall(), fx.drain(1)],
    glyph: '🤲',
    flavor: 'Sing the old names softly. One of them always sings back.',
  }),
  rite({
    id: 'ec_sh_fen_fever',
    name: 'Fen Fever',
    cost: cost(1, SH),
    rarity: 'common',
    effects: [fx.buff(-1, -1, 'allSpirits', 'turn')],
    glyph: '🦠',
    flavor: 'It rises from the marsh at dusk, and every small thing in the garden starts to shiver.',
  }),

  // ---------------------------------------------------------------------------
  // Uncommons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_sh_gloommare_courser',
    name: 'Dark Horse',
    cost: cost(1, SH, SH),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    keywords: ['dread'],
    abilities: [on('strike', fx.discard(1))],
    glyph: '🐴',
    flavor: 'It gallops through sleeping minds and leaves hoofprints where the plans used to be.',
    unlock: 'shade_seeds',
  }),
  spirit({
    id: 'ec_sh_gravemoor_troll',
    name: 'Gravemoor Troll',
    cost: cost(3, SH, SH),
    rarity: 'uncommon',
    power: 3,
    toughness: 3,
    abilities: [on('arrive', fx.destroy('target'))],
    target: tgt.enemySpirit(),
    glyph: '🧌',
    flavor: 'It eats one spirit a night, lantern and all, then sleeps under the bridge until it is hungry again.',
  }),
  rite({
    id: 'ec_sh_the_sand_runs_out',
    name: 'The Sand Runs Out',
    cost: cost(2, SH),
    rarity: 'uncommon',
    effects: [fx.destroy('target')],
    target: tgt.enemySpirit({ maxPower: 4 }),
    glyph: '⌛',
    flavor: 'Every spirit is given an hourglass at birth. Shade simply knows where they are kept.',
  }),
  rite({
    id: 'ec_sh_moonless_errand',
    name: 'Moonless Errand',
    cost: cost(1, SH),
    rarity: 'uncommon',
    effects: [fx.search('spirit'), fx.search('rite'), fx.loseLife(3)],
    glyph: '🗺️',
    flavor: 'The map leads exactly where you wanted to go. It only charges for the way back.',
    unlock: 'shade_seeds',
  }),
  rite({
    id: 'ec_sh_libation_of_night',
    name: 'Libation of Night',
    cost: cost(0, SH),
    rarity: 'uncommon',
    effects: [fx.addEnergy(3, SH), fx.loseLife(2)],
    glyph: '🫗',
    flavor: 'Pour a little of yourself onto the altar, and the altar pours back three times as much.',
    unlock: 'shade_seeds',
  }),

  // ---------------------------------------------------------------------------
  // Rares
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_sh_barrowlight_necromancer',
    name: 'Barrowlight Necromancer',
    cost: cost(3, SH, SH),
    rarity: 'rare',
    power: 2,
    toughness: 3,
    abilities: [on('arrive', fx.recall()), on('allyFall', fx.recall())],
    glyph: '🏚️',
    flavor: 'She keeps one lantern lit in the barrow, so the fallen can always find their way back to her.',
  }),
  spirit({
    id: 'ec_sh_countess_of_the_unlit_hall',
    name: 'Countess of the Unlit Hall',
    cost: cost(4, SH, SH),
    rarity: 'rare',
    power: 5,
    toughness: 5,
    keywords: ['everlasting'],
    abilities: [on('allyFall', fx.drain(1))],
    glyph: '🧛‍♀️',
    flavor: 'Three hundred years of guests have come to her hall. She has outlived every one of them.',
    unlock: 'elder_spirits',
  }),
  rite({
    id: 'ec_sh_the_lanternless_night',
    name: 'The Lanternless Night',
    cost: cost(3, SH, SH),
    rarity: 'rare',
    effects: [fx.destroy('allSpirits')],
    glyph: '🪦',
    flavor: 'One by one the lanterns gutter out, and in the morning the garden is very, very quiet.',
  }),

  // ---------------------------------------------------------------------------
  // Mythic
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_sh_umbravore_the_lantern_eater',
    name: 'Umbravore, the Lantern-Eater',
    cost: cost(4, SH, SH),
    rarity: 'mythic',
    power: 5,
    toughness: 5,
    keywords: ['dread'],
    abilities: [on('arrive', fx.discard(1)), on('dawn', fx.draw(1), fx.loseLife(1))],
    glyph: '😈',
    flavor: 'It swallows lanterns whole, and with every light it eats it learns one more of your secrets.',
  }),
];
