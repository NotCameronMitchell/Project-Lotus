/**
 * The duel screen (DESIGN.md §9, plan 5.2–5.8). Portrait, top → bottom: enemy bar (with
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
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { REASONS, budView, canAttack, getCardDef, getEnergy, getLegalActions, getOpponentDef, getSpiritViews, whoMustAct } from '../../engine';
import type { Action, DuelState, OpponentDef, PlayerId, RunState, SpiritView, SpurOption, TargetRef } from '../../engine';
import { actions, getState, useStore } from '../store';
import { buzzFor, cue, haptics } from '../feel';
import { Button } from '../components/Button';
import { CardDetailSheet, showCardDetail, useCardDetailOpen } from '../components/CardDetailSheet';
import { useBackLayer } from '../backNav';
import { CostPips } from '../components/CostPips';
import { EnemyBar, PlayerBar, ShrineRow } from '../duel/Bars';
import { BudChip, BudFan } from '../duel/BudChip';
import { BudSheet } from '../duel/BudSheet';
import { BUTTON, DROP_LABEL, HINT, REASON_TEXT, SHORT, TITLE, blocksSub, incomingHint, lethalHowTo, powerHint, releaseToCast, tapATarget, targetTitle, whileYouSlept } from '../duel/copy';
import { SpurPopover } from '../duel/SpurPopover';
import { BlockLines } from '../duel/BlockLines';
import type { Pair } from '../duel/BlockLines';
import { useHandDrag } from '../duel/drag';
import type { DragHover, DragZones, DropResult, Rect } from '../duel/drag';
import { DragLayer } from '../duel/DragLayer';
import { Field } from '../duel/Field';
import type { SpiritUi } from '../duel/Field';
import { Hand } from '../duel/Hand';
import { TalismanRow } from '../duel/Talismans';
import { useAnimSpeed, useDuelFx, useEnemyDriver, useViewport, wakeStats } from '../duel/hooks';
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
  handLook,
  incomingDamage,
  isWake,
  pairColor,
  playAction,
  possibleBlockers,
  readyAttackers,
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
} from '../duel/logic';
import type { BarButton, BlockPlan, DropSpot, HandLook, SleptLog } from '../duel/logic';
import { AUTO_END_MS, END_TURN_ARM_MS, enemyMoment } from '../duel/pacing';
import type { SpotFx } from '../duel/fx';
import { BudFxLayer, FxLayer, GameOverOverlay, IntroOverlay, MulliganOverlay, TurnBanners } from '../duel/Overlays';
import { PhaseBar } from '../duel/PhaseBar';
import type { PhaseBarProps, PhaseButton } from '../duel/PhaseBar';
import { LogSheet, MenuSheet, OpponentSheet, PileSheet } from '../duel/Sheets';
import '../duel/duel.css';

type Panel = 'log' | 'menu' | 'pile-player' | 'pile-enemy' | 'opponent' | 'bud' | null;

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

export function DuelScreen() {
  const run = useStore((s) => s.run);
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
  const enemyName = opponent.name;
  const speed = useAnimSpeed(fast);
  const viewport = useViewport();
  const boardRef = useRef<HTMLDivElement>(null);

  // ---- local UI state ------------------------------------------------------
  const [introDone, setIntroDone] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [targeting, setTargeting] = useState<string | null>(null);
  /** A targeted Spur waiting for its target (5.7). */
  const [spurAim, setSpurAim] = useState<{ uid: string; index: number; targets: TargetRef[] } | null>(null);
  /** The Spur popover (5.7). */
  const [popover, setPopover] = useState<{ uid: string; option: SpurOption; anchor: { x: number; y: number } } | null>(null);
  const [attackers, setAttackers] = useState<string[]>([]);
  const [plan, setPlan] = useState<BlockPlan>(EMPTY_BLOCK_PLAN);
  const [panel, setPanel] = useState<Panel>(null);
  const [showOver, setShowOver] = useState(!!live.winner);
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

  // Set right before a card dragged onto the board is played: no spotlight for it (it lands visibly).
  const quietFx = useRef(false);
  const { fx, busyUntil, gameOverAt, stage } = useDuelFx(live, ff ? speed / 3 : speed, enemyName, quietFx);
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
  const targetUid = inHand(targeting) ? targeting : null;
  const targetCheck = targetUid ? checkPlay(duel, targetUid) : null;
  const cardTargetKeys = targetCheck?.ok ? targetCheck.targets.map(refKey) : [];
  const targetKeys = new Set(spurAim ? spurAim.targets.map(refKey) : cardTargetKeys);
  const targetMode = (!!targetUid || !!spurAim) && targetKeys.size > 0;

  // Reset selection modes when the step moves on; a drag or aim is cancelled only when
  // the player isn't the one acting (5.5), or a choice of theirs opened.
  const stepKey = stepKeyOf(duel);
  useEffect(() => {
    setAttackers([]);
    setPlan(EMPTY_BLOCK_PLAN);
    setArmedUntil(0);
    if (stepCancelsDrag(duel)) {
      setTargeting(null);
      setSpurAim(null);
      setPopover(null);
      drag.cancel();
    }
  }, [stepKey]);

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

  const showIntro = phase === 'mulligan' && !introDone;
  const detailOpen = useCardDetailOpen();
  // The enemy waits while the player reads something (any sheet or menu is open),
  // so nothing happens unseen behind it.
  const anySheet = panel !== null || detailOpen || (inHand(selected) && !targetUid) || popover !== null;
  useEnemyDriver({
    duel: live,
    style: opponent.aiStyle,
    fast,
    fastForward: ffRef,
    busyUntil,
    paused: screen !== 'run' || anySheet || showIntro || heldSpot !== null,
    onApplied: (prev, next) => {
      // A wake (5.1): a title saying why (the bar), `budding.alert`, an Android haptic, and a
      // visual pulse (an iPhone allows haptics only inside your own tap). Never under Till dawn.
      if (!isWake(prev, next) || getState().stops.tillDawn) return;
      cue('budding.alert');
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

  // ---- actions -------------------------------------------------------------
  // Ignore stray taps once it is no longer the player's move (e.g. a double tap on End turn),
  // and while a beat plays the staged moment.
  const act = (a: Action): DuelState | null => {
    const cur = getState().run?.duel;
    if (stagedRef.current || !cur || cur.winner || whoMustAct(cur) !== me) return null;
    return actions.duelAction(a);
  };

  const castAt = (uid: string, target?: TargetRef) => {
    const res = act(playAction(duel, uid, target));
    setTargeting(null);
    setSelected(null);
    return res;
  };

  const doSpur = (uid: string, index: number, target?: TargetRef) => {
    const res = act(target ? { type: 'spur', player: me, uid, index, target } : { type: 'spur', player: me, uid, index });
    setSpurAim(null);
    setPopover(null);
    return res;
  };

  /** The `Spur` button (popover or details): use it, or aim it (5.7). */
  const startSpur = (uid: string, option: SpurOption) => {
    setPopover(null);
    setSelected(null);
    setTargeting(null);
    if (option.targets.length === 0) {
      doSpur(uid, option.index);
      return;
    }
    setSpurAim({ uid, index: option.index, targets: option.targets });
  };

  const gems = spurGems(duel);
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

  const onHandSelect = (uid: string) => {
    if (targetUid || spurAim) {
      setTargeting(null);
      setSpurAim(null);
      if (uid === targetUid) {
        setSelected(null);
        return;
      }
    }
    setSelected(uid);
  };

  const tryTarget = (ref: TargetRef): boolean => {
    if (!targetMode) return false;
    if (!targetKeys.has(refKey(ref))) {
      actions.showToast(SHORT.invalidTarget);
      return true;
    }
    if (spurAim) doSpur(spurAim.uid, spurAim.index, ref);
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
      if (attackers.includes(uid)) {
        setAttackers(attackers.filter((a) => a !== uid));
        return;
      }
      const reason = attackBlockedReason(duel, uid);
      if (reason) actions.showToast(reason);
      else setAttackers([...attackers, uid]);
      return;
    }
    if (blockMode) {
      const res = tapForBlock(duel, { ...plan, blocks: sanitizeBlocks(duel, plan.blocks) }, uid, owner === me);
      if (res.error) actions.showToast(res.error);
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
        return back;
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
        quietFx.current = def.type === 'spirit' || def.type === 'talisman';
        const res = act(d.action);
        if (!res) {
          quietFx.current = false;
          return back;
        }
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
  const fieldDrop =
    dragCheck?.ok && dragDef
      ? dragAim
        ? overBoard
          ? { label: dragCheck.autoTarget ? DROP_LABEL.rite : HINT.releaseThenTap, hot: true }
          : null
        : { label: DROP_LABEL[dragDef.type] ?? DROP_LABEL.rite, hot: overBoard }
      : null;
  const budTargets = new Set([...aimKeys].filter((k) => k.startsWith('b:')));

  // ---- derived view data -----------------------------------------------------
  const looks = new Map<string, HandLook>(hand.map((c) => [c.uid, handLook(duel, c.uid)]));
  const liveAttackers = attackMode ? attackers.filter((u) => canAttack(duel, u)) : [];
  const blocks = blockMode ? sanitizeBlocks(duel, plan.blocks) : {};
  const blockers = blockMode ? possibleBlockers(duel) : [];
  const incoming = blockMode ? incomingDamage(duel, blocks) : null;
  const combatAttackers = duel.combat?.attackers ?? [];
  const budRows = budView(duel);

  const enemyViews = getSpiritViews(duel, 'enemy');
  const playerViews = getSpiritViews(duel, me);
  const attackPower = liveAttackers.reduce((n, u) => n + (playerViews.find((v) => v.uid === u)?.power ?? 0), 0);

  const uiFor = (v: SpiritView): SpiritUi => {
    const ui: SpiritUi = {};
    ui.sleepy = v.arrivedThisTurn && !v.keywords.includes('swift') && v.owner === duel.active && phase !== 'ended';
    const atkIdx = combatAttackers.indexOf(v.uid);
    if (atkIdx >= 0 && (phase === 'declareBlockers' || phase === 'declareAttackers' || phase === 'brink')) {
      ui.attacking = true;
      ui.pair = { n: atkIdx + 1, color: pairColor(atkIdx), role: 'attacker' };
    }
    if (v.owner === me && !aiming && !attackMode && !blockMode) {
      const gem = gems.get(v.uid);
      if (gem) ui.gem = gem.state;
    }
    if (aiming) {
      ui.target = aimKeys.has(`s:${v.uid}`);
      ui.hot = ui.target && hotKey === `s:${v.uid}`;
      ui.dim = !ui.target;
      return ui;
    }
    if (attackMode && v.owner === me) {
      const can = canAttack(duel, v.uid);
      ui.selected = liveAttackers.includes(v.uid);
      ui.attacking = ui.selected;
      ui.selectable = can && !ui.selected;
      ui.dim = !can;
    }
    if (blockMode) {
      if (v.owner === 'enemy') {
        if (atkIdx >= 0) {
          ui.selected = plan.pendingAttacker === v.uid;
          ui.selectable = !!plan.pendingBlocker && !ui.selected;
        } else ui.dim = true;
      } else {
        const a = blocks[v.uid];
        if (a !== undefined) {
          const i = combatAttackers.indexOf(a);
          ui.pair = { n: i + 1, color: pairColor(i), role: 'blocker' };
        }
        ui.selected = plan.pendingBlocker === v.uid;
        ui.selectable = blockers.includes(v.uid) && !ui.selected && a === undefined;
        ui.dim = !blockers.includes(v.uid);
      }
    }
    return ui;
  };

  const pairs: Pair[] = blockMode
    ? Object.entries(blocks).map(([b, a]) => ({ attacker: a, blocker: b, color: pairColor(combatAttackers.indexOf(a)) }))
    : [];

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
  const ringOn =
    settings.autoEnd &&
    !staged &&
    !anySheet &&
    !dragView &&
    !targetMode &&
    !showIntro &&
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
  const model = barModel({ state: duel, enemyName, slipIn: stops.slipIn });
  const toButton = (b: BarButton, main: boolean): PhaseButton => {
    switch (b.action) {
      case 'pass':
        return { label: b.label, onClick: () => act({ type: 'pass', player: me }) };
      case 'goToCombat':
        return { label: b.label, icon: '⚔', onClick: () => act({ type: 'goToCombat', player: me }) };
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
        return { label: b.label, icon: '✋', pressed: b.pressed, onClick: () => actions.slipIn(!getState().stops.slipIn), testId: 'slip-in' };
      case 'keepHand':
        return { label: b.label, onClick: () => act({ type: 'keepHand', player: me }) };
      case 'finish':
        return { label: b.label, onClick: () => (showOver ? actions.finishDuel() : setShowOver(true)) };
      case 'choice': {
        // WP-01's shim (until WP-08): Continue sends the choice's "nothing new" answer (R-P10).
        const legal = getLegalActions(live, me);
        const last = legal.length > 0 ? legal[legal.length - 1] : null;
        return { label: b.label, disabled: !last || staged, onClick: () => last && act(last) };
      }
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
    tone: model.tone,
    primary: toButton(model.primary, true),
    secondary: model.secondary ? toButton(model.secondary, false) : null,
    thinking: model.thinking,
  };
  if (!staged && targetMode) {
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
    const all = readyAttackers(duel, me);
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
        onClick: () => act({ type: 'declareAttackers', player: me, attackers: liveAttackers }),
      },
    };
  } else if (!staged && blockMode && incoming) {
    const life = duel.players.player.life;
    const nBlocks = Object.keys(blocks).length;
    const lethal = incoming.total >= life;
    // Before the first block, say how to block (the damage is on the button: "take N").
    const howTo = nBlocks === 0 && blockers.length > 0;
    const hint = plan.pendingBlocker
      ? HINT.blockNow
      : plan.pendingAttacker
        ? HINT.blockPick
        : incoming.total > 0
          ? lethal
            ? howTo
              ? lethalHowTo
              : incomingHint(incoming.total, true)
            : howTo
              ? HINT.blockHow
              : incomingHint(incoming.total, false)
          : HINT.allBlocked;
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
      primary: {
        label: BUTTON.confirmBlocks,
        icon: '🛡',
        sub: blocksSub(nBlocks, incoming.total),
        testId: 'confirm-blocks',
        onClick: () => act({ type: 'declareBlockers', player: me, blocks }),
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
  const sheetOpen = !!selDef && !targetUid;
  const energy = getEnergy(duel, me).total;

  const playFooter = selDef && selCheck && (
    <div class="play-foot">
      {selDef.type !== 'shrine' && (
        <div class="play-cost small muted">
          <span>Cost</span>
          <CostPips cost={selDef.cost} size="md" showZero />
          <span class="faint">· {energy} energy ready</span>
        </div>
      )}
      {!selCheck.ok && selCheck.reason && <div class="play-reason">{selCheck.reason}</div>}
      <div class="row gap-sm">
        <Button variant="ghost" onClick={() => setSelected(null)}>
          {BUTTON.close}
        </Button>
        <Button variant="primary" block disabled={!selCheck.ok || staged} onClick={onPlay} data-testid="play-card">
          {selCheck.kind === 'shrine' ? 'Play shrine' : selCheck.needsChoice && !selCheck.autoTarget ? 'Play · choose target' : BUTTON.play}
        </Button>
      </div>
    </div>
  );

  const newShrines = new Set(fx.marks.filter((m) => m.cls === 'arrive').map((m) => m.uid));
  const gauntletTotal = run.gauntlet.length || 8;
  // The wheel re-deals both hands: remount the hand so the new cards deal in.
  const lastWheel = useRef(0);
  const wheelNow = fx.vortex.length ? fx.vortex[fx.vortex.length - 1].id : 0;
  if (wheelNow > lastWheel.current) lastWheel.current = wheelNow;
  const ghostOk = dragView?.phase === 'land' ? true : !!(dragView && inHand(dragView.uid) && checkPlay(duel, dragView.uid).ok);
  const ghostReason = dragView && !ghostOk && inHand(dragView.uid) ? checkPlay(duel, dragView.uid).short : undefined;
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
    >
      {/* Shown only in short landscape windows (CSS), where the board can't fit. */}
      <div class="rotate-notice" role="status">
        <span class="rotate-notice-icon" aria-hidden="true">
          📱
        </span>
        <span>Turn your phone upright (or make the window taller) to keep playing.</span>
      </div>
      <EnemyBar
        duel={duel}
        opponent={opponent}
        target={aimKeys.has('p:enemy')}
        hot={hotKey === 'p:enemy'}
        floats={fx.floats}
        flashes={fx.flashes}
        onPortrait={() => onPortrait('enemy')}
        onFallen={() => setPanel('pile-enemy')}
        tillDawn={enemyTurn ? { on: stops.tillDawn, onTap: () => actions.tillDawn() } : null}
      />
      <div class="board" ref={boardRef}>
        <TalismanRow owner="enemy" talismans={duel.players.enemy.talismans} marks={fx.marks} onOpen={onTalismanOpen} />
        <Field
          owner="enemy"
          views={enemyViews}
          ghosts={fx.ghosts}
          marks={fx.marks}
          floats={fx.floats}
          uiFor={uiFor}
          onTap={onSpiritTap}
          emptyText={`${enemyName} has no spirits yet`}
        />
        <BudFan rows={budRows} open={budTargets.size > 0} targets={budTargets} hot={hotKey} onTap={(id) => tryTarget({ kind: 'bud', id })} />
        <PhaseBar budChip={budChip} dayDot={duel.phase === 'mulligan' ? null : model.dayDot} {...bar} badge={badge} beat={beat} wake={wake} />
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
        />
        <TalismanRow
          owner="player"
          talismans={duel.players.player.talismans}
          marks={fx.marks}
          gems={aiming || attackMode || blockMode ? undefined : gems}
          onGem={onGem}
          onOpen={onTalismanOpen}
        />
        <BlockLines boardRef={boardRef} pairs={pairs} attackerSide="enemy" />
        <TurnBanners fx={fx} />
      </div>
      <ShrineRow duel={duel} newShrines={newShrines} floats={fx.floats} drop={!!dragCheck?.ok && dragDef?.type === 'shrine'} />
      <PlayerBar
        duel={duel}
        target={aimKeys.has('p:player')}
        hot={hotKey === 'p:player'}
        incoming={incoming?.total}
        floats={fx.floats}
        flashes={fx.flashes}
        onPortrait={() => onPortrait('player')}
        onFallen={() => setPanel('pile-player')}
        onLog={() => setPanel('log')}
        onMenu={() => setPanel('menu')}
      />
      <Hand
        key={`hand-${lastWheel.current}`}
        cards={hand}
        cardWidth={handW}
        selected={sel}
        looks={looks}
        dimOthers={targetMode}
        onSelect={onHandSelect}
        dragUid={dragView && dragView.phase !== 'land' ? dragView.uid : null}
        onCardPointerDown={drag.onPointerDown}
        isDragging={drag.isDragging}
        redeal={lastWheel.current > 0}
      />

      <FxLayer fx={fx} held={heldSpot} onHold={setHeldSpot} />
      <DragLayer drag={drag} ok={ghostOk} reason={ghostReason} />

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
          🌙 {recap}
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

      {showIntro && (
        <IntroOverlay opponent={opponent} duel={duel} position={run.position} total={gauntletTotal} onBegin={() => setIntroDone(true)} />
      )}
      {phase === 'mulligan' && introDone && (
        <MulliganOverlay
          duel={duel}
          viewport={viewport}
          onKeep={() => act({ type: 'keepHand', player: me })}
          onMulligan={() => act({ type: 'mulligan', player: me })}
        />
      )}
      {live.winner && showOver && (
        <GameOverOverlay won={live.winner === 'player'} opponent={opponent} rebirths={run.rebirths} onContinue={() => actions.finishDuel()} />
      )}

      <CardDetailSheet
        card={selDef}
        open={sheetOpen}
        onClose={() => setSelected(null)}
        actions={playFooter}
        compact
        cardWidth={Math.max(150, Math.min(220, Math.round(vh * 0.28)))}
      />
      <BudSheet
        open={panel === 'bud'}
        rows={budRows}
        targets={budTargets}
        onTarget={(id) => tryTarget({ kind: 'bud', id })}
        onClose={() => setPanel(null)}
      />
      <LogSheet open={panel === 'log'} log={duel.log} onClose={() => setPanel(null)} enemyName={enemyName} turn={duel.turn} />
      <MenuSheet open={panel === 'menu'} onClose={() => setPanel(null)} turn={duel.turn} />
      <PileSheet open={panel === 'pile-player'} title="Your Fallen pile" cards={duel.players.player.graveyard} onClose={() => setPanel(null)} />
      <PileSheet
        open={panel === 'pile-enemy'}
        title={`${enemyName}'s Fallen pile`}
        cards={duel.players.enemy.graveyard}
        onClose={() => setPanel(null)}
      />
      <OpponentSheet
        open={panel === 'opponent'}
        opponent={opponent}
        duel={duel}
        onClose={() => setPanel(null)}
        onFallen={() => setPanel('pile-enemy')}
      />
    </div>
  );
}
