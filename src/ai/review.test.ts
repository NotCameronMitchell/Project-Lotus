/**
 * WP-14's answer tests (plan 8.3 WP-14, K1): bad AI answers found in the Drop 1 review, each
 * pinned on a real self-play state (src/ai/fixtures/wp14-states.json, dumped from the
 * round-robin at the P6b commit) or a small built board.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../data';
import { applyAction, canAttack, defaultRake, findSpirit, findTalisman, getCardDef, spurOptions, whoMustAct } from '../engine';
import type { Action, AiStyle, DuelState, PlayerId } from '../engine';
import { build, uidIn } from '../engine/testkit';
import { publicCombatTricks, thicketClash, unitOf } from './combat';
import { wiltClock, wiltDraws, wiltRace } from './eval';
import { chooseAiAction, chooseAiActionTraced } from './index';

beforeAll(initGameDb);

interface Fixture {
  seed: string;
  who: PlayerId;
  style: AiStyle;
  state: DuelState;
}
const FIXTURES: Record<string, Fixture> = JSON.parse(readFileSync(new URL('./fixtures/wp14-states.json', import.meta.url), 'utf8'));
const fixture = (name: string): Fixture => structuredClone(FIXTURES[name]);
const STYLES: AiStyle[] = ['aggro', 'midrange', 'control'];

/** The AI's own turn from a main-phase state: its actions until it ends the turn (the other seat passes). */
function ownTurn(state: DuelState, me: PlayerId, style: AiStyle): { log: string[]; mainSpurs: number; attackers: number } {
  let s = state;
  const log: string[] = [];
  let mainSpurs = 0;
  let attackers = 0;
  const other: PlayerId = me === 'enemy' ? 'player' : 'enemy';
  for (let i = 0; i < 40 && s.active === me && s.phase !== 'ended'; i++) {
    if (s.priority === other || s.choices[0]?.player === other) break;
    const a = chooseAiAction(s, me, style);
    let d = `${s.phase}:${a.type}`;
    if (a.type === 'spur') {
      const p = findSpirit(s, a.uid) ?? findTalisman(s, a.uid);
      if (p) d += `:${getCardDef(p.defId).name}`;
      if (s.phase === 'main1' || s.phase === 'main2') mainSpurs++;
    }
    if (a.type === 'declareAttackers') attackers += a.attackers.length;
    log.push(d);
    if (a.type === 'endTurn') break;
    s = applyAction(s, a, { assumePass: other });
  }
  return { log, mainSpurs, attackers };
}

describe('K1-01: no "this turn" Spur in a main phase without the attack it helps', () => {
  it.each(['ferrymanCrabs', 'cairnStandingOrder'])('%s: no main-phase Spur when the AI does not attack', (name) => {
    const f = fixture(name);
    const r = ownTurn(f.state, f.who, f.style);
    expect(r.attackers, r.log.join(' | ')).toBe(0);
    expect(r.mainSpurs, r.log.join(' | ')).toBe(0);
  });

  it('never uses a temporary pump in main 2', () => {
    const s = build({
      active: 'enemy',
      phase: 'main2',
      enemy: { spirits: ['shrinegate_golem', 'stonehide_buffalo'], shrines: ['shrine_stone', 'shrine_stone', 'shrine_stone'], deck: ['shrine_stone', 'shrine_stone'] },
      player: { spirits: ['kindle_newt'], deck: ['shrine_ember', 'shrine_ember'] },
    });
    for (const style of STYLES) expect(chooseAiAction(s, 'enemy', style).type, style).not.toBe('spur');
  });
});

describe("K1-02: attacks and blocks play around the other side's public Spurs", () => {
  /** The AI's Paid in Advance (3/3) and the human's Ashfoot Newt (2/2), with or without a ready Gourd Half-Full (+2/+2) and its energy. */
  const ambush = (gourd: boolean): DuelState =>
    build({
      active: 'enemy',
      phase: 'main1',
      turn: 8,
      enemy: { deck: Array(10).fill('kindle_newt'), shrines: ['shrine_shade', 'shrine_shade'], spirits: ['pactbound_shadow'] },
      player: { deck: Array(10).fill('kindle_newt'), shrines: ['shrine_bloom', 'shrine_bloom', 'shrine_bloom'], spirits: ['kindle_newt'], talismans: gourd ? ['bd_the_gourd_half_full'] : [] },
    });

  /** Attackers the AI declares from main 1 (the human seat passes everything). */
  function attackersFrom(s: DuelState, style: AiStyle): number {
    for (let i = 0; i < 20; i++) {
      if (s.priority === 'player' || s.choices[0]?.player === 'player') {
        s = applyAction(s, { type: 'pass', player: 'player' }, { assumePass: 'player' });
        continue;
      }
      const a = chooseAiAction(s, 'enemy', style);
      if (a.type === 'declareAttackers') return a.attackers.length;
      if (a.type === 'endTurn') return 0;
      s = applyAction(s, a, { assumePass: 'player' });
    }
    return 0;
  }

  it('sees the ready Gourd as a public trick', () => {
    expect(publicCombatTricks(ambush(true), 'player').map((t) => [t.dp, t.dt, t.helpful])).toEqual([[2, 2, true]]);
    expect(publicCombatTricks(ambush(false), 'player')).toEqual([]);
  });

  it.each(STYLES)('%s: attacks the 3/3 into the 2/2, but not when a ready Gourd and its energy back the 2/2', (style) => {
    expect(attackersFrom(ambush(false), style)).toBe(1);
    expect(attackersFrom(ambush(true), style)).toBe(0);
  });

  /**
   * After these blocks, the attacker tries each of its usable Spurs at Brink on each target:
   * whether any leaves a Thicket's attacker alive with two or more of its blockers lost.
   */
  function worstAfterSpur(s: DuelState, defender: PlayerId, blocks: Record<string, string>): { thicketLostToSpur: boolean } {
    const attacker: PlayerId = defender === 'player' ? 'enemy' : 'player';
    const byAttacker = new Map<string, string[]>();
    for (const [b, a] of Object.entries(blocks)) byAttacker.set(a, [...(byAttacker.get(a) ?? []), b]);
    const atBrink = applyAction(s, { type: 'declareBlockers', player: defender, blocks }, { assumePass: defender });
    let lost = false;
    for (const o of spurOptions(atBrink, attacker)) {
      for (const target of o.targets.length > 0 ? o.targets : [undefined]) {
        const spur: Action = { type: 'spur', player: attacker, uid: o.uid, index: o.index, target };
        let x: DuelState;
        try {
          x = applyAction(atBrink, spur, { assumePass: 'both' });
        } catch {
          continue;
        }
        for (const [a, team] of byAttacker) {
          if (team.length < 2) continue;
          const dead = team.filter((b) => !findSpirit(x, b)).length;
          if (findSpirit(x, a) && dead >= 2) lost = true;
        }
      }
    }
    return { thicketLostToSpur: lost };
  }

  it.each(['cairnGraniteThicket', 'ferrymanScarabThicket'])('%s: builds no Thicket that one visible Spur turns into a 2-for-0', (name) => {
    const f = fixture(name);
    const a = chooseAiAction(f.state, f.who, f.style);
    expect(a.type).toBe('declareBlockers');
    if (a.type !== 'declareBlockers') return;
    expect(worstAfterSpur(f.state, f.who, a.blocks).thicketLostToSpur, JSON.stringify(a.blocks)).toBe(false);
  });
});

describe('K1-03: the default Rake never wastes damage on an Everlasting blocker (R-K7, main-session ruling A)', () => {
  /**
   * The AI's Kilnborn Shaman (4/4) attacks; the human blocks with Paid in Advance (3/3, cost 2)
   * and Ashfoot Newt (2/2, cost 1), then Spurs The Gong That Holds at Brink: Paid in Advance
   * gains Everlasting this turn. The AI never sets a Rake, so the default Rake decides.
   */
  function gongThicket() {
    const deck = Array.from({ length: 10 }, () => 'kindle_newt');
    const s0 = build({
      active: 'enemy',
      phase: 'main1',
      turn: 8,
      enemy: { deck, life: 20, shrines: ['shrine_ember'], spirits: ['kilnborn_shaman'] },
      player: {
        deck,
        life: 20,
        shrines: Array.from({ length: 6 }, () => 'shrine_stone'),
        spirits: ['pactbound_shadow', 'kindle_newt'],
        // A second Gong keeps an option in the human's hand, so they hold a say at Brink once the first has unfurled.
        talismans: ['bd_the_gong_that_holds', 'bd_the_gong_that_holds'],
      },
    });
    const shaman = uidIn(s0, 'enemy', 'spirits', 'kilnborn_shaman');
    const shadow = uidIn(s0, 'player', 'spirits', 'pactbound_shadow');
    const newt = uidIn(s0, 'player', 'spirits', 'kindle_newt');
    const gong = uidIn(s0, 'player', 'talismans', 'bd_the_gong_that_holds');
    let x = applyAction(s0, { type: 'goToCombat', player: 'enemy' }, { assumePass: 'player' });
    x = applyAction(x, { type: 'declareAttackers', player: 'enemy', attackers: [shaman] }, { assumePass: 'player' });
    // The real flow for the enemy seat (no assumePass for it): it passes on its own at Brink.
    x = applyAction(x, { type: 'declareBlockers', player: 'player', blocks: { [shadow]: shaman, [newt]: shaman } });
    x = applyAction(x, { type: 'spur', player: 'player', uid: gong, index: 0, target: { kind: 'spirit', uid: shadow } });
    return { x, shaman, shadow, newt };
  }

  it('kills the Newt instead of putting all 4 damage on Paid in Advance', () => {
    let { x, shaman, shadow, newt } = gongThicket();
    const trail: string[] = [];
    for (let guard = 0; x.phase === 'brink' && x.priority === 'player' && guard < 6; guard++) {
      if (x.bud.length === 0) {
        trail.push(`default Rake ${JSON.stringify(defaultRake(x, shaman))}`);
        // Paid in Advance has Everlasting now: no damage goes on it while the Newt can take it.
        expect(defaultRake(x, shaman)).toEqual({ blockers: { [shadow]: 0, [newt]: 4 }, toPlayer: 0 });
        // The AI's combat model splits the same way.
        expect(thicketClash(unitOf(x, shaman), [unitOf(x, shadow), unitOf(x, newt)]).blockersDie).toEqual([false, true]);
      }
      x = applyAction(x, { type: 'pass', player: 'player' });
    }
    expect(trail.length, 'the Gong unfurled and the human held the say at Brink').toBeGreaterThan(0);
    expect(findSpirit(x, newt), trail.join('\n')).toBeUndefined();
    expect(findSpirit(x, shadow)).toBeDefined();
    expect(findSpirit(x, shadow)!.damage).toBe(0);
    expect(findSpirit(x, shaman)).toBeUndefined(); // 3 + 2 damage on a 4/4
  });
});

describe('K1-04: the wilt clock in board stalls', () => {
  it('counts the draws wilting needs to kill', () => {
    expect(wiltDraws(13, 2)).toBe(4); // 3 + 4 + 5 = 12 < 13 <= 18
    expect(wiltDraws(31, 0)).toBe(8); // 1 + ... + 7 = 28 < 31 <= 36
    expect(wiltDraws(1, 0)).toBe(1);
  });

  it('reads the race from both sides', () => {
    const f = fixture('cairnWiltRace');
    const s = f.state;
    expect(s.players.enemy.deck.length).toBe(0);
    expect(wiltClock(s.players.enemy)).toBeLessThan(wiltClock(s.players.player));
    expect(wiltRace(s, 'enemy')).toBe(-1);
    expect(wiltRace(s, 'player')).toBe(1);
    // No race while both decks hold cards.
    const full = build({ player: { deck: ['shrine_bloom'] }, enemy: { deck: ['shrine_bloom'] } });
    expect(wiltRace(full, 'player')).toBe(0);
  });

  it('attacks at once when holding loses the wilt race for certain (Brother Cairn, turn 67)', () => {
    const f = fixture('cairnWiltRace');
    const r = ownTurn(f.state, f.who, f.style);
    expect(r.attackers, r.log.join(' | ')).toBeGreaterThan(0);
  });

  it('plays the race out instead of stalling to wilting', () => {
    const f = fixture('cairnWiltRace');
    let s = f.state;
    const style: Record<PlayerId, AiStyle> = { player: 'midrange', enemy: f.style };
    let enemyAttacks = 0;
    for (let i = 0; i < 4000 && s.phase !== 'ended'; i++) {
      const who = whoMustAct(s)!;
      const a = chooseAiActionTraced(s, who, style[who]).action;
      if (a.type === 'declareAttackers' && who === 'enemy' && a.attackers.some((u) => canAttack(s, u))) enemyAttacks++;
      s = applyAction(s, a);
    }
    expect(s.phase).toBe('ended');
    expect(enemyAttacks).toBeGreaterThan(0);
    // Holding (the P6b line) lost to wilting at turn 75 with the enemy at -1.
    expect(s.winner === 'player' && s.players.enemy.life <= 0 && s.players.player.life > 20).toBe(false);
  });
});

it('the fixtures are the states named in the review', () => {
  expect(Object.keys(FIXTURES).sort()).toEqual(['cairnGraniteThicket', 'cairnStandingOrder', 'cairnWiltRace', 'ferrymanCrabs', 'ferrymanScarabThicket']);
});
