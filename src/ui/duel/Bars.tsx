/** Enemy bar, player bar, shrine row and the player portraits (life + target). */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { ELEMENTS, ELEMENT_INFO, getCardDef, getEnergy, getGameDb } from '../../engine';
import type { DuelState, Element, OpponentDef, PlayerId, RelicDef } from '../../engine';
import { showCardDetail } from '../components/CardDetailSheet';
import { elementClasses } from '../components/elements';
import { RelicChip, RelicInfo } from '../components/RelicChip';
import { Modal } from '../components/Sheet';
import { useLongPress } from '../components/useLongPress';
import { CardArt } from '../art/CardArt';
import { Icon, IconText } from '../components/icons';
import { isCracked } from './lowLife';
import { BUTTON, GLIMPSE, STATIC } from './copy';
import type { FinishFx, FlashFx, FloatFx, RollFx } from './fx';
import { energyMeters, readySources, spentPips, tailwindOf } from './energyMeters';
import type { EnergyMeter } from './energyMeters';
import type { RecentPlay } from './recentPlays';
import { enemyStatsCrowded, groupShrines } from './logic';
import { APP_MAX_W, barNameFit } from './barName';
import { MountLater } from './Overlays';
import { actions } from '../store';

function Floats({ floats, at }: { floats: FloatFx[]; at: string }) {
  return (
    <>
      {floats
        .filter((f) => f.at === at)
        .map((f) => (
          <span
            key={f.id}
            class={`float-num duel-float float-${f.cls === 'dmg' ? 'dmg' : f.cls === 'heal' ? 'heal' : 'buff'}`}
            style={{ animationDelay: `${f.delay}ms` }}
          >
            <IconText text={f.text} tint />
          </span>
        ))}
    </>
  );
}

const easeOut = (k: number) => 1 - (1 - k) * (1 - k);

/**
 * AF-02: the life counter rolls from the old value to the new one as each change lands, and
 * never shows below 0 (AF-08). Of `rolls`, this player's count: until a roll starts the
 * counter keeps its `from`; afterwards it counts to `to` over the roll's duration.
 */
export function useRolledLife(life: number, player: PlayerId, allRolls: readonly RollFx[]): number {
  const [shown, setShown] = useState(life);
  const starts = useRef(new Map<number, number>());
  useLayoutEffect(() => {
    const rolls = allRolls.filter((r) => r.player === player);
    if (rolls.length === 0 || typeof requestAnimationFrame !== 'function') {
      starts.current.clear();
      setShown(life);
      return undefined;
    }
    const now = performance.now();
    for (const r of rolls) if (!starts.current.has(r.id)) starts.current.set(r.id, now + r.delay);
    const list = rolls.slice().sort((a, b) => (starts.current.get(a.id) ?? 0) - (starts.current.get(b.id) ?? 0));
    let raf = 0;
    const tick = () => {
      const t = performance.now();
      let value: number | null = null;
      let done = true;
      for (const r of list) {
        const start = starts.current.get(r.id) ?? t;
        if (t < start) {
          if (value === null) value = r.from;
          done = false;
          break;
        }
        const k = r.duration > 0 ? Math.min(1, (t - start) / r.duration) : 1;
        if (k < 1) done = false;
        value = Math.round(r.from + (r.to - r.from) * easeOut(k));
      }
      setShown(done ? life : (value ?? life));
      if (!done) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [life, allRolls]);
  return Math.max(0, shown);
}

export interface PortraitProps {
  player: PlayerId;
  glyph: string;
  life: number;
  maxLife: number;
  elements: OpponentDef['elements'];
  /** Valid target for the card being cast. */
  target?: boolean;
  /** A dragged card is held over it. */
  hot?: boolean;
  /** The Glimpse's life delta (5.6): `−4`, `+2` or `?`. */
  glimpse?: string;
  /** The Glimpse's loss reaches your life: the red "Lethal!" chip (LR-22). */
  lethal?: boolean;
  floats: FloatFx[];
  flashes: FlashFx[];
  /** AF-02: the life counters' rolls (this portrait's player's play). */
  rolls?: readonly RollFx[];
  /** AF-09: the finisher on this portrait (the enemy bursts into petals; your lotus wilts). */
  finish?: FinishFx | null;
  onClick?: () => void;
  label: string;
  /** WP-20: an elite's or a boss's tag, on the portrait's foot (the name row keeps its room). */
  tier?: OpponentDef['tier'];
}

/**
 * AF-14: the life number as an odometer. Each digit is a wheel of 0 to 9 (drawn by CSS, so
 * the element's text stays the number) that turns to its digit as the life rolls.
 */
export function Odometer({ value }: { value: number }) {
  const digits = String(Math.max(0, value)).split('');
  return (
    <span class="odo" data-value={value}>
      <span class="odo-text">{Math.max(0, value)}</span>
      <span class="odo-wheels" aria-hidden="true">
        {digits.map((d, i) => (
          <span key={digits.length - i} class="odo-wheel" style={{ '--d': d } as JSX.CSSProperties} />
        ))}
      </span>
    </span>
  );
}

/** Round glyph portrait with a life pill; also the player's target button. */
const NO_ROLLS: readonly RollFx[] = [];
const PETALS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export function Portrait({ player, glyph, life: rawLife, maxLife, elements, target, hot, glimpse, lethal, floats, flashes, rolls = NO_ROLLS, finish, onClick, label, tier }: PortraitProps) {
  const flash = flashes.find((f) => f.player === player);
  // AF-08: never below 0 on screen.
  const life = useRolledLife(rawLife, player, rolls);
  const low = life <= Math.max(5, Math.round(maxLife * 0.25));
  // AF-14: the heart cracks at the last few points.
  const cracked = isCracked(life);
  const fin = finish && ((finish.kind === 'win' && player === 'enemy') || (finish.kind === 'loss' && player === 'player')) ? finish : null;
  const style = {
    ...(flash ? { '--fx-delay': `${flash.delay}ms` } : {}),
    ...(fin ? { '--fin-delay': `${fin.delay}ms`, '--fin-dur': `${fin.duration}ms` } : {}),
  } as JSX.CSSProperties;
  return (
    <button
      type="button"
      class={`portrait portrait-${player} ${target ? 'is-target' : ''} ${target && hot ? 'is-drop-hover' : ''} ${flash ? `flash-${flash.cls}` : ''} ${fin ? (fin.kind === 'win' ? 'is-bursting' : 'is-wilting') : ''}`}
      style={style}
      data-testid={player === 'player' ? 'player-portrait' : 'enemy-portrait'}
      data-finish={fin ? fin.kind : undefined}
      aria-label={`${label}: ${Math.max(0, rawLife)} life${target ? ' (tap to target)' : ''}`}
      onClick={onClick}
    >
      <span class={`portrait-ring ${elementClasses(elements)}`}>
        <span class="portrait-face">
          <span class="portrait-glyph" aria-hidden="true">
            {glyph === '🪷' ? <Icon name="lotus" class="tint" /> : glyph}
          </span>
        </span>
        {tier && tier !== 'normal' && (
          <span class={`tier-tag portrait-tier tier-${tier}`} data-testid="tier-tag">
            {tier === 'boss' ? 'Boss' : 'Elite'}
          </span>
        )}
      </span>
      <span class={`portrait-life ${low ? 'is-low' : ''} ${cracked ? 'is-cracked' : ''}`} data-testid={`${player}-life`} data-cracked={cracked || undefined}>
        <span class="life-heart" aria-hidden="true">
          <Icon name={cracked ? 'lifeCracked' : 'life'} />
        </span>
        <Odometer value={life} />
      </span>
      {glimpse && (
        <span class={`portrait-glimpse ${lethal ? 'is-lethal' : ''}`} data-testid="glimpse-life" aria-label={GLIMPSE.markLabel(label, glimpse)}>
          {glimpse}
        </span>
      )}
      {lethal && (
        <span class="portrait-lethal" data-testid="lethal-chip">
          {GLIMPSE.lethal}
        </span>
      )}
      {fin?.kind === 'win' && (
        <span class="portrait-petals" aria-hidden="true">
          {PETALS.map((i) => (
            <span key={i} style={{ '--a': `${i * 40}deg` } as JSX.CSSProperties} />
          ))}
        </span>
      )}
      <Floats floats={floats} at={`p:${player}`} />
    </button>
  );
}

/** Small counter: CSS icon + number. */
function Counter({ icon, value, label, at, onClick, children }: {
  icon: 'hand' | 'deck' | 'fallen';
  value: number;
  label: string;
  /** Where motion lands (`fallen:player`, `hand:enemy`, `deck:player`…): motes, draws, pulses. */
  at?: string;
  onClick?: () => void;
  children?: ComponentChildren;
}) {
  const content = (
    <>
      <span class={`ico ico-${icon}`} aria-hidden="true">
        {icon === 'fallen' ? <Icon name="fallen" class="tint" /> : ''}
      </span>
      <span class="counter-num">{value}</span>
      {children}
    </>
  );
  if (onClick) {
    return (
      <button type="button" class="counter is-button" aria-label={`${label}: ${value}`} title={label} data-counter={at} onClick={onClick}>
        {content}
      </button>
    );
  }
  return (
    <span class="counter" aria-label={`${label}: ${value}`} title={label} data-counter={at}>
      {content}
    </span>
  );
}

/** Floating energy (pool) grouped: 'any' first, then elements in wheel order. */
export function poolGroups(pool: ReadonlyArray<Element | 'any'>): Array<{ key: Element | 'any'; n: number; glyph: string; name: string }> {
  const out: Array<{ key: Element | 'any'; n: number; glyph: string; name: string }> = [];
  const any = pool.filter((p) => p === 'any').length;
  if (any) out.push({ key: 'any', n: any, glyph: '✨', name: 'any element' });
  for (const e of ELEMENTS) {
    const n = pool.filter((p) => p === e).length;
    if (n) out.push({ key: e, n, glyph: ELEMENT_INFO[e].glyph, name: ELEMENT_INFO[e].name });
  }
  return out;
}

/** "+3 ✨" / "+1 🔥" chips for floating energy (usually spent first, gone at end of turn). */
function PoolChips({ pool, small }: { pool: ReadonlyArray<Element | 'any'>; small?: boolean }) {
  const groups = poolGroups(pool);
  if (groups.length === 0) return null;
  return (
    <span
      class={`pool-chips ${small ? 'is-small' : ''}`}
      data-testid="energy-pool"
      aria-label={`Floating energy this turn: ${groups.map((g) => `${g.n} ${g.name}`).join(', ')}`}
      title="Floating energy: usually spent first, gone at the end of the turn"
    >
      {groups.map((g) => (
        <span key={g.key} class={`pool-chip ${g.key === 'any' ? 'is-any' : `el-${g.key}`}`}>
          +{g.n}
          <span class="pool-chip-glyph" aria-hidden="true">
            <IconText text={g.glyph} />
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * LR-05: the enemy's energy as element pips of at least 14 px by its portrait (on its name
 * row), one per source (filled = ready); past 4 sources, one pip and "ready/total". They glow
 * on your turn while the enemy holds cards and ready energy: a Windsown threat (public facts
 * only).
 */
export function EnemyEnergyPips({ duel, short }: { duel: DuelState; short?: boolean }) {
  const ps = duel.players.enemy;
  const groups = groupShrines(ps.shrines);
  const talismans = ps.talismans.filter((t) => (getCardDef(t.defId).produces ?? []).length > 0);
  const ready = groups.reduce((n, g) => n + g.ready, 0) + talismans.filter((t) => !t.exhausted).length + ps.pool.length;
  const total = groups.reduce((n, g) => n + g.total, 0) + talismans.length;
  const threat = duel.active === 'player' && ps.hand.length > 0 && ready > 0 && duel.phase !== 'mulligan' && duel.phase !== 'ended';
  const label = `Energy ready: ${ready} of ${total}`;
  if (total === 0 && ps.pool.length === 0) {
    // WP-20: beside a long name, one empty pip says it (the words keep their room for the name).
    if (short) {
      return (
        <span class="enemy-pips is-none" aria-label="No shrines" title="No shrines" data-testid="enemy-energy" data-ready={0}>
          <span class="enemy-pip is-empty" aria-hidden="true" />
        </span>
      );
    }
    return <span class="enemy-pips faint tiny">no shrines</span>;
  }
  const pips: Array<{ key: string; cls: string; on: boolean }> = [];
  for (const g of groups) {
    for (let i = 0; i < g.total; i++) pips.push({ key: `${g.key}-${i}`, cls: elementClasses(g.elements), on: i < g.ready });
  }
  for (const t of talismans) pips.push({ key: t.uid, cls: `${elementClasses(getCardDef(t.defId).produces ?? [])} is-talisman`, on: !t.exhausted });
  const many = pips.length > (short ? 2 : 4);
  return (
    <span class={`enemy-pips ${threat ? 'is-threat' : ''} ${many ? 'is-many' : ''}`} aria-label={label} title={label} data-testid="enemy-energy" data-ready={ready}>
      {many ? (
        <>
          <span class={`enemy-pip ${pips[0]?.cls ?? ''} ${ready > 0 ? 'is-on' : ''}`} aria-hidden="true" />
          <span class="enemy-pips-num">
            {ready}
            <span class="faint">/{total}</span>
          </span>
        </>
      ) : (
        pips.map((p) => <span key={p.key} class={`enemy-pip ${p.cls} ${p.on ? 'is-on' : ''}`} aria-hidden="true" />)
      )}
    </span>
  );
}

/**
 * Till dawn (5.8): the 🌙 pill at the right edge of the enemy bar, enemy turn only (icon-only
 * at 360, and when `compact`: a crowded stats row, see `enemyStatsCrowded`).
 */
export function TillDawnPill({ on, onTap, compact }: { on: boolean; onTap: () => void; compact?: boolean }) {
  // K25 (WP14-PHONE-02): touch never shows `title`, so a long press shows the 0b reminder; a tap toggles.
  const lp = useLongPress(() => actions.showToast(STATIC.tillDawnReminder), { onClick: onTap });
  return (
    <button
      type="button"
      class={`till-dawn-pill ${on ? 'is-on' : ''} ${compact ? 'is-compact' : ''}`}
      aria-pressed={on ? 'true' : 'false'}
      aria-label={BUTTON.tillDawn}
      aria-description={STATIC.tillDawnReminder}
      title={STATIC.tillDawnReminder}
      data-testid="till-dawn"
      {...lp}
    >
      <Icon name="tillDawn" class="tint" />
      <span class="till-dawn-label">{BUTTON.tillDawn}</span>
    </button>
  );
}

const NO_PLAYS: readonly RecentPlay[] = [];
const PLAY_BADGE: Record<RecentPlay['status'], string> = { played: '', nipped: '🤏', dropped: '🍂' };

/**
 * FC-10: the enemy's last 4 plays as thumbnails, newest first (nipped and dropped ones keep a
 * badge); one button that opens the log, where every line has tappable card chips.
 */
function RecentPlays({ plays, name, onTap }: { plays: readonly RecentPlay[]; name: string; onTap?: () => void }) {
  const label = `${name}'s recent plays: ${plays
    .map((p) => `${getCardDef(p.defId).name}${p.kind === 'spur' ? ' (Spur)' : ''}${p.status === 'nipped' ? ' (nipped)' : p.status === 'dropped' ? ' (dropped)' : ''}`)
    .join(', ')}. Open the log`;
  return (
    <button type="button" class="recent-plays" data-testid="recent-plays" aria-label={label} title={label} onClick={onTap}>
      <span class="recent-plays-in">
        {plays.map((p) => {
          const def = getCardDef(p.defId);
          return (
            <span key={p.id} class={`recent-play is-${p.status} ${elementClasses(def.elements)}`} data-testid="recent-play" data-status={p.status} data-def={p.defId} aria-hidden="true">
              {/* PF-01: a new thumbnail's art (an SVG laid out on its first paint) paints a frame
                  after the play that brings it, not in that play's frame. */}
              <MountLater>
                <CardArt def={def} variant="portrait" />
              </MountLater>
              {PLAY_BADGE[p.status] && (
                <span class="recent-play-badge">
                  <IconText text={PLAY_BADGE[p.status]} />
                </span>
              )}
              {p.kind === 'spur' && (
                <span class="recent-play-badge is-spur">
                  <Icon name="spur" class="tint" />
                </span>
              )}
            </span>
          );
        })}
      </span>
    </button>
  );
}

export interface EnemyBarProps {
  duel: DuelState;
  opponent: OpponentDef;
  target: boolean;
  hot?: boolean;
  floats: FloatFx[];
  flashes: FlashFx[];
  onPortrait: () => void;
  /** LR-08: the opponent chip (hand, deck, Fallen pile) opens the opponent sheet. */
  onOpponent: () => void;
  /** FC-10: the enemy's last plays (newest first); tapping the strip opens the log. */
  recent?: readonly RecentPlay[];
  onRecent?: () => void;
  /** Till dawn (5.8): shown on the enemy's turn. */
  tillDawn?: { on: boolean; onTap: () => void } | null;
  /** The Glimpse's life delta of the enemy (5.6). */
  glimpse?: string;
  /** AF-02 life rolls and the AF-09 finisher. */
  rolls?: readonly RollFx[];
  finish?: FinishFx | null;
  /** The viewport's width (the bar is as wide, up to the app's 480 px): the name's room (WP-20). */
  viewportWidth?: number;
}

export function EnemyBar({ duel, opponent, target, hot, floats, flashes, onPortrait, onOpponent, recent = NO_PLAYS, onRecent, tillDawn, glimpse, rolls, finish, viewportWidth = 390 }: EnemyBarProps) {
  const ps = duel.players.enemy;
  // WP-20: the name whole (a step smaller, or two lines; the pill and pips kept short), set once per duel.
  const fit = barNameFit(opponent.name, Math.min(viewportWidth, APP_MAX_W), ps.relics.length);
  return (
    <header class="duel-bar enemy-bar">
      <Portrait
        player="enemy"
        glyph={opponent.glyph}
        life={ps.life}
        maxLife={ps.maxLife}
        elements={opponent.elements}
        target={target}
        hot={hot}
        glimpse={glimpse}
        floats={floats}
        flashes={flashes}
        rolls={rolls}
        finish={finish}
        onClick={onPortrait}
        label={opponent.name}
        tier={opponent.tier}
      />
      <div class="bar-info">
        <div class={`bar-name-row ${fit.lines.length > 1 ? 'is-two' : ''}`}>
          <span
            class={`bar-name ${fit.lines.length > 1 ? 'is-two' : ''}`}
            style={fit.px !== 16 ? ({ fontSize: `${fit.px}px` } as JSX.CSSProperties) : undefined}
            data-testid="enemy-name"
            data-px={fit.px}
            data-cut={fit.cut ? 'true' : undefined}
          >
            {fit.lines.length > 1 ? (
              <>
                {fit.lines[0]}
                <br />
                {fit.lines[1]}
              </>
            ) : (
              opponent.name
            )}
          </span>
          {ps.relics.length > 0 && (
            <span class="bar-relics enemy-relics">
              {ps.relics.map((r) => (
                <RelicChip key={r} relic={r} compact />
              ))}
            </span>
          )}
          <EnemyEnergyPips duel={duel} short={fit.shortPips} />
        </div>
        <div class="bar-stats">
          {/* LR-08: hand, deck and Fallen pile in one chip that opens the opponent sheet. */}
          <button
            type="button"
            class="opp-chip"
            data-testid="opponent-chip"
            aria-label={`${opponent.name}: ${ps.hand.length} in hand, ${ps.deck.length} in deck, ${ps.graveyard.length} in the Fallen pile. Details`}
            onClick={onOpponent}
          >
            <span class="counter-wrap">
              <Counter icon="hand" value={ps.hand.length} label="Cards in hand" at="hand:enemy" />
              <Floats floats={floats} at="h:enemy" />
            </span>
            <Counter icon="deck" value={ps.deck.length} label="Cards in deck" at="deck:enemy" />
            <Counter icon="fallen" value={ps.graveyard.length} label="Fallen pile" at="fallen:enemy" />
          </button>
          {recent.length > 0 && <RecentPlays plays={recent} name={opponent.name} onTap={onRecent} />}
          <span class="counter-wrap">
            <PoolChips pool={ps.pool} small />
            <Floats floats={floats} at="e:enemy" />
          </span>
          {ps.extraTurns > 0 && (
            <span class="extra-turn-chip is-small" title="Extra turn coming" aria-label={`${ps.extraTurns} extra turn${ps.extraTurns === 1 ? '' : 's'} coming`}>
              <Icon name="extraTurn" />+{ps.extraTurns}
            </span>
          )}
        </div>
      </div>
      {tillDawn && <TillDawnPill on={tillDawn.on} onTap={tillDawn.onTap} compact={enemyStatsCrowded(ps) || fit.pillIcon} />}
    </header>
  );
}

export interface PlayerBarProps {
  duel: DuelState;
  target: boolean;
  hot?: boolean;
  glimpse?: string;
  lethal?: boolean;
  floats: FloatFx[];
  flashes: FlashFx[];
  onPortrait: () => void;
  onFallen: () => void;
  onLog: () => void;
  onMenu: () => void;
  /** AF-02 life rolls and the AF-09 finisher. */
  rolls?: readonly RollFx[];
  finish?: FinishFx | null;
}

export function PlayerBar({ duel, target, hot, glimpse, lethal, floats, flashes, onPortrait, onFallen, onLog, onMenu, rolls, finish }: PlayerBarProps) {
  const ps = duel.players.player;
  return (
    <div class="duel-bar player-bar">
      <Portrait
        player="player"
        glyph="🪷"
        life={ps.life}
        maxLife={ps.maxLife}
        elements={[]}
        target={target}
        hot={hot}
        glimpse={glimpse}
        lethal={lethal}
        floats={floats}
        flashes={flashes}
        rolls={rolls}
        finish={finish}
        onClick={onPortrait}
        label="You"
      />
      <div class="bar-counters">
        <Counter icon="deck" value={ps.deck.length} label="Cards in your deck" at="deck:player" />
        <Counter icon="fallen" value={ps.graveyard.length} label="Your Fallen pile" at="fallen:player" onClick={onFallen} />
      </div>
      <span class="bar-spacer" />
      {ps.relics.length > 0 && <RelicsButton relics={ps.relics} />}
      <button type="button" class="bar-btn" onClick={onLog} aria-label="Duel log" title="Duel log" data-testid="log-button">
        <Icon name="log" />
      </button>
      <button type="button" class="bar-btn" onClick={onMenu} aria-label="Menu" title="Menu" data-testid="duel-menu">
        <Icon name="menu" />
      </button>
    </div>
  );
}

/** Your relics in one 44px button (glyph + count); tap lists them all. */
function RelicsButton({ relics }: { relics: readonly string[] }) {
  const [open, setOpen] = useState(false);
  const db = getGameDb();
  const defs = relics.map((id) => db.relics[id]).filter((r): r is RelicDef => !!r);
  if (defs.length === 0) return null;
  return (
    <>
      <button
        type="button"
        class="bar-btn relics-btn"
        onClick={() => setOpen(true)}
        aria-label={`Your relics: ${defs.map((r) => r.name).join(', ')}`}
        title="Your relics"
        data-testid="relics-button"
      >
        <span aria-hidden="true">{defs[0].glyph}</span>
        {defs.length > 1 && <span class="relics-count">{defs.length}</span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={defs.length === 1 ? defs[0].name : 'Your relics'}>
        <div class="stack">
          {defs.map((r) => (
            <div key={r.id} class="stack-sm">
              {defs.length > 1 && <div class="h3">{r.name}</div>}
              <RelicInfo relic={r} />
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}

/** LR-09: one element's pip meter (shrines, energy talismans and the floating pool of it). */
function EnergyMeterChip({ m, flash, spending, paying }: { m: EnergyMeter; flash: boolean; spending?: readonly number[]; paying?: boolean }) {
  const lp = useLongPress(() => {
    if (m.defId) showCardDetail(getCardDef(m.defId));
  });
  const label = `${m.name}: ${m.ready} of ${m.total} ready${m.pool ? `, ${m.pool} floating this turn` : ''}`;
  return (
    <span
      class={`energy-meter shrine-chip ${m.ready === 0 ? 'is-spent' : ''} ${flash ? 'is-new' : ''} ${paying ? 'is-paying' : ''}`}
      data-paying={paying ? 'true' : undefined}
      data-testid="energy-meter"
      data-meter={m.key}
      data-ready={m.ready}
      aria-label={label}
      title={label}
      {...lp}
    >
      <span class={`energy-meter-orb ${m.key === 'any' ? 'is-any' : elementClasses(m.elements)}`} aria-hidden="true">
        <IconText text={m.glyph} />
      </span>
      <span class="energy-pips" aria-hidden="true">
        {m.pips.map((p, i) => (
          <span key={i} class={`energy-pip is-${p.kind} ${p.on ? 'is-on' : ''} ${spending?.includes(i) ? 'is-spending' : ''}`} />
        ))}
      </span>
    </span>
  );
}

/**
 * Your energy row (LR-09): the total first, then one pip meter per element (wrapping onto a
 * second line rather than overflowing), the floating pool as glowing pips in its element's
 * meter, and the Tailwind chip. Pips being spent flash.
 */
export function ShrineRow({
  duel,
  newShrines,
  floats = [],
  drop,
  paying,
}: {
  duel: DuelState;
  newShrines: Set<string>;
  floats?: FloatFx[];
  /** FC-21: a held shrine can land here (`hot`: it is over the board, so a release plays it). */
  drop?: boolean | 'hot';
  /** The sources a payment preview would exhaust (the stake prompt, 5.4d): outlined. */
  paying?: ReadonlySet<string>;
  /** Unused since LR-09 (the row wraps instead of measuring); kept for callers. */
  vw?: number;
}) {
  const ps = duel.players.player;
  const meters = energyMeters(ps);
  const energy = getEnergy(duel, 'player').total;
  const tailwind = tailwindOf(duel, energy);
  // Pips that just went out flash once (a state change, so a later render can't cut it short).
  const prevReady = useRef<Map<string, number> | null>(null);
  const [spending, setSpending] = useState<Map<string, number[]>>(EMPTY_SPENT);
  const readySig = meters.map((m) => `${m.key}:${m.ready - m.pool}`).join(',');
  useLayoutEffect(() => {
    const prev = prevReady.current;
    prevReady.current = readySources(meters);
    if (!prev) return undefined;
    const spent = spentPips(prev, meters);
    if (spent.size === 0) return undefined;
    setSpending(spent);
    const t = setTimeout(() => setSpending(EMPTY_SPENT), 700);
    return () => clearTimeout(t);
  }, [readySig]);
  const pool = ps.pool.length;
  return (
    <div class={`shrine-row energy-row ${drop ? 'is-drop-zone' : ''} ${drop === 'hot' ? 'is-drop-hot' : ''}`} data-testid="player-shrines" data-drop={drop ? (drop === 'hot' ? 'hot' : 'on') : undefined}>
      {/* The Tailwind chip (0b) is the total itself, while that energy can carry a Windsown card or
          Spur in. K25 (WP14-PHONE-02): a tap shows its 0b reminder (touch never shows `title`). */}
      <span
        class={`energy-total ${tailwind !== null ? 'is-tailwind' : ''}`}
        aria-label={
          tailwind !== null
            ? `${BUTTON.tailwind} ${tailwind}: ${STATIC.tailwindReminder}${pool ? ` ${pool} of it floating this turn.` : ''}`
            : `${energy} energy ready${pool ? `, ${pool} of it floating this turn` : ''}`
        }
        title={tailwind !== null ? `${BUTTON.tailwind}: ${STATIC.tailwindReminder}` : 'Energy ready'}
        data-testid="energy-total"
        data-tailwind={tailwind !== null ? 'true' : undefined}
        {...(tailwind !== null
          ? { role: 'button', tabIndex: 0, onClick: () => actions.showToast(STATIC.tailwindReminder), onKeyDown: (e: KeyboardEvent) => e.key === 'Enter' && actions.showToast(STATIC.tailwindReminder) }
          : {})}
      >
        <span class="energy-icon" aria-hidden="true">
          <Icon name={tailwind !== null ? 'tailwind' : 'energy'} />
        </span>
        <span class="energy-num">{energy}</span>
        {tailwind !== null ? (
          <span class="energy-label" data-testid="tailwind-chip">
            {BUTTON.tailwind}
          </span>
        ) : (
          <span class="energy-label">energy</span>
        )}
        <Floats floats={floats} at="e:player" />
      </span>
      <div class="shrine-chips energy-meters">
        {meters.length === 0 && <span class="faint tiny">No shrines yet: play one from your hand</span>}
        {meters.map((m) => (
          <EnergyMeterChip
            key={m.key}
            m={m}
            flash={ps.shrines.some((s) => newShrines.has(s.uid) && m.uids.includes(s.uid))}
            spending={spending.get(m.key)}
            paying={!!paying && m.uids.some((u) => paying.has(u))}
          />
        ))}
      </div>
    </div>
  );
}

const EMPTY_SPENT: Map<string, number[]> = new Map();
