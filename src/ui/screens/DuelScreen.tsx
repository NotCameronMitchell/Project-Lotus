/**
 * The duel screen (DESIGN.md §9). Portrait, top → bottom: enemy bar, enemy
 * battlefield, phase bar (+ the one big contextual button), your battlefield,
 * your shrines, your bar, your hand.
 *
 * All game changes go through actions.duelAction (engine actions). Local UI
 * state covers selection modes only (selected card, targeting, attackers,
 * block plan), so a reload mid-duel resumes from the saved run — including
 * mid enemy turn (the AI driver picks up) and mid blocking.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  canAttack,
  getCardDef,
  getCastableCards,
  getEnergy,
  getLegalActions,
  getOpponentDef,
  getPlayableShrines,
  getSpiritViews,
  whoMustAct,
} from '../../engine';
import type { Action, DuelState, OpponentDef, PlayerId, RunState, SpiritView, TargetRef } from '../../engine';
import { actions, getState, useStore } from '../store';
import { Button } from '../components/Button';
import { CardDetailSheet, showCardDetail, useCardDetailOpen } from '../components/CardDetailSheet';
import { useBackLayer } from '../backNav';
import { CostPips } from '../components/CostPips';
import { EnemyBar, PlayerBar, ShrineRow } from '../duel/Bars';
import { BlockLines } from '../duel/BlockLines';
import type { Pair } from '../duel/BlockLines';
import { useHandDrag } from '../duel/drag';
import type { DragHover, DragZones, DropResult, Rect } from '../duel/drag';
import { DragLayer } from '../duel/DragLayer';
import { Field } from '../duel/Field';
import type { SpiritUi } from '../duel/Field';
import { Hand } from '../duel/Hand';
import { TalismanRow } from '../duel/Talismans';
import { useAnimSpeed, useDuelFx, useEnemyDriver, useViewport } from '../duel/hooks';
import {
  EMPTY_BLOCK_PLAN,
  attackBlockedReason,
  budItemName,
  checkPlay,
  decideDrop,
  dragTargets,
  incomingDamage,
  pairColor,
  phaseLabel,
  playAction,
  possibleBlockers,
  readyAttackers,
  refKey,
  sanitizeBlocks,
  tapForBlock,
  targetName,
  targetPolarity,
} from '../duel/logic';
import type { BlockPlan, DropSpot } from '../duel/logic';
import { FxLayer, GameOverOverlay, IntroOverlay, MulliganOverlay, TurnBanners } from '../duel/Overlays';
import { PhaseBar } from '../duel/PhaseBar';
import type { PhaseBarProps, PhaseButton } from '../duel/PhaseBar';
import { LogSheet, MenuSheet, OpponentSheet, PileSheet } from '../duel/Sheets';
import '../duel/duel.css';

type Panel = 'log' | 'menu' | 'pile-player' | 'pile-enemy' | 'opponent' | null;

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
  // Budding items get a tile with the Bud UI (WP-06); until then they have none.
  if (ref.kind === 'bud') return null;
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

const DROP_LABEL: Record<string, string> = {
  spirit: 'Release to summon',
  talisman: 'Release to place',
  shrine: 'Release to play the shrine',
  rite: 'Release to cast',
};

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

function DuelBoard({ run, duel }: { run: RunState; duel: DuelState }) {
  const fast = useStore((s) => s.meta.settings.fastAnimations);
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
  const [attackers, setAttackers] = useState<string[]>([]);
  const [plan, setPlan] = useState<BlockPlan>(EMPTY_BLOCK_PLAN);
  const [panel, setPanel] = useState<Panel>(null);
  const [showOver, setShowOver] = useState(!!duel.winner);

  // Set right before a card dragged onto the board is played: no spotlight for it (it lands visibly).
  const quietFx = useRef(false);
  const { fx, busyUntil, gameOverAt } = useDuelFx(duel, speed, enemyName, quietFx);

  const actor = whoMustAct(duel);
  const phase = duel.phase;
  const me: PlayerId = 'player';
  const myMain = actor === me && duel.active === me && (phase === 'main1' || phase === 'main2');
  const attackMode = actor === me && duel.active === me && phase === 'declareAttackers';
  const blockMode = actor === me && duel.active === 'enemy' && phase === 'declareBlockers';
  const hand = duel.players.player.hand;
  const inHand = (uid: string | null) => !!uid && hand.some((c) => c.uid === uid);
  const sel = inHand(selected) ? selected : null;
  const targetUid = myMain && inHand(targeting) ? targeting : null;
  const targetCheck = targetUid ? checkPlay(duel, targetUid) : null;
  const targetKeys = new Set(targetCheck?.ok ? targetCheck.targets.map(refKey) : []);
  const targetMode = !!targetUid && targetKeys.size > 0;

  // Reset selection modes whenever the turn/phase moves on.
  const stepKey = `${duel.turn}:${duel.active}:${phase}`;
  useEffect(() => {
    setAttackers([]);
    setPlan(EMPTY_BLOCK_PLAN);
    if (phase !== 'main1' && phase !== 'main2') setTargeting(null);
    // A new step (e.g. the enemy's turn begins): drop whatever card is held.
    drag.cancel();
  }, [stepKey]);

  // Game over: let the final effects play, then show the overlay.
  useEffect(() => {
    if (!duel.winner) {
      setShowOver(false);
      return undefined;
    }
    if (showOver) return undefined;
    const wait = gameOverAt !== null ? Math.max(0, gameOverAt - Date.now()) : Math.round(500 * speed);
    const t = setTimeout(() => setShowOver(true), wait);
    return () => clearTimeout(t);
  }, [duel.winner, gameOverAt]);

  // Enemy turns: the AI acts one step at a time.
  const stepMs = Math.round((fast ? 250 : 700) * (speed < 0.5 ? 0.6 : 1));
  const showIntro = phase === 'mulligan' && !introDone;
  const detailOpen = useCardDetailOpen();
  // The enemy waits while the player reads something (any sheet or menu is open),
  // so nothing happens unseen behind it.
  const anySheet = panel !== null || detailOpen || (inHand(selected) && !targetUid);
  useEnemyDriver({
    duel,
    style: opponent.aiStyle,
    stepMs,
    busyUntil,
    paused: screen !== 'run' || anySheet || showIntro,
  });

  // Android back / browser Back (when no sheet is open): cancel targeting, else open the menu.
  useBackLayer(true, () => {
    if (targetUid) {
      setTargeting(null);
      return;
    }
    if (duel.winner) return;
    setPanel('menu');
  });

  // ---- actions -------------------------------------------------------------
  // Ignore stray taps once it is no longer the player's move (e.g. a double tap on End turn).
  const act = (a: Action): DuelState | null => {
    const cur = getState().run?.duel;
    if (!cur || cur.winner || whoMustAct(cur) !== me) return null;
    return actions.duelAction(a);
  };

  const castAt = (uid: string, target?: TargetRef) => {
    const res = act(playAction(duel, uid, target));
    setTargeting(null);
    setSelected(null);
    return res;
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
    if (targetUid) {
      setTargeting(null);
      if (uid === targetUid) {
        setSelected(null);
        return;
      }
    }
    setSelected(uid);
  };

  const tryTarget = (ref: TargetRef): boolean => {
    if (!targetUid) return false;
    if (targetKeys.has(refKey(ref))) {
      castAt(targetUid, ref);
    } else {
      actions.showToast('Not a valid target: tap a glowing one, or Cancel.');
    }
    return true;
  };

  const onSpiritTap = (uid: string, owner: PlayerId) => {
    if (targetMode) {
      tryTarget({ kind: 'spirit', uid });
      return;
    }
    if (attackMode) {
      if (owner !== me) {
        actions.showToast('Tap your own spirits to choose attackers.');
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
    // No mode: tap shows the spirit's details.
    const v = getSpiritViews(duel, owner).find((s) => s.uid === uid);
    if (v) showCardDetail(v.def, { power: v.power, toughness: v.toughness, damage: v.damage, keywords: v.keywords });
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
    const spot: DropSpot =
      hover.kind === 'hand' ? { kind: 'hand' } : hover.kind === 'target' ? { kind: 'target', ref: refFromKey(hover.key) } : { kind: 'board' };
    const d = decideDrop(cur, uid, spot);
    switch (d.kind) {
      case 'cancel':
        return back;
      case 'reject':
        actions.showToast(d.reason);
        return back;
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
      setSelected(null);
    },
    onDrop: dropCard,
  });
  const dragView = drag.view;
  // The held card left the hand some other way (or the duel ended): let go of it.
  useEffect(() => {
    if (dragView?.phase === 'drag' && (!inHand(dragView.uid) || duel.winner)) drag.cancel();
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
          ? { label: dragCheck.autoTarget ? 'Release to cast' : 'Release, then tap a target', hot: true }
          : null
        : { label: DROP_LABEL[dragDef.type] ?? 'Release to play', hot: overBoard }
      : null;

  // ---- derived view data -----------------------------------------------------
  const castable = myMain ? getCastableCards(duel, me) : [];
  const shrinesPlayable = myMain ? getPlayableShrines(duel, me) : [];
  const playable = new Set([...castable, ...shrinesPlayable]);
  const ready = actor === me && duel.active === me && phase === 'main1' ? readyAttackers(duel, me) : [];
  const liveAttackers = attackMode ? attackers.filter((u) => canAttack(duel, u)) : [];
  const blocks = blockMode ? sanitizeBlocks(duel, plan.blocks) : {};
  const blockers = blockMode ? possibleBlockers(duel) : [];
  const incoming = blockMode ? incomingDamage(duel, blocks) : null;
  const combatAttackers = duel.combat?.attackers ?? [];

  const enemyViews = getSpiritViews(duel, 'enemy');
  const playerViews = getSpiritViews(duel, me);
  const attackPower = liveAttackers.reduce((n, u) => n + (playerViews.find((v) => v.uid === u)?.power ?? 0), 0);

  const uiFor = (v: SpiritView): SpiritUi => {
    const ui: SpiritUi = {};
    ui.sleepy = v.arrivedThisTurn && !v.keywords.includes('swift') && v.owner === duel.active && phase !== 'ended';
    const atkIdx = combatAttackers.indexOf(v.uid);
    if (atkIdx >= 0 && (phase === 'declareBlockers' || phase === 'declareAttackers')) {
      ui.attacking = true;
      ui.pair = { n: atkIdx + 1, color: pairColor(atkIdx), role: 'attacker' };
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

  // ---- phase bar -------------------------------------------------------------
  const baseBar = ((): Omit<PhaseBarProps, 'turn'> => {
    const wait: PhaseButton = { label: 'Enemy turn…', disabled: true, variant: 'secondary' };
    if (duel.winner || phase === 'ended') {
      const won = duel.winner === 'player';
      return {
        title: won ? 'Victory!' : 'Defeat',
        hint: won ? `${enemyName} is beaten` : 'The duel is lost',
        tone: won ? 'mine' : 'alert',
        primary: { label: 'Continue', onClick: () => (showOver ? actions.finishDuel() : setShowOver(true)) },
      };
    }
    if (phase === 'mulligan') {
      return {
        title: 'Opening hand',
        hint: 'Keep it or mulligan',
        tone: 'mine',
        primary: { label: 'Keep hand', onClick: () => act({ type: 'keepHand', player: me }) },
      };
    }
    // Minimal surfaces (WP-01) until WP-06 and WP-08 build the real ones. Both use the
    // primary button (testid `main-action`), which the smoke bots tap: `Continue` sends a
    // choice's "nothing new" answer (the last legal action, R-P10), `Unfurl` passes.
    const choice = duel.choices[0];
    if (choice?.player === me) {
      const legal = getLegalActions(duel, me);
      const last = legal.length > 0 ? legal[legal.length - 1] : null;
      return {
        title: choice.kind === 'order' ? 'Which unfurls first?' : choice.kind === 'aim' ? 'Its target is gone' : `Stake ${choice.amount}?`,
        hint: choice.kind === 'stake' ? "Continue: don't stake" : 'Continue keeps the suggested choice',
        tone: 'mine',
        primary: { label: 'Continue', disabled: !last, onClick: () => last && act(last) },
      };
    }
    if (!choice && duel.priority === me) {
      const top = duel.bud[duel.bud.length - 1];
      return {
        title: top ? `Budding · ${budItemName(top)}` : phaseLabel(phase),
        hint: top ? 'Unfurl to let it happen' : 'Your say',
        tone: 'mine',
        primary: { label: 'Unfurl', onClick: () => act({ type: 'pass', player: me }) },
      };
    }
    if (targetMode && targetUid) {
      const name = getCardDef(hand.find((c) => c.uid === targetUid)!.defId).name;
      return {
        title: 'Choose a target',
        hint: `${name}: tap a target`,
        tone: 'target',
        primary: {
          label: 'Cancel',
          variant: 'secondary',
          onClick: () => {
            setTargeting(null);
            setSelected(null);
          },
        },
      };
    }
    if (actor === 'enemy') {
      if (phase === 'declareBlockers') {
        return { title: `${enemyName} blocks`, hint: 'Choosing blockers…', tone: 'theirs', primary: wait, thinking: true };
      }
      return {
        title: `${enemyName}'s turn`,
        hint: phase === 'declareAttackers' ? 'Choosing attackers…' : phaseLabel(phase),
        tone: 'theirs',
        primary: wait,
        thinking: true,
      };
    }
    if (attackMode) {
      const n = liveAttackers.length;
      const all = readyAttackers(duel, me);
      return {
        title: 'Attack',
        hint: n > 0 ? `${attackPower} power` : all.length ? 'Tap ready spirits' : 'No spirit can attack',
        tone: 'mine',
        wide: true,
        secondary: { label: 'Skip', onClick: () => act({ type: 'declareAttackers', player: me, attackers: [] }), testId: 'skip-attack' },
        primary: {
          label: `Confirm attack (${n})`,
          disabled: n === 0,
          onClick: () => act({ type: 'declareAttackers', player: me, attackers: liveAttackers }),
        },
      };
    }
    if (blockMode && incoming) {
      const life = duel.players.player.life;
      const nBlocks = Object.keys(blocks).length;
      const lethal = incoming.total >= life;
      // Before the first block, say how to block (the damage is on the button: "take N").
      const howTo = nBlocks === 0 && blockers.length > 0;
      const hint = plan.pendingBlocker
        ? 'Now tap an attacker to block'
        : plan.pendingAttacker
          ? 'Now tap your spirit to block it'
          : incoming.total > 0
            ? lethal
              ? howTo
                ? 'Lethal! Tap your spirit, then an attacker'
                : `Lethal! ${incoming.total} incoming`
              : howTo
                ? 'Tap your spirit, then an attacker'
                : `${incoming.total} damage incoming`
            : 'All damage blocked';
      return {
        title: blockers.length ? 'Block' : 'Incoming attack',
        hint,
        tone: lethal ? 'alert' : 'mine',
        primary: {
          label: 'Confirm blocks',
          icon: '🛡',
          sub: `${nBlocks} block${nBlocks === 1 ? '' : 's'} · take ${incoming.total}`,
          onClick: () => act({ type: 'declareBlockers', player: me, blocks }),
        },
      };
    }
    // My main phases.
    const hint =
      shrinesPlayable.length > 0
        ? castable.length > 0
          ? 'Play a shrine and cast'
          : 'You can play a shrine'
        : castable.length > 0
          ? `${castable.length} card${castable.length === 1 ? '' : 's'} ready to cast`
          : ready.length > 0
            ? 'Attack or end your turn'
            : 'Nothing left to play';
    const endTurn: PhaseButton = { label: 'End turn', onClick: () => act({ type: 'endTurn', player: me }) };
    if (phase === 'main1' && ready.length > 0) {
      const n = castable.length + shrinesPlayable.length;
      return {
        title: 'Your turn',
        hint: n > 0 ? `${n} card${n === 1 ? '' : 's'} playable` : 'Attack or end turn',
        tone: 'mine',
        secondary: { ...endTurn, testId: 'end-turn' },
        primary: { label: 'Attack', icon: '⚔', onClick: () => act({ type: 'goToCombat', player: me }) },
      };
    }
    return {
      title: phase === 'main2' ? 'Your turn · after combat' : 'Your turn',
      hint,
      tone: 'mine',
      primary: { ...endTurn, variant: castable.length || shrinesPlayable.length ? 'secondary' : 'primary' },
    };
  })();

  // While a card is held, the phase bar says what releasing it will do.
  let bar = baseBar;
  if (dragCheck && dragDef) {
    if (!dragCheck.ok) bar = { ...baseBar, title: "Can't play", hint: dragCheck.short ?? dragCheck.reason ?? '', tone: 'alert' };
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
        title: hot ? `${alarm ? '⚠ ' : ''}Target: ${hot.kind === 'player' && hot.player === me ? 'YOU' : targetName(duel, hot, enemyName)}` : 'Pick a target',
        hint: hot ? `Release to cast ${dragDef.name}` : dragAimTargets.length > 0 ? 'Drop it on a glowing target' : 'Release, then tap a target',
        tone: alarm ? 'alert' : 'target',
      };
    } else {
      bar = {
        ...baseBar,
        title: dragDef.name,
        hint: dragView?.hover.kind === 'hand' ? 'Drag it up onto the board' : (DROP_LABEL[dragDef.type] ?? 'Release to play'),
        tone: 'mine',
      };
    }
  }
  const myExtra = duel.players.player.extraTurns;
  const badge = myExtra > 0 && !duel.winner ? { text: `⏳+${myExtra}`, label: `You will take ${myExtra === 1 ? 'an extra turn' : `${myExtra} extra turns`}` } : null;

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
          Close
        </Button>
        <Button variant="primary" block disabled={!selCheck.ok} onClick={onPlay} data-testid="play-card">
          {selCheck.kind === 'shrine' ? 'Play shrine' : selCheck.needsChoice && !selCheck.autoTarget ? 'Play · choose target' : 'Play'}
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

  return (
    <div
      class={`screen screen-fixed duel-screen ${targetMode ? 'is-targeting' : ''} ${blockMode ? 'is-blocking' : ''} ${attackMode ? 'is-choosing-attack' : ''} ${dragView ? 'is-dragging-card' : ''} ${dragAim ? 'is-drag-aiming' : ''}`}
      data-phase={phase}
      data-actor={actor ?? 'none'}
      data-anim-speed={speed}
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
      />
      <div class="board" ref={boardRef}>
        <TalismanRow owner="enemy" talismans={duel.players.enemy.talismans} marks={fx.marks} />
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
        <PhaseBar turn={duel.turn} {...bar} badge={badge} />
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
        />
        <TalismanRow owner="player" talismans={duel.players.player.talismans} marks={fx.marks} />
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
        playable={playable}
        dimOthers={targetMode}
        onSelect={onHandSelect}
        dragUid={dragView && dragView.phase !== 'land' ? dragView.uid : null}
        onCardPointerDown={drag.onPointerDown}
        isDragging={drag.isDragging}
        redeal={lastWheel.current > 0}
      />

      <FxLayer fx={fx} />
      <DragLayer drag={drag} ok={ghostOk} reason={ghostReason} />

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
      {duel.winner && showOver && (
        <GameOverOverlay won={duel.winner === 'player'} opponent={opponent} rebirths={run.rebirths} onContinue={() => actions.finishDuel()} />
      )}

      <CardDetailSheet
        card={selDef}
        open={sheetOpen}
        onClose={() => setSelected(null)}
        actions={playFooter}
        compact
        cardWidth={Math.max(150, Math.min(220, Math.round(vh * 0.28)))}
      />
      <LogSheet open={panel === 'log'} log={duel.log} onClose={() => setPanel(null)} enemyName={enemyName} />
      <MenuSheet open={panel === 'menu'} onClose={() => setPanel(null)} />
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
