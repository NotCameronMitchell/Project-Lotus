/**
 * Test-only fixtures for engine tests: a small self-contained GameDb, a builder
 * for hand-crafted duel states, and helpers that play through the Bud and answer
 * choices. Not imported by the engine itself.
 */
import { assumedAnswer } from './bud';
import { setGameDb } from './db';
import { applyAction } from './duel';
import { MAX_AUTO_PASSES } from './types';
import type {
  Ability,
  Action,
  ApplyOptions,
  BudItem,
  CardDef,
  CardInstance,
  Choice,
  Cost,
  DuelState,
  Effect,
  Element,
  GameDb,
  Keyword,
  Phase,
  PlayerId,
  PlayerState,
  RelicDef,
  RelicEffect,
  SpiritInPlay,
  TargetRef,
  TargetSpec,
  TriggerKind,
} from './types';

const cost = (generic: number, ...pips: Element[]): Cost => ({ generic, pips });

function shrine(id: string, elements: Element[], extra: Partial<CardDef> = {}): CardDef {
  return { id, name: `${id} shrine`, type: 'shrine', elements, cost: cost(0), rarity: 'common', glyph: '⛩', ...extra };
}

function spirit(
  id: string,
  name: string,
  c: Cost,
  power: number,
  toughness: number,
  opts: { keywords?: Keyword[]; abilities?: Ability[]; target?: TargetSpec; elements?: Element[]; token?: boolean } = {},
): CardDef {
  return {
    id,
    name,
    type: 'spirit',
    elements: opts.elements ?? [...new Set(c.pips)],
    cost: c,
    rarity: 'common',
    power,
    toughness,
    keywords: opts.keywords,
    abilities: opts.abilities,
    target: opts.target,
    token: opts.token,
    glyph: '✿',
  };
}

function rite(id: string, name: string, c: Cost, effects: Effect[], target?: TargetSpec): CardDef {
  return { id, name, type: 'rite', elements: [...new Set(c.pips)], cost: c, rarity: 'common', effects, target, glyph: '✦' };
}

const ALL5: Element[] = ['bloom', 'tide', 'shade', 'ember', 'stone'];

function talisman(
  id: string,
  name: string,
  c: Cost,
  opts: { produces?: Element[]; abilities?: Ability[]; target?: TargetSpec } = {},
): CardDef {
  const pips = [...new Set(c.pips)];
  return {
    id,
    name,
    type: 'talisman',
    elements: pips.length ? pips : opts.produces && opts.produces.length < 5 ? [...opts.produces] : [],
    produces: opts.produces,
    cost: c,
    rarity: 'rare',
    abilities: opts.abilities,
    target: opts.target,
    glyph: '🧿',
  };
}

const trig = (on: TriggerKind, effects: Effect[]): Ability => ({ kind: 'trigger', on, effects });
/** A Windsown rite (plan R-S1). Test rites without it are Handsown, as v0.2 rites were. */
const wind = (def: CardDef): CardDef => ({ ...def, speed: 'windsown' });

export const CARDS: CardDef[] = [
  // Shrines
  shrine('shrine_bloom', ['bloom'], { basic: true }),
  shrine('shrine_tide', ['tide'], { basic: true }),
  shrine('shrine_shade', ['shade'], { basic: true }),
  shrine('shrine_ember', ['ember'], { basic: true }),
  shrine('shrine_stone', ['stone'], { basic: true }),
  shrine('dual_bloom_tide', ['bloom', 'tide'], { entersExhausted: true }),
  shrine('dual_ember_stone', ['ember', 'stone'], { entersExhausted: true }),
  shrine('dual_shade_ember', ['shade', 'ember'], { entersExhausted: true }),

  // Plain spirits
  spirit('cinder_pup', 'Cinder Pup', cost(1, 'ember'), 2, 2),
  spirit('moss_bear', 'Moss Bear', cost(2, 'bloom'), 3, 3),
  spirit('big_oak', 'Big Oak', cost(3, 'bloom', 'bloom'), 5, 5),
  spirit('pebble', 'Pebble', cost(1), 1, 1, { elements: [] }),
  spirit('twin_flame', 'Twin Flame', cost(0, 'ember', 'stone'), 2, 2),
  // Keywords
  spirit('spark_hare', 'Spark Hare', cost(0, 'ember'), 2, 1, { keywords: ['swift'] }),
  spirit('mist_heron', 'Mist Heron', cost(1, 'tide'), 2, 2, { keywords: ['drift'] }),
  spirit('tall_willow', 'Tall Willow', cost(1, 'bloom'), 1, 4, { keywords: ['canopy'] }),
  spirit('stone_wall', 'Stone Wall', cost(1, 'stone'), 0, 5, { keywords: ['rooted'] }),
  spirit('thorn_boar', 'Thorn Boar', cost(2, 'bloom'), 5, 5, { keywords: ['overgrow'] }),
  spirit('night_asp', 'Night Asp', cost(0, 'shade'), 1, 1, { keywords: ['venom'] }),
  spirit('blight_vine', 'Blight Vine', cost(1, 'shade'), 3, 3, { keywords: ['venom', 'overgrow'] }),
  spirit('hearth_ram', 'Hearth Ram', cost(1, 'stone'), 2, 2, { keywords: ['lifebond'] }),
  spirit('watch_owl', 'Watch Owl', cost(1, 'stone'), 2, 3, { keywords: ['vigil'] }),
  // Anthems
  spirit('flame_herald', 'Flame Herald', cost(1, 'ember'), 1, 1, {
    abilities: [{ kind: 'anthem', element: 'ember', power: 1, toughness: 1 }],
  }),
  spirit('banner_stone', 'Banner Stone', cost(1, 'stone'), 1, 1, { abilities: [{ kind: 'anthem', power: 1, toughness: 0 }] }),
  spirit('frail_banner', 'Frail Banner', cost(1, 'stone'), 0, 1, { abilities: [{ kind: 'anthem', power: 0, toughness: 1 }] }),
  // Triggers
  spirit('ember_imp', 'Ember Imp', cost(1, 'ember'), 1, 1, {
    abilities: [trig('arrive', [{ kind: 'damage', amount: 2, to: 'target' }])],
    target: { side: 'enemy', kinds: ['spirit', 'player'] },
  }),
  spirit('crown_reaper', 'Crown Reaper', cost(1, 'shade'), 3, 3, {
    abilities: [trig('arrive', [{ kind: 'destroy', to: 'target' }, { kind: 'loseLife', amount: 3 }, { kind: 'draw', amount: 1 }])],
    target: { side: 'enemy', kinds: ['spirit'] },
  }),
  spirit('pond_sage', 'Pond Sage', cost(1, 'tide'), 1, 2, {
    abilities: [trig('arrive', [{ kind: 'draw', amount: 1 }])],
  }),
  spirit('grave_moth', 'Grave Moth', cost(1, 'shade'), 1, 1, {
    abilities: [trig('fall', [{ kind: 'buff', power: 5, toughness: 5, to: 'self', duration: 'permanent' }, { kind: 'draw', amount: 1 }])],
  }),
  spirit('raid_fox', 'Raid Fox', cost(1, 'ember'), 2, 2, {
    abilities: [trig('strike', [{ kind: 'drain', amount: 1 }])],
  }),
  spirit('war_drum', 'War Drum', cost(1, 'ember'), 1, 3, {
    abilities: [trig('attack', [{ kind: 'buff', power: 2, toughness: 0, to: 'self', duration: 'turn' }])],
  }),
  spirit('dawn_lily', 'Dawn Lily', cost(1, 'bloom'), 0, 2, {
    abilities: [trig('dawn', [{ kind: 'heal', amount: 1, to: 'you' }])],
  }),
  spirit('sprout_caller', 'Sprout Caller', cost(1, 'bloom'), 1, 1, {
    abilities: [trig('arrive', [{ kind: 'summon', token: 'sprout', count: 2 }])],
  }),
  spirit('bloom_mender', 'Bloom Mender', cost(1, 'bloom'), 1, 2, {
    abilities: [trig('arrive', [{ kind: 'buff', power: 1, toughness: 1, to: 'target', duration: 'permanent' }])],
    target: { side: 'friendly', kinds: ['spirit'] },
  }),
  spirit('fall_burner', 'Fall Burner', cost(1, 'ember'), 1, 1, {
    abilities: [trig('fall', [{ kind: 'damage', amount: 1, to: 'opponent' }])],
  }),
  spirit('self_burner', 'Self Burner', cost(0, 'ember'), 1, 1, {
    abilities: [trig('dawn', [{ kind: 'damage', amount: 3, to: 'you' }])],
  }),
  spirit('dusk_leech', 'Dusk Leech', cost(0, 'shade'), 1, 1, {
    abilities: [trig('fall', [{ kind: 'drain', amount: 1 }])],
  }),
  spirit('reckless_raider', 'Reckless Raider', cost(0, 'ember'), 3, 3, {
    abilities: [trig('strike', [{ kind: 'damage', amount: 5, to: 'you' }])],
  }),
  spirit('war_chief', 'War Chief', cost(1, 'stone'), 1, 1, {
    abilities: [trig('arrive', [{ kind: 'buff', power: 1, toughness: 0, to: 'otherFriendlySpirits', duration: 'turn' }])],
  }),
  spirit('dusk_rat', 'Dusk Rat', cost(0, 'shade'), 1, 1, {
    abilities: [trig('fall', [{ kind: 'damage', amount: 1, to: 'allSpirits' }])],
  }),
  spirit('hollow_husk', 'Hollow Husk', cost(0, 'shade'), 1, 0, {
    abilities: [trig('arrive', [{ kind: 'draw', amount: 1 }])],
  }),
  // v0.2 keywords
  spirit('quick_blade', 'Quick Blade', cost(1, 'ember'), 2, 1, { keywords: ['quickstrike'] }),
  spirit('quick_asp', 'Quick Asp', cost(0, 'shade'), 1, 1, { keywords: ['quickstrike', 'venom'] }),
  spirit('quick_boar', 'Quick Boar', cost(2, 'ember'), 4, 2, { keywords: ['quickstrike', 'overgrow'] }),
  spirit('quick_leech', 'Quick Leech', cost(1, 'shade'), 2, 2, {
    keywords: ['quickstrike', 'lifebond'],
    abilities: [trig('strike', [{ kind: 'draw', amount: 1 }])],
  }),
  spirit('ward_owl', 'Veiled Owl', cost(1, 'tide'), 2, 2, { keywords: ['ward'] }),
  // v0.2 triggers
  spirit('rite_fox', 'Rite Fox', cost(1, 'ember'), 1, 2, {
    abilities: [trig('riteCast', [{ kind: 'buff', power: 1, toughness: 1, to: 'self', duration: 'turn' }])],
  }),
  spirit('rite_scribe', 'Rite Scribe', cost(1, 'tide'), 1, 1, {
    abilities: [trig('riteCast', [{ kind: 'draw', amount: 1 }])],
  }),
  spirit('pack_wolf', 'Pack Wolf', cost(1, 'bloom'), 1, 1, {
    abilities: [trig('allyArrive', [{ kind: 'buff', power: 1, toughness: 0, to: 'self', duration: 'permanent' }])],
  }),
  spirit('mourner', 'Mourner', cost(1, 'shade'), 1, 2, {
    abilities: [trig('allyFall', [{ kind: 'drain', amount: 1 }])],
  }),
  spirit('altar_keeper', 'Altar Keeper', cost(1, 'shade'), 2, 2, {
    abilities: [trig('arrive', [{ kind: 'sacrifice', count: 1 }, { kind: 'draw', amount: 1 }])],
  }),
  spirit('arrival_scout', 'Arrival Scout', cost(1, 'tide'), 1, 1, {
    abilities: [trig('allyArrive', [{ kind: 'draw', amount: 1 }])],
  }),
  spirit('ripple_imp', 'Ripple Imp', cost(1, 'ember'), 2, 2, {
    abilities: [trig('arrive', [{ kind: 'damage', amount: 1, to: 'allSpirits' }])],
  }),
  spirit('turn_sage', 'Turn Sage', cost(2, 'tide'), 1, 1, {
    abilities: [trig('fall', [{ kind: 'extraTurn' }])],
  }),
  // v0.2 keywords (second batch)
  spirit('twin_blade', 'Twin Blade', cost(1, 'ember'), 2, 2, { keywords: ['twinstrike'] }),
  spirit('twin_leech', 'Twin Leech', cost(1, 'shade'), 2, 3, { keywords: ['twinstrike', 'lifebond'] }),
  spirit('twin_boar', 'Twin Boar', cost(2, 'ember'), 3, 3, { keywords: ['twinstrike', 'overgrow'] }),
  spirit('twin_raider', 'Twin Raider', cost(1, 'ember'), 1, 1, {
    keywords: ['twinstrike'],
    abilities: [trig('strike', [{ kind: 'drain', amount: 1 }])],
  }),
  spirit('quick_wall', 'Quick Wall', cost(1, 'stone'), 1, 4, { keywords: ['quickstrike'] }),
  spirit('ever_golem', 'Ever Golem', cost(2, 'stone'), 2, 2, { keywords: ['everlasting'] }),
  spirit('ever_moth', 'Ever Moth', cost(1, 'shade'), 1, 1, {
    keywords: ['everlasting'],
    abilities: [trig('fall', [{ kind: 'draw', amount: 1 }])],
  }),
  spirit('phantom_wisp', 'Phantom Wisp', cost(1, 'shade'), 2, 1, { keywords: ['phantom'] }),
  spirit('dread_hound', 'Looming Hound', cost(2, 'shade'), 3, 2, { keywords: ['dread'] }),
  spirit('dread_kite', 'Looming Kite', cost(2, 'shade'), 2, 2, { keywords: ['dread', 'drift'] }),
  spirit('thorn_hedge', 'Thorn Hedge', cost(1, 'bloom'), 1, 4, { keywords: ['thorns'] }),
  spirit('venom_bramble', 'Blightsting Bramble', cost(1, 'shade'), 0, 3, { keywords: ['thorns', 'venom'] }),
  spirit('bond_bramble', 'Bond Bramble', cost(1, 'bloom'), 1, 3, { keywords: ['thorns', 'lifebond'] }),
  spirit('kindle_imp', 'Riteflare Imp', cost(1, 'ember'), 1, 1, { keywords: ['kindle'] }),
  spirit('kindle_scribe', 'Riteflare Scribe', cost(1, 'ember'), 1, 2, {
    keywords: ['kindle'],
    abilities: [trig('riteCast', [{ kind: 'buff', power: 2, toughness: 0, to: 'self', duration: 'turn' }])],
  }),
  spirit('seed_bulb', 'Seed Bulb', cost(1, 'bloom'), 1, 1, { keywords: ['perennial'] }),
  spirit('seed_moth', 'Seed Moth', cost(1, 'bloom'), 1, 1, {
    keywords: ['perennial'],
    abilities: [trig('fall', [{ kind: 'draw', amount: 1 }])],
  }),
  spirit('seed_keeper', 'Seed Keeper', cost(1, 'shade'), 1, 1, {
    keywords: ['perennial'],
    abilities: [trig('fall', [{ kind: 'recall' }])],
  }),
  spirit('seed_wheel', 'Seed Wheel', cost(1, 'tide'), 1, 1, {
    keywords: ['perennial'],
    abilities: [trig('fall', [{ kind: 'wheel', draw: 1 }])],
  }),
  // Tokens
  spirit('sprout', 'Greenling', cost(0), 1, 1, { elements: ['bloom'], token: true }),
  spirit('seed_sprout', 'Seed Sprout', cost(0), 1, 1, { elements: ['bloom'], token: true, keywords: ['perennial'] }),
  spirit('ember_mote', 'Ember Mote', cost(0), 1, 1, { elements: ['ember'], token: true }),
  spirit('pack_pup', 'Pack Pup', cost(0), 1, 1, {
    elements: ['bloom'],
    token: true,
    abilities: [trig('allyArrive', [{ kind: 'buff', power: 1, toughness: 0, to: 'self', duration: 'permanent' }])],
  }),

  // Talismans
  talisman('ember_charm', 'Ember Charm', cost(0), { produces: ['ember'] }),
  talisman('duo_charm', 'Duo Charm', cost(1), { produces: ['bloom', 'tide'] }),
  talisman('prism_charm', 'Prism Charm', cost(1), { produces: ALL5 }),
  talisman('banner_charm', 'Banner Charm', cost(2), { abilities: [{ kind: 'anthem', power: 1, toughness: 1 }] }),
  talisman('ember_banner', 'Ember Banner', cost(1, 'ember'), { abilities: [{ kind: 'anthem', element: 'ember', power: 1, toughness: 0 }] }),
  talisman('dawn_charm', 'Dawn Charm', cost(1), { abilities: [trig('dawn', [{ kind: 'heal', amount: 1, to: 'you' }])] }),
  talisman('rite_charm', 'Rite Charm', cost(1), { abilities: [trig('riteCast', [{ kind: 'damage', amount: 1, to: 'opponent' }])] }),
  talisman('arrival_charm', 'Arrival Charm', cost(1), { abilities: [trig('allyArrive', [{ kind: 'heal', amount: 1, to: 'you' }])] }),
  talisman('grief_charm', 'Grief Charm', cost(1), { abilities: [trig('allyFall', [{ kind: 'draw', amount: 1 }])] }),
  talisman('snare_charm', 'Snare Charm', cost(1), {
    abilities: [trig('arrive', [{ kind: 'destroy', to: 'target' }, { kind: 'draw', amount: 1 }])],
    target: { side: 'enemy', kinds: ['spirit'] },
  }),
  talisman('bolt_charm', 'Bolt Charm', cost(0, 'ember'), {
    abilities: [trig('arrive', [{ kind: 'damage', amount: 2, to: 'target' }, { kind: 'draw', amount: 1 }])],
    target: { side: 'enemy', kinds: ['spirit', 'player'] },
  }),

  // Rites
  rite('flare', 'Flare', cost(0, 'ember'), [{ kind: 'damage', amount: 3, to: 'target' }], { side: 'any', kinds: ['spirit', 'player'] }),
  // A 2-damage ping (named `peck`, so `nip` stays free for the Bud's Nip effect).
  rite('peck', 'Peck', cost(0, 'ember'), [{ kind: 'damage', amount: 2, to: 'target' }], { side: 'enemy', kinds: ['spirit'], maxPower: 2 }),
  rite('snare', 'Snare', cost(1, 'shade'), [{ kind: 'destroy', to: 'target' }], { side: 'enemy', kinds: ['spirit'], exhaustedOnly: true }),
  rite('mend', 'Mend', cost(0, 'bloom'), [{ kind: 'heal', amount: 4, to: 'target' }], { side: 'friendly', kinds: ['spirit', 'player'] }),
  rite('insight', 'Insight', cost(1, 'tide'), [{ kind: 'draw', amount: 2 }]),
  rite('whisper', 'Whisper', cost(0, 'shade'), [{ kind: 'discard', amount: 2 }]),
  rite('surge', 'Surge', cost(0, 'bloom'), [{ kind: 'buff', power: 2, toughness: 2, to: 'target', duration: 'turn' }], {
    side: 'friendly',
    kinds: ['spirit'],
  }),
  rite('wings', 'Wings', cost(0, 'tide'), [{ kind: 'grantKeyword', keyword: 'drift', to: 'target', duration: 'permanent' }], {
    side: 'friendly',
    kinds: ['spirit'],
  }),
  rite('haste', 'Haste', cost(0, 'ember'), [{ kind: 'grantKeyword', keyword: 'swift', to: 'allFriendlySpirits', duration: 'turn' }]),
  rite('ebb', 'Ebb', cost(0, 'tide'), [{ kind: 'bounce', to: 'target' }], { side: 'any', kinds: ['spirit'] }),
  rite('chill', 'Chill', cost(0, 'tide'), [{ kind: 'exhaust', to: 'target' }], { side: 'enemy', kinds: ['spirit'] }),
  rite('gather', 'Gather', cost(0, 'bloom'), [{ kind: 'summon', token: 'sprout', count: 3 }]),
  rite('siphon', 'Siphon', cost(0, 'shade'), [{ kind: 'drain', amount: 2 }]),
  rite('pact', 'Pact', cost(0, 'shade'), [{ kind: 'loseLife', amount: 2 }, { kind: 'draw', amount: 2 }]),
  rite('grow', 'Grow', cost(0, 'bloom'), [{ kind: 'rampShrine', exhausted: false }]),
  rite('grow_slow', 'Slow Grow', cost(0, 'bloom'), [{ kind: 'rampShrine', exhausted: true }]),
  rite('exhume', 'Exhume', cost(0, 'shade'), [{ kind: 'recall' }]),
  rite('ripple', 'Ripple', cost(0, 'ember'), [{ kind: 'damage', amount: 1, to: 'allSpirits' }]),
  rite('scatter', 'Scatter', cost(0, 'ember'), [{ kind: 'damage', amount: 2, to: 'randomEnemySpirit' }]),
  rite('rally', 'Rally', cost(0, 'stone'), [{ kind: 'buff', power: 1, toughness: 1, to: 'allFriendlySpirits', duration: 'turn' }]),
  rite('purge', 'Purge', cost(0, 'shade'), [{ kind: 'destroy', to: 'allEnemySpirits' }]),
  rite('wither', 'Wither', cost(0, 'shade'), [{ kind: 'buff', power: 0, toughness: -2, to: 'allEnemySpirits', duration: 'turn' }]),
  rite('bolt_and_think', 'Bolt and Think', cost(0, 'ember'), [
    { kind: 'bounce', to: 'target' },
    { kind: 'damage', amount: 2, to: 'target' },
    { kind: 'draw', amount: 1 },
  ], { side: 'enemy', kinds: ['spirit'] }),
  rite('dual_cost', 'Dual Cost', cost(1, 'bloom', 'tide'), [{ kind: 'draw', amount: 1 }]),
  rite('big_generic', 'Big Generic', cost(4), [{ kind: 'draw', amount: 1 }]),
  rite('ember_pair', 'Ember Pair', cost(0, 'ember', 'ember'), [{ kind: 'draw', amount: 1 }]),
  rite('stone_ember', 'Stone Ember', cost(1, 'stone', 'ember'), [{ kind: 'draw', amount: 1 }]),
  rite('heal_self', 'Heal Self', cost(0, 'bloom'), [{ kind: 'heal', amount: 3, to: 'you' }]),
  rite('team_heal', 'Team Heal', cost(0, 'bloom'), [{ kind: 'heal', amount: 2, to: 'allFriendlySpirits' }]),
  rite('kill_self_spirits', 'Self Purge', cost(0, 'shade'), [{ kind: 'destroy', to: 'allFriendlySpirits' }]),
  rite('free_draw', 'Free Draw', cost(0), [{ kind: 'draw', amount: 1 }]),
  // v0.2 effects
  rite('lotus_flash', 'Lotus Flash', cost(0), [{ kind: 'addEnergy', amount: 3 }]),
  rite('ember_flash', 'Ember Flash', cost(0), [{ kind: 'addEnergy', amount: 2, element: 'ember' }]),
  rite('time_skip', 'Time Skip', cost(1, 'tide'), [{ kind: 'extraTurn' }]),
  rite('whirl', 'Whirl', cost(1, 'tide'), [{ kind: 'wheel', draw: 3 }]),
  rite('offering', 'Offering', cost(0, 'shade'), [{ kind: 'sacrifice', count: 1 }, { kind: 'draw', amount: 2 }]),
  rite('double_offering', 'Double Offering', cost(0, 'shade'), [{ kind: 'sacrifice', count: 2 }]),
  rite('seek_spirit', 'Seek Spirit', cost(0, 'bloom'), [{ kind: 'search', cardType: 'spirit' }]),
  rite('seek_talisman', 'Seek Talisman', cost(0, 'stone'), [{ kind: 'search', cardType: 'talisman' }]),
  rite('pack_call', 'Pack Call', cost(0, 'bloom'), [{ kind: 'summon', token: 'pack_pup', count: 2 }]),
  rite('three_pips', 'Three Pips', cost(1, 'ember', 'tide', 'stone'), [{ kind: 'draw', amount: 1 }]),
  // v0.2 keyword support
  rite('doom', 'Doom', cost(0, 'shade'), [{ kind: 'destroy', to: 'target' }], { side: 'any', kinds: ['spirit'] }),
  rite('shrink', 'Shrink', cost(0, 'shade'), [{ kind: 'buff', power: -3, toughness: -3, to: 'target', duration: 'turn' }], {
    side: 'any',
    kinds: ['spirit'],
  }),
  rite('bless_ever', 'Bless Ever', cost(0, 'stone'), [{ kind: 'grantKeyword', keyword: 'everlasting', to: 'target', duration: 'turn' }], {
    side: 'friendly',
    kinds: ['spirit'],
  }),
  rite('bless_phantom', 'Bless Phantom', cost(0, 'shade'), [{ kind: 'grantKeyword', keyword: 'phantom', to: 'target', duration: 'turn' }], {
    side: 'friendly',
    kinds: ['spirit'],
  }),
  rite('bless_perennial', 'Bless Perennial', cost(0, 'bloom'), [
    { kind: 'grantKeyword', keyword: 'perennial', to: 'target', duration: 'permanent' },
  ], { side: 'friendly', kinds: ['spirit'] }),
  rite('bless_thorns', 'Bless Nettle', cost(0, 'bloom'), [{ kind: 'grantKeyword', keyword: 'thorns', to: 'allFriendlySpirits', duration: 'turn' }]),
  rite('bless_twin', 'Bless Twin', cost(0, 'ember'), [{ kind: 'grantKeyword', keyword: 'twinstrike', to: 'target', duration: 'turn' }], {
    side: 'friendly',
    kinds: ['spirit'],
  }),
  rite('seed_call', 'Seed Call', cost(0, 'bloom'), [{ kind: 'summon', token: 'seed_sprout', count: 2 }]),

  // v0.3 (WP-03): Windsown rites and spirits, Nips and the Stake, Spurs. Synthetic test cards:
  // their speed is set by hand (the R-S2 classification is pinned on live data by WP-04).
  wind(rite('zap', 'Zap', cost(0, 'ember'), [{ kind: 'damage', amount: 2, to: 'target' }], { side: 'any', kinds: ['spirit', 'player'] })),
  wind(
    rite('zap_draw', 'Zap and Draw', cost(0, 'ember'), [{ kind: 'damage', amount: 1, to: 'target' }, { kind: 'draw', amount: 1 }], {
      side: 'any',
      kinds: ['spirit'],
    }),
  ),
  wind(rite('pump', 'Pump', cost(0, 'bloom'), [{ kind: 'buff', power: 2, toughness: 2, to: 'target', duration: 'turn' }], { side: 'friendly', kinds: ['spirit'] })),
  wind(
    rite('veil', 'Veil', cost(0, 'tide'), [{ kind: 'grantKeyword', keyword: 'ward', to: 'target', duration: 'turn' }], {
      side: 'friendly',
      kinds: ['spirit'],
    }),
  ),
  wind(rite('quick_study', 'Quick Study', cost(1, 'tide'), [{ kind: 'draw', amount: 1 }])),
  wind(rite('whiff', 'Whiff', cost(1), [{ kind: 'draw', amount: 1 }])),
  wind(rite('gust_offering', 'Gust Offering', cost(0, 'shade'), [{ kind: 'sacrifice', count: 1 }, { kind: 'damage', amount: 3, to: 'target' }], { side: 'enemy', kinds: ['spirit', 'player'] })),
  spirit('ambusher', 'Ambusher', cost(1, 'bloom'), 2, 3, { keywords: ['windsown'] }),
  spirit('ambush_imp', 'Ambush Imp', cost(1, 'ember'), 1, 1, {
    keywords: ['windsown'],
    abilities: [trig('arrive', [{ kind: 'damage', amount: 1, to: 'target' }, { kind: 'draw', amount: 1 }])],
    target: { side: 'enemy', kinds: ['spirit'] },
  }),
  wind(rite('snip', 'Snip', cost(1, 'tide'), [{ kind: 'nip', to: 'target' }], { side: 'enemy', kinds: ['bud'] })),
  wind(rite('snip_draw', 'Snip and Draw', cost(1, 'tide'), [{ kind: 'nip', to: 'target' }, { kind: 'draw', amount: 1 }], { side: 'enemy', kinds: ['bud'] })),
  wind(rite('small_snip', 'Small Snip', cost(0, 'tide'), [{ kind: 'nip', to: 'target' }], { side: 'enemy', kinds: ['bud'], maxCost: 2 })),
  wind(rite('rite_snip', 'Rite Snip', cost(0, 'tide'), [{ kind: 'nip', to: 'target' }], { side: 'enemy', kinds: ['bud'], budTypes: ['rite'] })),
  wind(rite('spur_snip', 'Spur Snip', cost(0, 'tide'), [{ kind: 'nip', to: 'target' }, { kind: 'draw', amount: 1 }], { side: 'enemy', kinds: ['bud'], budTypes: ['spur'] })),
  wind(
    rite('guard_snip', 'Guard Snip', cost(0, 'tide'), [{ kind: 'nip', to: 'target' }], {
      side: 'enemy',
      kinds: ['bud'],
      budTypes: ['rite', 'spirit', 'talisman', 'spur'],
      budAimedAtYours: true,
    }),
  ),
  wind(rite('heron', 'Heron Asks', cost(1, 'tide'), [{ kind: 'nip', to: 'target', stake: 2 }], { side: 'enemy', kinds: ['bud'] })),
  spirit('standing_guard', 'Standing Guard', cost(1, 'stone'), 1, 3, {
    abilities: [
      { kind: 'spur', cost: cost(0), target: { side: 'friendly', kinds: ['spirit'] }, effects: [{ kind: 'buff', power: 0, toughness: 2, to: 'target', duration: 'turn' }] },
    ],
  }),
  spirit('pinger', 'Pinger', cost(2, 'ember'), 1, 2, {
    abilities: [{ kind: 'spur', cost: cost(1, 'ember'), target: { side: 'enemy', kinds: ['spirit'] }, effects: [{ kind: 'damage', amount: 1, to: 'target' }] }],
  }),
  spirit('life_sage', 'Life Sage', cost(1, 'shade'), 1, 2, {
    abilities: [{ kind: 'spur', cost: cost(0), life: 2, effects: [{ kind: 'draw', amount: 1 }] }],
  }),
  spirit('swift_spurrer', 'Swift Spurrer', cost(1, 'ember'), 1, 1, {
    keywords: ['swift'],
    abilities: [{ kind: 'spur', cost: cost(0), effects: [{ kind: 'buff', power: 1, toughness: 0, to: 'self', duration: 'turn' }] }],
  }),
  talisman('clock_charm', 'Clock Charm', cost(1), {
    abilities: [{ kind: 'spur', cost: cost(3), effects: [{ kind: 'draw', amount: 1 }, { kind: 'loseLife', amount: 1 }] }],
  }),
];

const relic = (id: string, effects: RelicEffect[]): RelicDef => ({ id, name: id, glyph: '◆', text: id, effects, rarity: 'common' });

export const RELICS: RelicDef[] = [
  relic('life3', [{ kind: 'startingLife', amount: 3 }]),
  relic('open1', [{ kind: 'openingHand', amount: 1 }]),
  relic('extra_shrine', [{ kind: 'startingShrine' }]),
  relic('ember_anthem', [{ kind: 'elementAnthem', element: 'ember', power: 1, toughness: 0 }]),
  relic('all_anthem', [{ kind: 'elementAnthem', power: 0, toughness: 1 }]),
  relic('dawn_heal', [{ kind: 'dawnHeal', amount: 1 }]),
  relic('first_buff', [{ kind: 'firstSpiritBuff', power: 1, toughness: 1 }]),
  relic('dmg_bonus', [{ kind: 'effectDamageBonus', amount: 1 }]),
  relic('sprout_start', [{ kind: 'startToken', token: 'sprout', count: 2 }]),
  relic('enemy_minus3', [{ kind: 'opponentStartDamage', amount: 3 }]),
  relic('extra_draw2', [{ kind: 'extraDraw', every: 2 }]),
];

export const TEST_DB: GameDb = {
  cards: Object.fromEntries(CARDS.map((c) => [c.id, c])),
  relics: Object.fromEntries(RELICS.map((r) => [r.id, r])),
  opponents: {},
};

export function useTestDb(): void {
  setGameDb(TEST_DB);
}

// ---------------------------------------------------------------------------
// State builder
// ---------------------------------------------------------------------------

export type ShrineSpec = string | { defId: string; exhausted?: boolean };
export type TalismanSpec = ShrineSpec;
export type SpiritSpec = string | (Partial<SpiritInPlay> & { defId: string });

export interface SideSpec {
  life?: number;
  hand?: string[];
  deck?: string[];
  graveyard?: string[];
  shrines?: ShrineSpec[];
  spirits?: SpiritSpec[];
  talismans?: TalismanSpec[];
  pool?: Array<Element | 'any'>;
  extraTurns?: number;
  relics?: string[];
  shrinePlayedThisTurn?: boolean;
  turnsTaken?: number;
  hasCastSpirit?: boolean;
  wiltCount?: number;
}

export interface BuildSpec {
  phase?: Phase;
  active?: PlayerId;
  first?: PlayerId;
  turn?: number;
  seed?: number;
  player?: SideSpec;
  enemy?: SideSpec;
}

export function build(spec: BuildSpec = {}): DuelState {
  let next = 1;
  const uid = () => `c${next++}`;
  const side = (id: PlayerId, s: SideSpec = {}): PlayerState => {
    const inst = (defId: string): CardInstance => ({ uid: uid(), defId, owner: id });
    return {
      id,
      life: s.life ?? 20,
      maxLife: s.life ?? 20,
      deck: (s.deck ?? []).map(inst),
      hand: (s.hand ?? []).map(inst),
      graveyard: (s.graveyard ?? []).map(inst),
      shrines: (s.shrines ?? []).map((x) => {
        const o = typeof x === 'string' ? { defId: x } : x;
        return { uid: uid(), defId: o.defId, owner: id, exhausted: o.exhausted ?? false };
      }),
      spirits: (s.spirits ?? []).map((x) => {
        const o = typeof x === 'string' ? { defId: x } : x;
        return {
          uid: uid(),
          owner: id,
          exhausted: false,
          arrivedThisTurn: false,
          damage: 0,
          venomed: false,
          permPower: 0,
          permToughness: 0,
          tempPower: 0,
          tempToughness: 0,
          permKeywords: [],
          tempKeywords: [],
          isToken: false,
          ...o,
        };
      }),
      talismans: (s.talismans ?? []).map((x) => {
        const o = typeof x === 'string' ? { defId: x } : x;
        return { uid: uid(), defId: o.defId, owner: id, exhausted: o.exhausted ?? false };
      }),
      pool: (s.pool ?? []).slice(),
      extraTurns: s.extraTurns ?? 0,
      shrinePlayedThisTurn: s.shrinePlayedThisTurn ?? false,
      wiltCount: s.wiltCount ?? 0,
      turnsTaken: s.turnsTaken ?? 1,
      relics: s.relics ?? [],
      hasCastSpirit: s.hasCastSpirit ?? false,
      mulligans: 0,
      freeMulligans: 1,
    };
  };
  const players = { player: side('player', spec.player), enemy: side('enemy', spec.enemy) };
  return {
    version: 2,
    players,
    turn: spec.turn ?? 3,
    active: spec.active ?? 'player',
    first: spec.first ?? 'player',
    phase: spec.phase ?? 'main1',
    combat: null,
    winner: null,
    rng: spec.seed ?? 12345,
    nextUid: next,
    events: [],
    log: [],
    bud: [],
    priority: null,
    passedBy: null,
    lastAdd: null,
    freshEnemyBud: false,
    lastUnfurled: null,
    choices: [],
    resume: null,
    turnTriggers: 0,
  };
}

/** uid of the n-th card with defId in a zone. */
export function uidIn(
  state: DuelState,
  p: PlayerId,
  zone: 'hand' | 'deck' | 'graveyard' | 'spirits' | 'shrines' | 'talismans',
  defId: string,
  n = 0,
): string {
  const list = (state.players[p][zone] as Array<{ uid: string; defId: string }>).filter((c) => c.defId === defId);
  const c = list[n];
  if (!c) throw new Error(`No ${defId} #${n} in ${p}.${zone}`);
  return c.uid;
}

/**
 * Cast the first `defId` card in the active player's hand. Any choice the cast opens
 * takes its assumed answer (`answerAll`), so no test stalls at a choice; nothing is passed.
 */
export function castCard(state: DuelState, defId: string, target?: TargetRef, opts?: ApplyOptions): DuelState {
  const p = state.active;
  const s = applyAction(state, { type: 'cast', player: p, uid: uidIn(state, p, 'hand', defId), ...(target ? { target } : {}) }, opts);
  return answerAll(s, opts);
}

// ---------------------------------------------------------------------------
// The Bud and choices (plan 2.2)
// ---------------------------------------------------------------------------

/** The def id a Bud item is about: the card cast, the Spur's card, or the ability's source card. */
export function itemDefId(item: BudItem): string {
  return item.source.kind === 'card' ? item.source.card.defId : item.source.defId;
}

/** The Bud's items, top first (the first one unfurls next). */
export function budOf(state: DuelState): BudItem[] {
  return state.bud.slice().reverse();
}

/** The ability items on the Bud, top first. */
export function abilitiesOf(state: DuelState): BudItem[] {
  return budOf(state).filter((b) => b.source.kind === 'trigger');
}

/**
 * The assumed answer to a choice (plan R-P10): the pre-filled order, the first legal
 * target, and for a Stake, pay iff its player can pay it. It is what an assumed player
 * and the quiet Glimpse take: the engine's own `assumedAnswer` (bud.ts).
 */
export function assumedAnswerOf(state: DuelState, choice: Choice): Action {
  return assumedAnswer(state, choice);
}

/** Answer the open (head) choice with `action`, or with its assumed answer. Throws if no choice is open. */
export function answer(state: DuelState, action?: Action, opts?: ApplyOptions): DuelState {
  const choice = state.choices[0];
  if (!choice) throw new Error('answer(): no choice is open');
  return applyAction(state, action ?? assumedAnswerOf(state, choice), opts);
}

/** Give every open choice its assumed answer, one after another, until none is open. */
export function answerAll(state: DuelState, opts?: ApplyOptions): DuelState {
  let s = state;
  for (let i = 0; s.choices.length > 0 && s.phase !== 'ended'; i++) {
    if (i >= MAX_AUTO_PASSES) throw new Error('answerAll(): choices never closed');
    s = answer(s, undefined, opts);
  }
  return s;
}

/**
 * Both players pass, and every choice takes its assumed answer, until nobody holds the
 * say and no choice is open: the Bud is empty, `resume` is null and any window has closed.
 */
export function passAll(state: DuelState, opts?: ApplyOptions): DuelState {
  let s = state;
  for (let i = 0; s.phase !== 'ended'; i++) {
    if (i >= MAX_AUTO_PASSES) throw new Error('passAll(): the Bud never settled');
    if (s.choices.length > 0) s = answer(s, undefined, opts);
    else if (s.priority !== null) s = applyAction(s, { type: 'pass', player: s.priority }, opts);
    else break;
  }
  return s;
}

/** Cast the first `defId` card in the active player's hand, then let everything unfurl (`passAll`). */
export function castAndUnfurl(state: DuelState, defId: string, target?: TargetRef, opts?: ApplyOptions): DuelState {
  return passAll(castCard(state, defId, target, opts), opts);
}

export const spiritRef = (uid: string): TargetRef => ({ kind: 'spirit', uid });
export const playerRef = (player: PlayerId): TargetRef => ({ kind: 'player', player });
