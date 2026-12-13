import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, canAttack, canBlock, createDuel, getLegalActions, validateAction, whoMustAct } from './index';
import type { Action, DuelState, PlayerId } from './index';
import { Rng } from './rng';
import { CARDS, RELICS, useTestDb } from './testkit';

beforeAll(useTestDb);

const SHRINES = CARDS.filter((c) => c.type === 'shrine').map((c) => c.id);
const SPELLS = CARDS.filter((c) => c.type !== 'shrine' && !c.token).map((c) => c.id);
const RELIC_IDS = RELICS.map((r) => r.id);

function randomDeck(rng: Rng): string[] {
  const deck: string[] = [];
  const shrines = 10 + rng.int(8);
  for (let i = 0; i < shrines; i++) deck.push(rng.pick(SHRINES));
  const spells = 10 + rng.int(14);
  for (let i = 0; i < spells; i++) deck.push(rng.pick(SPELLS));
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
  return ps.deck.length + ps.hand.length + ps.graveyard.length + ps.shrines.length + ps.spirits.filter((x) => !x.isToken).length;
}

function checkInvariants(s: DuelState, expected: Record<PlayerId, number>): void {
  const uids: string[] = [];
  for (const p of ['player', 'enemy'] as const) {
    const ps = s.players[p];
    for (const z of [ps.deck, ps.hand, ps.graveyard, ps.shrines, ps.spirits]) for (const c of z) uids.push(c.uid);
    for (const z of [ps.deck, ps.hand, ps.graveyard, ps.shrines, ps.spirits]) for (const c of z) expect(c.owner).toBe(p);
    expect(cardCount(s, p)).toBe(expected[p]);
    expect(Number.isFinite(ps.life)).toBe(true);
    for (const x of ps.spirits) {
      expect(x.venomed).toBe(false);
      expect(x.damage).toBeGreaterThanOrEqual(0);
    }
  }
  expect(new Set(uids).size).toBe(uids.length);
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
        s = applyAction(s, a);
        checkInvariants(s, expected);
        if (++steps > 6000) throw new Error(`seed ${seed}: did not terminate`);
      }
      totalActions += steps;
      winners[s.winner!]++;
    }
    expect(winners.player + winners.enemy).toBe(200);
    expect(totalActions).toBeGreaterThan(200 * 20);
  }, 60_000);
});
