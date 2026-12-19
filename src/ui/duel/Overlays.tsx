/** Full-board overlays: the opening hand (with who you face), game over, and the effects layer. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useBeforePaint } from '../components/beforePaint';
import { renderInThisFrame } from '../components/renderTasks';
import type { ComponentChildren, JSX } from 'preact';
import { getGameDb } from '../../engine';
import type { CardInstance, DuelState, OpponentDef, RelicDef } from '../../engine';
import { Button } from '../components/Button';
import { CardFace } from '../components/CardFace';
import { showCardDetail } from '../components/CardDetailSheet';
import { ElementBadge } from '../components/ElementBadge';
import { Icon, IconText } from '../components/icons';
import { elementClasses } from '../components/elements';
import { LotusEmblem } from '../components/LotusEmblem';
import { RelicInfo } from '../components/RelicChip';
import { DAMAGE_POP, useFeel } from '../feel';
import type { BudFx, CalloutFx, FxState, LifeNumFx, SpotFx } from './fx';
import { LIFE_NUM_HOLD_MS } from './fx';
import { resultPetals } from './copy';
import { mulliganDrawCount, mulligansLeft } from './logic';
import { CURVE_LABELS, openingSummary } from './opening';
import { lineAround, ringOnArt } from './targetLine';
import type { Box, Piece, Pt } from './targetLine';

const TIER_LABEL: Record<OpponentDef['tier'], string> = { normal: 'Duel', elite: 'Elite duel', boss: 'Boss duel' };

function relicDefs(ids: readonly string[]): RelicDef[] {
  const db = getGameDb();
  return ids.map((id) => db.relics[id]).filter((r): r is RelicDef => !!r);
}

/** Opponent portrait, name, title, taunt, elements, life and passives (intro + info sheet). */
export function OpponentInfo({ opponent, life, relics, compact }: {
  opponent: OpponentDef;
  life: number;
  relics: readonly string[];
  compact?: boolean;
}) {
  const passives = relicDefs(relics);
  return (
    <div class={`opp-info ${compact ? 'is-compact' : ''}`}>
      <div class={`opp-portrait ${elementClasses(opponent.elements)}`}>
        <span class="opp-portrait-face">
          <span class="opp-glyph" aria-hidden="true">
            {opponent.glyph}
          </span>
        </span>
      </div>
      <div class="opp-name title-display">{opponent.name}</div>
      <div class="opp-title muted">{opponent.title}</div>
      {opponent.taunt && <p class="opp-taunt">“{opponent.taunt}”</p>}
      <div class="row center gap-sm wrap opp-meta">
        {opponent.elements.map((e) => (
          <ElementBadge key={e} element={e} size="sm" showName />
        ))}
        <span class="badge badge-danger">
          <Icon name="life" /> {life} life
        </span>
      </div>
      {passives.length > 0 && (
        <section class="opp-passives">
          <div class="section-label">Passives</div>
          <div class="stack-sm">
            {passives.map((r) => (
              <div key={r.id} class="opp-passive panel panel-tight">
                <RelicInfo relic={r} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** LR-16: the Replant reminder (0b). */
export const REPLANT_REMINDER = 'Shuffle your hand back and draw anew (one fewer card after your free replants).';

/**
 * The opening-hand card width: as large as the screen allows, with the next card peeking in
 * (the row swipes), and room for the opponent above and the buttons below (380 px of the
 * height), down to 120 px on a short phone.
 */
export function openingCardWidth(viewport: { width: number; height: number }): number {
  const vw = Math.min(viewport.width, 480);
  const byWidth = (vw - 32) / 1.6;
  const byHeight = (viewport.height - 380) / 1.4;
  return Math.floor(Math.max(120, Math.min(240, byWidth, byHeight)));
}

/**
 * FC-12 + LR-16: the duel's one gate. Who you face (the portrait the ladder hero morphs into,
 * AF-11: `view-transition-name: foe-hero` in duel.css), who goes first, then your opening hand
 * as a swipeable row of cards with their text, its shrine count and cost curve, and
 * **Replant** / **Keep hand**. Tapping a card shows it whole; tapping the portrait or a passive
 * opens the opponent sheet.
 */
export function OpeningOverlay({ opponent, duel, position, total, viewport, onKeep, onReplant, onOpponent, faces }: {
  opponent: OpponentDef;
  duel: DuelState;
  position: number;
  total: number;
  viewport: { width: number; height: number };
  onKeep: () => void;
  onReplant: () => void;
  onOpponent: () => void;
  /** How many of the hand's faces to draw yet (the rest are empty slots); all when absent. */
  faces?: number;
}) {
  const hand: CardInstance[] = duel.players.player.hand;
  const sum = openingSummary(hand.map((c) => c.defId));
  const max = Math.max(1, ...sum.curve);
  const left = mulligansLeft(duel);
  const draw = mulliganDrawCount(duel);
  const ps = duel.players.player;
  const freeLeft = Math.max(0, ps.freeMulligans - ps.mulligans);
  const passives = relicDefs(duel.players.enemy.relics);
  const w = openingCardWidth(viewport);
  const curveText = sum.curve.map((n, i) => `${n} at ${CURVE_LABELS[i]}`).join(', ');
  return (
    <div class="duel-overlay opening-overlay" role="dialog" aria-modal="true" aria-label={`${opponent.name}: your opening hand`} data-testid="opening-hand">
      <div class="opening-foe">
        <button type="button" class={`opening-portrait opp-portrait ${elementClasses(opponent.elements)}`} onClick={onOpponent} aria-label={`${opponent.name}: details`} data-testid="opening-portrait">
          <span class="opp-portrait-face">
            <span class="opp-glyph" aria-hidden="true">
              {opponent.glyph}
            </span>
          </span>
        </button>
        <div class="opening-foe-text">
          <div class="opening-kicker">
            <span class={`tier-tag tier-${opponent.tier}`}>{TIER_LABEL[opponent.tier]}</span>
            <span class="faint">
              {position + 1} of {total}
            </span>
          </div>
          <div class="opening-foe-name title-display">{opponent.name}</div>
          <div class="opening-foe-meta">
            <span class="badge badge-danger">
              <Icon name="life" /> {duel.players.enemy.life}
            </span>
            {opponent.elements.map((e) => (
              <ElementBadge key={e} element={e} size="sm" />
            ))}
            {passives.map((r) => (
              <button key={r.id} type="button" class="opening-passive" onClick={onOpponent} data-testid="opening-passive">
                <span aria-hidden="true">{r.glyph}</span> {r.name}
              </button>
            ))}
          </div>
        </div>
      </div>
      {opponent.taunt && <p class="opening-taunt">“{opponent.taunt}”</p>}
      <p class="opening-first" data-testid="opening-first">
        {duel.first === 'enemy' ? `${opponent.name} takes the first turn.` : 'You take the first turn.'}
      </p>
      <div class="opening-sum">
        <span class="opening-shrines" data-testid="opening-shrines">
          <Icon name="shrine" /> {sum.shrines} {sum.shrines === 1 ? 'shrine' : 'shrines'}
        </span>
        <div class="opening-curve" role="img" aria-label={`Cost curve: ${curveText}`} data-testid="opening-curve">
          {sum.curve.map((n, i) => (
            <span key={i} class={`curve-col ${n === 0 ? 'is-empty' : ''}`}>
              <span class="curve-bar" style={{ '--h': `${Math.round((n / max) * 100)}%` } as JSX.CSSProperties}>
                <span class="curve-n">{n > 0 ? n : ''}</span>
              </span>
              <span class="curve-cost">{CURVE_LABELS[i]}</span>
            </span>
          ))}
        </div>
      </div>
      <div class="opening-cards" style={{ '--open-w': `${w}px` } as JSX.CSSProperties} data-testid="opening-cards">
        {hand.map((c, i) => (
          <div key={c.uid} class="opening-card" data-testid="opening-card">
            {(faces === undefined || i < faces) && (
              <CardFace card={c.defId} size="md" width={w} onClick={() => showCardDetail(c.defId)} class="anim-card-pop" />
            )}
          </div>
        ))}
      </div>
      <div class="opening-foot">
        <div class="row gap-sm">
          <Button variant="secondary" block disabled={left === 0} onClick={onReplant} data-testid="mulligan" sub={left === 0 ? 'none left' : `draw ${draw}`}>
            Replant
          </Button>
          <Button variant="primary" block onClick={onKeep} data-testid="keep-hand">
            Keep hand
          </Button>
        </div>
        <p class="opening-reminder" data-testid="replant-reminder">
          {REPLANT_REMINDER}
        </p>
        <p class="opening-note">
          {left === 0
            ? 'No replants left.'
            : freeLeft > 0
              ? `${freeLeft} free replant${freeLeft === 1 ? '' : 's'} left · ${left} in all`
              : `${left} replant${left === 1 ? '' : 's'} left`}
        </p>
      </div>
    </div>
  );
}

/** AF-09: the result card's numbers. */
export interface DuelResult {
  turns: number;
  /** null: unknown (the tally began mid-duel, after a reload with no saved tally). */
  dealt: number | null;
  played: number | null;
  /** Your best play: a card name and what it did. */
  best: { name: string; points: number } | null;
  /** Petals this win earns (null on a loss). */
  petals: number | null;
}

export function GameOverOverlay({ won, opponent, rebirths, result, onContinue }: {
  won: boolean;
  opponent: OpponentDef;
  rebirths: number;
  result?: DuelResult;
  onContinue: () => void;
}) {
  return (
    <div class={`duel-overlay gameover-overlay ${won ? 'is-win' : 'is-loss'}`} role="dialog" aria-modal="true" aria-label={won ? 'Victory' : 'Defeat'}>
      <div class="gameover-card">
        <div class="gameover-emblem">
          {won ? (
            <LotusEmblem size={120} animate />
          ) : (
            <span class="gameover-glyph" aria-hidden="true">
              <Icon name="fallen" class="tint" />
            </span>
          )}
        </div>
        <div class="gameover-title title-display">{won ? 'Victory' : 'Defeat'}</div>
        <p class="gameover-text">
          {won ? `${opponent.name} bows and fades into the mist.` : `${opponent.name} stands over the garden.`}
        </p>
        {result && (
          <dl class="gameover-stats" data-testid="duel-result">
            <div>
              <dt>Turns</dt>
              <dd>{result.turns}</dd>
            </div>
            {result.dealt !== null && (
              <div>
                <dt>Damage dealt</dt>
                <dd>{result.dealt}</dd>
              </div>
            )}
            {result.played !== null && (
              <div>
                <dt>Cards played</dt>
                <dd>{result.played}</dd>
              </div>
            )}
            {result.petals !== null && (
              <div>
                <dt>Petals</dt>
                <dd>
                  <IconText text={resultPetals(result.petals)} tint />
                </dd>
              </div>
            )}
            {result.best && (
              <div class="gameover-best">
                <dt>Best play</dt>
                <dd>{result.best.name}</dd>
              </div>
            )}
          </dl>
        )}
        {!won && (
          <p class="small muted gameover-sub">
            {rebirths > 0
              ? `Continue spends a Rebirth to face ${opponent.name} again with a fresh shuffle (${rebirths - 1} left after this).`
              : 'No Rebirths remain: this run ends here. Your petals are kept.'}
          </p>
        )}
        <Button variant="primary" size="lg" block onClick={onContinue} data-testid="duel-continue">
          Continue
        </Button>
      </div>
    </div>
  );
}

/**
 * AF-02: one combined life number per player per moment (28 px): it pops (0.6 → 1.15 → 1,
 * 180 ms), holds 600 ms, then floats 32 px and fades. Anchored below the enemy portrait (above
 * yours) and clamped to the viewport.
 */
function LifeNum({ n }: { n: LifeNumFx }) {
  const ref = useRef<HTMLDivElement>(null);
  const { fast } = useFeel();
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // PF-01: placed before the next paint, without forcing layout in the task that hit.
  useBeforePaint(() => {
    const el = ref.current;
    const p = document.querySelector(`[data-testid="${n.player}-portrait"]`);
    if (!el || !p) return;
    const r = p.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
    const left = clamp(r.left + r.width / 2 - w / 2, 8, vw - w - 8);
    const top = clamp(n.player === 'enemy' ? r.bottom + 4 : r.top - h - 4, 8, vh - h - 8);
    setPos({ left: Math.round(left), top: Math.round(top) });
  }, []);
  const k = fast ? 0.5 : 1;
  // AF-09: the lethal hit's number pops and holds in slow motion.
  const slow = n.slow ?? 1;
  const style = {
    ...(pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { visibility: 'hidden' }),
    '--fx-delay': `${n.delay}ms`,
    '--pop': `${Math.round(DAMAGE_POP.popMs * k * slow)}ms`,
    '--hold': `${Math.round(LIFE_NUM_HOLD_MS * k * slow)}ms`,
    '--float': `${Math.round(DAMAGE_POP.floatMs * k)}ms`,
  } as JSX.CSSProperties;
  return (
    <div ref={ref} class={`life-num is-${n.cls} life-num-${n.player}`} style={style} data-testid="life-num" data-player={n.player}>
      <span class="life-num-in">{n.amount > 0 ? `+${n.amount}` : `-${-n.amount}`}</span>
    </div>
  );
}

/** The callouts over the board (AF-10: the turn banners now play inside the phase bar). */
export function TurnBanners({ fx }: { fx: FxState }) {
  return <Callouts callouts={fx.callouts} />;
}

/** The queued banners of 5.3 ("Old Ruo slips in!", "Blown in!", "X drops"): 900 ms each, one at a time. */
export function Callouts({ callouts }: { callouts: readonly CalloutFx[] }) {
  return (
    <>
      {callouts.map((c) => (
        <div
          key={c.id}
          class={`callout is-${c.tone}`}
          data-testid="callout"
          role="status"
          style={{ '--fx-delay': `${c.delay}ms` } as JSX.CSSProperties}
        >
          <span class="callout-text">{c.text}</span>
          {c.sub && <span class="callout-sub">{c.sub}</span>}
        </div>
      ))}
    </>
  );
}

/**
 * PF-01: its children mount one task after it does (after the frame that lays out what came
 * with it), so a card face that only decorates a moment (a spotlight's card, the Bud's
 * peel) is laid out in a frame of its own, not on top of the hand, tile and Bud changes of
 * the same play (together a long task at 4×). Its box is empty until then; the animations
 * it sits in run on its parent, so only their first frame or two show nothing.
 */
export function MountLater({ children }: { children: ComponentChildren }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? <>{children}</> : null;
}

/** The Bud animations over the Bud chip (5.4): peel, pinch, sink, pulse. */
export function BudFxLayer({ buds }: { buds: readonly BudFx[] }) {
  return (
    <span class="bud-fx-layer" aria-hidden="true">
      {buds
        .filter((b) => b.kind !== 'spark')
        .map((b) => (
          <span
            key={b.id}
            class={`bud-fx bud-fx-${b.kind} is-${b.owner === 'player' ? 'yours' : 'theirs'}`}
            data-testid={`bud-fx-${b.kind}`}
            style={{ '--fx-delay': `${b.delay}ms`, '--fx-dur': `${b.duration}ms` } as JSX.CSSProperties}
          >
            <MountLater>
              <CardFace card={b.defId} size="sm" width={34} onLongPress={false} />
            </MountLater>
          </span>
        ))}
    </span>
  );
}

function centerOfSel(sel: string): { x: number; y: number } | null {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * Where a line to the Bud ends: the chip's top-left corner, so the ring stays clear of its label
 * ("Bud", the glyph and "×N"; Close V3: centred, it sat on "Bud" and hid the glyph at 360x640)
 * and of the day track's dots just right of the chip (Drop 2 carry: at the top-right corner it
 * covered the first dot). Only the bar's own edge lies left of the chip.
 */
function budCorner(): { x: number; y: number } | null {
  const el = document.querySelector('[data-testid="bud-chip"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left, y: r.top };
}

const boxOf = (el: Element | null): Box | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width === 0 && r.height === 0 ? null : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};
const middle = (b: Box): Pt => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 });

/** The ring's radius (px). */
const RING_R = 9;

/**
 * Where the line to a target ends and its ring sits (Close 2 V1): a spirit's art, clear of its
 * P/T; a player's own circle, clear of the life pill; the Bud chip's corner.
 */
function targetPoint(key: string): Pt | null {
  if (key.startsWith('b:')) return budCorner();
  if (key.startsWith('p:')) {
    const portrait = document.querySelector(`[data-testid="${key.slice(2)}-portrait"]`);
    const ring = boxOf(portrait?.querySelector('.portrait-ring') ?? null) ?? boxOf(portrait);
    return ring && middle(ring);
  }
  const spirit = document.querySelector(`[data-testid="spirit"][data-uid="${key.slice(2)}"]`);
  const art = boxOf(spirit?.querySelector('.spirit-art') ?? null);
  if (art) return ringOnArt(art, boxOf(spirit!.querySelector('.spirit-pt')), RING_R + 1.25);
  const whole = boxOf(spirit);
  return whole && middle(whole);
}

/** The board's chrome the line runs under: the phase bar, your energy row, both bars and the hand. */
const UNDER = '[data-testid="phase-bar"], .energy-row, .duel-bar, .hand';

/**
 * The dashed line from an enemy cast to its target (AF-03): drawn once the card has risen, under
 * it, with a gap over the board's chrome so it never crosses the phase bar's "Budding · … → …" or
 * your Tailwind and energy labels (Close 2 V1). Measured again if the phase bar changes size.
 */
function TargetLine({ spot }: { spot: SpotFx }) {
  const [pts, setPts] = useState<{ pieces: Piece[]; ring: Pt } | null>(null);
  useLayoutEffect(() => {
    if (!spot.target) return undefined;
    const key = spot.target;
    let ro: ResizeObserver | null = null;
    const measure = () => {
      const a = centerOfSel(`[data-spot-id="${spot.id}"] .card-face`) ?? centerOfSel(`[data-spot-id="${spot.id}"]`);
      const b = targetPoint(key);
      if (!a || !b) return;
      const boxes = [...document.querySelectorAll(UNDER)].map(boxOf).filter((x): x is Box => x !== null);
      setPts({ pieces: lineAround(a, b, boxes), ring: b });
    };
    // Measure where the card rests (after its rise), not where it starts.
    const tm = setTimeout(() => {
      measure();
      const bar = document.querySelector('[data-testid="phase-bar"]');
      if (bar && typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(measure);
        ro.observe(bar);
      }
    }, Math.max(0, spot.delay) + (spot.rise ?? 0) + 30);
    return () => {
      clearTimeout(tm);
      ro?.disconnect();
    };
  }, [spot.id, spot.target]);
  if (!pts) return null;
  return (
    <svg
      class="target-line"
      style={{ '--fx-delay': '0ms', '--spot-dur': `${Math.max(200, spot.duration - (spot.rise ?? 0) - 30)}ms` } as JSX.CSSProperties}
      data-testid="target-line"
    >
      {pts.pieces.map((p, i) => (
        <line key={i} x1={p.a.x} y1={p.a.y} x2={p.b.x} y2={p.b.y} stroke-dashoffset={-p.from} />
      ))}
      <circle cx={pts.ring.x} cy={pts.ring.y} r={RING_R} />
    </svg>
  );
}

/** The enemy half of the board, between the enemy bar and the phase bar (in fx-layer pixels). */
interface EnemyBand {
  top: number;
  height: number;
  /** From the band's centre to the Bud chip's centre (the dock). */
  dockX: number;
  dockY: number;
}

/** The same half, to the pixel (a re-measure that changes nothing is no state change). */
function sameBand(a: EnemyBand | null, b: EnemyBand | null): boolean {
  if (!a || !b) return a === b;
  const px = (x: number) => Math.round(x);
  return px(a.top) === px(b.top) && px(a.height) === px(b.height) && px(a.dockX) === px(b.dockX) && px(a.dockY) === px(b.dockY);
}

function measureBand(layer: HTMLElement | null): EnemyBand | null {
  if (!layer) return null;
  const lr = layer.getBoundingClientRect();
  const enemyBar = document.querySelector('.enemy-bar')?.getBoundingClientRect();
  const phaseBar = document.querySelector('[data-testid="phase-bar"]')?.getBoundingClientRect();
  if (!enemyBar || !phaseBar) return null;
  const top = enemyBar.bottom - lr.top + 6;
  const height = phaseBar.top - enemyBar.bottom - 12;
  if (height < 60) return null;
  const chip = document.querySelector('[data-testid="bud-chip"]')?.getBoundingClientRect() ?? phaseBar;
  const cx = lr.width / 2;
  const cy = top + height / 2;
  return {
    top,
    height,
    dockX: chip.left + chip.width / 2 - lr.left - cx,
    dockY: chip.top + chip.height / 2 - lr.top - cy,
  };
}

/** Card width for an enemy cast: as large as fits the enemy half (5:7 cards), at most 150 px. */
const enemyCardWidth = (band: EnemyBand | null): number => (band ? Math.max(72, Math.min(150, Math.floor(((band.height - 4) * 5) / 7))) : 120);

/** Your half of the board, between the phase bar and your energy row (in fx-layer pixels). */
interface PlayerBand {
  top: number;
  height: number;
}

function measurePlayerBand(layer: HTMLElement | null): PlayerBand | null {
  if (!layer) return null;
  const lr = layer.getBoundingClientRect();
  const phaseBar = document.querySelector('[data-testid="phase-bar"]')?.getBoundingClientRect();
  const below = (document.querySelector('[data-testid="player-shrines"]') ?? document.querySelector('.player-bar'))?.getBoundingClientRect();
  if (!phaseBar || !below) return null;
  const top = phaseBar.bottom - lr.top + 8;
  const height = below.top - phaseBar.bottom - 16;
  return height < 60 ? null : { top, height };
}

/** Card width for your own cast: as large as fits your half, at most 132 px (as before). */
const ownCardWidth = (band: PlayerBand | null): number => (band ? Math.max(72, Math.min(132, Math.floor(((band.height - 4) * 5) / 7))) : 132);

/**
 * Cast spotlight, the wheel's vortex and notices. Purely visual, except that an enemy cast
 * can be pressed to hold it (AF-03: the hold is extended while you press it). An enemy cast
 * stays in the enemy half, card beside its caption, so it never covers the phase bar while
 * you hold the say (5.12); then it docks in the Bud chip. Your own cast mirrors it in your
 * half, so the bar stays readable while the enemy considers it (P3-PROD-04).
 */
export function FxLayer({ fx, held, onHold }: { fx: FxState; held?: SpotFx | null; onHold?: (spot: SpotFx | null) => void }) {
  const spots = held && !fx.spots.some((s) => s.id === held.id) ? [...fx.spots, held] : fx.spots;
  const layer = useRef<HTMLDivElement>(null);
  /** The enemy half, once measured (`undefined` until then; `null`: no room, centred). */
  const [band, setBand] = useState<EnemyBand | null | undefined>(undefined);
  /** Your half, measured for the own casts showing now (`key`); `band` null: no room, centred. */
  const [mine, setMine] = useState<{ key: string; band: PlayerBand | null } | null>(null);
  const enemyKey = spots
    .filter((s) => s.owner === 'enemy' && s.hold !== undefined)
    .map((s) => s.id)
    .join(',');
  const ownKey = spots
    .filter((s) => s.owner === 'player')
    .map((s) => s.id)
    .join(',');
  useBeforePaint(() => {
    if (!enemyKey) return undefined;
    const next = measureBand(layer.current);
    // PF-01: an unchanged half is no state change (no second layout in the frame that mounts
    // the spot); a new one lands in a task of its own, the spot waiting hidden until then.
    if (band !== undefined && sameBand(band, next)) return undefined;
    const later = setTimeout(() => setBand((cur) => (cur !== undefined && sameBand(cur, next) ? cur : next)), 0);
    return () => clearTimeout(later);
  }, [enemyKey]);
  const mineRef = useRef(mine);
  mineRef.current = mine;
  useBeforePaint(() => {
    if (!ownKey) return undefined;
    let later: ReturnType<typeof setTimeout> | undefined;
    // Re-measured while it shows: the bar can grow under it (a two-line hint once he slips in).
    const measure = () => {
      const next = measurePlayerBand(layer.current);
      const apply = () =>
        setMine((cur) =>
          cur && cur.key === ownKey && (cur.band === next || (cur.band && next && cur.band.top === next.top && cur.band.height === next.height))
            ? cur
            : { key: ownKey, band: next },
        );
      if (mineRef.current?.key === ownKey) {
        apply();
        return;
      }
      // PF-01: the first band lands in a task of its own, so the spotlight's card mounts and is
      // laid out in the next frame, not in the frame that lays out the cast's hand, tile and Bud
      // (together a long task at 4×). It waits hidden meanwhile (`is-measuring`).
      clearTimeout(later);
      later = setTimeout(apply, 0);
    };
    measure();
    const bar = document.querySelector('[data-testid="phase-bar"]');
    if (!bar || typeof ResizeObserver === 'undefined') return () => clearTimeout(later);
    const ro = new ResizeObserver(() => renderInThisFrame(measure));
    ro.observe(bar);
    return () => {
      clearTimeout(later);
      ro.disconnect();
    };
  }, [ownKey]);
  // Your own cast waits, hidden and empty, for the frame that measures your half (PF-01: the
  // measure runs before that frame paints; a render can land between them), so it is never
  // shown, nor its card laid out, in the wrong place.
  const ownBand = mine && mine.key === ownKey ? mine.band : undefined;
  return (
    <div class="fx-layer" aria-hidden="true" ref={layer}>
      {fx.vortex.map((v) => (
        <div
          key={v.id}
          class="vortex"
          data-testid="wheel-vortex"
          style={{ '--fx-delay': `${v.delay}ms`, '--vortex-dur': `${v.duration}ms` } as JSX.CSSProperties}
        >
          <span class="vortex-swirl" />
          <span class="vortex-swirl vortex-swirl-2" />
          <span class="vortex-core">
            <Icon name="whirl" class="tint" />
          </span>
        </div>
      ))}
      {spots.filter((s) => s.target).map((s) => (
        <TargetLine key={`line-${s.id}`} spot={s} />
      ))}
      {spots.map((s) => {
        const enemy = s.owner === 'enemy' && s.hold !== undefined;
        const isHeld = held?.id === s.id;
        const style = {
          '--fx-delay': `${s.delay}ms`,
          '--spot-dur': `${s.duration}ms`,
          ...(enemy
            ? {
                '--rise': `${s.rise}ms`,
                '--hold': `${s.hold}ms`,
                '--dock': `${s.dock}ms`,
                ...(band
                  ? {
                      '--band-top': `${band.top}px`,
                      '--band-h': `${band.height}px`,
                      '--dock-x': `${Math.round(band.dockX)}px`,
                      '--dock-y': `${Math.round(band.dockY)}px`,
                    }
                  : {}),
              }
            : {}),
          ...(s.owner === 'player' && ownBand ? { '--band-top': `${ownBand.top}px`, '--band-h': `${ownBand.height}px` } : {}),
        } as JSX.CSSProperties;
        const banded = enemy ? !!band : s.owner === 'player' && !!ownBand;
        const measuring = enemy ? band === undefined : s.owner === 'player' && ownBand === undefined;
        return (
          <div
            key={s.id}
            class={`spot spot-${s.owner} ${enemy ? 'is-budding' : ''} ${banded ? 'has-band' : ''} ${measuring ? 'is-measuring' : ''} ${isHeld ? 'is-held' : ''}`}
            data-spot-id={s.id}
            data-testid={enemy ? 'enemy-cast' : 'own-cast'}
            style={style}
            onPointerDown={enemy && onHold ? () => onHold(s) : undefined}
            onPointerUp={enemy && onHold ? () => onHold(null) : undefined}
            onPointerCancel={enemy && onHold ? () => onHold(null) : undefined}
            onPointerLeave={enemy && onHold ? () => onHold(null) : undefined}
          >
            {enemy ? (
              // Measured first (its band, in the frame it mounts), then the card (PF-01).
              <MountLater>
                <CardFace card={s.defId} size="md" width={enemyCardWidth(band ?? null)} onLongPress={false} />
                <div class="spot-side">
                  <div class="spot-caption">{s.caption}</div>
                  {s.detail && <div class="spot-detail">{s.detail}</div>}
                </div>
              </MountLater>
            ) : measuring ? null : ownBand ? (
              // Your cast stays in your half, card beside its caption, so the phase bar above
              // ("Budding · …", "Old Ruo considers…") stays readable (P3-PROD-04).
              <>
                <CardFace card={s.defId} size="md" width={ownCardWidth(ownBand)} onLongPress={false} />
                <div class="spot-side">
                  <div class="spot-caption">{s.caption}</div>
                  {s.detail && <div class="spot-detail">{s.detail}</div>}
                </div>
              </>
            ) : (
              <>
                <div class="spot-caption">{s.caption}</div>
                <CardFace card={s.defId} size="md" width={132} onLongPress={false} />
                {s.detail && <div class="spot-detail">{s.detail}</div>}
              </>
            )}
          </div>
        );
      })}
      {fx.lifeNums.map((n) => (
        <LifeNum key={n.id} n={n} />
      ))}
    </div>
  );
}
