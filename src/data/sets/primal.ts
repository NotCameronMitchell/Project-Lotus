import type { CardDef } from '../../engine/types';
import { BL, TI, SH, EM, ST, cost, fx, on, anthem, spirit, rite, talisman } from '../builders';

/*
 * Expansion cards: the primal mythics (v0.2).
 *
 * Mythics are very rare in offers and at most one copy goes in a deck.
 *
 * - The nine primal relics of the garden: a free burst of three energy, three
 *   Tide rites (draw three, an extra turn, everyone starts their hand over) and
 *   five free talismans that each make one element's energy. They are meant to
 *   feel game-warping, so they ignore the usual value budget.
 * - One signature mythic per element: exciting, but at most about one and a
 *   half cards' worth of value and roughly within the stat budget.
 */

const SPROUT = 'token_sprout';

export const PRIMAL_SET: CardDef[] = [
  // ---------------------------------------------------------------------------
  // The nine primal relics
  // ---------------------------------------------------------------------------
  rite({
    id: 'pr_starpetal_offering',
    name: 'Starpetal Offering',
    cost: cost(0),
    rarity: 'mythic',
    effects: [fx.addEnergy(3)],
    glyph: '🏵️',
    flavor: 'It opens only once, gives everything it has, and is gone before the petals land.',
  }),
  rite({
    id: 'pr_moonwell_revelation',
    name: 'Moonwell Revelation',
    cost: cost(0, TI),
    rarity: 'mythic',
    effects: [fx.draw(3)],
    glyph: '📖',
    flavor: 'Three drops of moonwater on the tongue, and three answers you never asked for.',
  }),
  rite({
    id: 'pr_second_moonrise',
    name: 'Second Moonrise',
    cost: cost(1, TI),
    rarity: 'mythic',
    effects: [fx.extraTurn()],
    glyph: '🌖',
    flavor: 'Once in an age the moon forgets it has already set, and climbs the sky again.',
  }),
  rite({
    id: 'pr_the_great_returning',
    name: 'The Forgetting Sea',
    cost: cost(2, TI),
    rarity: 'mythic',
    effects: [fx.wheel(7)],
    glyph: '🌪️',
    flavor: 'Everything the sea ever took, it gives back. Then it takes it all again.',
  }),
  talisman({
    id: 'pr_everspring_peach',
    name: 'Everspring Peach',
    cost: cost(0),
    rarity: 'mythic',
    produces: [BL],
    glyph: '🍑',
    flavor: 'It ripened in the first spring of the world, and it has not stopped ripening since.',
  }),
  talisman({
    id: 'pr_tear_of_the_still_sea',
    name: 'Tear of the Still Sea',
    cost: cost(0),
    rarity: 'mythic',
    produces: [TI],
    glyph: '🧊',
    flavor: 'The ocean wept once, when the moon first left it. This is the drop that never melted.',
  }),
  talisman({
    id: 'pr_midnight_inkstone',
    name: 'Midnight Inkstone',
    cost: cost(0),
    rarity: 'mythic',
    produces: [SH],
    glyph: '🖋️',
    flavor: 'Grind it with a little water and you have ink as dark as the hour before dawn.',
  }),
  talisman({
    id: 'pr_shard_of_the_noon_sun',
    name: 'Shard of the Noon Sun',
    cost: cost(0),
    rarity: 'mythic',
    produces: [EM],
    glyph: '☀️',
    flavor: 'A splinter of the brightest hour, still warm, still burning, still noon.',
  }),
  talisman({
    id: 'pr_first_coin_of_the_mountain',
    name: 'First Coin of the Mountain',
    cost: cost(0),
    rarity: 'mythic',
    produces: [ST],
    glyph: '🪙',
    flavor: 'Struck from the mountain’s heart, it was the first offering left at the first shrine.',
  }),

  // ---------------------------------------------------------------------------
  // Signature mythics, one per element
  // ---------------------------------------------------------------------------
  spirit({
    id: 'pr_gardenmother_peacock',
    name: 'Gardenmother Peacock',
    cost: cost(3, BL, BL),
    rarity: 'mythic',
    power: 3,
    toughness: 4,
    keywords: ['canopy'],
    abilities: [on('arrive', fx.summon(SPROUT, 2)), anthem(1, 0, BL)],
    glyph: '🦚',
    flavor: 'When she spreads her tail, every eye on it opens into a flower.',
  }),
  spirit({
    id: 'pr_moonsinger_of_the_deep',
    name: 'Moonsinger of the Deep',
    cost: cost(2, TI, TI),
    rarity: 'mythic',
    power: 3,
    toughness: 4,
    keywords: ['drift', 'ward'],
    abilities: [on('dawn', fx.draw(1))],
    glyph: '🐬',
    flavor: 'Each dawn it sings one verse of the moon’s song, and no two verses are the same.',
  }),
  spirit({
    id: 'pr_lamp_bound_bargainer',
    name: 'Lamp-Bound Bargainer',
    cost: cost(2, SH, SH),
    rarity: 'mythic',
    power: 3,
    toughness: 4,
    abilities: [on('arrive', fx.draw(2), fx.loseLife(2)), on('allyFall', fx.drain(1))],
    glyph: '🧞',
    flavor: 'Two wishes, gladly granted. It only ever asks for a little something in return.',
  }),
  rite({
    id: 'pr_starfall_inferno',
    name: 'Starfall Inferno',
    cost: cost(4, EM, EM),
    rarity: 'mythic',
    effects: [fx.damage(3, 'allEnemySpirits'), fx.damage(3, 'opponent')],
    glyph: '💫',
    flavor: 'The night sky came down burning, and it knew exactly whom to fall on.',
  }),
  rite({
    id: 'pr_silence_of_the_summit',
    name: 'Silence of the Summit',
    cost: cost(3, ST, ST),
    rarity: 'mythic',
    effects: [fx.destroy('allSpirits'), fx.heal(4, 'you')],
    glyph: '🔕',
    flavor: 'The great bell rings once, and every spirit in the garden lies down to listen to the quiet.',
  }),
];
