/**
 * AI-vs-AI duel runner (used by the AI tests and the balance simulation).
 * Not used by the game itself. Its timing log (`decisionMs`) is the only clock `src/ai/**`
 * reads (plan 8.3); no decision depends on it.
 */
import { applyAction, createDuel, getOpponentDef, TURN_CAP, validateAction, whoMustAct } from '../engine';
import type { Action, AiStyle, DuelState, PlayerId } from '../engine';
import { chooseAiActionTraced } from './index';
import { DuelMeter, type DuelMetrics } from './metrics';

/** How a duel that reached its end ended (both sims report it; plan 4.5). */
export type DuelEnding = 'life' | 'wilting' | 'turnCap';

/**
 * How an ended duel ended: the turn cap (R-T7: at turn 80 the enemy wins, so the loser
 * still has life), a wilt (the last action made the loser draw from an empty deck), or life.
 * `lastWilt`: the last action's events held a `wilt`.
 */
export function duelEnding(s: DuelState, lastWilt: boolean): DuelEnding {
  const loser: PlayerId = s.winner === 'player' ? 'enemy' : 'player';
  if (s.turn >= TURN_CAP && s.players[loser].life > 0) return 'turnCap';
  return lastWilt ? 'wilting' : 'life';
}

export interface SelfPlayOptions {
  seed: number;
  /** Opponent def id played by the 'player' seat. */
  playerOpponent: string;
  /** Opponent def id played by the 'enemy' seat. */
  enemyOpponent: string;
  first: PlayerId;
  /** Apply the opponents' relics (default true). */
  relics?: boolean;
  maxActions?: number;
  /** Optional deck lists overriding the opponents' decks (e.g. random decks of new content). */
  playerDeck?: string[];
  enemyDeck?: string[];
  /** Optional AI styles overriding the opponents' styles. */
  playerStyle?: AiStyle;
  enemyStyle?: AiStyle;
}

export interface SelfPlayResult {
  winner: PlayerId | null;
  turns: number;
  /** Every engine action either seat sent (plan 2.5): `pass` and choice answers included. */
  actions: number;
  /** How often each action type was sent (`pass`, `stake`, `spur`, `cast`, ...). */
  actionCounts: Record<string, number>;
  /** Decision times in ms, one per AI call. */
  decisionMs: number[];
  /** The rule that decided each call (the decision trace's row), parallel to decisionMs. */
  decisionRows: string[];
  /** The first illegal action produced, if any. */
  illegal: { action: Action; reason: string } | null;
  endedBy: 'life' | 'wilting' | 'turnCap' | 'actionCap' | 'illegal';
  /** Card def ids each side cast (spirits, rites & talismans; repeats kept). */
  casts: Record<PlayerId, string[]>;
  /** How often each event type happened (e.g. extraTurn, wheel, search, energyAdded, talismanArrived). */
  eventCounts: Record<string, number>;
  /** The 4.5 / round-2 counters (metrics.ts), the decision trace's sims and faults included. */
  metrics: DuelMetrics;
  final: DuelState;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function playDuel(opts: SelfPlayOptions): SelfPlayResult {
  const p = getOpponentDef(opts.playerOpponent);
  const e = getOpponentDef(opts.enemyOpponent);
  const useRelics = opts.relics ?? true;
  let s = createDuel({
    seed: opts.seed,
    playerDeck: opts.playerDeck ?? p.deck,
    enemyDeck: opts.enemyDeck ?? e.deck,
    playerLife: p.life,
    enemyLife: e.life,
    playerRelics: useRelics ? (p.relics ?? []) : [],
    enemyRelics: useRelics ? (e.relics ?? []) : [],
    first: opts.first,
    freeMulligans: 1,
  });
  const styles: Record<PlayerId, AiStyle> = { player: opts.playerStyle ?? p.aiStyle, enemy: opts.enemyStyle ?? e.aiStyle };
  const eventCounts: Record<string, number> = {};
  const actionCounts: Record<string, number> = {};
  const maxActions = opts.maxActions ?? 6000;
  const decisionMs: number[] = [];
  const decisionRows: string[] = [];
  let actions = 0;
  let illegal: SelfPlayResult['illegal'] = null;
  let endedBy: SelfPlayResult['endedBy'] = 'life';
  let lastWilt = false;
  const casts: Record<PlayerId, string[]> = { player: [], enemy: [] };
  const meter = new DuelMeter();
  // onSay only lets the meter see the says inside an action; it decides nothing (2.3).
  const applyOpts = { onSay: meter.onSay };
  while (s.phase !== 'ended') {
    if (actions >= maxActions) {
      endedBy = 'actionCap';
      break;
    }
    const who = whoMustAct(s)!;
    const t0 = now();
    const trace = chooseAiActionTraced(s, who, styles[who]);
    decisionMs.push(now() - t0);
    decisionRows.push(trace.row);
    const a = trace.action;
    const reason = validateAction(s, a);
    if (reason) {
      illegal = { action: a, reason };
      endedBy = 'illegal';
      break;
    }
    const before = s;
    s = applyAction(s, a, applyOpts);
    meter.record(before, who, a, s, trace);
    actions++;
    actionCounts[a.type] = (actionCounts[a.type] ?? 0) + 1;
    lastWilt = s.events.some((ev) => ev.type === 'wilt');
    for (const ev of s.events) {
      eventCounts[ev.type] = (eventCounts[ev.type] ?? 0) + 1;
      if (ev.type === 'cast') casts[ev.player].push(ev.defId);
    }
  }
  if (s.phase === 'ended') endedBy = duelEnding(s, lastWilt);
  return { winner: s.winner, turns: s.turn, actions, actionCounts, decisionMs, decisionRows, illegal, endedBy, casts, eventCounts, metrics: meter.m, final: s };
}
