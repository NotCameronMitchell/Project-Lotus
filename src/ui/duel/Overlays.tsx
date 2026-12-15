/** Full-board overlays: opponent intro, opening hand (mulligan), game over, and the effects layer. */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { getCardDef, getGameDb } from '../../engine';
import type { CardInstance, DuelState, OpponentDef, RelicDef } from '../../engine';
import { Button } from '../components/Button';
import { CardFace } from '../components/CardFace';
import { showCardDetail } from '../components/CardDetailSheet';
import { ElementBadge } from '../components/ElementBadge';
import { elementClasses } from '../components/elements';
import { LotusEmblem } from '../components/LotusEmblem';
import { RelicInfo } from '../components/RelicChip';
import { DAMAGE_POP, useFeel } from '../feel';
import type { BudFx, CalloutFx, FxState, LifeNumFx, SpotFx } from './fx';
import { LIFE_NUM_HOLD_MS } from './fx';
import { resultPetals } from './copy';
import { mulliganDrawCount, mulligansLeft } from './logic';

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
        <span class="badge badge-danger">❤ {life} life</span>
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

export function IntroOverlay({ opponent, duel, position, total, onBegin }: {
  opponent: OpponentDef;
  duel: DuelState;
  position: number;
  total: number;
  onBegin: () => void;
}) {
  const enemyFirst = duel.first === 'enemy';
  return (
    <div class="duel-overlay intro-overlay" role="dialog" aria-modal="true" aria-label={`${opponent.name} approaches`}>
      <div class="intro-scroll">
        <div class="intro-kicker">
          <span class={`tier-tag tier-${opponent.tier}`}>{TIER_LABEL[opponent.tier]}</span>
          <span class="faint">
            {position + 1} of {total}
          </span>
        </div>
        <OpponentInfo opponent={opponent} life={duel.players.enemy.life} relics={duel.players.enemy.relics} />
        <p class="intro-first small muted">{enemyFirst ? `${opponent.name} takes the first turn.` : 'You take the first turn.'}</p>
      </div>
      <div class="intro-foot">
        <Button variant="primary" size="lg" block onClick={onBegin} data-testid="begin-duel">
          Begin
        </Button>
      </div>
    </div>
  );
}

export function MulliganOverlay({ duel, viewport, onKeep, onMulligan }: {
  duel: DuelState;
  viewport: { width: number; height: number };
  onKeep: () => void;
  onMulligan: () => void;
}) {
  const hand: CardInstance[] = duel.players.player.hand;
  const shrines = hand.filter((c) => getCardDef(c.defId).type === 'shrine').length;
  const left = mulligansLeft(duel);
  const draw = mulliganDrawCount(duel);
  const ps = duel.players.player;
  const freeLeft = Math.max(0, ps.freeMulligans - ps.mulligans);

  // Size the cards so the whole hand fits: 3 per row (4 for big hands), capped by height.
  const vw = Math.min(viewport.width, 480);
  const n = Math.max(1, hand.length);
  const cols = n > 9 ? 4 : Math.min(3, n);
  const rows = Math.ceil(n / cols);
  const gap = 8;
  const byWidth = (vw - 28 - (cols - 1) * gap) / cols;
  const availH = viewport.height - 236;
  const byHeight = (availH - (rows - 1) * gap) / rows / 1.4;
  const w = Math.floor(Math.max(64, Math.min(128, byWidth, byHeight)));
  // Below ~104px the 'md' face's two-line names and rules text collide; the 'sm' face fits (tap for details).
  const size = w >= 104 ? 'md' : 'sm';

  return (
    <div class="duel-overlay mulligan-overlay" role="dialog" aria-modal="true" aria-label="Opening hand">
      <div class="mull-head">
        <div class="h2 title-display">Your opening hand</div>
        <div class="small muted">
          {shrines} shrine{shrines === 1 ? '' : 's'} · {hand.length - shrines} spirit{hand.length - shrines === 1 ? '' : 's'} & rites ·{' '}
          {duel.first === 'player' ? 'you go first' : 'enemy goes first'}
        </div>
      </div>
      <div class="mull-cards" style={{ '--mull-gap': `${gap}px` } as JSX.CSSProperties}>
        {hand.map((c) => (
          <CardFace key={c.uid} card={c.defId} size={size} width={w} onClick={() => showCardDetail(c.defId)} class="anim-card-pop" />
        ))}
      </div>
      <div class="mull-foot">
        <div class="row gap-sm">
          <Button variant="secondary" block disabled={left === 0} onClick={onMulligan} data-testid="mulligan" sub={left === 0 ? 'none left' : `draw ${draw}`}>
            Replant
          </Button>
          <Button variant="primary" block onClick={onKeep} data-testid="keep-hand">
            Keep hand
          </Button>
        </div>
        <div class="tiny faint text-center mull-note">
          {left === 0
            ? 'No replants left.'
            : freeLeft > 0
              ? `${freeLeft} free replant${freeLeft === 1 ? '' : 's'} (full 7 cards) · ${left} left in total`
              : `Each further replant draws one card fewer · ${left} left`}
        </div>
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
              🥀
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
                <dd>{resultPetals(result.petals)}</dd>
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
  useLayoutEffect(() => {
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

/** "Your turn" banner, drawn across the phase bar (render inside the board). */
export function TurnBanners({ fx }: { fx: FxState }) {
  return (
    <>
      {fx.banners.map((b) => (
        <div
          key={b.id}
          class={`turn-banner ${b.mine ? 'is-mine' : 'is-theirs'} ${b.extra ? 'is-extra' : ''}`}
          data-testid={b.extra ? 'extra-turn-banner' : undefined}
          style={{ '--fx-delay': `${b.delay}ms` } as JSX.CSSProperties}
          aria-hidden="true"
        >
          <span class="turn-banner-text title-display">{b.text}</span>
          {b.sub && <span class="turn-banner-sub">{b.sub}</span>}
        </div>
      ))}
      <Callouts callouts={fx.callouts} />
    </>
  );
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
            <CardFace card={b.defId} size="sm" width={34} onLongPress={false} />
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

/** The dashed line from an enemy cast to its target (AF-03): drawn once the card has risen, under it. */
function TargetLine({ spot }: { spot: SpotFx }) {
  const [pts, setPts] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  useLayoutEffect(() => {
    if (!spot.target) return undefined;
    const key = spot.target;
    const sel = key.startsWith('p:')
      ? `[data-testid="${key.slice(2)}-portrait"]`
      : key.startsWith('s:')
        ? `[data-testid="spirit"][data-uid="${key.slice(2)}"]`
        : '[data-testid="bud-chip"]';
    // Measure where the card rests (after its rise), not where it starts.
    const tm = setTimeout(() => {
      const a = centerOfSel(`[data-spot-id="${spot.id}"] .card-face`) ?? centerOfSel(`[data-spot-id="${spot.id}"]`);
      const b = centerOfSel(sel);
      if (a && b) setPts({ a, b });
    }, Math.max(0, spot.delay) + (spot.rise ?? 0) + 30);
    return () => clearTimeout(tm);
  }, [spot.id, spot.target]);
  if (!pts) return null;
  return (
    <svg
      class="target-line"
      style={{ '--fx-delay': '0ms', '--spot-dur': `${Math.max(200, spot.duration - (spot.rise ?? 0) - 30)}ms` } as JSX.CSSProperties}
      data-testid="target-line"
    >
      <line x1={pts.a.x} y1={pts.a.y} x2={pts.b.x} y2={pts.b.y} />
      <circle cx={pts.b.x} cy={pts.b.y} r="9" />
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
  const [band, setBand] = useState<EnemyBand | null>(null);
  const [mine, setMine] = useState<PlayerBand | null>(null);
  const enemyKey = spots
    .filter((s) => s.owner === 'enemy' && s.hold !== undefined)
    .map((s) => s.id)
    .join(',');
  const ownKey = spots
    .filter((s) => s.owner === 'player')
    .map((s) => s.id)
    .join(',');
  useLayoutEffect(() => {
    if (enemyKey) setBand(measureBand(layer.current));
  }, [enemyKey]);
  useLayoutEffect(() => {
    if (!ownKey) return undefined;
    // Re-measured while it shows: the bar can grow under it (a two-line hint once he slips in).
    const measure = () => {
      const next = measurePlayerBand(layer.current);
      setMine((cur) => (cur && next && cur.top === next.top && cur.height === next.height ? cur : next));
    };
    measure();
    const bar = document.querySelector('[data-testid="phase-bar"]');
    if (!bar || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    return () => ro.disconnect();
  }, [ownKey]);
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
          <span class="vortex-core">🌀</span>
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
          ...(s.owner === 'player' && mine ? { '--band-top': `${mine.top}px`, '--band-h': `${mine.height}px` } : {}),
        } as JSX.CSSProperties;
        const banded = enemy ? !!band : s.owner === 'player' && !!mine;
        return (
          <div
            key={s.id}
            class={`spot spot-${s.owner} ${enemy ? 'is-budding' : ''} ${banded ? 'has-band' : ''} ${isHeld ? 'is-held' : ''}`}
            data-spot-id={s.id}
            data-testid={enemy ? 'enemy-cast' : 'own-cast'}
            style={style}
            onPointerDown={enemy && onHold ? () => onHold(s) : undefined}
            onPointerUp={enemy && onHold ? () => onHold(null) : undefined}
            onPointerCancel={enemy && onHold ? () => onHold(null) : undefined}
            onPointerLeave={enemy && onHold ? () => onHold(null) : undefined}
          >
            {enemy ? (
              <>
                <CardFace card={s.defId} size="md" width={enemyCardWidth(band)} onLongPress={false} />
                <div class="spot-side">
                  <div class="spot-caption">{s.caption}</div>
                  {s.detail && <div class="spot-detail">{s.detail}</div>}
                </div>
              </>
            ) : mine ? (
              // Your cast stays in your half, card beside its caption, so the phase bar above
              // ("Budding · …", "Old Ruo considers…") stays readable (P3-PROD-04).
              <>
                <CardFace card={s.defId} size="md" width={ownCardWidth(mine)} onLongPress={false} />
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
      {fx.notices.length > 0 && (
        <div class="notices">
          {fx.notices.map((n) => (
            <div key={n.id} class={`notice ${n.tone ? `is-${n.tone}` : ''}`} style={{ '--fx-delay': `${n.delay}ms` } as JSX.CSSProperties}>
              {n.icon && <span class="notice-icon">{n.icon}</span>}
              {n.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
