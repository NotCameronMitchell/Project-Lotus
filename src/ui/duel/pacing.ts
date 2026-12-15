/**
 * Enemy pacing (plan 5.3, FC-04, K4): the pure schedule rules the enemy driver
 * (hooks.ts) and the effect timeline (fx.ts) share.
 *
 * - **Decision points.** A moment where the enemy holds the say or must answer a choice,
 *   unless public facts prove the engine never stops for it there: the top item is an
 *   ability it always passes on (`aiPassesAtOnce`, R-A1), or it can't act (`!couldAct`,
 *   R-A2). Every decision point plays one fixed 300 ms decision beat, whether the engine
 *   passed for the enemy inside the human's action (the fx timeline plays the beat at the
 *   `passed` event) or stopped for the AI (the driver plays it, then applies the AI's
 *   answer). Beats are never shortened by Fast animations or fast-forward.
 * - **The considers beat** follows every human addition, even when the enemy can't act.
 * - **The block beat**: a fixed 450 ms after the human declares attackers, whether the
 *   enemy's block step happened or was skipped.
 * - **AI steps** (free-step actions) pause 450–700 ms by action weight, ×0.5 under Fast
 *   animations and ÷3 while fast-forward is held; steps that change nothing visible pause
 *   150 ms. An AI `pass` is not a step: its timing is the decision beat.
 * - **Compute inside the beat.** The AI's decision runs when the beat or pause starts and
 *   is applied when it ends, never earlier; a decision that overruns extends it (a perf
 *   bug that is logged and counted, never a pacing rule).
 *
 * - **The bud beat** (round 2): every ability item plays a fixed beat when it buds, for either
 *   side, whether or not the engine then stops for anyone. An enemy ability rises (250), holds
 *   (500, never shortened) and docks (250); your own docks in 250 with no hold. A batch docks
 *   one row per 150 ms, identical copies once as "×N" (`budBeatMs`).
 * - **The Stake beat** (round 2): 300 ms of "Old Ruo considers…" after the peel of a Stake Nip
 *   that unfurls against an enemy item, whether the AI pays, declines or can't pay.
 * - **Hosts.** When a decision point falls right at the end of a bud or Stake beat, that beat
 *   is held to at least 300 ms instead of adding a second one: `buildFx` extends it when the
 *   engine passed for the enemy inside the action, and the driver (given the batch's `host`)
 *   computes from the host's start and applies at the same moment when the engine stopped.
 */
import { aiPassesAtOnce, couldAct, getCardDef, planCostPayment, planSpurPayment, whoMustAct } from '../../engine';
import type { Action, BudItem, DuelState, GameEvent, PlayerId } from '../../engine';

/** The decision beat (5.3): never shortened. */
export const DECISION_BEAT_MS = 300;
/** The Stake beat (5.3, R-N3): "Old Ruo considers…" after a Stake Nip's peel; never shortened. */
export const STAKE_BEAT_MS = 300;
/** The bud beat of an enemy ability (5.3): rise, hold (never shortened), dock. */
export const BUD_RISE_MS = 250;
export const BUD_HOLD_MS = 500;
export const BUD_DOCK_MS = 250;
/** Each further row of a batch docks this much later (5.3); copies dock once as "×N". */
export const BUD_ROW_MS = 150;
/** Copies unfurl with one peel; their effects animate this far apart (5.4a)... */
export const COPY_STEP_MS = 120;
/** ...at most this long in all (halved with Fast animations). */
export const COPY_MAX_MS = 2000;
/** "Old Ruo considers blocks…" (5.3): never shortened. */
export const BLOCK_BEAT_MS = 450;
/** Queued banners ("Old Ruo slips in!", "Blown in!", "X drops"): one at a time. */
export const BANNER_MS = 900;
/** Hold-to-fast-forward speeds AI steps and effects up 3× (FC-04), never beats. */
export const FAST_FORWARD = 3;
/** Every primary relabel ignores taps for this long (5.2). */
export const RELABEL_DEBOUNCE_MS = 350;
/** End turn stays armed ("End turn?") this long (FC-09). */
export const END_TURN_ARM_MS = 2000;
/** The auto-end ring (FC-11). */
export const AUTO_END_MS = 1000;

/** What the enemy is expected to do now (null: not the enemy's move). */
export type EnemyMoment = 'say' | 'choice' | 'blocks' | 'step';

export function enemyMoment(s: DuelState): EnemyMoment | null {
  if (s.winner || s.phase === 'ended' || whoMustAct(s) !== 'enemy') return null;
  if (s.choices[0]?.player === 'enemy') return 'choice';
  if (s.priority === 'enemy') return 'say';
  if (s.phase === 'declareBlockers' && s.active === 'player') return 'blocks';
  return 'step';
}

/**
 * R-A1's "passes at once" (the engine's `aiPassesAtOnce`): `top` is an ability that the enemy
 * controls, or a human one that harms neither the enemy's spirits nor its life. The engine
 * never stops for the AI there, so no decision beat plays. Public facts only: `s` supplies the
 * board (the harm tests read the spirits on it), `top` the item.
 */
export function passesAtOnce(s: DuelState, top: BudItem | undefined): boolean {
  return !!top && aiPassesAtOnce({ ...s, bud: [top] });
}

/**
 * Whether a say of the enemy is a decision point (5.3), from public facts only: the top
 * item and whether it could act at all. `s` is the state at the say: `recordSays` takes it
 * from the engine at each say; without a record, `buildFx` passes its best public stand-in.
 */
export function isDecisionPoint(s: DuelState, top: BudItem | undefined = s.bud[s.bud.length - 1]): boolean {
  return !passesAtOnce(s, top) && couldAct(s, 'enemy');
}

// ---------------------------------------------------------------------------
// The enemy's says inside an action, as the engine saw them (5.3, K4)
// ---------------------------------------------------------------------------

/**
 * One enemy say inside an action, noted at the say itself through the engine's `onSay` hook,
 * before the engine decided whether to stop there for the AI.
 */
export interface SayMark {
  /** Index in the action's events of the enemy's `passed` event, if the engine passed for it. */
  at: number;
  /** `isDecisionPoint` on the board at the say (public facts only). */
  decision: boolean;
  /** The board at the say (a copy), for staging a beat played there. */
  state: DuelState;
}

/**
 * A recorder for `applyAction`'s `onSay` option: it notes every say the enemy holds, judged on
 * the board at that say. Judging a say on the board before or after the action instead lets a
 * board change inside the action (a spirit arriving or falling, energy gained) turn a say the
 * engine could have stopped at into one without a beat, so the beat count would tell whether
 * the AI held an option (the P3 review's leak). Pass `marks` to `buildFx` as `says`.
 */
export function recordSays(): { marks: SayMark[]; onSay: (s: Readonly<DuelState>) => void } {
  const marks: SayMark[] = [];
  const onSay = (s: Readonly<DuelState>) => {
    if (s.priority !== 'enemy') return;
    const state = structuredClone({ ...s, events: [] }) as DuelState;
    marks.push({ at: s.events.length, decision: isDecisionPoint(state), state });
  };
  return { marks, onSay };
}

/** The say marks of each state the store made (`noteSays`), read by the effects hook. */
const SAYS = new WeakMap<DuelState, readonly SayMark[]>();

/** Keep the enemy's say marks of the action that made `next` (store.duelAction). */
export function noteSays(next: DuelState, marks: readonly SayMark[]): void {
  SAYS.set(next, marks);
}

/** The enemy's say marks of the action that made `next`; undefined if none were recorded. */
export function saysOf(next: DuelState): readonly SayMark[] | undefined {
  return SAYS.get(next);
}

/**
 * The pause before an AI step (5.3, FC-04) by action weight: casts and Spurs 700, an
 * attack 600, a shrine 500, ending the turn 450; steps that change nothing visible
 * (moving to combat, an empty declaration) 150. ×0.5 with Fast animations, ÷3 while
 * fast-forward is held. Passes and choice answers are not steps: 0.
 */
export function stepPauseMs(action: Action, opts: { fast: boolean; fastForward?: boolean }): number {
  let base: number;
  switch (action.type) {
    case 'cast':
    case 'spur':
      base = 700;
      break;
    case 'declareAttackers':
      base = action.attackers.length > 0 ? 600 : 150;
      break;
    case 'declareBlockers':
      base = Object.keys(action.blocks).length > 0 ? 450 : 150;
      break;
    case 'playShrine':
      base = 500;
      break;
    case 'endTurn':
      base = 450;
      break;
    case 'goToCombat':
    case 'keepHand':
    case 'mulligan':
    case 'rake':
      base = 150;
      break;
    default:
      return 0;
  }
  return Math.round(base * (opts.fast ? 0.5 : 1) / (opts.fastForward ? FAST_FORWARD : 1));
}

/** The fixed beat the driver plays at an enemy moment before applying the AI's action. */
export function beatMs(moment: EnemyMoment): number {
  return moment === 'blocks' ? BLOCK_BEAT_MS : moment === 'step' ? 0 : DECISION_BEAT_MS;
}

/**
 * When the driver applies the AI's action (5.3), in ms after the moment's effects have
 * finished playing (`busyMs` is how long they still play). The AI computes when the beat
 * or step pause starts; its result is applied when that ends, or when the compute ends if
 * it overran (`overrun` is then true: a perf bug, logged and counted).
 */
export function driverTiming(
  moment: EnemyMoment,
  action: Action,
  opts: { busyMs: number; computeMs: number; fast: boolean; fastForward?: boolean; host?: HostBeat | null },
): { computeAt: number; applyAt: number; overrun: boolean } {
  const start = Math.max(0, opts.busyMs);
  const host = opts.host && (moment === 'say' || moment === 'choice') ? opts.host : null;
  if (host) {
    // The decision runs inside the bud or Stake beat that hosts it (5.3): from its start, and
    // applied when it has lasted at least the decision beat and the effects have played.
    const from = Math.max(0, host.start);
    const overrun = opts.computeMs > Math.max(DECISION_BEAT_MS, host.end - host.start);
    const applyAt = Math.max(start, host.start + DECISION_BEAT_MS, from + opts.computeMs);
    return { computeAt: from, applyAt, overrun };
  }
  const hold = moment === 'step' ? stepPauseMs(action, opts) : beatMs(moment);
  const overrun = moment !== 'step' && opts.computeMs > hold;
  return { computeAt: start, applyAt: start + Math.max(hold, opts.computeMs), overrun };
}

/**
 * A bud or Stake beat that ends an action's timeline (ms from now, or from the start of the
 * action's effects in `FxBatch.host`): a decision of the enemy at that moment runs inside it.
 */
export interface HostBeat {
  start: number;
  end: number;
}

/**
 * The bud beat (5.3) of a run of ability items budding together: `rows` distinct rows (copies
 * count once), enemy-style (rise, hold, dock) when any of them is the enemy's, else a dock.
 * Rise and dock scale with the animation speed; the hold never does.
 */
export function budBeatMs(rows: number, enemy: boolean, speed: number): number {
  const ms = (n: number) => Math.round(n * speed);
  const extra = ms(BUD_ROW_MS) * Math.max(0, rows - 1);
  return (enemy ? ms(BUD_RISE_MS) + BUD_HOLD_MS + ms(BUD_DOCK_MS) : ms(BUD_DOCK_MS)) + extra;
}

// ---------------------------------------------------------------------------
// Staging: what the board showed at the first decision point inside an action
// ---------------------------------------------------------------------------

const other = (p: PlayerId): PlayerId => (p === 'player' ? 'enemy' : 'player');

/**
 * The state at `events[k]` (the enemy's `passed` at a decision point), rebuilt from `prev`
 * and the public events before it, so that while the beat plays the board shows what it
 * would show had the engine stopped there for the AI (K4): the item budding, its cost paid,
 * the window open. Null when an event before it can't be replayed (an unfurl, a draw...):
 * the screen then shows the final state.
 *
 * Only a fallback: at an enemy say the effects use the exact board `recordSays` copied there
 * (the engine's `onSay` hook), and this replay serves the block beat and states the store
 * didn't make.
 */
export function stageAt(prev: DuelState, events: readonly GameEvent[], k: number): DuelState | null {
  const s = structuredClone(prev) as DuelState;
  s.events = [];
  for (let i = 0; i < k; i++) {
    const e = events[i];
    switch (e.type) {
      case 'cast': {
        const ps = s.players[e.player];
        const at = ps.hand.findIndex((c) => c.uid === e.uid);
        if (at < 0) return null;
        const def = getCardDef(e.defId);
        const plan = planCostPayment(s, e.player, def.cost, e.uid);
        if (plan) {
          for (const src of plan.sources) src.exhausted = true;
          ps.pool = ps.pool.filter((_, j) => !plan.pool.includes(j));
        }
        ps.hand.splice(at, 1);
        break;
      }
      case 'budAdded': {
        const item = e.item;
        if (item.source.kind === 'spur') {
          const src = item.source;
          const ps = s.players[item.controller];
          const perm = ps.spirits.find((x) => x.uid === src.uid) ?? ps.talismans.find((x) => x.uid === src.uid);
          const plan = planSpurPayment(s, item.controller, src.uid, src.index);
          if (plan) {
            for (const x of plan.sources) x.exhausted = true;
            ps.pool = ps.pool.filter((_, j) => !plan.pool.includes(j));
          }
          const ab = getCardDef(src.defId).abilities?.[src.index];
          if (ab?.kind === 'spur' && ab.life) ps.life -= ab.life;
          if (perm) perm.exhausted = true;
        }
        s.bud.push(structuredClone(item));
        s.priority = other(item.controller);
        if (item.source.kind !== 'trigger') s.lastAdd = item.controller;
        break;
      }
      case 'offered': {
        const ps = s.players[e.owner];
        const at = ps.spirits.findIndex((x) => x.uid === e.uid);
        if (at < 0) return null;
        const [gone] = ps.spirits.splice(at, 1);
        ps.graveyard.push({ uid: gone.uid, defId: gone.defId, owner: gone.owner });
        break;
      }
      case 'windowOpened':
        s.phase = e.phase;
        s.priority = e.player;
        s.passedBy = null;
        s.lastAdd = null;
        break;
      case 'passed':
        s.priority = other(e.player);
        s.passedBy = e.player;
        s.lastAdd = null;
        break;
      case 'attack': {
        s.phase = 'declareBlockers';
        s.priority = null;
        s.combat = { attackers: e.attackers.slice(), blocks: {}, blocked: [], rake: {}, second: null };
        break;
      }
      case 'energyAdded':
      case 'choice':
        break;
      default:
        return null;
    }
  }
  const at = events[k];
  if (at?.type === 'passed') s.priority = at.player;
  return s;
}

/** A beat in an action's timeline (ms from the start of the action's effects). */
export interface Beat {
  /** `bud` and `stake` are round 2's; a decision hosted by one of them extends it (no second beat). */
  kind: 'considers' | 'decision' | 'blocks' | 'bud' | 'stake';
  start: number;
  end: number;
  /** Index (in the action's events) of the event the beat plays before. */
  before: number;
  /** A bud or Stake beat: how many enemy decisions it hosted (each holds it to 300 ms). */
  hosts?: number;
}
