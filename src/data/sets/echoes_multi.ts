import type { CardDef } from '../../engine/types';
import { BL, TI, SH, EM, ST, cost, fx, on, anthem, tgt, spirit, rite, talisman } from '../builders';

/*
 * Echoes set: two-element and colorless cards (v0.2).
 *
 * Original cards that capture the feel of the genre's iconic gold and colorless
 * staples, told in the language of the lotus garden:
 *
 * - One card for every element pair (all ten), each echoing a famous two-colour
 *   archetype: the arriving serpent that draws, the venomous night-owlet that
 *   draws, the burn-and-forget whisper, the bolt that heals, the plum thief
 *   that keeps coming back, decay that leaves a sprout, the octopus whose rites
 *   spawn sparks, the pine that pays for itself, a procession of hollow
 *   pilgrims and a warden that sends a spirit home. Shade + Ember also gets a
 *   leering hound with Daunting.
 * - Colorless: a nesting guardian (the mythic: venom, lifebond, and it opens
 *   into two smaller guardians when it falls), and three talismans: an abacus
 *   that draws from every loss, a hungry war standard and courier sandals that
 *   send every newcomer straight into battle. One more talisman is a Tide/Ember
 *   energy pearl.
 *
 * Gold cards cost a pip of each element and stay at or under the curve: they
 * are not a way around this release's rebalance.
 */

const SPROUT = 'token_sprout';
const HUSK = 'token_husk';
const CINDER = 'token_cinder';
const PEBBLE = 'token_pebble';

export const ECHOES_MULTI: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Commons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_mu_lilycoil_water_snake',
    name: 'Lilycoil Water Snake',
    cost: cost(0, BL, TI),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('arrive', fx.draw(1))],
    glyph: '🐍',
    flavor: 'It uncoils from under a lily pad with something in its mouth: usually a secret, sometimes a seed.',
  }),
  rite({
    id: 'ec_mu_heartsear_whisper',
    name: 'Heartsear Whisper',
    cost: cost(1, SH, EM),
    rarity: 'common',
    effects: [fx.damage(3, 'opponent'), fx.discard(1)],
    glyph: '💔',
    flavor: 'Three burning words, and one cherished memory goes up with the smoke.',
  }),
  rite({
    id: 'ec_mu_rot_to_root',
    name: 'Rot to Root',
    cost: cost(1, BL, SH),
    rarity: 'common',
    effects: [fx.destroy('target'), fx.summon(SPROUT, 1)],
    target: tgt.enemySpirit({ maxPower: 3 }),
    glyph: '🍂',
    flavor: 'What falls in the garden is never wasted. Ask the sprout that grew from it.',
  }),
  spirit({
    id: 'ec_mu_smoulderbark_pine',
    name: 'Smoulderbark Pine',
    cost: cost(0, EM, BL),
    rarity: 'common',
    power: 2,
    toughness: 2,
    abilities: [on('arrive', fx.addEnergy(1, EM), fx.addEnergy(1, BL))],
    glyph: '🌲',
    flavor: 'It has burned from the inside for a hundred years, and it still has warmth to spare for the next sapling.',
  }),
  rite({
    id: 'ec_mu_march_of_the_hollow_pilgrims',
    name: 'March of the Hollow Pilgrims',
    cost: cost(1, SH, ST),
    rarity: 'common',
    effects: [fx.summon(HUSK, 2), fx.heal(2, 'you')],
    glyph: '👣',
    flavor: 'They still climb the mountain stairs every new moon, though none of them remembers why.',
  }),
  spirit({
    id: 'ec_mu_leering_pyre_hound',
    name: 'Leering Pyre-Hound',
    cost: cost(0, SH, EM),
    rarity: 'common',
    power: 2,
    toughness: 2,
    keywords: ['dread'],
    glyph: '🐺',
    flavor: 'Its grin glows through the smoke, and the small spirits suddenly remember urgent business elsewhere.',
  }),
  talisman({
    id: 'ec_mu_seafire_pearl',
    name: 'Seafire Pearl',
    cost: cost(2),
    rarity: 'common',
    produces: [TI, EM],
    glyph: '💠',
    flavor: 'Fished from the lagoon where the sunset sinks, it is cool as the tide and warm as a coal.',
  }),

  // ---------------------------------------------------------------------------
  // Uncommons
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_mu_gloomfeather_owlet',
    name: 'Gloomfeather Owlet',
    cost: cost(1, TI, SH),
    rarity: 'uncommon',
    power: 1,
    toughness: 1,
    keywords: ['windsown', 'drift', 'venom'],
    abilities: [on('arrive', fx.draw(1))],
    glyph: '🦉',
    flavor: 'It brings you a whisper from the moonlit side of the garden, and a bite for anyone who follows it home.',
    unlock: 'shade_seeds',
  }),
  rite({
    id: 'ec_mu_kilnstrike_blessing',
    name: 'Kilnstrike Blessing',
    cost: cost(1, EM, ST),
    rarity: 'uncommon',
    effects: [fx.damage(3, 'target'), fx.heal(3, 'you')],
    target: tgt.any(),
    glyph: '🌩️',
    flavor: 'The kiln-priests catch the lightning in a clay bowl: half of it to strike, half of it to warm the hands.',
  }),
  spirit({
    id: 'ec_mu_plum_thief_raccoon',
    name: 'Plum-Thief Raccoon',
    cost: cost(1, ST, BL),
    rarity: 'uncommon',
    power: 3,
    toughness: 2,
    keywords: ['perennial'],
    abilities: [on('arrive', fx.heal(2, 'you'))],
    glyph: '🦝',
    flavor: 'It steals the shrine plums, gets chased off the terrace, and is back before supper with more.',
    unlock: 'bloom_seeds',
  }),
  spirit({
    id: 'ec_mu_looking_glass_warden',
    name: 'Looking-Glass Warden',
    cost: cost(1, ST, TI),
    rarity: 'uncommon',
    power: 2,
    toughness: 3,
    abilities: [on('arrive', fx.bounce('target'))],
    target: tgt.enemySpirit(),
    glyph: '🪞',
    flavor: 'One glance into its mirror, and the intruder sees the road home so clearly that it takes it.',
  }),
  talisman({
    id: 'ec_mu_wind_step_sandals',
    name: 'Wind-Step Sandals',
    cost: cost(2),
    rarity: 'uncommon',
    abilities: [on('allyArrive', fx.grant('swift', 'allFriendlySpirits', 'turn'))],
    glyph: '👡',
    flavor: 'Woven by the shrine couriers from river reeds and a little bit of the east wind.',
  }),

  // ---------------------------------------------------------------------------
  // Rares
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_mu_sparkink_octopus',
    name: 'Sparkink Octopus',
    cost: cost(1, TI, EM),
    rarity: 'rare',
    power: 2,
    toughness: 2,
    abilities: [on('riteCast', fx.summon(CINDER, 1))],
    glyph: '🐙',
    flavor: 'It answers every chant with a puff of glowing ink, and the sparks in the ink grow little legs.',
    unlock: 'ember_seeds',
  }),
  talisman({
    id: 'ec_mu_bone_abacus',
    name: 'Bone Abacus',
    cost: cost(3),
    rarity: 'rare',
    abilities: [on('allyFall', fx.draw(1), fx.loseLife(1))],
    glyph: '🧮',
    flavor: 'It counts the departed one bead at a time, and every bead it slides across pays out a secret.',
  }),
  talisman({
    id: 'ec_mu_the_hungering_standard',
    name: 'The Hungering Standard',
    cost: cost(4),
    rarity: 'rare',
    abilities: [anthem(1, 1), on('dawn', fx.sacrifice(1))],
    glyph: '🏴',
    flavor: 'Every spirit who marches beneath it fights like three. Every morning, one of them does not wake.',
  }),

  // ---------------------------------------------------------------------------
  // Mythic (colorless)
  // ---------------------------------------------------------------------------
  spirit({
    id: 'ec_mu_lacquered_nesting_guardian',
    name: 'Lacquered Nesting Guardian',
    cost: cost(6),
    rarity: 'mythic',
    power: 5,
    toughness: 5,
    keywords: ['venom', 'lifebond'],
    abilities: [on('fall', fx.summon(HUSK, 1), fx.summon(PEBBLE, 1))],
    glyph: '🪆',
    flavor: 'Crack the great lacquered guardian open, and two smaller guardians climb out, already scowling.',
  }),
];
