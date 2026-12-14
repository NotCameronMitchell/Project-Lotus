import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  canAttack,
  canBlock,
  createDuel,
  getCardDef,
  getLegalActions,
  getSpiritView,
  opponentOf,
  validateAction,
  whoMustAct,
} from './index';
import type { Action, DuelState, Keyword, PlayerId } from './index';
import { Rng } from './rng';
import { CARDS, RELICS, TEST_DB, useTestDb } from './testkit';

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

function randomDeck(rng: Rng): string[] {
  const deck: string[] = [];
  const shrines = 10 + rng.int(8);
  for (let i = 0; i < shrines; i++) deck.push(rng.pick(SHRINES));
  const spells = 10 + rng.int(14);
  // Half the spells come from the v0.2 cards (talismans, new effects, keywords, triggers).
  for (let i = 0; i < spells; i++) deck.push(rng.pick(rng.next() < 0.5 ? NEW_CARDS : SPELLS));
  return deck;
}

function randomAction(s: DuelState, who: PlayerId, rng: Rng): Action {
  const acts = getLegalActions(s, who);
  if (acts.length === 0) throw new Error(`no legal actions for ${who} in ${s.phase}`);
  if (s.phase === 'declareAttackers') {
    const attackers = s.players[who].spirits.filter((x) => canAttack(s, x.uid) && rng.next() < 0.6).map((x) => x.uid);
    return { type: 'declareAttackers', player: who, attackers };
  }
  if (s.phase === 'declareBlockers') {
    const blocks: Record<string, string> = {};
    const used = new Set<string>();
    for (const b of s.players[who].spirits) {
      if (rng.next() < 0.4) continue;
      const options = s.combat!.attackers.filter((a) => !used.has(a) && canBlock(s, b.uid, a));
      if (options.length === 0) continue;
      const a = rng.pick(options);
      blocks[b.uid] = a;
      used.add(a);
    }
    return { type: 'declareBlockers', player: who, blocks };
  }
  // Bias away from ending the turn immediately so games actually develop.
  const nonEnd = acts.filter((a) => a.type !== 'endTurn');
  if (nonEnd.length > 0 && rng.next() < 0.85) return rng.pick(nonEnd);
  return rng.pick(acts);
}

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
  expect(new Set(uids).size).toBe(uids.length);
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
  } else {
    expect(s.winner).toBeNull();
    expect(s.turn).toBeLessThanOrEqual(80);
    if (s.phase === 'declareAttackers' || s.phase === 'declareBlockers') expect(s.combat).not.toBeNull();
    else expect(s.combat).toBeNull();
  }
}

describe('random legal-action fuzz', () => {
  it('200 seeded games run to completion without errors', () => {
    let totalActions = 0;
    const seen = new Set<string>();
    const winners = { player: 0, enemy: 0 };
    for (let seed = 1; seed <= 200; seed++) {
      const rng = new Rng(seed * 7919);
      const relics = (n: number) => Array.from({ length: n }, () => rng.pick(RELIC_IDS));
      let s = createDuel({
        seed,
        playerDeck: randomDeck(rng),
        enemyDeck: randomDeck(rng),
        playerLife: 20,
        enemyLife: 15 + rng.int(15),
        playerRelics: relics(rng.int(3)),
        enemyRelics: relics(rng.int(2)),
        first: rng.next() < 0.5 ? 'player' : 'enemy',
        freeMulligans: rng.int(3),
      });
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
        s = applyAction(s, a);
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
        if ([...playerHits.values()].some((n) => n >= 2) && a.type.startsWith('declare')) seen.add('twinstrike');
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
    }
    expect(winners.player + winners.enemy).toBe(200);
    expect(totalActions).toBeGreaterThan(200 * 20);
    // The new mechanics actually happened.
    for (const t of ['talismanArrived', 'energyAdded', 'extraTurn', 'wheel', 'search', 'spiritFell', 'recall']) expect(seen.has(t), t).toBe(true);
    for (const t of ['(Perennial)', '(Nettle)', '(Riteflare)', 'is Everlasting', 'twinstrike']) expect(seen.has(t), t).toBe(true);
  }, 60_000);
});
