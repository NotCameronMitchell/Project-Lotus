/**
 * The duel board (DESIGN.md §9, plan 5.2–5.8), loaded as its own chunk by
 * `screens/DuelScreen.tsx` (with duel.css), so the main bundle stays small (2.5). Portrait, top → bottom: enemy bar (with
 * the Till dawn pill), enemy battlefield, phase bar (the Bud chip, the day track and the
 * one big "go on" button), your battlefield, your shrines, your bar, your hand.
 *
 * All game changes go through actions.duelAction (engine actions, with the stop settings).
 * Local UI state covers selection modes only (selected card, targeting, Spur aim,
 * attackers, block plan), so a reload mid-duel resumes from the saved run — including
 * mid enemy turn (the AI driver picks up) and mid blocking.
 *
 * While the first decision beat of an action plays, the board shows the staged state of
 * that moment (`useDuelFx().stage`, 5.3 and K4), and nothing can be played.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { REASONS, budView, canAttack, getCardDef, getEnergy, getOpponentDef, getSpiritViews, whoMustAct } from '../../engine';
import type { Action, DuelState, OpponentDef, PlayerId, RunState, SpiritView, SpurOption, TargetRef } from '../../engine';
import { actions, getDuelTally, getState, useStore } from '../store';
import { buzz, buzzFor, haptics, useFeel } from '../feel';
import type { CueHandle } from '../feel';
import { deckElements, duelPetals } from '../../run';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { showCardDetail, useCardDetailOpen } from '../components/CardDetailSheet';
import { installRenderTasks } from '../components/renderTasks';
import { useBackLayer } from '../backNav';
import { EnemyBar, PlayerBar, ShrineRow } from './Bars';
import { BudChip, BudFan } from './BudChip';
import { BudSheet } from './BudSheet';
import { BUTTON, DROP_LABEL, HINT, REASON_TEXT, SHORT, TITLE, blocksSub, incomingHint, powerHint, releaseToCast, tapATarget, targetTitle, whileYouSlept } from './copy';
import { AimBanner, aimBannerAt } from './AimBanner';
import { aimModel, orderModel, stakeModel } from './choices';
import type { OrderRow } from './choices';
import { glimpseUi } from './Glimpse';
import { OrderSheet } from './OrderSheet';
import { RakeSheet } from './RakeSheet';
import { StakePrompt } from './StakePrompt';
import {
  ableAttackers,
  autoDeclare,
  dragForBlock,
  glimpseFor,
  glimpseLifeText,
  glimpseSummary,
  lethalToYou,
  nextRustleBudded,
  plannedAttackers,
  rakeAction,
  rakeAttackers,
  shownBlocks,
  thicketChip,
  toggleAttacker,
} from './thicket';
import { useDragLink } from './dragLink';
import { SpurPopover } from './SpurPopover';
import { BlockLines } from './BlockLines';
import type { Pair } from './BlockLines';
import { useHandDrag } from './drag';
import type { DragHover, DragZones, DropResult, Rect } from './drag';
import { DragLayer } from './DragLayer';
import { Field } from './Field';
import type { SpiritUi } from './Field';
import { Hand } from './Hand';
import { HandPreview, HandPreviewScrim, previewCardWidth } from './HandPreview';
import { TalismanRow } from './TalismanRow';
import { Ticker } from './Ticker';
import { nextRecentPlays } from './recentPlays';
import type { RecentPlay } from './recentPlays';
import { useAnimSpeed, useDuelFx, useEnemyDriver, useViewport, wakeStats } from './hooks';
import { duelCue, duelLoop } from './cues';
import { boardPower, HEARTBEAT_GAIN, lifeAlarm } from './lowLife';
import type { LifeAlarm } from './lowLife';
import { useBoardMotion } from './motionDom';
import { useAfterPaint } from './afterPaint';
import { useIdleGlows } from './idle';
import { bestPlay } from './tally';
import { saveKeepsake } from '../screens/parts/keepsake';
import {
  EMPTY_BLOCK_PLAN,
  EMPTY_SLEPT,
  RECAP_MS,
  addToSlept,
  attackBlockedReason,
  attackLabel,
  autoEndOffered,
  barModel,
  checkPlay,
  decideDrop,
  dragTargets,
  endTurnNeedsArming,
  finishPendingBar,
  holdsOption,
  handLook,
  incomingDamage,
  isWake,
  pairColor,
  playAction,
  possibleBlockers,
  recapStep,
  refKey,
  sanitizeBlocks,
  spurGems,
  spurSource,
  spursOf,
  stepCancelsDrag,
  stepKey as stepKeyOf,
  tapForBlock,
  targetName,
  targetPolarity,
} from './logic';
import type { BarButton, BlockPlan, DropSpot, HandLook, SleptLog } from './logic';
import { AUTO_END_MS, END_TURN_ARM_MS, enemyMoment } from './pacing';
import type { SpotFx } from './fx';
import { BudFxLayer, FxLayer, GameOverOverlay, OpeningOverlay, TurnBanners } from './Overlays';
import type { DuelResult } from './Overlays';
import { PhaseBar } from './PhaseBar';
import { Playmat } from './PlaymatLayer';
import type { PhaseBarProps, PhaseButton } from './PhaseBar';
import { LogSheet, MenuSheet, OpponentSheet, PileSheet } from './Sheets';
import { boardMark, noteRefusal, useOverlayUp } from '../almanac/overlay';
import './duel.css';

type Panel = 'log' | 'menu' | 'pile-player' | 'pile-enemy' | 'opponent' | 'bud' | null;

/**
 * The duel's staged arrival (see `arrival` in DuelBoard), one step a frame: how many opening-hand
 * faces the first steps draw (all from the step after), then the step each part of the board
 * joins at, then how many cards of your hand the next steps hold. The last step has everything.
 * P9-PROD-01: a boss duel's entry at 4x throttle still reached 100 ms in the faces' steps (the
 * paint of a drawn face's art), the bars' step, the fields' step and the hand's step. So the
 * faces come one a step, the bars before the rows on the board, the enemy's field before yours,
 * and the hand two cards a step. The opening hand covers the board meanwhile, so only its own
 * faces are seen arriving.
 */
const ARRIVAL_FACES = [1, 2, 3, 4, 5, 6];
const ARRIVAL_BARS = ARRIVAL_FACES.length + 1;
const ARRIVAL_ROWS = ARRIVAL_BARS + 1;
const ARRIVAL_FIELD_ENEMY = ARRIVAL_ROWS + 1;
const ARRIVAL_FIELD_PLAYER = ARRIVAL_FIELD_ENEMY + 1;
const ARRIVAL_HAND_AT = ARRIVAL_FIELD_PLAYER + 1;
const ARRIVAL_HAND = [2, 4, 6];
const ARRIVAL_DONE = ARRIVAL_HAND_AT + ARRIVAL_HAND.length;

const FALLBACK_OPPONENT: OpponentDef = {
  id: 'unknown',
  name: 'Rival',
  title: 'Mysterious Gardener',
  glyph: '🎭',
  tier: 'normal',
  elements: [],
  deck: [],
  life: 20,
  aiStyle: 'midrange',
  slots: [],
};

/** The most blockers on one attacker in a block plan (a Thicket is 2 or more: 6.10 `combat.thicket`). */
function thicketSize(blocks: Record<string, string>): number {
  const per = new Map<string, number>();
  for (const a of Object.values(blocks)) per.set(a, (per.get(a) ?? 0) + 1);
  return Math.max(1, ...per.values());
}

/** AF-09: the result card's numbers for a finished duel. */
function duelResult(duel: DuelState, run: RunState): DuelResult {
  const tally = getDuelTally(duel);
  // A tally begun mid-duel (a reload with no saved tally) would show short counts: leave them out.
  const best = tally.partial ? null : bestPlay(tally);
  const slot = run.gauntlet[run.position];
  return {
    turns: duel.turn,
    dealt: tally.partial ? null : tally.dealt,
    played: tally.partial ? null : tally.played,
    best: best ? { name: getCardDef(best.defId).name, points: best.points } : null,
    petals: duel.winner === 'player' && slot ? duelPetals(slot.tier, run.difficulty) : null,
  };
}

/** 'p:enemy' / 's:<uid>' / 'b:<id>' back to a target. */
function refFromKey(key: string): TargetRef {
  if (key.startsWith('p:')) return { kind: 'player', player: key.slice(2) as PlayerId };
  if (key.startsWith('b:')) return { kind: 'bud', id: key.slice(2) };
  return { kind: 'spirit', uid: key.slice(2) };
}

/** Viewport center of an element (null if not on screen). */
function centerOf(el: Element | null | undefined): { x: number; y: number } | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** The element showing a target (spirit tile or portrait). */
function targetEl(board: HTMLElement | null, ref: TargetRef): HTMLElement | null {
  if (ref.kind === 'player') return document.querySelector<HTMLElement>(`[data-testid="${ref.player}-portrait"]`);
  // A budding item: its mini card on the Bud fan (laid out whenever something buds).
  if (ref.kind === 'bud') return document.querySelector<HTMLElement>(`[data-testid="bud-fan-item"][data-bud-id="${ref.id}"]`);
  return (board ?? document).querySelector<HTMLElement>(`[data-testid="spirit"][data-uid="${ref.uid}"]`);
}

/** A target's hit box: its rect, clipped to a scrolling row, padded a little for fingers. */
function targetRect(el: HTMLElement): Rect | null {
  const r = el.getBoundingClientRect();
  let { left, top, right, bottom } = r;
  const row = el.closest('.field-row.is-scrolling');
  if (row) {
    const rr = row.getBoundingClientRect();
    left = Math.max(left, rr.left);
    right = Math.min(right, rr.right);
  }
  if (right - left < 8 || bottom - top < 8) return null;
  const pad = 6;
  return { left: left - pad, top: top - pad, right: right + pad, bottom: bottom + pad };
}

function opponentFor(run: RunState): OpponentDef {
  const slot = run.gauntlet[run.position];
  if (!slot) return FALLBACK_OPPONENT;
  try {
    return getOpponentDef(slot.opponentId);
  } catch {
    return FALLBACK_OPPONENT;
  }
}

/**
 * AF-14: the heartbeat. `lethal.loop` plays while the alarm is on, louder when lethal; a
 * change of alarm restarts it (and buzzes where the device vibrates). A loop the audio
 * engine dropped (sound off, no tap yet) is tried again on the next render.
 */
function useHeartbeat(alarm: LifeAlarm): void {
  const beat = useRef<{ alarm: LifeAlarm; handle: CueHandle | null }>({ alarm: 'off', handle: null });
  useEffect(() => {
    const b = beat.current;
    if (b.alarm === alarm && (alarm === 'off' || b.handle)) return;
    const changed = b.alarm !== alarm;
    b.handle?.stop();
    b.handle = null;
    b.alarm = alarm;
    if (alarm === 'off') return;
    if (changed && haptics.path() === 'vibrate') buzzFor('life.low');
    b.handle = duelLoop('lethal.loop', { gain: HEARTBEAT_GAIN[alarm] }, changed);
  });
  useEffect(
    () => () => {
      beat.current.handle?.stop();
      beat.current.handle = null;
    },
    [],
  );
}

/** The duel screen's content: the board, or a way home when there is no duel. */
export function DuelBoardScreen() {
  const run = useStore((s) => s.run);
  // PF-01: while the duel is up, a state change renders in a task of its own (renderTasks.ts).
  useLayoutEffect(() => installRenderTasks(), []);
  if (!run || !run.duel) {
    return (
      <div class="screen screen-fixed duel-screen duel-missing">
        <div class="panel stack" style={{ margin: '24px 16px' }}>
          <div class="h2">No duel in progress</div>
          <Button variant="primary" onClick={() => actions.navigate('home')}>
            Back to home
          </Button>
        </div>
      </div>
    );
  }
  return <DuelBoard run={run} duel={run.duel} />;
}

function DuelBoard({ run, duel: live }: { run: RunState; duel: DuelState }) {
  const settings = useStore((s) => s.meta.settings);
  const stops = useStore((s) => s.stops);
  const fast = settings.fastAnimations;
  const screen = useStore((s) => s.screen);
  const opponent = useMemo(() => opponentFor(run), [run.gauntlet, run.position]);
  // AU-09: your mat shows your deck's two main elements.
  const matPlayer = useMemo(() => deckElements(run).slice(0, 2), [run.deck]);
  const enemyName = opponent.name;
  const speed = useAnimSpeed(fast);
  const viewport = useViewport();
  const boardRef = useRef<HTMLDivElement>(null);

  // ---- local UI state ------------------------------------------------------
  const [selected, setSelected] = useState<string | null>(null);
  const [targeting, setTargeting] = useState<string | null>(null);
  /** A targeted Spur waiting for its target (5.7). */
  const [spurAim, setSpurAim] = useState<{ uid: string; index: number; targets: TargetRef[] } | null>(null);
  /** The Spur popover (5.7). */
  const [popover, setPopover] = useState<{ uid: string; option: SpurOption; anchor: { x: number; y: number } } | null>(null);
  /** FC-05: attackers planned in main1 (kept through Rustle into the declaration; cleared at end of turn). */
  const [planned, setPlanned] = useState<string[]>([]);
  /** Something budded during Rustle: the planned declaration waits for a re-confirm (5.6). */
  const rustleBudded = useRef(false);
  /** A long press on Attack selected all (FC-05): the release's click doesn't also send. */
  const longPressAt = useRef(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The Rake sheet's attacker (5.6). */
  const [rakeFor, setRakeFor] = useState<string | null>(null);
  /** The re-aim banner shakes on a tap away from the targets (5.4c). */
  const [aimShake, setAimShake] = useState(0);
  /** An illegal block or attack tap shakes that tile (5.6). */
  const [shake, setShake] = useState<{ uid: string; n: number } | null>(null);
  /** The order sheet's arrangement (5.4b), reset when an order choice opens. */
  const [orderRows, setOrderRows] = useState<OrderRow[] | null>(null);
  const [plan, setPlan] = useState<BlockPlan>(EMPTY_BLOCK_PLAN);
  const [panel, setPanel] = useState<Panel>(null);
  const [showOver, setShowOver] = useState(!!live.winner);
  /** The last state before the duel ended: the bar shows it until the result card does (AF-08). */
  const preOver = useRef<DuelState | null>(live.winner ? null : live);
  if (!live.winner) preOver.current = live;
  /** FC-09: End turn armed until this time. */
  const [armedUntil, setArmedUntil] = useState(0);
  /** FC-04: hold-to-fast-forward on the enemy-turn button. */
  const [ff, setFf] = useState(false);
  const ffRef = useRef(false);
  ffRef.current = ff;
  /** AF-03: an enemy cast held by pressing it. */
  const [heldSpot, setHeldSpot] = useState<SpotFx | null>(null);
  /** The visual wake pulse (5.1). */
  const [wake, setWake] = useState(false);
  /** FC-18: the "While you slept" recap toast. */
  const [recap, setRecap] = useState<string | null>(null);
  const slept = useRef<SleptLog>(EMPTY_SLEPT);

  const { fx, busyUntil, gameOverAt, stage, host, settled } = useDuelFx(live, ff ? speed / 3 : speed, enemyName);
  // FC-10: the enemy's last plays, from each action's events (not kept across a reload).
  const [recent, setRecent] = useState<readonly RecentPlay[]>([]);
  const recentSeen = useRef(live);
  useLayoutEffect(() => {
    const was = recentSeen.current;
    if (!live || was === live) return;
    recentSeen.current = live;
    // Another duel (a new one, a loaded one): start over.
    const fresh = !was || live.nextUid < was.nextUid || live.turn < was.turn;
    setRecent((cur) => nextRecentPlays(fresh ? [] : cur, live));
  }, [live]);
  // WP-10: lunges, shake, motes, draw flights and counter pulses (6.8), started on the timeline.
  const { calm } = useFeel();
  const screenRef = useRef<HTMLDivElement>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  useBoardMotion({ fx, root: screenRef, layer: flyRef, calm });
  // AF-18: idle glows pause after 10 s without input.
  const idle = useIdleGlows();
  /** What the board shows: the staged moment while its beat plays (5.3, K4), else the live state. */
  const duel = stage ?? live;
  const staged = stage !== null;
  const stagedRef = useRef(staged);
  stagedRef.current = staged;

  const actor = whoMustAct(duel);
  const phase = duel.phase;
  const me: PlayerId = 'player';
  const attackMode = actor === me && duel.active === me && phase === 'declareAttackers' && duel.priority === null;
  const blockMode = actor === me && duel.active === 'enemy' && phase === 'declareBlockers' && duel.priority === null;
  const hand = duel.players.player.hand;
  const inHand = (uid: string | null) => !!uid && hand.some((c) => c.uid === uid);
  const sel = inHand(selected) ? selected : null;
  /** The selected card, for handlers made once (the thumb-peek waits while a preview is up). */
  const selRef = useRef(sel);
  selRef.current = sel;
  const targetUid = inHand(targeting) ? targeting : null;
  const targetCheck = targetUid ? checkPlay(duel, targetUid) : null;
  const cardTargetKeys = targetCheck?.ok ? targetCheck.targets.map(refKey) : [];
  // Round 2 (5.4b–d): your open choice, as its surface shows it: never while a beat stages, and
  // only once the board has played what caused it (the cast, its unfurl, the fall, the bud beat;
  // P4-PROD-01). Until then the bar waits (`choiceHeld`).
  const choiceReady = !staged && settled;
  const choiceHeld = !staged && !settled && duel.choices[0]?.player === me;
  const aimM = choiceReady ? aimModel(duel) : null;
  const orderM = choiceReady ? orderModel(duel, enemyName) : null;
  const stakeM = choiceReady ? stakeModel(duel) : null;
  const targetKeys = aimM ? aimM.keys : new Set(spurAim ? spurAim.targets.map(refKey) : cardTargetKeys);
  const targetMode = (!!targetUid || !!spurAim || !!aimM) && targetKeys.size > 0;
  /** FC-05: your quiet main1, where tapping a ready spirit plans it as an attacker. */
  const preselect = actor === me && duel.active === me && phase === 'main1' && duel.priority === null && duel.bud.length === 0 && duel.choices.length === 0;

  // Reset selection modes when the step moves on; a drag or aim is cancelled only when
  // the player isn't the one acting (5.5), or a choice of theirs opened.
  const stepKey = stepKeyOf(duel);
  useEffect(() => {
    setPlan(EMPTY_BLOCK_PLAN);
    setArmedUntil(0);
    setShake(null);
    if (stepCancelsDrag(duel)) {
      setTargeting(null);
      setSpurAim(null);
      setPopover(null);
      drag.cancel();
    }
    // Opening a choice of yours cancels a drag, an aim and a held card's sheet (5.5); then it shows.
    if (duel.choices[0]?.player === me) {
      setSelected(null);
      setRakeFor(null);
    }
  }, [stepKey]);
  // FC-05: the planned attackers are cleared when the turn ends.
  useEffect(() => {
    setPlanned([]);
    rustleBudded.current = false;
  }, [live.turn, live.active]);
  // Something budding during your Rustle keeps the plan for a re-confirm (5.6). Read from each
  // action's events: an enemy cast can bud and unfurl inside one action (P4-RULES-01).
  const rustlePrev = useRef<DuelState | null>(null);
  useEffect(() => {
    const prev = rustlePrev.current;
    rustlePrev.current = live;
    if (prev === live) return;
    rustleBudded.current = nextRustleBudded(rustleBudded.current, prev, live);
  }, [live]);
  // The order sheet starts from the R-G7 order each time an order choice opens.
  const orderKey = orderM ? orderM.rows.map((r) => r.ids.join('+')).join(',') : '';
  useEffect(() => {
    setOrderRows(orderM ? orderM.rows : null);
  }, [orderKey]);

  // Game over: let the final effects play, then show the overlay.
  useEffect(() => {
    if (!live.winner) {
      setShowOver(false);
      return undefined;
    }
    if (showOver) return undefined;
    const wait = gameOverAt !== null ? Math.max(0, gameOverAt - Date.now()) : Math.round(500 * speed);
    const t = setTimeout(() => setShowOver(true), wait);
    return () => clearTimeout(t);
  }, [live.winner, gameOverAt]);

  // AF-15: keep the duel's best play for the run end's keepsake.
  useEffect(() => {
    if (!live.winner) return;
    const tally = getDuelTally(live);
    const best = tally.partial ? null : bestPlay(tally);
    if (best) saveKeepsake({ seed: run.seed, position: run.position, defId: best.defId });
  }, [live.winner]);

  // FC-18: "While you slept" at your Dawn after an enemy turn you slept through.
  const lastLive = useRef(live);
  useEffect(() => {
    const prev = lastLive.current;
    lastLive.current = live;
    if (prev === live) return undefined;
    slept.current = addToSlept(slept.current, prev, live);
    const step = recapStep(live);
    if (step === 'hide') setRecap(null);
    if (step === 'show') {
      const log = slept.current;
      slept.current = EMPTY_SLEPT;
      setRecap(log.woken ? null : whileYouSlept(enemyName, log));
    }
    return undefined;
  }, [live]);
  // The recap hides RECAP_MS after it shows. Its own effect, so that the player's actions
  // (each a new `live`) never cancel the timer (P3-PROD-01).
  useEffect(() => {
    if (!recap) return undefined;
    const t = setTimeout(() => setRecap(null), RECAP_MS);
    return () => clearTimeout(t);
  }, [recap]);

  // FC-12: the opening hand (with who you face) is the one gate before the first turn.
  const opening = phase === 'mulligan';
  // PF-01 with AF-11 (the P6 gate): the ladder's view transition renders the duel's arrival in
  // one task, which at 4x throttle came to 200-250 ms with the whole board in it. A duel opens
  // under its opening hand, which covers the board, so the board joins in steps, a task and a
  // frame apart (ARRIVAL_*): the opening hand's faces one at a time, then the bars, the rows,
  // the fields, and the hand two cards at a time. The hand measures itself on mount, which lays
  // it out in its render's task, so its paint is the next frame's alone. A duel shown past its
  // opening hand (a reload) mounts everything at once.
  const [arrival, setArrival] = useState(() => (opening ? 0 : ARRIVAL_DONE));
  useEffect(() => {
    if (arrival < ARRIVAL_DONE) setArrival(arrival + 1);
  }, [arrival]);
  const openingFaces = arrival < ARRIVAL_FACES.length ? ARRIVAL_FACES[arrival] : undefined;
  const barsIn = arrival >= ARRIVAL_BARS;
  const rowsIn = arrival >= ARRIVAL_ROWS;
  const enemyFieldIn = arrival >= ARRIVAL_FIELD_ENEMY;
  const playerFieldIn = arrival >= ARRIVAL_FIELD_PLAYER;
  const handIn = arrival >= ARRIVAL_HAND_AT;
  const handShown = arrival >= ARRIVAL_DONE ? hand : hand.slice(0, ARRIVAL_HAND[arrival - ARRIVAL_HAND_AT] ?? 0);
  const detailOpen = useCardDetailOpen();
  // A one-time note or the Almanac sheet over the board (5.11): read like any other sheet.
  const overlayUp = useOverlayUp();
  // The enemy waits while the player reads something (any sheet or menu is open),
  // so nothing happens unseen behind it. The auto-end ring stops too (P10-ALM-01).
  const anySheet = panel !== null || detailOpen || (inHand(selected) && !targetUid) || popover !== null || overlayUp;
  useEnemyDriver({
    duel: live,
    style: opponent.aiStyle,
    fast,
    fastForward: ffRef,
    busyUntil,
    host,
    paused: screen !== 'run' || anySheet || opening || heldSpot !== null,
    onApplied: (prev, next) => {
      // A wake (5.1): a title saying why (the bar), `budding.alert`, an Android haptic, and a
      // visual pulse (an iPhone allows haptics only inside your own tap). Never under Till dawn.
      if (!isWake(prev, next) || getState().stops.tillDawn) return;
      duelCue('budding.alert');
      // The window you were woken in rustles (or dusk falls), softly, just after (6.10).
      if (next.phase === 'rustle' || next.phase === 'dusk') {
        const id = next.phase === 'rustle' ? 'window.rustle' : 'window.dusk';
        setTimeout(() => duelCue(id), 180);
      }
      wakeStats.alerts++;
      if (haptics.path() === 'vibrate') {
        buzzFor('budding.wake');
        wakeStats.buzzes++;
      }
      setWake(true);
      setTimeout(() => setWake(false), 900);
    },
  });

  // Android back / browser Back (when no sheet is open): cancel targeting, else open the menu.
  useBackLayer(true, () => {
    if (targetUid || spurAim) {
      setTargeting(null);
      setSpurAim(null);
      return;
    }
    if (live.winner) return;
    setPanel('menu');
  });

  /** Close a duel sheet (6.10 `ui.back`). */
  const closePanel = () => {
    duelCue('ui.back');
    setPanel(null);
  };

  // ---- actions -------------------------------------------------------------
  // Ignore stray taps once it is no longer the player's move (e.g. a double tap on End turn),
  // and while a beat plays the staged moment.
  const act = (a: Action): DuelState | null => {
    const cur = getState().run?.duel;
    if (stagedRef.current || !cur || cur.winner || whoMustAct(cur) !== me) return null;
    return actions.duelAction(a);
  };

  /**
   * A play tapped while a beat stages the board (carry, P4 gate): nothing is sent, so keep the
   * card's aim, the Spur's aim and the popover, and say "Not now" instead of dropping it silently.
   */
  const waitForBeat = (): boolean => {
    if (!stagedRef.current) return false;
    duelCue('ui.invalid');
    actions.showToast(SHORT.notNow);
    return true;
  };

  const castAt = (uid: string, target?: TargetRef) => {
    if (waitForBeat()) return null;
    // AF-06: a tap-played card flies from its hand slot to its target, the shrine row or the Bud.
    const slot = document.querySelector<HTMLElement>(`[data-testid="hand-card"][data-uid="${uid}"]`)?.getBoundingClientRect();
    const card = duel.players.player.hand.find((c) => c.uid === uid);
    const res = act(playAction(duel, uid, target));
    setTargeting(null);
    setSelected(null);
    if (res && card && slot && slot.width > 0) {
      duelCue('card.flick');
      const to = target
        ? centerOf(targetEl(boardRef.current, target))
        : getCardDef(card.defId).type === 'shrine'
          ? centerOf(document.querySelector('[data-testid="player-shrines"] .shrine-chips'))
          : centerOf(document.querySelector('[data-testid="bud-chip"]'));
      drag.fly(uid, card.defId, slot, to);
    }
    return res;
  };

  const doSpur = (uid: string, index: number, target?: TargetRef) => {
    if (waitForBeat()) return null;
    const res = act(target ? { type: 'spur', player: me, uid, index, target } : { type: 'spur', player: me, uid, index });
    setSpurAim(null);
    setPopover(null);
    return res;
  };

  /** The `Spur` button (popover or details): use it, or aim it (5.7). */
  const startSpur = (uid: string, option: SpurOption) => {
    if (option.targets.length === 0 && waitForBeat()) return;
    setPopover(null);
    setSelected(null);
    setTargeting(null);
    if (option.targets.length === 0) {
      doSpur(uid, option.index);
      return;
    }
    setSpurAim({ uid, index: option.index, targets: option.targets });
  };

  const gems = useMemo(() => spurGems(duel), [duel]);
  const spurButton = (uid: string) => {
    const gem = gems.get(uid);
    const src = spurSource(duel, uid);
    if (!gem || gem.state !== 'ready' || !src) return undefined;
    const option = gem.options[0];
    const info = spursOf(src.def).find((x) => x.index === option.index);
    return { label: BUTTON.spur, text: info?.text ?? '', onSpur: () => startSpur(uid, option) };
  };

  const onGem = (uid: string, el: HTMLElement) => {
    const gem = gems.get(uid);
    if (!gem) return;
    if (gem.state === 'sick') {
      actions.showToast(REASONS.sick);
      return;
    }
    const r = el.getBoundingClientRect();
    setPopover({ uid, option: gem.options[0], anchor: { x: r.left + r.width / 2, y: r.top } });
  };

  const onPlay = () => {
    if (!sel) return;
    const check = checkPlay(duel, sel);
    if (!check.ok) {
      if (check.reason) actions.showToast(check.reason);
      return;
    }
    if (check.kind === 'shrine' || !check.needsChoice) {
      castAt(sel);
      return;
    }
    // One harmless target: cast at it. Cards that may hit either side always ask.
    if (check.autoTarget) {
      castAt(sel, check.autoTarget);
      return;
    }
    setTargeting(sel);
  };

  const closePreview = () => setSelected(null);

  const onHandSelect = (uid: string) => {
    if (targetUid || spurAim) {
      setTargeting(null);
      setSpurAim(null);
      if (uid === targetUid) {
        setSelected(null);
        return;
      }
    }
    // FC-19: the same card again puts its preview down.
    setSelected(uid === sel ? null : uid);
  };

  /** Re-aim (5.4c): a tap away from the glowing targets shakes the banner. */
  const refuseAim = () => {
    duelCue('ui.invalid');
    setAimShake((n) => n + 1);
  };

  const tryTarget = (ref: TargetRef): boolean => {
    if (!targetMode) return false;
    if (!targetKeys.has(refKey(ref))) {
      if (aimM) refuseAim();
      else actions.showToast(SHORT.invalidTarget);
      return true;
    }
    if (aimM) {
      if (waitForBeat()) return true;
      buzzFor('choice.aim');
      act({ type: 'aim', player: me, id: aimM.id, target: ref });
    }
    else if (spurAim) doSpur(spurAim.uid, spurAim.index, ref);
    else if (targetUid) castAt(targetUid, ref);
    if (panel === 'bud') setPanel(null);
    return true;
  };

  const onSpiritTap = (uid: string, owner: PlayerId) => {
    if (targetMode) {
      tryTarget({ kind: 'spirit', uid });
      return;
    }
    if (attackMode) {
      if (owner !== me) {
        actions.showToast(SHORT.ownAttackers);
        return;
      }
      if (planned.includes(uid)) {
        setPlanned(planned.filter((a) => a !== uid));
        return;
      }
      const reason = attackBlockedReason(duel, uid);
      if (reason) {
        actions.showToast(reason);
        setShake({ uid, n: (shake?.n ?? 0) + 1 });
      } else setPlanned([...planned, uid]);
      return;
    }
    // FC-05: in your quiet main1, a tap plans (or unplans) a ready spirit as an attacker; its
    // details move to the long press. Every other tap still opens the details.
    if (preselect && owner === me && (planned.includes(uid) || canAttack(duel, uid))) {
      setPlanned(toggleAttacker(duel, planned, uid));
      return;
    }
    if (blockMode) {
      const res = tapForBlock(duel, { ...plan, blocks: sanitizeBlocks(duel, plan.blocks) }, uid, owner === me);
      if (res.error) {
        // An illegal join shakes with its reason (5.6).
        actions.showToast(res.error);
        duelCue('ui.invalid');
        buzzFor('card.invalid');
        setShake({ uid, n: (shake?.n ?? 0) + 1 });
      } else if (thicketSize(res.plan.blocks) > thicketSize(plan.blocks)) duelCue('combat.thicket');
      setPlan(res.plan);
      return;
    }
    // No mode: tap shows the spirit's details (with the Spur button when it can Spur now).
    const v = getSpiritViews(duel, owner).find((s) => s.uid === uid);
    if (v) {
      const spur = owner === me ? spurButton(uid) : undefined;
      showCardDetail(v.def, { power: v.power, toughness: v.toughness, damage: v.damage, keywords: v.keywords, ...(spur ? { spur } : {}) });
    }
  };

  const onTalismanOpen = (uid: string) => {
    const src = spurSource(duel, uid);
    if (!src) return;
    const spur = src.owner === me ? spurButton(uid) : undefined;
    showCardDetail(src.def, spur ? { spur } : {});
  };

  const onPortrait = (p: PlayerId) => {
    if (targetMode) {
      tryTarget({ kind: 'player', player: p });
      return;
    }
    if (p === 'enemy') setPanel('opponent');
  };

  // FC-05: after Rustle the planned declaration goes out on its own, unless something budded
  // during Rustle (then the selection stays for a re-confirm).
  useEffect(() => {
    if (!attackMode || staged) return;
    const a = autoDeclare(duel, planned, rustleBudded.current);
    if (a) act(a);
  }, [attackMode, staged]);

  // Re-aim (5.4c): a tap anywhere but a glowing target (or the bars) shakes the banner.
  useEffect(() => {
    if (!aimM) return undefined;
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.closest('.is-target, [data-testid="spirit"], .portrait, .phase-bar, .bud-fan, .duel-bar, .sheet, .card-detail')) return;
      refuseAim();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [aimM?.id]);

  // ---- drag to play ----------------------------------------------------------
  const measureDropZones = (uid: string): DragZones => {
    const cur = getState().run?.duel;
    const handEl = document.querySelector<HTMLElement>('[data-testid="hand"]');
    const handTop = handEl ? handEl.getBoundingClientRect().top + 10 : window.innerHeight;
    const targets: DragZones['targets'] = [];
    const check = cur ? checkPlay(cur, uid) : null;
    if (cur && check?.ok && check.needsChoice) {
      // Drag targets only: a damage rite never drops on your own portrait or spirits.
      for (const t of dragTargets(cur, uid, 'player', check)) {
        const el = targetEl(boardRef.current, t);
        const rect = el ? targetRect(el) : null;
        if (rect) targets.push({ key: refKey(t), rect });
      }
    }
    // Releasing plays the card over your field (a shrine: down to your shrine row);
    // the band above the hand (your bar, shrines, talismans) puts it back.
    const card = cur?.players.player.hand.find((c) => c.uid === uid);
    const isShrine = !!card && getCardDef(card.defId).type === 'shrine';
    const edge = document.querySelector<HTMLElement>(isShrine ? '[data-testid="player-shrines"]' : '[data-testid="field-player"]');
    const boardBottom = edge ? Math.min(handTop, edge.getBoundingClientRect().bottom) : undefined;
    return boardBottom === undefined ? { handTop, targets } : { handTop, targets, boardBottom };
  };

  const dropCard = (uid: string, hover: DragHover): DropResult => {
    const back: DropResult = { kind: 'back' };
    const cur = getState().run?.duel;
    const card = cur?.players.player.hand.find((c) => c.uid === uid);
    if (!cur || !card) return back;
    if (stagedRef.current) {
      actions.showToast(SHORT.notNow);
      return back;
    }
    const spot: DropSpot =
      hover.kind === 'hand' ? { kind: 'hand' } : hover.kind === 'target' ? { kind: 'target', ref: refFromKey(hover.key) } : { kind: 'board' };
    const d = decideDrop(cur, uid, spot);
    switch (d.kind) {
      case 'cancel':
        return back;
      case 'reject': {
        // Outside your say the card snaps back with the Slip in hint (5.5).
        const check = checkPlay(cur, uid);
        actions.showToast(check.reason === REASON_TEXT.notYourSay ? REASON_TEXT.notYourSay : d.reason);
        return { ...back, invalid: true };
      }
      case 'choose':
        // Dropped away from a target: pick one by tapping (or Cancel).
        setSelected(uid);
        setTargeting(uid);
        return back;
      case 'play': {
        const def = getCardDef(card.defId);
        // Where it lands: on its target, into the shrine row, else where it was let go.
        const to = d.target
          ? centerOf(targetEl(boardRef.current, d.target))
          : def.type === 'shrine'
            ? centerOf(document.querySelector('[data-testid="player-shrines"] .shrine-chips'))
            : null;
        const res = act(d.action);
        if (!res) return back;
        setTargeting(null);
        setSelected(null);
        return to ? { kind: 'played', to } : { kind: 'played' };
      }
    }
  };

  const drag = useHandDrag({
    speed,
    canStart: (uid) => {
      const cur = getState().run?.duel;
      return !!cur && !cur.winner && cur.phase !== 'mulligan' && cur.players.player.hand.some((c) => c.uid === uid) && panel === null && !detailOpen;
    },
    measure: measureDropZones,
    // LR-02: a sideways slide peeks when the fan fits and nothing else is open.
    canPeek: () => {
      const cur = getState().run?.duel;
      const row = document.querySelector('[data-testid="hand"] .hand-row');
      return !!cur && cur.phase !== 'mulligan' && panel === null && !detailOpen && !selRef.current && !!row && !row.classList.contains('is-scrolling');
    },
    measurePeek: () =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-testid="hand-card"]')).map((el) => {
        const r = el.getBoundingClientRect();
        const card = getState().run?.duel?.players.player.hand.find((c) => c.uid === el.dataset.uid);
        return { uid: el.dataset.uid ?? '', defId: card?.defId ?? '', left: r.left, right: r.right, top: r.top };
      }).filter((s) => s.uid && s.defId),
    onStart: () => {
      setTargeting(null);
      setSpurAim(null);
      setSelected(null);
      setPopover(null);
    },
    onDrop: dropCard,
  });
  const dragView = drag.view;
  // The held card left the hand some other way (or the duel ended): let go of it.
  useEffect(() => {
    if (dragView?.phase === 'drag' && (!inHand(dragView.uid) || live.winner)) drag.cancel();
  });
  const dragCheck = dragView && dragView.phase === 'drag' && inHand(dragView.uid) ? checkPlay(duel, dragView.uid) : null;
  /** A playable targeted card is held: its targets glow. */
  const dragAim = !!dragCheck?.ok && dragCheck.needsChoice;
  const aiming = targetMode || dragAim;
  const dragAimTargets = dragAim && dragCheck && dragView ? dragTargets(duel, dragView.uid, me, dragCheck) : [];
  const aimKeys = targetMode ? targetKeys : new Set<string>(dragAimTargets.map(refKey));
  const hotKey = dragView?.phase === 'drag' && dragView.hover.kind === 'target' ? dragView.hover.key : null;
  const dragDef = dragView ? getCardDef(dragView.defId) : null;
  const overBoard = dragView?.hover.kind === 'board';
  // FC-21: a held shrine lights the shrine row, its landing place, not the field.
  const shrineDrop = !!dragCheck?.ok && dragDef?.type === 'shrine';
  const fieldDrop =
    dragCheck?.ok && dragDef && !shrineDrop
      ? dragAim
        ? overBoard
          ? { label: dragCheck.autoTarget ? DROP_LABEL.rite : HINT.releaseThenTap, hot: true }
          : null
        : { label: DROP_LABEL[dragDef.type] ?? DROP_LABEL.rite, hot: overBoard }
      : null;
  const budTargets = new Set([...aimKeys].filter((k) => k.startsWith('b:')));

  // ---- derived view data -----------------------------------------------------
  // PF-01: worked out once per duel state (the board re-renders for every fx beat and drag move).
  const looks = useMemo(() => new Map<string, HandLook>(duel.players.player.hand.map((c) => [c.uid, handLook(duel, c.uid)])), [duel]);
  const liveAttackers = attackMode || preselect ? plannedAttackers(duel, planned) : [];
  const blocks = blockMode ? sanitizeBlocks(duel, plan.blocks) : {};
  const blockers = blockMode ? possibleBlockers(duel) : [];
  const incoming = blockMode ? incomingDamage(duel, blocks) : null;
  const combatAttackers = duel.combat?.attackers ?? [];
  const budRows = useMemo(() => budView(duel), [duel]);
  /** The blocks on show: your plan while you declare, else the declared ones (pair badges and lines, FC-02). */
  const inCombatView = !!duel.combat && (phase === 'declareBlockers' || phase === 'brink');
  const seenBlocks = inCombatView ? shownBlocks(duel, blockMode ? blocks : null) : {};
  const blocksKey = JSON.stringify(seenBlocks);

  // The Glimpse (5.6): your planned blocks at declareBlockers, the declared ones at Brink, with
  // the trick under your finger budding on top (live while you drag it).
  const preview: Action | undefined = (() => {
    if (!dragView || dragView.phase !== 'drag' || !dragCheck?.ok || !inHand(dragView.uid)) return undefined;
    if (dragCheck.needsChoice) return hotKey ? playAction(duel, dragView.uid, refFromKey(hotKey)) : undefined;
    return overBoard ? playAction(duel, dragView.uid) : undefined;
  })();
  const previewKey = preview ? JSON.stringify(preview) : '';
  const glimpseOn = inCombatView && (blockMode || phase === 'brink');
  // PF-01: worked out after the frame that changed it has painted (off the critical frame).
  const glimpse = useAfterPaint(() => glimpseFor(duel, blockMode ? seenBlocks : null, preview), [duel, blocksKey, previewKey], glimpseOn, null);
  const glimpseText = glimpse ? glimpseSummary(duel, glimpse, enemyName) : null;
  const lethal = lethalToYou(duel, glimpse);

  const enemyViews = useMemo(() => getSpiritViews(duel, 'enemy'), [duel]);
  const playerViews = useMemo(() => getSpiritViews(duel, me), [duel, me]);
  // AF-14: low life (5 or less) cracks the heart, rims the board red and plays a heartbeat;
  // stronger when lethal is on the board.
  const alarm = lifeAlarm(duel.players.player.life, boardPower(enemyViews), lethal, !!live.winner);
  useHeartbeat(alarm);
  const attackPower = liveAttackers.reduce((n, u) => n + (playerViews.find((v) => v.uid === u)?.power ?? 0), 0);
  const viewsBy = new Map([...enemyViews, ...playerViews].map((v) => [v.uid, v]));

  const uiFor = (v: SpiritView): SpiritUi => {
    const ui: SpiritUi = {};
    ui.sleepy = v.arrivedThisTurn && !v.keywords.includes('swift') && v.owner === duel.active && phase !== 'ended';
    if (shake?.uid === v.uid) ui.shake = shake.n;
    const atkIdx = combatAttackers.indexOf(v.uid);
    if (atkIdx >= 0 && (phase === 'declareBlockers' || phase === 'declareAttackers' || phase === 'brink')) {
      ui.attacking = true;
      ui.pair = { n: atkIdx + 1, color: pairColor(atkIdx), role: 'attacker' };
      // A Thicket (5.6): the blockers fanned (3 shown, then "+N") and `Thicket ×2 · 5 vs 4`.
      const chip = inCombatView ? thicketChip(duel, seenBlocks, v.uid) : null;
      if (chip) {
        ui.thicket = {
          chip: chip.text,
          count: chip.blockers.length,
          power: chip.power,
          toughness: chip.toughness,
          fan: chip.blockers.slice(0, 3).map((b) => viewsBy.get(b)?.def.id ?? ''),
          more: Math.max(0, chip.blockers.length - 3),
        };
      }
    }
    // Declared blocks at Brink (either side's): the blocker's pair badge (FC-02).
    if (!blockMode && inCombatView) {
      const a = seenBlocks[v.uid];
      if (a !== undefined && combatAttackers.includes(a)) {
        const i = combatAttackers.indexOf(a);
        ui.pair = { n: i + 1, color: pairColor(i), role: 'blocker' };
      }
    }
    if (glimpse) ui.glimpse = glimpseUi(glimpse.marks[v.uid]);
    // 5.7: a gem shows whenever its Spur is usable now, the declaration steps included (R-P2: you
    // may Spur before declaring attackers or blocks); only aiming hides them. A gem's tap never
    // reaches the tile, so choosing attackers or blockers works around it.
    if (v.owner === me && !aiming) {
      const gem = gems.get(v.uid);
      if (gem) ui.gem = gem.state;
    }
    if (aiming) {
      ui.target = aimKeys.has(`s:${v.uid}`);
      ui.hot = ui.target && hotKey === `s:${v.uid}`;
      ui.dim = !ui.target;
      return ui;
    }
    if ((attackMode || preselect) && v.owner === me) {
      // LR-10: a chosen attacker is lifted with a sword ribbon; once one is chosen the others dim.
      const can = canAttack(duel, v.uid);
      const chosen = liveAttackers.includes(v.uid);
      ui.lifted = chosen;
      ui.planned = chosen && preselect;
      ui.attacking = chosen && attackMode;
      ui.selectable = can && !chosen && (attackMode || liveAttackers.length > 0);
      ui.dim = attackMode ? !can || (liveAttackers.length > 0 && !chosen) : liveAttackers.length > 0 && !chosen;
    }
    if (blockMode) {
      if (v.owner === 'enemy') {
        if (atkIdx >= 0) {
          ui.selected = plan.pendingAttacker === v.uid;
          ui.lifted = ui.selected;
          ui.selectable = !!plan.pendingBlocker && !ui.selected;
          ui.dim = !!plan.pendingAttacker && !ui.selected;
        } else ui.dim = true;
      } else {
        const a = blocks[v.uid];
        if (a !== undefined) {
          const i = combatAttackers.indexOf(a);
          ui.pair = { n: i + 1, color: pairColor(i), role: 'blocker' };
        }
        ui.selected = plan.pendingBlocker === v.uid;
        // A blocker already assigned can still be tapped (to unassign it, or to join a Thicket).
        ui.selectable = blockers.includes(v.uid) && !ui.selected;
        ui.dim = !blockers.includes(v.uid);
      }
    }
    return ui;
  };

  const pairs: Pair[] = inCombatView
    ? Object.entries(seenBlocks)
        .filter(([, a]) => combatAttackers.includes(a))
        .map(([b, a]) => ({ attacker: a, blocker: b, color: pairColor(combatAttackers.indexOf(a)) }))
    : [];
  const rakeable = rakeAttackers(duel);

  // P4-PROD-07: drag-to-join a Thicket (5.6) and drag from the Bud chip to re-aim (5.4c), the
  // second ways to do what the taps do.
  const linkBlock = (b: string, a: string) => {
    const res = dragForBlock(duel, { ...plan, blocks: sanitizeBlocks(duel, plan.blocks) }, b, a);
    if (res.error) {
      actions.showToast(res.error);
      duelCue('ui.invalid');
      buzzFor('card.invalid');
      setShake({ uid: b, n: (shake?.n ?? 0) + 1 });
      return;
    }
    if (thicketSize(res.plan.blocks) > thicketSize(plan.blocks)) duelCue('combat.thicket');
    setPlan(res.plan);
  };
  const targetKeyAt = (el: Element): { key: string; el: HTMLElement } | null => {
    const hit = el.closest<HTMLElement>('[data-testid="spirit"], [data-testid="enemy-portrait"], [data-testid="player-portrait"], [data-testid="bud-fan-item"]');
    if (!hit) return null;
    const t = hit.dataset.testid;
    const key = t === 'spirit' ? `s:${hit.dataset.uid}` : t === 'bud-fan-item' ? `b:${hit.dataset.budId}` : `p:${t === 'enemy-portrait' ? 'enemy' : 'player'}`;
    return targetKeys.has(key) ? { key, el: hit } : null;
  };
  useDragLink(
    screenRef,
    blockMode && !staged
      ? {
          source: (el) => {
            const tile = el.closest<HTMLElement>('[data-testid="field-player"] [data-testid="spirit"]');
            const uid = tile?.dataset.uid;
            return uid && blockers.includes(uid) ? uid : null;
          },
          target: (el) => {
            const tile = el.closest<HTMLElement>('[data-testid="field-enemy"] [data-testid="spirit"]');
            const uid = tile?.dataset.uid;
            return tile && uid && combatAttackers.includes(uid) ? { key: uid, el: tile } : null;
          },
          onLink: linkBlock,
        }
      : aimM && targetMode
        ? {
            source: (el) => (el.closest('[data-testid="bud-chip"]') ? 'bud' : null),
            target: (el) => targetKeyAt(el),
            onLink: (_src, key) => {
              tryTarget(refFromKey(key));
            },
          }
        : null,
  );

  // ---- End turn (FC-09) and auto-end (FC-11) -------------------------------------
  const armed = armedUntil > Date.now();
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmedUntil(0), Math.max(0, armedUntil - Date.now()));
    return () => clearTimeout(t);
  }, [armedUntil]);
  const endTurn = () => {
    const cur = getState().run?.duel;
    if (!cur) return;
    if (!armed && endTurnNeedsArming(cur)) {
      setArmedUntil(Date.now() + END_TURN_ARM_MS);
      return;
    }
    setArmedUntil(0);
    act({ type: 'endTurn', player: me });
  };
  const [autoEndStopped, setAutoEndStopped] = useState<string | null>(null);
  // A note or the Almanac over the board counts as a tap: closing it doesn't start the ring
  // again in the same step (FC-11, P10-PROD-01). The player ends the turn themselves.
  useEffect(() => {
    if (overlayUp) setAutoEndStopped(stepKey);
  }, [overlayUp, stepKey]);
  const ringOn =
    settings.autoEnd &&
    !staged &&
    !anySheet &&
    !dragView &&
    !targetMode &&
    !opening &&
    autoEndStopped !== stepKey &&
    autoEndOffered(duel) &&
    fx.spots.length === 0;
  useEffect(() => {
    if (!ringOn) return undefined;
    // Any tap stops the ring (FC-11).
    const stop = () => setAutoEndStopped(stepKey);
    document.addEventListener('pointerdown', stop, true);
    const t = setTimeout(() => {
      document.removeEventListener('pointerdown', stop, true);
      const cur = getState().run?.duel;
      if (cur && autoEndOffered(cur)) act({ type: 'endTurn', player: me });
    }, AUTO_END_MS);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', stop, true);
    };
  }, [ringOn, stepKey]);

  // ---- phase bar -------------------------------------------------------------
  // AF-08/AF-09: until the result card shows (when the finisher has played), the bar keeps the
  // moment before the end, with a disabled Wait: no "Victory!" and no Continue before the blow lands.
  const overPending = !!live.winner && !showOver;
  const barState = overPending ? (stage ?? preOver.current ?? duel) : duel;
  // Whether you hold an option on their turn (Slip in, 5.8): after paint too (PF-01).
  const theirMove = !barState.winner && barState.active === 'enemy' && whoMustAct(barState) === 'enemy';
  const option = useAfterPaint(() => holdsOption(barState), [barState], theirMove, false);
  const barBase = barModel({ state: barState, enemyName, slipIn: stops.slipIn, tillDawn: stops.tillDawn, planned: preselect ? liveAttackers.length : 0, glimpse: glimpseText, option });
  const model = overPending ? finishPendingBar(barBase) : barBase;
  /** FC-05: a long press on Attack selects every able attacker (the release doesn't also send). */
  const holdForAll = (on: boolean) => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (!on) return;
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      const cur = getState().run?.duel;
      if (!cur) return;
      longPressAt.current = Date.now();
      buzz('light');
      setPlanned(ableAttackers(cur));
    }, 500);
  };
  const afterLongPress = () => Date.now() - longPressAt.current < 700;
  const toButton = (b: BarButton, main: boolean): PhaseButton => {
    switch (b.action) {
      case 'pass':
        return { label: b.label, onClick: () => act({ type: 'pass', player: me }) };
      case 'goToCombat':
        return {
          label: b.label,
          icon: '⚔',
          // As primary it keeps the `main-action` test id the smoke bots read ("Attack", "Attack ×N").
          onHold: holdForAll,
          onClick: () => {
            if (!afterLongPress()) act({ type: 'goToCombat', player: me });
          },
        };
      case 'order':
        // The order sheet's own `Let them bud` is the only confirm (P4-PROD-05): the bar's is hidden.
        return { label: b.label, hidden: true, disabled: true };
      case 'aim':
        return { label: b.label, disabled: true, variant: 'secondary' };
      case 'stake':
        return {
          label: b.label,
          testId: 'stake-pay',
          cue: 'bud.stake',
          onClick: () => {
            buzzFor('choice.stake');
            act({ type: 'stake', player: me, pay: true });
          },
        };
      case 'noStake':
        return {
          label: b.label,
          testId: 'stake-decline',
          variant: 'secondary',
          onClick: () => {
            buzzFor('choice.dontStake');
            act({ type: 'stake', player: me, pay: false });
          },
        };
      case 'endTurn':
        return {
          label: armed ? BUTTON.endTurnArmed : b.label,
          onClick: endTurn,
          armed,
          ring: ringOn,
          testId: main ? undefined : 'end-turn',
          variant: main ? (looks.size > 0 && [...looks.values()].some((l) => l.glow) ? 'secondary' : 'primary') : 'ghost',
        };
      case 'slipIn':
        return {
          label: b.label,
          icon: '✋',
          pressed: b.pressed,
          cue: 'ui.toggle',
          onClick: () => actions.slipIn(!getState().stops.slipIn),
          testId: 'slip-in',
        };
      case 'keepHand':
        return { label: b.label, onClick: () => act({ type: 'keepHand', player: me }) };
      case 'finish':
        // AF-08: one Continue only: the bar's hides while the result card is up.
        return { label: b.label, hidden: showOver, onClick: () => (showOver ? actions.finishDuel() : setShowOver(true)) };
      case 'wait':
        return {
          label: b.label,
          disabled: true,
          variant: 'secondary',
          ...(b.fastForward
            ? {
                onHold: (on: boolean) => {
                  ffRef.current = on;
                  setFf(on);
                },
              }
            : {}),
        };
    }
  };
  let baseBar: Omit<PhaseBarProps, 'budChip' | 'dayDot'> = {
    title: model.title,
    hint: armed ? HINT.endTurnArmed : ringOn ? HINT.autoEnd : model.hint,
    hintShort: armed || ringOn ? undefined : model.hintShort,
    tone: model.tone,
    primary: toButton(model.primary, true),
    secondary: model.secondary ? toButton(model.secondary, false) : null,
    thinking: model.thinking,
    titleHidden: model.titleHidden,
    wide: !!model.secondary && model.primary.action === 'stake',
  };
  // A choice of yours waits for the board (P4-PROD-01): no answer buttons until its surface shows.
  if (choiceHeld) {
    baseBar = { ...baseBar, hint: '', primary: { label: BUTTON.wait, disabled: true, variant: 'secondary' }, secondary: null, wide: false };
  }
  // The `Rake` chip at your Brink, only when the Rake matters (5.2, 5.6).
  if (!staged && rakeable.length > 0 && model.primary.action === 'pass' && !model.secondary) {
    const next = rakeable.find((a) => !duel.combat?.rake[a]) ?? rakeable[0];
    baseBar = { ...baseBar, wide: true, secondary: { label: BUTTON.rake, testId: 'rake-chip', variant: 'secondary', onClick: () => setRakeFor(next) } };
  }
  if (!staged && targetMode && !aimM) {
    const name = spurAim ? `${spurSource(duel, spurAim.uid)?.def.name ?? ''}'s Spur` : getCardDef(hand.find((c) => c.uid === targetUid)!.defId).name;
    baseBar = {
      title: TITLE.chooseTarget,
      hint: tapATarget(name),
      tone: 'target',
      primary: {
        label: BUTTON.cancel,
        variant: 'secondary',
        onClick: () => {
          setTargeting(null);
          setSpurAim(null);
          setSelected(null);
        },
      },
    };
  } else if (!staged && attackMode) {
    const n = liveAttackers.length;
    const all = ableAttackers(duel);
    baseBar = {
      title: TITLE.attack,
      hint: n > 0 ? powerHint(attackPower) : all.length ? HINT.tapReady : HINT.noAttacker,
      tone: 'mine',
      wide: true,
      secondary: { label: BUTTON.skip, onClick: () => act({ type: 'declareAttackers', player: me, attackers: [] }), testId: 'skip-attack' },
      primary: {
        label: attackLabel(n),
        disabled: n === 0,
        testId: 'confirm-attack',
        onHold: holdForAll,
        onClick: () => {
          if (afterLongPress()) return;
          // 6.11 attack → medium, inside the tap (the sound plays on the timeline).
          if (liveAttackers.length > 0) buzzFor('combat.attack');
          act({ type: 'declareAttackers', player: me, attackers: liveAttackers });
        },
      },
    };
  } else if (!staged && blockMode && incoming) {
    const nBlocks = Object.keys(blocks).length;
    // The Glimpse decides what you take (5.6); the quick preview stands in without one.
    const take = glimpse && !glimpse.life.player.uncertain ? Math.max(0, -glimpse.life.player.delta) : incoming.total;
    // Before the first block, say how to block: two lines where needed, never cut (LR-22).
    // "Lethal!" is the red chip on your life badge.
    const hint = plan.pendingBlocker
      ? HINT.blockNow
      : plan.pendingAttacker
        ? HINT.blockPick
        : nBlocks === 0 && blockers.length > 0
          ? HINT.blockHow
          : glimpseText ?? (take > 0 ? incomingHint(take, lethal) : HINT.allBlocked);
    const noBlocks: PhaseButton | null =
      nBlocks > 0 || blockers.length === 0
        ? null
        : { label: BUTTON.noBlocks, onClick: () => act({ type: 'declareBlockers', player: me, blocks: {} }), testId: 'no-blocks' };
    baseBar = {
      title: blockers.length ? TITLE.block : TITLE.incoming,
      hint,
      tone: lethal ? 'alert' : 'mine',
      // Two buttons: the compact secondary keeps room for the title and the how-to (P3-PROD-02).
      wide: noBlocks !== null,
      secondary: noBlocks,
      // Beside `No blocks` (no block yet) the primary drops its icon and sub, so the how-to
      // keeps its room (LR-22); the Glimpse chip on your life shows what you take.
      primary: {
        label: BUTTON.confirmBlocks,
        icon: noBlocks ? undefined : '🛡',
        sub: noBlocks ? undefined : blocksSub(nBlocks, take),
        testId: 'confirm-blocks',
        onClick: () => {
          buzzFor('combat.block');
          act({ type: 'declareBlockers', player: me, blocks });
        },
      },
    };
  }

  // While a card is held, the phase bar says what releasing it will do.
  let bar = baseBar;
  if (dragCheck && dragDef) {
    if (!dragCheck.ok) bar = { ...baseBar, title: TITLE.cantPlay, hint: dragCheck.short ?? dragCheck.reason ?? '', tone: 'alert' };
    else if (dragAim) {
      // Name what is under the finger; alert when a harmful card is aimed at your own side.
      const hot = hotKey ? refFromKey(hotKey) : null;
      const yours =
        !!hot &&
        (hot.kind === 'player'
          ? hot.player === me
          : hot.kind === 'spirit'
            ? getSpiritViews(duel, me).some((v) => v.uid === hot.uid)
            : duel.bud.some((b) => b.id === hot.id && b.controller === me));
      const alarm = yours && targetPolarity(dragDef) !== 'helpful';
      bar = {
        ...baseBar,
        title: hot ? targetTitle(hot.kind === 'player' && hot.player === me ? 'YOU' : targetName(duel, hot, enemyName), alarm) : TITLE.pickTarget,
        hint: hot ? releaseToCast(dragDef.name) : dragAimTargets.length > 0 ? HINT.dropOnTarget : HINT.releaseThenTap,
        tone: alarm ? 'alert' : 'target',
      };
    } else {
      bar = {
        ...baseBar,
        title: dragDef.name,
        hint: dragView?.hover.kind === 'hand' ? HINT.dragUp : (DROP_LABEL[dragDef.type] ?? DROP_LABEL.rite),
        tone: 'mine',
      };
    }
  }
  const myExtra = duel.players.player.extraTurns;
  const badge = myExtra > 0 && !duel.winner ? { text: `⏳+${myExtra}`, label: `You will take ${myExtra === 1 ? 'an extra turn' : `${myExtra} extra turns`}` } : null;
  const liveMoment = enemyMoment(live);
  const beat = fx.beats.length > 0 ? fx.beats[0].kind : liveMoment && liveMoment !== 'step' ? liveMoment : null;
  const narrow = viewport.width <= 360;
  const enemyAdded = fx.buds.some((b) => b.kind === 'pulse');
  const budChip = (
    <>
      <BudChip rows={budRows} pulse={enemyAdded} compact={narrow} target={budTargets.size > 0} onOpen={() => setPanel('bud')} />
      <BudFxLayer buds={fx.buds} />
    </>
  );

  // ---- sizes -----------------------------------------------------------------
  const vh = viewport.height;
  const handW = Math.round(Math.max(60, Math.min(86, 64 + (vh - 640) * 0.1)));

  // ---- selected card sheet -----------------------------------------------------
  const selCard = sel ? hand.find((c) => c.uid === sel) : undefined;
  const selDef = selCard ? getCardDef(selCard.defId) : null;
  const selCheck = sel ? checkPlay(duel, sel) : null;
  // FC-19: the lifted preview (not while a card is held up to drag).
  const previewOpen = !!selDef && !!selCheck && !targetUid && !(dragView && dragView.phase !== 'land');
  // A refused card's preview shows its reason inline and raises no toast: tell the note layer,
  // so the Handsown note (5.11 item 3) fires on a tap too (P10-ALM-02).
  const refusedReason = previewOpen && selCheck && !selCheck.ok ? (selCheck.reason ?? null) : null;
  useEffect(() => {
    if (refusedReason) noteRefusal(refusedReason);
  }, [refusedReason, sel]);
  const energy = getEnergy(duel, me).total;
  const lifted =
    previewOpen && selDef && selCheck ? (
      <HandPreview
        def={selDef}
        check={selCheck}
        energy={energy}
        width={previewCardWidth(viewport, handW)}
        busy={staged}
        onPlay={onPlay}
        onClose={closePreview}
      />
    ) : null;

  const newShrines = new Set(fx.marks.filter((m) => m.cls === 'arrive').map((m) => m.uid));
  /** The stake prompt's payment preview: the sources the planner would exhaust, outlined (5.4d). */
  const paying = stakeM ? new Set(stakeM.sources) : undefined;
  const gauntletTotal = run.gauntlet.length || 8;
  // The wheel re-deals both hands: remount the hand so the new cards deal in.
  const lastWheel = useRef(0);
  const wheelNow = fx.vortex.length ? fx.vortex[fx.vortex.length - 1].id : 0;
  if (wheelNow > lastWheel.current) lastWheel.current = wheelNow;
  const ghostOk = dragView?.phase === 'land' ? true : !!(dragView && inHand(dragView.uid) && checkPlay(duel, dragView.uid).ok);
  const ghostReason = dragView && !ghostOk && inHand(dragView.uid) ? checkPlay(duel, dragView.uid).short : undefined;
  // FC-21: the drop label rides above the held card, so the finger never hides it.
  const ghostLabel = shrineDrop ? DROP_LABEL.shrine : fieldDrop?.label;
  const enemyTurn = live.active === 'enemy' && !live.winner && live.phase !== 'mulligan';
  const popSrc = popover ? spurSource(duel, popover.uid) : null;
  const popInfo = popover && popSrc ? spursOf(popSrc.def).find((x) => x.index === popover.option.index) : undefined;

  return (
    <div
      class={`screen screen-fixed duel-screen ${targetMode ? 'is-targeting' : ''} ${blockMode ? 'is-blocking' : ''} ${attackMode ? 'is-choosing-attack' : ''} ${dragView ? 'is-dragging-card' : ''} ${dragAim ? 'is-drag-aiming' : ''} ${staged ? 'is-staged' : ''} ${ff ? 'is-fast-forward' : ''}`}
      data-phase={phase}
      data-actor={actor ?? 'none'}
      data-active={duel.active}
      data-turn={duel.turn}
      data-anim-speed={speed}
      data-staged={staged ? 'true' : undefined}
      data-slip-in={stops.slipIn ? 'true' : undefined}
      data-till-dawn={stops.tillDawn ? 'true' : undefined}
      data-testid="duel-screen"
      data-idle={idle ? 'true' : undefined}
      data-alarm={alarm === 'off' ? undefined : alarm}
      data-settled={settled ? 'true' : undefined}
      data-settled-for={settled && !staged ? boardMark(live) : undefined}
      ref={screenRef}
    >
      {/* Shown only in short landscape windows (CSS), where the board can't fit. */}
      <div class="rotate-notice" role="status">
        <span class="rotate-notice-icon" aria-hidden="true">
          📱
        </span>
        <span>Turn your phone upright (or make the window taller) to keep playing.</span>
      </div>
      {barsIn && (
      <EnemyBar
        duel={duel}
        opponent={opponent}
        target={aimKeys.has('p:enemy')}
        hot={hotKey === 'p:enemy'}
        floats={fx.floats}
        flashes={fx.flashes}
        onPortrait={() => onPortrait('enemy')}
        onOpponent={() => setPanel('opponent')}
        recent={recent}
        onRecent={() => setPanel('log')}
        tillDawn={
          enemyTurn
            ? {
                on: stops.tillDawn,
                onTap: () => {
                  duelCue('ui.toggle');
                  actions.tillDawn();
                },
              }
            : null
        }
        glimpse={glimpse ? glimpseLifeText(glimpse.life.enemy) : undefined}
        viewportWidth={viewport.width}
        rolls={fx.rolls}
        finish={fx.finish[0] ?? null}
      />
      )}
      <div class="board" ref={boardRef}>
        <Playmat boardRef={boardRef} enemy={opponent.elements} player={matPlayer} />
        {rowsIn && <Ticker notices={fx.notices} onMore={() => setPanel('log')} />}
        {rowsIn && <TalismanRow owner="enemy" talismans={duel.players.enemy.talismans} marks={fx.marks} onOpen={onTalismanOpen} vw={viewport.width} />}
        {enemyFieldIn && (
        <Field
          owner="enemy"
          views={enemyViews}
          ghosts={fx.ghosts}
          marks={fx.marks}
          floats={fx.floats}
          uiFor={uiFor}
          onTap={onSpiritTap}
          emptyText={`${enemyName} has no spirits yet`}
          focus={blockMode ? combatAttackers : undefined}
        />
        )}
        {rowsIn && <BudFan rows={budRows} open={budTargets.size > 0} targets={budTargets} hot={hotKey} onTap={(id) => tryTarget({ kind: 'bud', id })} />}
        {rowsIn && (
        <PhaseBar
          budChip={budChip}
          dayDot={duel.phase === 'mulligan' ? null : model.dayDot}
          {...bar}
          badge={badge}
          beat={beat}
          wake={wake}
          banner={fx.banners.length ? fx.banners[fx.banners.length - 1] : null}
        />
        )}
        {playerFieldIn && (
        <Field
          owner="player"
          views={playerViews}
          ghosts={fx.ghosts}
          marks={fx.marks}
          floats={fx.floats}
          uiFor={uiFor}
          onTap={onSpiritTap}
          emptyText="Your spirits arrive here"
          drop={fieldDrop}
          onGem={onGem}
          focus={attackMode ? liveAttackers : undefined}
        />
        )}
        {rowsIn && (
        <TalismanRow
          owner="player"
          talismans={duel.players.player.talismans}
          marks={fx.marks}
          gems={aiming ? undefined : gems}
          onGem={onGem}
          onOpen={onTalismanOpen}
          paying={paying}
          vw={viewport.width}
        />
        )}
        <BlockLines boardRef={boardRef} pairs={pairs} attackerSide={duel.active === 'enemy' ? 'enemy' : 'player'} />
        {aimM && <AimBanner shake={aimShake} at={aimBannerAt(aimM.targets, new Set(duel.players.enemy.spirits.map((x) => x.uid)))} />}
        <TurnBanners fx={fx} />
      </div>
      {barsIn && (
        <ShrineRow duel={duel} newShrines={newShrines} floats={fx.floats} drop={shrineDrop ? (overBoard ? 'hot' : true) : false} paying={paying} vw={viewport.width} />
      )}
      {barsIn && (
      <PlayerBar
        duel={duel}
        target={aimKeys.has('p:player')}
        hot={hotKey === 'p:player'}
        glimpse={glimpse ? glimpseLifeText(glimpse.life.player) : undefined}
        lethal={lethal}
        floats={fx.floats}
        flashes={fx.flashes}
        onPortrait={() => onPortrait('player')}
        onFallen={() => setPanel('pile-player')}
        onLog={() => setPanel('log')}
        onMenu={() => setPanel('menu')}
        rolls={fx.rolls}
        finish={fx.finish[0] ?? null}
      />
      )}
      {lifted && <HandPreviewScrim onClose={closePreview} />}
      {handIn && (
      <Hand
        key={`hand-${lastWheel.current}`}
        preview={lifted}
        cards={handShown}
        cardWidth={handW}
        selected={sel}
        looks={looks}
        dimOthers={targetMode}
        onSelect={onHandSelect}
        dragUid={dragView && dragView.phase !== 'land' ? dragView.uid : null}
        onCardPointerDown={drag.onPointerDown}
        isDragging={drag.isDragging}
        redeal={lastWheel.current > 0}
        peek={drag.peek}
        viewportWidth={viewport.width}
        viewportHeight={viewport.height}
      />
      )}

      <div class="life-vignette" aria-hidden="true" data-testid="life-vignette" />
      <FxLayer fx={fx} held={heldSpot} onHold={setHeldSpot} />
      <div class="fx-fliers" ref={flyRef} aria-hidden="true" />
      <DragLayer drag={drag} ok={ghostOk} reason={ghostReason} label={ghostLabel} hot={shrineDrop ? overBoard : !!fieldDrop?.hot} />

      {recap && !live.winner && (
        <button
          type="button"
          class="slept-recap"
          data-testid="slept-recap"
          onClick={() => {
            setRecap(null);
            setPanel('log');
          }}
        >
          <Icon name="tillDawn" class="tint" /> {recap}
        </button>
      )}
      {popover && popSrc && (
        <SpurPopover
          def={popSrc.def}
          text={popInfo?.text ?? ''}
          anchor={popover.anchor}
          onClose={() => setPopover(null)}
          onSpur={() => startSpur(popover.uid, popover.option)}
        />
      )}

      {opening && (
        <OpeningOverlay
          opponent={opponent}
          duel={duel}
          position={run.position}
          total={gauntletTotal}
          viewport={viewport}
          onKeep={() => act({ type: 'keepHand', player: me })}
          onReplant={() => act({ type: 'mulligan', player: me })}
          onOpponent={() => setPanel('opponent')}
          faces={openingFaces}
        />
      )}
      {live.winner && showOver && (
        <GameOverOverlay
          won={live.winner === 'player'}
          opponent={opponent}
          rebirths={run.rebirths}
          result={duelResult(live, run)}
          onContinue={() => actions.finishDuel()}
        />
      )}

      {stakeM && <StakePrompt model={stakeM} />}
      {orderM && orderRows && (
        <OrderSheet model={orderM} rows={orderRows} onRows={setOrderRows} onConfirm={(ids) => act({ type: 'orderTriggers', player: me, ids })} />
      )}
      <RakeSheet
        state={duel}
        attacker={rakeFor && rakeable.includes(rakeFor) ? rakeFor : null}
        enemyName={enemyName}
        onClose={() => setRakeFor(null)}
        onConfirm={(attacker, split) => {
          act(rakeAction(attacker, split));
          setRakeFor(null);
        }}
      />
      <BudSheet
        open={panel === 'bud'}
        state={duel}
        enemyName={enemyName}
        targets={budTargets}
        onTarget={(id) => tryTarget({ kind: 'bud', id })}
        onClose={closePanel}
      />
      <LogSheet open={panel === 'log'} log={duel.log} onClose={closePanel} enemyName={enemyName} enemyGlyph={opponent.glyph} turn={duel.turn} />
      <MenuSheet open={panel === 'menu'} onClose={closePanel} turn={duel.turn} />
      <PileSheet open={panel === 'pile-player'} title="Your Fallen pile" cards={duel.players.player.graveyard} onClose={closePanel} />
      <PileSheet
        open={panel === 'pile-enemy'}
        title={`${enemyName}'s Fallen pile`}
        cards={duel.players.enemy.graveyard}
        onClose={closePanel}
      />
      <OpponentSheet
        open={panel === 'opponent'}
        opponent={opponent}
        duel={duel}
        onClose={closePanel}
        onFallen={() => setPanel('pile-enemy')}
      />
    </div>
  );
}
