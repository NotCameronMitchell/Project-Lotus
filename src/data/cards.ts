import type {
  Ability,
  CardDef,
  Cost,
  Duration,
  Effect,
  Element,
  Keyword,
  Rarity,
  Selector,
  TargetSpec,
  TriggerKind,
  UnlockId,
} from '../engine/types';

/*
 * All Project Lotus cards: basic & dual shrines, tokens, spirits and rites.
 *
 * Layout:
 *   - shrines (5 basic + 5 dual)
 *   - tokens (5)
 *   - per element: 12 base cards (no unlock) + 3 "<element>_seeds" cards
 *   - 5 two-element cards (one per allied pair, base set)
 *   - 5 elder spirits (unlock 'elder_spirits')
 *
 * Every behaviour is plain data (Effect / Ability from engine/types), so the
 * engine, the AI and the rules text (./text.ts) all read the same definition.
 */

// ---------------------------------------------------------------------------
// Small builders (keep the card list readable)
// ---------------------------------------------------------------------------

const BL: Element = 'bloom';
const TI: Element = 'tide';
const SH: Element = 'shade';
const EM: Element = 'ember';
const ST: Element = 'stone';

const cost = (generic: number, ...pips: Element[]): Cost => ({ generic, pips });
const free = (): Cost => ({ generic: 0, pips: [] });

/** Unique pip elements in order of first appearance. */
const pipElements = (c: Cost): Element[] => [...new Set(c.pips)];

const fx = {
  damage: (amount: number, to: Selector): Effect => ({ kind: 'damage', amount, to }),
  heal: (amount: number, to: Selector): Effect => ({ kind: 'heal', amount, to }),
  draw: (amount: number): Effect => ({ kind: 'draw', amount }),
  discard: (amount: number): Effect => ({ kind: 'discard', amount }),
  buff: (power: number, toughness: number, to: Selector, duration: Duration): Effect => ({
    kind: 'buff',
    power,
    toughness,
    to,
    duration,
  }),
  grant: (keyword: Keyword, to: Selector, duration: Duration): Effect => ({ kind: 'grantKeyword', keyword, to, duration }),
  destroy: (to: Selector): Effect => ({ kind: 'destroy', to }),
  bounce: (to: Selector): Effect => ({ kind: 'bounce', to }),
  exhaust: (to: Selector): Effect => ({ kind: 'exhaust', to }),
  summon: (tokenId: string, count: number): Effect => ({ kind: 'summon', token: tokenId, count }),
  drain: (amount: number): Effect => ({ kind: 'drain', amount }),
  loseLife: (amount: number): Effect => ({ kind: 'loseLife', amount }),
  ramp: (exhausted: boolean): Effect => ({ kind: 'rampShrine', exhausted }),
  recall: (): Effect => ({ kind: 'recall' }),
};

const on = (trigger: TriggerKind, ...effects: Effect[]): Ability => ({ kind: 'trigger', on: trigger, effects });
const anthem = (power: number, toughness: number, element?: Element): Ability =>
  element ? { kind: 'anthem', element, power, toughness } : { kind: 'anthem', power, toughness };

const tgt = {
  enemySpirit: (limits: Pick<TargetSpec, 'maxPower' | 'exhaustedOnly'> = {}): TargetSpec => ({
    side: 'enemy',
    kinds: ['spirit'],
    ...limits,
  }),
  friendlySpirit: (): TargetSpec => ({ side: 'friendly', kinds: ['spirit'] }),
  anySpirit: (): TargetSpec => ({ side: 'any', kinds: ['spirit'] }),
  /** Any spirit or player. */
  any: (): TargetSpec => ({ side: 'any', kinds: ['spirit', 'player'] }),
  /** An enemy spirit or the enemy player. */
  enemy: (): TargetSpec => ({ side: 'enemy', kinds: ['spirit', 'player'] }),
};

interface CommonSpec {
  id: string;
  name: string;
  cost: Cost;
  rarity: Rarity;
  glyph: string;
  flavor: string;
  unlock?: UnlockId;
}

interface SpiritSpec extends CommonSpec {
  power: number;
  toughness: number;
  keywords?: Keyword[];
  abilities?: Ability[];
  target?: TargetSpec;
}

interface RiteSpec extends CommonSpec {
  effects: Effect[];
  target?: TargetSpec;
}

function spirit(s: SpiritSpec): CardDef {
  const def: CardDef = {
    id: s.id,
    name: s.name,
    type: 'spirit',
    elements: pipElements(s.cost),
    cost: s.cost,
    rarity: s.rarity,
    power: s.power,
    toughness: s.toughness,
    glyph: s.glyph,
    flavor: s.flavor,
  };
  if (s.keywords?.length) def.keywords = s.keywords;
  if (s.abilities?.length) def.abilities = s.abilities;
  if (s.target) def.target = s.target;
  if (s.unlock) def.unlock = s.unlock;
  return def;
}

function rite(r: RiteSpec): CardDef {
  const def: CardDef = {
    id: r.id,
    name: r.name,
    type: 'rite',
    elements: pipElements(r.cost),
    cost: r.cost,
    rarity: r.rarity,
    effects: r.effects,
    glyph: r.glyph,
    flavor: r.flavor,
  };
  if (r.target) def.target = r.target;
  if (r.unlock) def.unlock = r.unlock;
  return def;
}

function basicShrine(element: Element, name: string, glyph: string, flavor: string): CardDef {
  return {
    id: `shrine_${element}`,
    name,
    type: 'shrine',
    elements: [element],
    cost: free(),
    rarity: 'common',
    glyph,
    flavor,
    basic: true,
  };
}

function dualShrine(a: Element, b: Element, name: string, glyph: string, flavor: string): CardDef {
  return {
    id: `shrine_${a}_${b}`,
    name,
    type: 'shrine',
    elements: [a, b],
    cost: free(),
    rarity: 'uncommon',
    glyph,
    flavor,
    entersExhausted: true,
  };
}

function token(
  id: string,
  name: string,
  element: Element,
  stats: [power: number, toughness: number],
  glyph: string,
  flavor: string,
  keywords?: Keyword[],
): CardDef {
  const def: CardDef = {
    id,
    name,
    type: 'spirit',
    elements: [element],
    cost: free(),
    rarity: 'common',
    power: stats[0],
    toughness: stats[1],
    glyph,
    flavor,
    token: true,
  };
  if (keywords?.length) def.keywords = keywords;
  return def;
}

// ---------------------------------------------------------------------------
// Shrines
// ---------------------------------------------------------------------------

/** Basic shrine card id for each element. */
export const BASIC_SHRINE_IDS: Record<Element, string> = {
  bloom: 'shrine_bloom',
  tide: 'shrine_tide',
  shade: 'shrine_shade',
  ember: 'shrine_ember',
  stone: 'shrine_stone',
};

const SHRINES: CardDef[] = [
  basicShrine(BL, 'Bloom Shrine', '🌸', 'Petals drift down on every breath of wind.'),
  basicShrine(TI, 'Tide Shrine', '🌊', 'Its basin fills and empties with the moon.'),
  basicShrine(SH, 'Shade Shrine', '🌑', 'A quiet altar where the lanterns never reach.'),
  basicShrine(EM, 'Ember Shrine', '🔥', 'The coals here have not gone cold in a thousand years.'),
  basicShrine(ST, 'Stone Shrine', '🪨', 'Moss, stone and patience, stacked one upon another.'),
  dualShrine(BL, TI, 'Lotus Spring', '⛲', 'Where the lilies drink, the water remembers them.'),
  dualShrine(TI, SH, 'Moonlit Grotto', '🌒', 'The tide goes out; the shadows stay behind.'),
  dualShrine(SH, EM, 'Ashen Crypt', '🕯️', 'A single candle burns for every name forgotten.'),
  dualShrine(EM, ST, 'Kiln Terrace', '🏯', 'Fired clay steps climb toward a red sky.'),
  dualShrine(ST, BL, 'Mossy Cairn', '⛩️', 'Each stone was placed by a pilgrim; each bloom grew on its own.'),
];

/** Dual shrine card ids (one per allied pair). */
export const DUAL_SHRINE_IDS: string[] = SHRINES.filter((s) => s.elements.length === 2).map((s) => s.id);

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

const TOKENS: CardDef[] = [
  token('token_sprout', 'Sprout', BL, [1, 1], '🌱', 'Small, green and absolutely certain of itself.'),
  token('token_wisp', 'Wisp', TI, [1, 1], '🎐', 'A ripple that forgot to stay in the water.', ['drift']),
  token('token_husk', 'Husk', SH, [1, 1], '🦴', 'What is left when a spirit has nothing more to give.'),
  token('token_cinder', 'Cinder', EM, [1, 1], '🎇', 'Born in a spark, gone in a breath.', ['swift']),
  token('token_pebble', 'Pebble', ST, [0, 2], '🥌', 'It does not move. It does not need to.', ['rooted']),
];

/** Ids of all token spirits. */
export const TOKEN_IDS: string[] = TOKENS.map((t) => t.id);

// ---------------------------------------------------------------------------
// Bloom 🌸 — big bodies, permanent growth, healing, shrine ramp, Canopy
// ---------------------------------------------------------------------------

const BLOOM: CardDef[] = [
  spirit({
    id: 'dewmoss_sprite',
    name: 'Dewmoss Sprite',
    cost: cost(0, BL),
    rarity: 'common',
    power: 1,
    toughness: 2,
    keywords: ['canopy'],
    glyph: '🍀',
    flavor: 'It drinks the dawn and grows a little braver.',
  }),
  spirit({
    id: 'shrine_gardener',
    name: 'Shrine Gardener',
    cost: cost(1, BL),
    rarity: 'common',
    power: 1,
    toughness: 2,
    abilities: [on('arrive', fx.ramp(true))],
    glyph: '🪴',
    flavor: 'Every shrine began as a seed someone remembered to water.',
  }),
  spirit({
    id: 'fernback_elk',
    name: 'Fernback Elk',
    cost: cost(2, BL),
    rarity: 'common',
    power: 3,
    toughness: 4,
    keywords: ['canopy'],
    glyph: '🦌',
    flavor: 'Its antlers unfurl a little wider every spring.',
  }),
  spirit({
    id: 'petalwing_moth',
    name: 'Petalwing Moth',
    cost: cost(2, BL),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    abilities: [on('arrive', fx.buff(1, 1, 'target', 'permanent'))],
    target: tgt.friendlySpirit(),
    glyph: '🦋',
    flavor: 'Where it lands, something grows stronger.',
  }),
  spirit({
    id: 'barkclad_ox',
    name: 'Bark-Clad Ox',
    cost: cost(3, BL),
    rarity: 'common',
    power: 4,
    toughness: 5,
    glyph: '🐂',
    flavor: 'Moss on its shoulders, a meadow in its wake.',
  }),
  spirit({
    id: 'blossom_matriarch',
    name: 'Blossom Matriarch',
    cost: cost(2, BL, BL),
    rarity: 'rare',
    power: 3,
    toughness: 3,
    abilities: [anthem(1, 1, BL)],
    glyph: '🌺',
    flavor: 'She hums, and the whole garden leans toward the sound.',
  }),
  spirit({
    id: 'ancient_lilyback',
    name: 'Ancient Lilyback',
    cost: cost(4, BL, BL),
    rarity: 'uncommon',
    power: 6,
    toughness: 6,
    keywords: ['canopy'],
    abilities: [on('arrive', fx.heal(3, 'you'))],
    glyph: '🐸',
    flavor: 'A pond of lilies rides upon its back, and it has never spilled a drop.',
  }),
  rite({
    id: 'sap_surge',
    name: 'Sap Surge',
    cost: cost(0, BL),
    rarity: 'common',
    effects: [fx.buff(2, 2, 'target', 'turn'), fx.heal(2, 'you')],
    target: tgt.friendlySpirit(),
    glyph: '🍃',
    flavor: 'Green fire runs up the stem all at once.',
  }),
  rite({
    id: 'taproot_call',
    name: 'Taproot Call',
    cost: cost(1, BL),
    rarity: 'common',
    effects: [fx.ramp(true), fx.heal(2, 'you')],
    glyph: '🌾',
    flavor: 'Deep below, the roots find another spring.',
  }),
  rite({
    id: 'old_grove_graft',
    name: 'Old Grove Graft',
    cost: cost(1, BL),
    rarity: 'uncommon',
    effects: [fx.buff(2, 2, 'target', 'permanent')],
    target: tgt.friendlySpirit(),
    glyph: '🌲',
    flavor: 'A cutting from the eldest tree takes root in a new heart.',
  }),
  rite({
    id: 'bramble_snare',
    name: 'Bramble Snare',
    cost: cost(1, BL),
    rarity: 'uncommon',
    effects: [fx.damage(4, 'target')],
    target: tgt.enemySpirit({ exhaustedOnly: true }),
    glyph: '🌵',
    flavor: 'The garden lets you in. Leaving is another matter.',
  }),
  rite({
    id: 'hundredfold_bloom',
    name: 'Hundredfold Bloom',
    cost: cost(3, BL, BL),
    rarity: 'rare',
    effects: [fx.summon('token_sprout', 2), fx.buff(1, 1, 'allFriendlySpirits', 'permanent')],
    glyph: '💐',
    flavor: 'One season of rain, a hundred seasons of flowers.',
  }),
  // --- Bloom seeds (unlock) ---
  spirit({
    id: 'sprout_herald',
    name: 'Sprout Herald',
    cost: cost(1, BL),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('arrive', fx.summon('token_sprout', 1))],
    glyph: '🐣',
    flavor: 'It never travels alone. Something always follows it out of the soil.',
    unlock: 'bloom_seeds',
  }),
  spirit({
    id: 'everbud_sapling',
    name: 'Everbud Sapling',
    cost: cost(2, BL),
    rarity: 'uncommon',
    power: 1,
    toughness: 2,
    abilities: [on('dawn', fx.buff(1, 1, 'self', 'permanent'))],
    glyph: '🎋',
    flavor: 'Patience is just growth you cannot see yet.',
    unlock: 'bloom_seeds',
  }),
  spirit({
    id: 'gardenheart_vessel',
    name: 'Gardenheart Vessel',
    cost: cost(3, BL, BL),
    rarity: 'rare',
    power: 4,
    toughness: 4,
    abilities: [on('arrive', fx.summon('token_sprout', 2))],
    glyph: '🏺',
    flavor: 'Tip it over and a garden spills out.',
    unlock: 'bloom_seeds',
  }),
];

// ---------------------------------------------------------------------------
// Tide 🌊 — card draw, bounce, exhausting, Drift
// ---------------------------------------------------------------------------

const TIDE: CardDef[] = [
  spirit({
    id: 'ripple_mote',
    name: 'Ripple Mote',
    cost: cost(0, TI),
    rarity: 'common',
    power: 1,
    toughness: 1,
    keywords: ['drift'],
    glyph: '💧',
    flavor: 'Catch it in your palm and it is already somewhere else.',
  }),
  spirit({
    id: 'mistveil_swan',
    name: 'Mistveil Swan',
    cost: cost(1, TI),
    rarity: 'common',
    power: 2,
    toughness: 1,
    keywords: ['drift'],
    glyph: '🦢',
    flavor: 'It glides above the fog as if the fog were a lake.',
  }),
  spirit({
    id: 'tidepool_oracle',
    name: 'Tidepool Oracle',
    cost: cost(2, TI),
    rarity: 'common',
    power: 1,
    toughness: 3,
    abilities: [on('arrive', fx.draw(1))],
    glyph: '🐚',
    flavor: 'Hold the shell to your ear. It knows what comes next.',
  }),
  spirit({
    id: 'undertow_eel',
    name: 'Undertow Eel',
    cost: cost(2, TI),
    rarity: 'common',
    power: 2,
    toughness: 3,
    abilities: [on('arrive', fx.exhaust('target'))],
    target: tgt.enemySpirit(),
    glyph: '🐟',
    flavor: 'One coil around the ankle, and the fight drains out of you.',
  }),
  spirit({
    id: 'skyfin_koi',
    name: 'Skyfin Koi',
    cost: cost(3, TI),
    rarity: 'uncommon',
    power: 3,
    toughness: 3,
    keywords: ['drift'],
    glyph: '🎏',
    flavor: 'It leapt the waterfall so many times it forgot how to come down.',
  }),
  spirit({
    id: 'riverborn_trickster',
    name: 'Riverborn Trickster',
    cost: cost(2, TI, TI),
    rarity: 'uncommon',
    power: 3,
    toughness: 2,
    abilities: [on('arrive', fx.bounce('target'))],
    target: tgt.enemySpirit(),
    glyph: '🦦',
    flavor: 'Whatever it borrows, the river eventually returns.',
  }),
  spirit({
    id: 'tidecrown_serpent',
    name: 'Tidecrown Serpent',
    cost: cost(4, TI, TI),
    rarity: 'rare',
    power: 5,
    toughness: 5,
    keywords: ['drift'],
    abilities: [on('arrive', fx.draw(1))],
    glyph: '🐉',
    flavor: 'It wears the high tide like a crown of glass.',
  }),
  rite({
    id: 'slack_tide',
    name: 'Slack Tide',
    cost: cost(0, TI),
    rarity: 'common',
    effects: [fx.exhaust('target'), fx.draw(1)],
    target: tgt.enemySpirit(),
    glyph: '🌀',
    flavor: 'Between the ebb and the flow, everything rests.',
  }),
  rite({
    id: 'receding_wave',
    name: 'Receding Wave',
    cost: cost(1, TI),
    rarity: 'common',
    effects: [fx.bounce('target')],
    target: tgt.anySpirit(),
    glyph: '💦',
    flavor: 'The water takes back what it brought.',
  }),
  rite({
    id: 'moonpool_reverie',
    name: 'Moonpool Reverie',
    cost: cost(2, TI),
    rarity: 'uncommon',
    effects: [fx.draw(2)],
    glyph: '🌙',
    flavor: 'Gaze long enough into still water and it gazes back with answers.',
  }),
  rite({
    id: 'veil_of_river_mist',
    name: 'Veil of River Mist',
    cost: cost(2, TI),
    rarity: 'uncommon',
    effects: [fx.grant('drift', 'allFriendlySpirits', 'turn'), fx.draw(1)],
    glyph: '🌁',
    flavor: 'By the time the mist lifts, they are already past the gate.',
  }),
  rite({
    id: 'moonpull_ebb',
    name: 'Moonpull Ebb',
    cost: cost(3, TI, TI),
    rarity: 'rare',
    effects: [fx.exhaust('allEnemySpirits'), fx.draw(2)],
    glyph: '🌕',
    flavor: 'When the full moon pulls, even the stubborn sway.',
  }),
  // --- Tide seeds (unlock) ---
  spirit({
    id: 'pondskater_scout',
    name: 'Pondskater Scout',
    cost: cost(1, TI),
    rarity: 'common',
    power: 1,
    toughness: 2,
    keywords: ['drift'],
    abilities: [on('strike', fx.draw(1))],
    glyph: '🦗',
    flavor: 'It skims the surface and brings back every rumor.',
    unlock: 'tide_seeds',
  }),
  spirit({
    id: 'whirlpool_adept',
    name: 'Whirlpool Adept',
    cost: cost(3, TI),
    rarity: 'uncommon',
    power: 2,
    toughness: 3,
    abilities: [on('arrive', fx.summon('token_wisp', 1))],
    glyph: '🧜',
    flavor: 'Each turn of her wrist spins a new current into being.',
    unlock: 'tide_seeds',
  }),
  spirit({
    id: 'mirrorlake_sovereign',
    name: 'Mirrorlake Sovereign',
    cost: cost(3, TI, TI),
    rarity: 'rare',
    power: 3,
    toughness: 4,
    keywords: ['drift'],
    abilities: [on('dawn', fx.draw(1))],
    glyph: '🪞',
    flavor: 'Every morning the lake shows her one more thing she did not know.',
    unlock: 'tide_seeds',
  }),
];

// ---------------------------------------------------------------------------
// Shade 🌑 — destruction, drain, Venom, fall triggers, paying life
// ---------------------------------------------------------------------------

const SHADE: CardDef[] = [
  spirit({
    id: 'gloomcap_mite',
    name: 'Gloomcap Mite',
    cost: cost(0, SH),
    rarity: 'common',
    power: 1,
    toughness: 1,
    keywords: ['venom'],
    glyph: '🍄',
    flavor: 'Small enough to step on. Please do not.',
  }),
  spirit({
    id: 'duskwing_bat',
    name: 'Duskwing Bat',
    cost: cost(1, SH),
    rarity: 'common',
    power: 2,
    toughness: 1,
    abilities: [on('fall', fx.drain(1))],
    glyph: '🦇',
    flavor: 'Even falling, it takes a little something with it.',
  }),
  spirit({
    id: 'pactbound_shadow',
    name: 'Pactbound Shadow',
    cost: cost(1, SH),
    rarity: 'common',
    power: 3,
    toughness: 3,
    abilities: [on('arrive', fx.loseLife(2))],
    glyph: '👤',
    flavor: 'It serves faithfully. The price was paid in advance.',
  }),
  spirit({
    id: 'nightshade_stalker',
    name: 'Nightshade Stalker',
    cost: cost(2, SH),
    rarity: 'common',
    power: 3,
    toughness: 2,
    keywords: ['venom'],
    glyph: '🐺',
    flavor: 'Its bite is a flower that blooms only once.',
  }),
  spirit({
    id: 'lanternbearer_ghost',
    name: 'Lanternbearer Ghost',
    cost: cost(2, SH),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    abilities: [on('arrive', fx.recall())],
    glyph: '👻',
    flavor: 'It walks the Fallen pile each night, calling old friends by name.',
  }),
  spirit({
    id: 'hollow_reaper',
    name: 'Hollow Reaper',
    cost: cost(2, SH, SH),
    rarity: 'uncommon',
    power: 3,
    toughness: 3,
    abilities: [on('arrive', fx.destroy('target'))],
    target: tgt.enemySpirit({ maxPower: 2 }),
    glyph: '💀',
    flavor: 'It harvests the weak first. It is in no hurry.',
  }),
  spirit({
    id: 'withering_matron',
    name: 'Withering Matron',
    cost: cost(4, SH, SH),
    rarity: 'rare',
    power: 5,
    toughness: 5,
    keywords: ['venom'],
    abilities: [on('dawn', fx.drain(1))],
    glyph: '🥀',
    flavor: 'Each morning another petal falls, and she grows fuller.',
  }),
  rite({
    id: 'sip_of_dusk',
    name: 'Sip of Dusk',
    cost: cost(0, SH),
    rarity: 'common',
    effects: [fx.drain(2)],
    glyph: '🍷',
    flavor: 'Just a taste of someone else’s evening.',
  }),
  rite({
    id: 'petal_rot',
    name: 'Petal Rot',
    cost: cost(1, SH),
    rarity: 'common',
    effects: [fx.destroy('target')],
    target: tgt.enemySpirit({ maxPower: 2 }),
    glyph: '🍂',
    flavor: 'It starts at the edges. It never stops at the edges.',
  }),
  rite({
    id: 'whispered_bargain',
    name: 'Whispered Bargain',
    cost: cost(1, SH),
    rarity: 'uncommon',
    effects: [fx.loseLife(2), fx.draw(2)],
    glyph: '📜',
    flavor: 'Read the terms by candlelight. Sign them in the dark.',
  }),
  rite({
    id: 'shroud_of_ending',
    name: 'Shroud of Ending',
    cost: cost(2, SH, SH),
    rarity: 'uncommon',
    effects: [fx.destroy('target')],
    target: tgt.enemySpirit(),
    glyph: '🖤',
    flavor: 'The cloth settles softly. Nothing beneath it stirs.',
  }),
  rite({
    id: 'night_of_fallen_petals',
    name: 'Night of Fallen Petals',
    cost: cost(3, SH, SH),
    rarity: 'rare',
    effects: [fx.buff(-2, -2, 'allSpirits', 'turn'), fx.drain(2)],
    glyph: '🌌',
    flavor: 'By morning the garden is quiet, and only the strong still stand.',
  }),
  // --- Shade seeds (unlock) ---
  spirit({
    id: 'husk_weaver',
    name: 'Husk Weaver',
    cost: cost(1, SH),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('fall', fx.summon('token_husk', 2))],
    glyph: '🐛',
    flavor: 'It spins its empty shells in advance, just in case.',
    unlock: 'shade_seeds',
  }),
  rite({
    id: 'midnight_tithe',
    name: 'Midnight Tithe',
    cost: cost(1, SH),
    rarity: 'uncommon',
    effects: [fx.destroy('target'), fx.loseLife(4)],
    target: tgt.enemySpirit(),
    glyph: '🕛',
    flavor: 'At the twelfth bell, every debt comes due.',
    unlock: 'shade_seeds',
  }),
  spirit({
    id: 'eclipse_wraith',
    name: 'Eclipse Wraith',
    cost: cost(2, SH, SH),
    rarity: 'rare',
    power: 3,
    toughness: 3,
    keywords: ['drift'],
    abilities: [on('strike', fx.discard(1))],
    glyph: '🌘',
    flavor: 'When it passes overhead, you forget what you were holding.',
    unlock: 'shade_seeds',
  }),
];

// ---------------------------------------------------------------------------
// Ember 🔥 — direct damage, Swift, cheap aggression, Overgrow
// ---------------------------------------------------------------------------

const EMBER: CardDef[] = [
  spirit({
    id: 'kindle_newt',
    name: 'Kindle Newt',
    cost: cost(0, EM),
    rarity: 'common',
    power: 2,
    toughness: 1,
    glyph: '🦎',
    flavor: 'It lives in the coals and bites anything colder than itself.',
  }),
  spirit({
    id: 'ashtail_fox',
    name: 'Ashtail Fox',
    cost: cost(1, EM),
    rarity: 'common',
    power: 2,
    toughness: 2,
    keywords: ['swift'],
    glyph: '🦊',
    flavor: 'You see the smoke of its tail long after it has passed.',
  }),
  spirit({
    id: 'sparkcaller_imp',
    name: 'Sparkcaller Imp',
    cost: cost(1, EM),
    rarity: 'common',
    power: 1,
    toughness: 1,
    abilities: [on('arrive', fx.damage(1, 'target'))],
    target: tgt.any(),
    glyph: '👺',
    flavor: 'It announces itself the only way it knows how.',
  }),
  spirit({
    id: 'emberhorn_ram',
    name: 'Emberhorn Ram',
    cost: cost(2, EM),
    rarity: 'common',
    power: 3,
    toughness: 2,
    keywords: ['overgrow'],
    abilities: [on('attack', fx.damage(1, 'randomEnemySpirit'))],
    glyph: '🐏',
    flavor: 'It does not stop at the gate. It does not stop at the wall.',
  }),
  spirit({
    id: 'cinderpelt_leopard',
    name: 'Cinderpelt Leopard',
    cost: cost(2, EM, EM),
    rarity: 'uncommon',
    power: 4,
    toughness: 3,
    keywords: ['swift'],
    glyph: '🐆',
    flavor: 'Its spots are embers, and they are always glowing.',
  }),
  spirit({
    id: 'kilnborn_shaman',
    name: 'Kilnborn Shaman',
    cost: cost(4, EM),
    rarity: 'uncommon',
    power: 4,
    toughness: 4,
    abilities: [on('arrive', fx.damage(2, 'target'))],
    target: tgt.any(),
    glyph: '🧙',
    flavor: 'Fired in the great kiln, she came out singing.',
  }),
  spirit({
    id: 'wildfire_wyrm',
    name: 'Wildfire Wyrm',
    cost: cost(4, EM, EM),
    rarity: 'rare',
    power: 6,
    toughness: 5,
    keywords: ['swift', 'overgrow'],
    glyph: '🐲',
    flavor: 'Wherever it lands, the season changes to summer.',
  }),
  rite({
    id: 'ember_flick',
    name: 'Ember Flick',
    cost: cost(0, EM),
    rarity: 'common',
    effects: [fx.damage(2, 'target')],
    target: tgt.anySpirit(),
    glyph: '✨',
    flavor: 'A flick of the wrist, a hiss of smoke.',
  }),
  rite({
    id: 'cinder_arrow',
    name: 'Cinder Arrow',
    cost: cost(1, EM),
    rarity: 'common',
    effects: [fx.damage(3, 'target')],
    target: tgt.any(),
    glyph: '🏹',
    flavor: 'Fletched with feathers of flame that no bird ever grew.',
  }),
  rite({
    id: 'drums_of_the_pyre',
    name: 'Drums of the Pyre',
    cost: cost(1, EM),
    rarity: 'uncommon',
    effects: [fx.buff(2, 0, 'allFriendlySpirits', 'turn')],
    glyph: '🥁',
    flavor: 'The rhythm gets into the blood, and the blood gets hot.',
  }),
  rite({
    id: 'molten_verdict',
    name: 'Molten Verdict',
    cost: cost(2, EM, EM),
    rarity: 'uncommon',
    effects: [fx.damage(4, 'target')],
    target: tgt.enemy(),
    glyph: '💥',
    flavor: 'The mountain has heard your case and found you flammable.',
  }),
  rite({
    id: 'scorchpetal_squall',
    name: 'Scorchpetal Squall',
    cost: cost(2, EM, EM),
    rarity: 'rare',
    effects: [fx.damage(2, 'allEnemySpirits')],
    glyph: '🎆',
    flavor: 'Burning petals on the wind, falling only on the unwelcome.',
  }),
  // --- Ember seeds (unlock) ---
  spirit({
    id: 'fuseling',
    name: 'Fuseling',
    cost: cost(0, EM),
    rarity: 'common',
    power: 1,
    toughness: 1,
    keywords: ['swift'],
    abilities: [on('fall', fx.damage(1, 'opponent'))],
    glyph: '🧨',
    flavor: 'Short fuse, short life, loud ending.',
    unlock: 'ember_seeds',
  }),
  spirit({
    id: 'hearthfire_keeper',
    name: 'Hearthfire Keeper',
    cost: cost(2, EM),
    rarity: 'uncommon',
    power: 2,
    toughness: 2,
    abilities: [on('arrive', fx.summon('token_cinder', 1))],
    glyph: '🪔',
    flavor: 'She keeps the flame alive, and the flame keeps her company.',
    unlock: 'ember_seeds',
  }),
  rite({
    id: 'skyfire_comet',
    name: 'Skyfire Comet',
    cost: cost(3, EM, EM),
    rarity: 'rare',
    effects: [fx.damage(5, 'target')],
    target: tgt.any(),
    glyph: '☄️',
    flavor: 'Make a wish. Make it quick.',
    unlock: 'ember_seeds',
  }),
];

// ---------------------------------------------------------------------------
// Stone 🪨 — high toughness, Rooted walls, Vigil, tokens, team buffs, Lifebond
// ---------------------------------------------------------------------------

const STONE: CardDef[] = [
  spirit({
    id: 'lantern_monk',
    name: 'Lantern Monk',
    cost: cost(0, ST),
    rarity: 'common',
    power: 1,
    toughness: 2,
    keywords: ['lifebond'],
    glyph: '🏮',
    flavor: 'Each blow it lands lights the path home a little brighter.',
  }),
  spirit({
    id: 'shrinegate_golem',
    name: 'Shrinegate Golem',
    cost: cost(1, ST),
    rarity: 'common',
    power: 1,
    toughness: 5,
    keywords: ['rooted'],
    glyph: '🗿',
    flavor: 'It was asked to guard the gate. Nobody ever told it to stop.',
  }),
  spirit({
    id: 'stonehide_buffalo',
    name: 'Stonehide Buffalo',
    cost: cost(2, ST),
    rarity: 'common',
    power: 2,
    toughness: 4,
    keywords: ['vigil'],
    glyph: '🐃',
    flavor: 'It charges, then turns around and stands guard, unbothered.',
  }),
  spirit({
    id: 'terrace_mason',
    name: 'Terrace Mason',
    cost: cost(2, ST),
    rarity: 'common',
    power: 1,
    toughness: 3,
    abilities: [on('arrive', fx.summon('token_pebble', 2))],
    glyph: '🔨',
    flavor: 'Two stones a day, every day, for three hundred years.',
  }),
  spirit({
    id: 'granite_tortoise',
    name: 'Granite Tortoise',
    cost: cost(3, ST),
    rarity: 'uncommon',
    power: 3,
    toughness: 5,
    keywords: ['lifebond'],
    glyph: '🐢',
    flavor: 'Slow to anger, slower to fall, and it mends while it waits.',
  }),
  spirit({
    id: 'shrine_bellkeeper',
    name: 'Shrine Bellkeeper',
    cost: cost(2, ST, ST),
    rarity: 'uncommon',
    power: 2,
    toughness: 4,
    abilities: [anthem(1, 1, ST)],
    glyph: '🔔',
    flavor: 'One deep toll, and every stone on the mountain stands straighter.',
  }),
  spirit({
    id: 'peakwarden_colossus',
    name: 'Peakwarden Colossus',
    cost: cost(4, ST, ST),
    rarity: 'rare',
    power: 5,
    toughness: 7,
    keywords: ['vigil', 'lifebond'],
    glyph: '🗻',
    flavor: 'Climbers mistake it for the summit, until the summit opens its eyes.',
  }),
  rite({
    id: 'bedrock_ward',
    name: 'Bedrock Ward',
    cost: cost(0, ST),
    rarity: 'common',
    effects: [fx.buff(1, 3, 'target', 'turn')],
    target: tgt.friendlySpirit(),
    glyph: '🧱',
    flavor: 'For one moment, it is as old as the mountain.',
  }),
  rite({
    id: 'scatter_the_cairns',
    name: 'Scatter the Cairns',
    cost: cost(1, ST),
    rarity: 'common',
    effects: [fx.summon('token_pebble', 2), fx.heal(2, 'you')],
    glyph: '🌄',
    flavor: 'Every pilgrim leaves a stone. Every stone keeps watch.',
  }),
  rite({
    id: 'seal_of_stillness',
    name: 'Seal of Stillness',
    cost: cost(2, ST),
    rarity: 'uncommon',
    effects: [fx.exhaust('target'), fx.grant('rooted', 'target', 'permanent')],
    target: tgt.enemySpirit(),
    glyph: '🔒',
    flavor: 'The seal is pressed, and the feet forget how to walk.',
  }),
  rite({
    id: 'oath_of_the_terraces',
    name: 'Oath of the Terraces',
    cost: cost(2, ST, ST),
    rarity: 'uncommon',
    effects: [fx.buff(1, 1, 'allFriendlySpirits', 'permanent')],
    glyph: '🎌',
    flavor: 'Spoken on the first step, kept on every step after.',
  }),
  rite({
    id: 'hundred_step_vow',
    name: 'Hundred-Step Vow',
    cost: cost(3, ST, ST),
    rarity: 'rare',
    effects: [fx.buff(2, 2, 'allFriendlySpirits', 'turn'), fx.grant('lifebond', 'allFriendlySpirits', 'turn')],
    glyph: '📿',
    flavor: 'Climb together, bleed together, mend together.',
  }),
  // --- Stone seeds (unlock) ---
  spirit({
    id: 'pillar_sage',
    name: 'Pillar Sage',
    cost: cost(1, ST),
    rarity: 'common',
    power: 1,
    toughness: 3,
    abilities: [on('dawn', fx.heal(1, 'you'))],
    glyph: '🧘',
    flavor: 'It has sat atop the pillar so long that the sunrise comes to it.',
    unlock: 'stone_seeds',
  }),
  spirit({
    id: 'watchtower_golem',
    name: 'Watchtower Golem',
    cost: cost(3, ST),
    rarity: 'uncommon',
    power: 1,
    toughness: 6,
    keywords: ['rooted'],
    abilities: [on('dawn', fx.summon('token_pebble', 1))],
    glyph: '🏰',
    flavor: 'Each dawn it sets one more stone upon the wall.',
    unlock: 'stone_seeds',
  }),
  spirit({
    id: 'templeback_elephant',
    name: 'Templeback Elephant',
    cost: cost(2, ST, ST),
    rarity: 'rare',
    power: 2,
    toughness: 4,
    keywords: ['vigil'],
    abilities: [anthem(1, 1)],
    glyph: '🐘',
    flavor: 'A whole shrine rides on its back, and the whole shrine prays for you.',
    unlock: 'stone_seeds',
  }),
];

// ---------------------------------------------------------------------------
// Two-element cards (one per allied pair, base set)
// ---------------------------------------------------------------------------

const DUO: CardDef[] = [
  spirit({
    id: 'lilypad_sage',
    name: 'Lilypad Sage',
    cost: cost(1, BL, TI),
    rarity: 'uncommon',
    power: 2,
    toughness: 3,
    keywords: ['canopy'],
    abilities: [on('arrive', fx.draw(1))],
    glyph: '🧚',
    flavor: 'She reads the ripples between the lily pads like lines in a book.',
  }),
  rite({
    id: 'mire_of_forgetting',
    name: 'Mire of Forgetting',
    cost: cost(1, TI, SH),
    rarity: 'uncommon',
    effects: [fx.bounce('target'), fx.discard(1)],
    target: tgt.enemySpirit(),
    glyph: '💭',
    flavor: 'Wade in, and you will not remember why you came.',
  }),
  spirit({
    id: 'pyre_wraith',
    name: 'Pyre Wraith',
    cost: cost(1, SH, EM),
    rarity: 'uncommon',
    power: 3,
    toughness: 2,
    keywords: ['swift'],
    abilities: [on('fall', fx.damage(2, 'opponent'))],
    glyph: '👹',
    flavor: 'Snuff it out, and the smoke still finds your throat.',
  }),
  spirit({
    id: 'kilnforged_sentinel',
    name: 'Kilnforged Sentinel',
    cost: cost(3, EM, ST),
    rarity: 'rare',
    power: 4,
    toughness: 5,
    keywords: ['vigil'],
    abilities: [on('attack', fx.buff(1, 0, 'otherFriendlySpirits', 'turn'))],
    glyph: '🌋',
    flavor: 'Its stone heart glows red, and its march sets every heart beside it ablaze.',
  }),
  spirit({
    id: 'orchard_warden',
    name: 'Orchard Warden',
    cost: cost(2, ST, BL),
    rarity: 'rare',
    power: 3,
    toughness: 4,
    abilities: [on('dawn', fx.summon('token_sprout', 1))],
    glyph: '🍐',
    flavor: 'Every morning she plants one seed between the stones.',
  }),
];

// ---------------------------------------------------------------------------
// Elder spirits (unlock 'elder_spirits')
// ---------------------------------------------------------------------------

const ELDERS: CardDef[] = [
  spirit({
    id: 'elder_lotusheart',
    name: 'Elder Lotusheart',
    cost: cost(4, BL, BL),
    rarity: 'rare',
    power: 6,
    toughness: 6,
    keywords: ['canopy'],
    abilities: [on('dawn', fx.buff(1, 1, 'otherFriendlySpirits', 'permanent'))],
    glyph: '🪷',
    flavor: 'The first flower of the garden. Every bloom since is its echo.',
    unlock: 'elder_spirits',
  }),
  spirit({
    id: 'elder_pearlmaw',
    name: 'Elder Pearlmaw',
    cost: cost(4, TI, TI),
    rarity: 'rare',
    power: 4,
    toughness: 5,
    keywords: ['drift'],
    abilities: [on('arrive', fx.bounce('target'), fx.draw(2))],
    target: tgt.enemySpirit(),
    glyph: '🐋',
    flavor: 'It swallowed the moon once, and gave it back as a pearl.',
    unlock: 'elder_spirits',
  }),
  spirit({
    id: 'elder_mourncrown',
    name: 'Elder Mourncrown',
    cost: cost(4, SH, SH),
    rarity: 'rare',
    power: 5,
    toughness: 5,
    keywords: ['venom'],
    abilities: [on('arrive', fx.destroy('target'), fx.loseLife(3))],
    target: tgt.enemySpirit(),
    glyph: '👑',
    flavor: 'Its crown is woven from every bargain ever broken.',
    unlock: 'elder_spirits',
  }),
  spirit({
    id: 'elder_solcinder',
    name: 'Elder Solcinder',
    cost: cost(4, EM, EM),
    rarity: 'rare',
    power: 5,
    toughness: 4,
    keywords: ['swift', 'overgrow'],
    abilities: [on('arrive', fx.damage(2, 'allEnemySpirits'))],
    glyph: '🌞',
    flavor: 'When it wakes, noon arrives early and stays late.',
    unlock: 'elder_spirits',
  }),
  spirit({
    id: 'elder_monolith',
    name: 'Elder Monolith',
    cost: cost(4, ST, ST),
    rarity: 'rare',
    power: 4,
    toughness: 8,
    keywords: ['vigil', 'lifebond'],
    abilities: [anthem(1, 1)],
    glyph: '⛰️',
    flavor: 'The mountain was here first. The garden grew in its shadow.',
    unlock: 'elder_spirits',
  }),
];

/** All cards: basic & dual shrines, tokens, spirits and rites. */
export const CARDS: CardDef[] = [
  ...SHRINES,
  ...TOKENS,
  ...BLOOM,
  ...TIDE,
  ...SHADE,
  ...EMBER,
  ...STONE,
  ...DUO,
  ...ELDERS,
];
