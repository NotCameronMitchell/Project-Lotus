/**
 * Random legal-action fuzz. Every action the engine lists is legal and returns; the
 * invariants hold after each one; and (WP-03) the Bud, windows, Spurs, Nips and Stake
 * answers keep the engine pure, deterministic and replayable, with the auto-pass guard
 * (R-C3) never reached. The perf bench of plan 2.5 is reported here too.
 */
import { performance } from 'node:perf_hooks';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  canAttack,
  canBlock,
  createDuel,
  getCardDef,
  getLegalActions,
  getSpiritView,
  hasOptions,
  isWindsown,
  MAX_AUTO_PASSES,
  MAX_BUD,
  opponentOf,
  validateAction,
  whoMustAct,
  WINDOW_PHASES,
} from './index';
import type { Action, ApplyOptions, DuelConfig, DuelState, Keyword, Phase, PlayerId, StopPolicy } from './index';
import { Rng } from './rng';
import { build, CARDS, RELICS, TEST_DB, useTestDb } from './testkit';

beforeAll(useTestDb);

const SHRINES = CARDS.filter((c) => c.type === 'shrine').map((c) => c.id);
const SPELLS = CARDS.filter((c) => c.type !== 'shrine' && !c.token).map((c) => c.id);
const NEW_KEYWORDS: Keyword[] = ['quickstrike', 'ward', 'twinstrike', 'everlasting', 'phantom', 'dread', 'thorns', 'kindle', 'perennial'];
const NEW_CARDS = CARDS.filter(
  (c) =>
    c.type === 'talisman' ||
    (c.effects ?? []).some(
      (e) =>
        ['addEnergy', 'extraTurn', 'wheel', 'sacrifice', 'search'].includes(e.kind) ||
        (e.kind === 'grantKeyword' && NEW_KEYWORDS.includes(e.keyword)) ||
        (e.kind === 'summon' && (TEST_DB.cards[e.token].keywords ?? []).length > 0),
    ) ||
    (c.keywords ?? []).some((k) => NEW_KEYWORDS.includes(k)) ||
    (c.abilities ?? []).some((a) => a.kind === 'trigger' && ['riteCast', 'allyArrive', 'allyFall'].includes(a.on)),
).filter((c) => !c.token).map((c) => c.id);
const RELIC_IDS = RELICS.map((r) => r.id);
/** WP-03 cards: Windsown rites and spirits, Nips (one with a Stake) and Spurs. */
const BUD_CARDS = CARDS.filter(
  (c) => !c.token && (isWindsown(c) || (c.effects ?? []).some((e) => e.kind === 'nip') || (c.abilities ?? []).some((a) => a.kind === 'spur')),
).map((c) => c.id);
const COMBAT_PHASES: readonly Phase[] = ['rustle', 'declareAttackers', 'declareBlockers', 'brink'];
const WINDOWS: readonly Phase[] = WINDOW_PHASES;

function randomDeck(rng: Rng): string[] {
  const deck: string[] = [];
  const shrines = 10 + rng.int(8);
  for (let i = 0; i < shrines; i++) deck.push(rng.pick(SHRINES));
  const spells = 10 + rng.int(14);
  // Half the spells come from the v0.2 cards (talismans, new effects, keywords, triggers).
  for (let i = 0; i < spells; i++) deck.push(rng.pick(rng.next() < 0.5 ? NEW_CARDS : SPELLS));
  return deck;
}

function randomDeckWith(rng: Rng, pool: readonly string[], share: number): string[] {
  const deck: string[] = [];
  const shrines = 12 + rng.int(6);
  for (let i = 0; i < shrines; i++) deck.push(rng.pick(SHRINES));
  const spells = 12 + rng.int(10);
  for (let i = 0; i < spells; i++) deck.push(rng.pick(rng.next() < share ? pool : SPELLS));
  return deck;
}

const PLAYS = new Set<Action['type']>(['cast', 'spur', 'playShrine']);

/**
 * A random legal action for `who`: always one getLegalActions lists, except that the
 * declarations get a random payload. Choice answers (Stake pay or decline, order, aim)
 * are picked at random too.
 */
function randomAction(s: DuelState, who: PlayerId, rng: Rng): Action {
  const acts = getLegalActions(s, who);
  if (acts.length === 0) throw new Error(`no legal actions for ${who} in ${s.phase}`);
  let a: Action;
  const plays = acts.filter((x) => PLAYS.has(x.type));
  if (s.choices.length > 0) a = rng.pick(acts);
  else if (plays.length > 0 && rng.next() < 0.55) a = rng.pick(plays);
  else {
    const rest = acts.filter((x) => !PLAYS.has(x.type));
    // Bias away from ending the turn immediately so games actually develop.
    const nonEnd = rest.filter((x) => x.type !== 'endTurn');
    a = nonEnd.length > 0 && rng.next() < 0.85 ? rng.pick(nonEnd) : rng.pick(rest.length > 0 ? rest : acts);
  }
  if (a.type === 'declareAttackers') {
    const attackers = s.players[who].spirits.filter((x) => canAttack(s, x.uid) && rng.next() < 0.6).map((x) => x.uid);
    return { type: 'declareAttackers', player: who, attackers };
  }
  if (a.type === 'declareBlockers') {
    const blocks: Record<string, string> = {};
    const used = new Set<string>();
    for (const b of s.players[who].spirits) {
      if (rng.next() < 0.4) continue;
      const options = s.combat!.attackers.filter((x) => !used.has(x) && canBlock(s, b.uid, x));
      if (options.length === 0) continue;
      const x = rng.pick(options);
      blocks[b.uid] = x;
      used.add(x);
    }
    return { type: 'declareBlockers', player: who, blocks };
  }
  return a;
}

const STOPS: readonly StopPolicy[] = [
  { wake: 'light', slipIn: false, tillDawn: false },
  { wake: 'light', slipIn: true, tillDawn: false },
  { wake: 'light', slipIn: false, tillDawn: true },
  { wake: 'wide', slipIn: false, tillDawn: false },
];

/** Random apply options: none (both sides woken on options), the human's stops, or assumed passes (R-A5). */
function randomOpts(rng: Rng): ApplyOptions | undefined {
  const r = rng.next();
  if (r < 0.55) return undefined;
  if (r < 0.75) return { stops: rng.pick(STOPS) };
  if (r < 0.9) return { assumePass: 'enemy', stops: rng.pick(STOPS) };
  return { assumePass: rng.next() < 0.5 ? 'player' : 'both' };
}

function randomConfig(seed: number, rng: Rng, deck: (rng: Rng) => string[]): DuelConfig {
  const relics = (n: number) => Array.from({ length: n }, () => rng.pick(RELIC_IDS));
  return {
    seed,
    playerDeck: deck(rng),
    enemyDeck: deck(rng),
    playerLife: 20,
    enemyLife: 15 + rng.int(15),
    playerRelics: relics(rng.int(3)),
    enemyRelics: relics(rng.int(2)),
    first: rng.next() < 0.5 ? 'player' : 'enemy',
    freeMulligans: rng.int(3),
  };
}

/** Re-plays recorded actions from the config: the same final state, log and events. */
function replay(config: DuelConfig, steps: ReadonlyArray<readonly [Action, ApplyOptions | undefined]>): DuelState {
  let s = createDuel(config);
  for (const [a, o] of steps) s = applyAction(s, a, o);
  return s;
}

const passesIn = (s: DuelState) => s.events.reduce((n, e) => n + (e.type === 'passed' ? 1 : 0), 0);

function cardCount(s: DuelState, p: PlayerId): number {
  const ps = s.players[p];
  return (
    ps.deck.length +
    ps.hand.length +
    ps.graveyard.length +
    ps.shrines.length +
    ps.talismans.length +
    ps.spirits.filter((x) => !x.isToken).length +
    s.bud.filter((b) => b.source.kind === 'card' && b.source.card.owner === p).length
  );
}

function checkInvariants(s: DuelState, expected: Record<PlayerId, number>): void {
  const uids: string[] = [];
  for (const p of ['player', 'enemy'] as const) {
    const ps = s.players[p];
    const zones = [ps.deck, ps.hand, ps.graveyard, ps.shrines, ps.talismans, ps.spirits];
    for (const z of zones) for (const c of z) uids.push(c.uid);
    for (const z of zones) for (const c of z) expect(c.owner).toBe(p);
    for (const t of ps.talismans) expect(getCardDef(t.defId).type).toBe('talisman');
    for (const x of ps.spirits) expect(getCardDef(x.defId).type).toBe('spirit');
    expect(ps.extraTurns).toBeGreaterThanOrEqual(0);
    // Pools only exist during the turn they were made in: the defending player never has one
    // at the start of a turn, and nobody has one in the mulligan phase.
    if (s.phase === 'mulligan') expect(ps.pool).toEqual([]);
    // Budding cards vanish with the duel (R-B7).
    if (s.phase === 'ended') expect(cardCount(s, p)).toBeLessThanOrEqual(expected[p]);
    else expect(cardCount(s, p)).toBe(expected[p]);
    expect(Number.isFinite(ps.life)).toBe(true);
    for (const x of ps.spirits) {
      expect(x.venomed).toBe(false);
      expect(x.damage).toBeGreaterThanOrEqual(0);
      // State-based checks ran: nothing on the battlefield should have fallen.
      if (s.phase !== 'ended') {
        const v = getSpiritView(s, x.uid);
        expect(v.toughness, x.defId).toBeGreaterThan(0);
        if (v.damage >= v.toughness) expect(v.keywords, x.defId).toContain('everlasting');
      }
    }
  }
  for (const b of s.bud) if (b.source.kind === 'card') uids.push(b.source.card.uid);
  expect(new Set(uids).size).toBe(uids.length);
  // The Bud and the say (plan 1.3, 1.4, R-P9).
  expect(s.bud.filter((b) => b.source.kind !== 'trigger').length).toBeLessThanOrEqual(MAX_BUD);
  expect(new Set(s.bud.map((b) => b.id)).size).toBe(s.bud.length);
  if (s.choices.length === 0 && s.phase !== 'ended') {
    if (WINDOWS.includes(s.phase) || s.bud.length > 0) expect(s.priority).not.toBeNull();
    else expect(s.priority).toBeNull();
    if (s.passedBy !== null) expect(s.passedBy).toBe(opponentOf(s.priority!));
  }
  if (s.phase !== 'ended') expect(whoMustAct(s)).not.toBeNull();
  if (s.phase === 'declareBlockers') {
    // Phantom can't be blocked; Daunting only by spirits with at least its power.
    for (const a of s.combat!.attackers) {
      const av = getSpiritView(s, a);
      for (const b of s.players[opponentOf(s.active)].spirits) {
        if (!canBlock(s, b.uid, a)) continue;
        expect(av.keywords).not.toContain('phantom');
        if (av.keywords.includes('dread')) expect(getSpiritView(s, b.uid).power).toBeGreaterThanOrEqual(av.power);
      }
    }
  }
  if (s.phase === 'ended') {
    expect(s.winner).not.toBeNull();
    expect(whoMustAct(s)).toBeNull();
    // R-B7: the Bud, the say and choices are gone.
    expect([s.bud, s.choices, s.priority, s.passedBy, s.resume]).toEqual([[], [], null, null, null]);
  } else {
    expect(s.winner).toBeNull();
    expect(s.turn).toBeLessThanOrEqual(80);
    // Combat exists exactly from Rustle to Brink (R-T3).
    if (COMBAT_PHASES.includes(s.phase)) expect(s.combat).not.toBeNull();
    else expect(s.combat).toBeNull();
  }
}

describe('random legal-action fuzz', () => {
  it('200 seeded games run to completion without errors', () => {
    let totalActions = 0;
    const seen = new Set<string>();
    const winners = { player: 0, enemy: 0 };
    let maxPasses = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const rng = new Rng(seed * 7919);
      const config = randomConfig(seed, rng, randomDeck);
      let s = createDuel(config);
      const record: Array<[Action, ApplyOptions | undefined]> = [];
      const expected = { player: cardCount(s, 'player'), enemy: cardCount(s, 'enemy') };
      let steps = 0;
      while (s.phase !== 'ended') {
        const who = whoMustAct(s);
        expect(who).not.toBeNull();
        const a = randomAction(s, who!, rng);
        const reason = validateAction(s, a);
        if (reason) throw new Error(`seed ${seed}: generated illegal action ${JSON.stringify(a)}: ${reason}`);
        const prevTurn = s.turn;
        const prevLast = s.log[s.log.length - 1];
        const o = randomOpts(rng);
        record.push([a, o]);
        s = applyAction(s, a, o);
        maxPasses = Math.max(maxPasses, passesIn(s));
        checkInvariants(s, expected);
        for (const e of s.events) seen.add(e.type);
        // Keyword mechanics seen (from this action's log lines).
        for (const l of s.log.slice(s.log.lastIndexOf(prevLast) + 1)) {
          for (const tag of ['(Perennial)', '(Nettle)', '(Riteflare)', 'is Everlasting']) if (l.text.includes(tag)) seen.add(tag);
        }
        // Twofold: the same spirit hits the player twice in one combat.
        const playerHits = new Map<string, number>();
        for (const e of s.events) {
          if (e.type === 'damage' && e.target.kind === 'player' && e.source) playerHits.set(e.source, (playerHits.get(e.source) ?? 0) + 1);
        }
        if ([...playerHits.values()].some((n) => n >= 2) && (a.type.startsWith('declare') || a.type === 'pass')) seen.add('twinstrike');
        // A new turn starts with empty pools.
        if (s.turn !== prevTurn && s.phase !== 'ended') {
          const start = s.events.findIndex((e) => e.type === 'turnStart');
          if (start >= 0 && !s.events.slice(start).some((e) => e.type === 'energyAdded')) {
            expect(s.players.player.pool).toEqual([]);
            expect(s.players.enemy.pool).toEqual([]);
          }
        }
        if (++steps > 6000) throw new Error(`seed ${seed}: did not terminate`);
      }
      totalActions += steps;
      winners[s.winner!]++;
      // Replay (K5): the recorded actions rebuild the same duel, log and events included.
      expect(JSON.stringify(replay(config, record)), `seed ${seed} replay`).toBe(JSON.stringify(s));
    }
    expect(winners.player + winners.enemy).toBe(200);
    // The auto-pass guard (R-C3) is far away.
    expect(maxPasses).toBeLessThan(MAX_AUTO_PASSES);
    expect(totalActions).toBeGreaterThan(200 * 20);
    // The new mechanics actually happened.
    for (const t of ['talismanArrived', 'energyAdded', 'extraTurn', 'wheel', 'search', 'spiritFell', 'recall']) expect(seen.has(t), t).toBe(true);
    for (const t of ['(Perennial)', '(Nettle)', '(Riteflare)', 'is Everlasting', 'twinstrike']) expect(seen.has(t), t).toBe(true);
  }, 120_000);
});

describe('WP-03 fuzz: the Bud, windows, Spurs, Nips and Stake answers', () => {
  it('2,000+ random legal actions: purity, determinism, replay; the auto-pass guard is never hit', () => {
    const tally: Record<string, number> = {};
    const bump = (k: string, n = 1) => (tally[k] = (tally[k] ?? 0) + n);
    let total = 0;
    let maxPasses = 0;
    let games = 0;
    for (let seed = 1; games < 40 || total < 2000; seed++, games++) {
      const rng = new Rng(seed * 104729);
      const config = randomConfig(seed, rng, (r) => randomDeckWith(r, BUD_CARDS, 0.65));
      let s = createDuel(config);
      const record: Array<[Action, ApplyOptions | undefined]> = [];
      const expected = { player: cardCount(s, 'player'), enemy: cardCount(s, 'enemy') };
      while (s.phase !== 'ended') {
        const who = whoMustAct(s)!;
        const a = randomAction(s, who, rng);
        const reason = validateAction(s, a);
        if (reason) throw new Error(`seed ${seed}: generated illegal action ${JSON.stringify(a)}: ${reason}`);
        const o = randomOpts(rng);
        const phaseBefore = s.phase;
        const before = JSON.stringify(s);
        const next = applyAction(s, a, o);
        // Purity: the input is untouched (K5). Determinism: the same action on the same state gives the same state.
        expect(JSON.stringify(s), `seed ${seed} purity`).toBe(before);
        const again = JSON.stringify(applyAction(JSON.parse(before) as DuelState, a, o));
        expect(again, `seed ${seed} determinism`).toBe(JSON.stringify(next));
        record.push([a, o]);
        s = next;
        checkInvariants(s, expected);
        maxPasses = Math.max(maxPasses, passesIn(s));
        bump(`action:${a.type}`);
        if (a.type === 'cast' && WINDOWS.includes(phaseBefore)) bump('cast in a window');
        for (const e of s.events) {
          bump(`event:${e.type}`);
          if (e.type === 'windowOpened') bump(`window:${e.phase}`);
        }
        if (s.choices.length > 0) bump(`choice:${s.choices[0].kind}`);
        if (++total > 200_000) throw new Error('runaway fuzz');
      }
      expect(JSON.stringify(replay(config, record)), `seed ${seed} replay`).toBe(JSON.stringify(s));
    }
    console.log(
      `[fuzz] WP-03: ${total} actions over ${games} duels; most passes in one action ${maxPasses} (guard ${MAX_AUTO_PASSES}); ` +
        `stake answers ${tally['action:stake'] ?? 0}, spurs ${tally['action:spur'] ?? 0}, passes ${tally['action:pass'] ?? 0}, ` +
        `nips ${tally['event:nipped'] ?? 0}, stakes paid ${tally['event:staked'] ?? 0}, declined ${tally['event:stakeDeclined'] ?? 0}, ` +
        `drops ${tally['event:dropped'] ?? 0}, offerings ${tally['event:offered'] ?? 0}, windows ${['rustle', 'brink', 'dusk'].map((w) => `${w} ${tally[`window:${w}`] ?? 0}`).join(', ')}`,
    );
    expect(total).toBeGreaterThanOrEqual(2000);
    expect(maxPasses).toBeLessThan(MAX_AUTO_PASSES);
    for (const k of ['action:stake', 'action:spur', 'action:pass', 'event:nipped', 'event:staked', 'event:stakeDeclined', 'event:dropped', 'event:offered', 'cast in a window', 'window:rustle', 'window:brink', 'window:dusk']) {
      expect(tally[k] ?? 0, k).toBeGreaterThan(0);
    }
  }, 120_000);
});

describe('perf bench (plan 2.5; reported, not asserted in CI)', () => {
  const pct = (xs: number[], q: number) => {
    const sorted = xs.slice().sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  };

  it('applyAction and hasOptions with 7 spirits a side', () => {
    const SPIRITS = ['moss_bear', 'cinder_pup', 'standing_guard', 'pinger', 'war_drum', 'raid_fox', 'thorn_hedge'];
    const HAND = ['zap', 'pump', 'snip', 'heron', 'ambusher', 'flare', 'moss_bear', 'quick_study'];
    const DECK = Array.from({ length: 30 }, (_, i) => (i % 3 === 0 ? 'shrine_ember' : BUD_CARDS[i % BUD_CARDS.length]));
    const shrines = ['shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_stone', 'shrine_ember', 'shrine_tide', 'shrine_bloom'];
    const apply: number[] = [];
    const options: number[] = [];
    let worst = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rng = new Rng(seed * 31337);
      let s = build({
        seed,
        player: { spirits: SPIRITS, hand: HAND, deck: DECK, shrines },
        enemy: { spirits: SPIRITS, hand: HAND, deck: DECK, shrines },
      });
      for (let i = 0; i < 80 && s.phase !== 'ended'; i++) {
        const a = randomAction(s, whoMustAct(s)!, rng);
        const t0 = performance.now();
        const next = applyAction(s, a);
        const dt = performance.now() - t0;
        const t1 = performance.now();
        hasOptions(next, 'player');
        const dh = performance.now() - t1;
        if (seed > 3) {
          apply.push(dt);
          options.push(dh);
          worst = Math.max(worst, dt);
        }
        s = next;
      }
    }
    const p95 = pct(apply, 0.95);
    const h95 = pct(options, 0.95);
    console.log(
      `[bench] applyAction p95 ${p95.toFixed(3)} ms (budget 1), worst ${worst.toFixed(3)} ms (budget 10), ` +
        `hasOptions p95 ${h95.toFixed(4)} ms (budget 0.1), over ${apply.length} actions`,
    );
    expect(apply.length).toBeGreaterThan(1000);
  }, 120_000);
});
