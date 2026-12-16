/**
 * Balance simulation: round-robin of every opponent deck against every other
 * (both seats, alternating who goes first), AI vs AI. Run with `npm run sim`.
 * Env: SIM_REPS (duels per ordered pair, default 4), SIM_RELICS=0 to disable passives.
 */
import { describe, expect, it } from 'vitest';
import { initGameDb, OPPONENTS } from '../data';
import { getCardDef } from '../engine';
import type { OpponentTier, PlayerId } from '../engine';
import { metricsLines, rowTimeLines, turnSpread, turnSpreadLine, type DuelMetrics } from './metrics';
import { playDuel } from './selfplay';

const REPS = Math.max(1, Number(process.env.SIM_REPS ?? 4));
const RELICS = process.env.SIM_RELICS !== '0';

interface OppStats {
  games: number;
  wins: number;
  turns: number;
}

const pct = (n: number, d: number): string => (d === 0 ? '  -  ' : `${((100 * n) / d).toFixed(1).padStart(5)}%`);

describe('balance simulation', () => {
  it(`round-robin, ${REPS} duels per ordered pair`, () => {
    initGameDb();
    const opps = OPPONENTS;
    const stats = new Map<string, OppStats>(opps.map((o) => [o.id, { games: 0, wins: 0, turns: 0 }]));
    const vs = new Map<string, { w: number; g: number }>();
    const tierVs = new Map<string, { w: number; g: number }>();
    const castLog: Array<{ deck: string; cards: Set<string>; won: boolean }> = [];
    const endings: Record<string, number> = {};
    const styleStats = new Map<string, { w: number; g: number }>([
      ['aggro', { w: 0, g: 0 }],
      ['midrange', { w: 0, g: 0 }],
      ['control', { w: 0, g: 0 }],
    ]);
    let duels = 0;
    let turns = 0;
    let firstWins = 0;
    let playerSeatWins = 0;
    let decisions = 0;
    let decisionTotal = 0;
    let decisionMax = 0;
    const allTimes: number[] = [];
    const allRows: string[] = [];
    let maxActions = 0;
    // Actions per duel (plan 2.5): every engine action either seat sends, `pass` and choice answers included.
    const actionsPerDuel: number[] = [];
    const actionTypes: Record<string, number> = {};
    const bud: Record<string, number> = {};
    let capped = 0;
    // Turns of every scored duel, for the spread (P6b review).
    const turnList: number[] = [];
    // The 4.5 / round-2 counters of every scored duel (metrics.ts).
    const metrics: DuelMetrics[] = [];
    const t0 = performance.now();

    for (const a of opps) {
      for (const b of opps) {
        if (a.id === b.id) continue;
        for (let r = 0; r < REPS; r++) {
          const first: PlayerId = r % 2 === 0 ? 'player' : 'enemy';
          const seed = (hash(a.id) * 31 + hash(b.id) * 17 + r * 1009) >>> 0;
          const res = playDuel({ seed, playerOpponent: a.id, enemyOpponent: b.id, first, relics: RELICS });
          if (res.illegal) throw new Error(`${a.id} vs ${b.id} seed ${seed}: illegal ${JSON.stringify(res.illegal)}`);
          duels++;
          maxActions = Math.max(maxActions, res.actions);
          actionsPerDuel.push(res.actions);
          for (const [k, v] of Object.entries(res.actionCounts)) actionTypes[k] = (actionTypes[k] ?? 0) + v;
          for (const k of ['windowOpened', 'nipped', 'staked', 'stakeDeclined', 'dropped', 'offered', 'triggerFaded']) bud[k] = (bud[k] ?? 0) + (res.eventCounts[k] ?? 0);
          endings[res.endedBy] = (endings[res.endedBy] ?? 0) + 1;
          // A capped duel has no winner: it is reported on its own and not scored (plan 4.5).
          if (res.endedBy === 'actionCap') {
            capped++;
            continue;
          }
          turns += res.turns;
          turnList.push(res.turns);
          metrics.push(res.metrics);
          allRows.push(...res.decisionRows);
          for (const t of res.decisionMs) {
            decisions++;
            decisionTotal += t;
            if (t > decisionMax) decisionMax = t;
            allTimes.push(t);
          }
          const winnerId = res.winner === 'player' ? a.id : res.winner === 'enemy' ? b.id : null;
          if (res.winner === first) firstWins++;
          if (res.winner === 'player') playerSeatWins++;
          for (const [o, opp] of [
            [a, b],
            [b, a],
          ] as const) {
            const st = stats.get(o.id)!;
            st.games++;
            st.turns += res.turns;
            if (winnerId === o.id) st.wins++;
            const k = `${o.id}|${opp.id}`;
            const v = vs.get(k) ?? { w: 0, g: 0 };
            v.g++;
            if (winnerId === o.id) v.w++;
            vs.set(k, v);
            const tk = `${o.tier}|${opp.tier}`;
            const tv = tierVs.get(tk) ?? { w: 0, g: 0 };
            tv.g++;
            if (winnerId === o.id) tv.w++;
            tierVs.set(tk, tv);
          }
          for (const side of ['player', 'enemy'] as const) {
            castLog.push({ deck: side === 'player' ? a.id : b.id, cards: new Set(res.casts[side]), won: res.winner === side });
            const st = styleStats.get(side === 'player' ? a.aiStyle : b.aiStyle)!;
            st.g++;
            if (res.winner === side) st.w++;
          }
        }
      }
    }
    const elapsed = performance.now() - t0;
    const rowLines = rowTimeLines(allRows, allTimes);
    allTimes.sort((x, y) => x - y);
    const median = allTimes[Math.floor(allTimes.length / 2)] ?? 0;
    const p99 = allTimes[Math.floor(allTimes.length * 0.99)] ?? 0;

    const scored = duels - capped;
    actionsPerDuel.sort((x, y) => x - y);
    const avgActions = actionsPerDuel.reduce((x, y) => x + y, 0) / Math.max(1, duels);
    const per = (n: number | undefined) => ((n ?? 0) / Math.max(1, duels)).toFixed(2);
    const lines: string[] = [];
    lines.push('');
    lines.push(`=== Project Lotus balance sim: ${duels} duels (${REPS}/ordered pair, relics ${RELICS ? 'on' : 'off'}) in ${(elapsed / 1000).toFixed(1)} s ===`);
    lines.push(
      `avg turns ${(turns / Math.max(1, scored)).toFixed(1)} | first player wins ${pct(firstWins, scored)} | player-seat wins ${pct(playerSeatWins, scored)} | max actions/duel ${maxActions}`,
    );
    lines.push(
      `actions/duel (every action either seat sends): avg ${avgActions.toFixed(1)}, median ${actionsPerDuel[Math.floor(duels / 2)] ?? 0}, ` +
        `p95 ${actionsPerDuel[Math.floor(duels * 0.95)] ?? 0} | per duel: pass ${per(actionTypes.pass)}, choice answers ${per((actionTypes.stake ?? 0) + (actionTypes.orderTriggers ?? 0) + (actionTypes.aim ?? 0))}, ` +
        `casts ${per(actionTypes.cast)}, Spurs ${per(actionTypes.spur)}, windows ${per(bud.windowOpened)}, Nips ${per(bud.nipped)}, Stakes paid ${per(bud.staked)} / declined ${per(bud.stakeDeclined)}, drops ${per(bud.dropped)}`,
    );
    lines.push(`capped duels (action cap, not scored): ${capped} of ${duels} (${pct(capped, duels).trim()})`);
    lines.push(`abilities faded by the 200-per-turn valve (R-G12; must stay 0): ${bud.triggerFaded ?? 0}`);
    lines.push(
      `decisions ${decisions}: avg ${(decisionTotal / decisions).toFixed(2)} ms, median ${median.toFixed(2)} ms, p99 ${p99.toFixed(2)} ms, max ${decisionMax.toFixed(1)} ms`,
    );
    lines.push(...metricsLines(metrics, allTimes));
    lines.push(...rowLines);
    lines.push(`endings: ${Object.entries(endings).map(([k, v]) => `${k} ${v} (${pct(v, duels).trim()})`).join(', ')}`);
    lines.push(turnSpreadLine('turns per duel (scored duels)', turnSpread(turnList)));
    lines.push(`by AI style: ${[...styleStats.entries()].map(([k, v]) => `${k} ${pct(v.w, v.g).trim()}`).join(', ')}`);
    lines.push('');
    lines.push('opponent                tier    style     life  win%   avg turns');
    const sorted = opps.slice().sort((x, y) => {
      const sx = stats.get(x.id)!;
      const sy = stats.get(y.id)!;
      return sy.wins / sy.games - sx.wins / sx.games;
    });
    for (const o of sorted) {
      const st = stats.get(o.id)!;
      lines.push(
        `${o.id.padEnd(23)} ${o.tier.padEnd(7)} ${o.aiStyle.padEnd(9)} ${String(o.life).padStart(4)}  ${pct(st.wins, st.games)}  ${(st.turns / st.games).toFixed(1).padStart(5)}`,
      );
    }
    lines.push('');
    lines.push('tier vs tier (row win%):');
    const tiers: OpponentTier[] = ['normal', 'elite', 'boss'];
    lines.push(`          ${tiers.map((t) => t.padStart(8)).join('')}`);
    for (const t of tiers) {
      lines.push(`${t.padEnd(10)}${tiers.map((u) => { const v = tierVs.get(`${t}|${u}`); return (v ? pct(v.w, v.g) : '  -  ').padStart(8); }).join('')}`);
    }
    lines.push('');
    lines.push('most lopsided match-ups (win% for the first-named):');
    const pairs = [...vs.entries()]
      .filter(([k]) => { const [x, y] = k.split('|'); return x < y; })
      .map(([k, v]) => ({ k, r: v.w / v.g, g: v.g }))
      .sort((x, y) => Math.abs(y.r - 0.5) - Math.abs(x.r - 0.5))
      .slice(0, 8);
    for (const p of pairs) lines.push(`  ${p.k.replace('|', ' vs ').padEnd(46)} ${pct(Math.round(p.r * p.g), p.g)} (${p.g})`);
    lines.push('');
    // Card lift: win% in duels where the card was cast minus its deck's overall win%
    // (removes most of the deck-strength bias). Cast rate: share of its deck's duels in which it was cast.
    const deckWin = new Map(opps.map((o) => [o.id, stats.get(o.id)!.wins / stats.get(o.id)!.games]));
    const deckGames = new Map(opps.map((o) => [o.id, stats.get(o.id)!.games]));
    const inDecks = new Map<string, Set<string>>();
    for (const o of opps) for (const id of o.deck) if (getCardDef(id).type !== 'shrine') (inDecks.get(id) ?? inDecks.set(id, new Set()).get(id)!).add(o.id);
    const agg = new Map<string, { g: number; w: number; exp: number }>();
    for (const e of castLog) {
      for (const id of e.cards) {
        const x = agg.get(id) ?? { g: 0, w: 0, exp: 0 };
        x.g++;
        if (e.won) x.w++;
        x.exp += deckWin.get(e.deck)!;
        agg.set(id, x);
      }
    }
    const cards = [...agg.entries()]
      .filter(([, v]) => v.g >= 30)
      .map(([id, v]) => ({ id, lift: (v.w - v.exp) / v.g, r: v.w / v.g, g: v.g }))
      .sort((x, y) => y.lift - x.lift);
    const fmtLift = (x: number) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}`.padStart(6);
    lines.push('cards: lift = win% when cast minus the deck\'s overall win% (min 30 duels) - top 8 / bottom 8:');
    for (const c of cards.slice(0, 8)) lines.push(`  ${c.id.padEnd(26)} lift ${fmtLift(c.lift)}  win ${pct(c.r * c.g, c.g)} (${c.g})`);
    lines.push('  ...');
    for (const c of cards.slice(-8)) lines.push(`  ${c.id.padEnd(26)} lift ${fmtLift(c.lift)}  win ${pct(c.r * c.g, c.g)} (${c.g})`);
    const rare: string[] = [];
    for (const [id, decks] of inDecks) {
      let total = 0;
      for (const d of decks) total += deckGames.get(d)!;
      const cast = agg.get(id)?.g ?? 0;
      if (total > 0 && cast / total < 0.2) rare.push(`${id} ${pct(cast, total).trim()}`);
    }
    lines.push(`rarely cast (in < 20% of their decks' duels): ${rare.length ? rare.join(', ') : 'none'}`);
    process.stdout.write(lines.join('\n') + '\n');

    expect(duels).toBe(opps.length * (opps.length - 1) * REPS);
    expect(capped / duels).toBeLessThanOrEqual(0.01);
    // The turn cap (R-T7) is a forced ending too: held to the same bound (P6b review).
    expect((endings.turnCap ?? 0) / duels).toBeLessThanOrEqual(0.01);
    // From P3 on (plan 8.1): real cards never reach the valve.
    expect(bud.triggerFaded ?? 0).toBe(0);
    // Plan 2.5 / 8.3 (WP-07): self-play stays within 130 actions and 4 ms per decision, abilities
    // on the Bud; no AI decision ever fell back after an error or an illegal choice.
    expect(avgActions).toBeLessThanOrEqual(130);
    expect(decisionTotal / Math.max(1, decisions)).toBeLessThanOrEqual(4);
    expect(metrics.reduce((x, m) => x + m.faults, 0)).toBe(0);
  });
});

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
