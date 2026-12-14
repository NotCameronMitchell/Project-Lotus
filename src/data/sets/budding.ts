import type { CardDef } from '../../engine/types';
import { BL, TI, SH, EM, ST, cost, fx, nip, spur, tgt, spirit, rite, talisman } from '../builders';

/*
 * Small Hours (v0.3; internal set id `budding`): the quiet hours after midnight.
 *
 * Seventeen cards built around the Bud (plan 3.2):
 * - seven Nips, all Windsown rites (R-S4). Tide owns most of them, Shade has the
 *   only one that can nip an ability (The Bell Left Unrung, R-N6) and Stone has the
 *   protective one (Under the Eaves);
 * - ten Spur cards (R-S5), spirits and talismans, one Spur each.
 *
 * Every card is unlocked from the start and joins the draft pool at normal
 * rarity weights. Each Nip's `budTypes` must match the noun its text names: a
 * data test pins the table of plan 3.2.
 */

export const SMALL_HOURS_SET: CardDef[] = [
  // ---------------------------------------------------------------------------
  // Nips (Windsown rites)
  // ---------------------------------------------------------------------------
  rite({
    id: 'bd_lost_among_the_reeds',
    name: 'Lost Among the Reeds',
    cost: cost(0, TI),
    rarity: 'common',
    effects: [nip()],
    target: tgt.budding(['rite'], { maxCost: 2 }),
    glyph: '🌾',
    flavor: 'Whatever it was, the reeds have it now. They are not giving it back.',
  }),
  rite({
    id: 'bd_what_the_heron_asks',
    name: 'What the Heron Asks',
    cost: cost(1, TI),
    rarity: 'common',
    effects: [nip(2)],
    target: tgt.budding(['rite']),
    glyph: '🐦',
    flavor: 'The heron asks one question, and it can wait all night for the answer.',
  }),
  rite({
    id: 'bd_before_it_opens',
    name: 'Before It Opens',
    cost: cost(1, TI, TI),
    rarity: 'uncommon',
    effects: [nip()],
    target: tgt.budding(['rite']),
    glyph: '🌷',
    flavor: 'Pinch it early and it never learns what it would have been.',
  }),
  rite({
    id: 'bd_mouth_of_the_koi',
    name: 'Mouth of the Koi',
    cost: cost(2, TI, TI),
    rarity: 'rare',
    effects: [nip(), fx.draw(1)],
    target: tgt.budding(['rite', 'spirit', 'talisman']),
    glyph: '👄',
    flavor: 'It opened once. The pond was quieter after.',
  }),
  rite({
    id: 'bd_the_bell_left_unrung',
    name: 'The Bell Left Unrung',
    cost: cost(0, SH),
    rarity: 'common',
    // The only Nip that can hit an ability (plan R-N6): "Spur or ability", never a card.
    effects: [nip(), fx.draw(1)],
    target: tgt.budding(['spur', 'trigger']),
    glyph: '🔕',
    flavor: 'The village held its breath for the bell. Nobody remembers why.',
  }),
  rite({
    id: 'bd_silt_settles_over_it',
    name: 'Silt Settles Over It',
    cost: cost(1, TI, SH),
    rarity: 'uncommon',
    // A Nip only hits the opponent's items (R-N1), so the opponent is always its caster.
    effects: [nip(), fx.loseLife(2, 'opponent')],
    target: tgt.budding(['rite', 'spirit', 'talisman']),
    glyph: '🫙',
    flavor: 'Give the water an hour, and the bottom keeps whatever fell in.',
  }),
  rite({
    id: 'bd_under_the_eaves',
    name: 'Under the Eaves',
    cost: cost(1, ST),
    rarity: 'uncommon',
    effects: [nip()],
    target: tgt.budding(['rite'], { budAimedAtYours: true }),
    glyph: '🏠',
    flavor: 'Whatever falls on this roof runs off before it reaches the nest.',
  }),

  // ---------------------------------------------------------------------------
  // Spurs (spirits and talismans)
  // ---------------------------------------------------------------------------
  spirit({
    id: 'bd_where_the_bees_winter',
    name: 'Where the Bees Winter',
    cost: cost(2, BL),
    rarity: 'common',
    power: 1,
    toughness: 3,
    abilities: [spur({ target: tgt.friendlySpirit() }, fx.buff(1, 1, 'target', 'turn'))],
    glyph: '🪵',
    flavor: 'It hums all winter, so the hive inside it never feels the cold.',
  }),
  talisman({
    id: 'bd_the_gourd_half_full',
    name: 'The Gourd Half-Full',
    cost: cost(1, BL),
    rarity: 'uncommon',
    abilities: [spur({ cost: cost(2, BL), target: tgt.friendlySpirit() }, fx.buff(2, 2, 'target', 'turn'))],
    glyph: '🍶',
    flavor: 'The gardener never fills it. She says the other half is for luck.',
  }),
  spirit({
    id: 'bd_she_knows_the_ford',
    name: 'She Knows the Ford',
    cost: cost(1, TI),
    rarity: 'common',
    power: 1,
    toughness: 2,
    abilities: [spur({ target: tgt.friendlySpirit() }, fx.grant('drift', 'target', 'turn'))],
    glyph: '👣',
    flavor: 'Step where she steps, and the river forgets to pull.',
  }),
  talisman({
    id: 'bd_the_bell_that_says_wait',
    name: 'The Bell That Says Wait',
    cost: cost(1, TI),
    rarity: 'uncommon',
    abilities: [spur({ cost: cost(2, TI), target: tgt.enemySpirit() }, fx.exhaust('target'))],
    glyph: '🔔',
    flavor: 'One note, and the whole garden stops halfway through a step.',
  }),
  spirit({
    id: 'bd_the_wick_trimmer',
    name: 'The Wick-Trimmer',
    cost: cost(2, SH),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    abilities: [spur({ life: 2 }, fx.draw(1))],
    glyph: '✂️',
    flavor: 'A shorter flame, a longer night. She charges by the inch.',
  }),
  talisman({
    id: 'bd_bone_wind_chime',
    name: 'Bone Wind-Chime',
    cost: cost(1, SH),
    rarity: 'common',
    // Untargeted: the standard drain line (plan 3.2).
    abilities: [spur({ cost: cost(2, SH) }, fx.drain(1))],
    glyph: '🦴',
    flavor: 'Every breeze that passes through it leaves a little lighter.',
  }),
  spirit({
    id: 'bd_okuma_sells_fireworks',
    name: 'Okuma Sells Fireworks',
    cost: cost(1, EM),
    rarity: 'common',
    power: 1,
    toughness: 2,
    abilities: [spur({ cost: cost(1, EM), target: tgt.friendlySpirit() }, fx.buff(2, 0, 'target', 'turn'))],
    glyph: '🎇',
    flavor: 'Two for a copper, and she lights the first one for free.',
  }),
  talisman({
    id: 'bd_the_brazier_keeps_faith',
    name: 'The Brazier Keeps Faith',
    cost: cost(2, EM),
    rarity: 'rare',
    abilities: [spur({ cost: cost(3, EM), target: tgt.enemySpirit() }, fx.damage(2, 'target'))],
    glyph: '🫕',
    flavor: 'It has burned through three wars and one long apology.',
  }),
  spirit({
    id: 'bd_the_bridge_sitter',
    name: 'The Bridge-Sitter',
    cost: cost(2, ST),
    rarity: 'uncommon',
    power: 1,
    toughness: 4,
    keywords: ['rooted'],
    abilities: [spur({ target: tgt.enemySpirit({ exhaustedOnly: true }) }, fx.buff(-2, 0, 'target', 'turn'))],
    glyph: '🌉',
    flavor: 'He takes no toll. He only watches, and somehow you cross more carefully.',
  }),
  talisman({
    id: 'bd_the_gong_that_holds',
    name: 'The Gong That Holds',
    cost: cost(2, ST),
    rarity: 'uncommon',
    abilities: [spur({ cost: cost(2, ST), target: tgt.friendlySpirit() }, fx.grant('everlasting', 'target', 'turn'))],
    glyph: '🎶',
    flavor: 'Strike it once and the note stays, long after the hand has gone.',
  }),
];
