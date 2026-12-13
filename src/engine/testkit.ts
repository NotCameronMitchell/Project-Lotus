/**
 * Test-only fixtures for engine tests: a small self-contained GameDb and a
 * builder for hand-crafted duel states. Not imported by the engine itself.
 */
import { setGameDb } from './db';
import { applyAction } from './duel';
import type {
  Ability,
  CardDef,
  CardInstance,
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

const trig = (on: TriggerKind, effects: Effect[]): Ability => ({ kind: 'trigger', on, effects });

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
  // Tokens
  spirit('sprout', 'Sprout', cost(0), 1, 1, { elements: ['bloom'], token: true }),
  spirit('ember_mote', 'Ember Mote', cost(0), 1, 1, { elements: ['ember'], token: true }),

  // Rites
  rite('flare', 'Flare', cost(0, 'ember'), [{ kind: 'damage', amount: 3, to: 'target' }], { side: 'any', kinds: ['spirit', 'player'] }),
  rite('nip', 'Nip', cost(0, 'ember'), [{ kind: 'damage', amount: 2, to: 'target' }], { side: 'enemy', kinds: ['spirit'], maxPower: 2 }),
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
export type SpiritSpec = string | (Partial<SpiritInPlay> & { defId: string });

export interface SideSpec {
  life?: number;
  hand?: string[];
  deck?: string[];
  graveyard?: string[];
  shrines?: ShrineSpec[];
  spirits?: SpiritSpec[];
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
    version: 1,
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
  };
}

/** uid of the n-th card with defId in a zone. */
export function uidIn(
  state: DuelState,
  p: PlayerId,
  zone: 'hand' | 'deck' | 'graveyard' | 'spirits' | 'shrines',
  defId: string,
  n = 0,
): string {
  const list = (state.players[p][zone] as Array<{ uid: string; defId: string }>).filter((c) => c.defId === defId);
  const c = list[n];
  if (!c) throw new Error(`No ${defId} #${n} in ${p}.${zone}`);
  return c.uid;
}

/** Cast the first `defId` card in the active player's hand. */
export function castCard(state: DuelState, defId: string, target?: TargetRef): DuelState {
  const p = state.active;
  return applyAction(state, { type: 'cast', player: p, uid: uidIn(state, p, 'hand', defId), ...(target ? { target } : {}) });
}

export const spiritRef = (uid: string): TargetRef => ({ kind: 'spirit', uid });
export const playerRef = (player: PlayerId): TargetRef => ({ kind: 'player', player });
