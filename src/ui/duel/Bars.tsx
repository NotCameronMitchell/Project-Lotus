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
import { BUTTON, GLIMPSE, STATIC } from './copy';
import type { FinishFx, FlashFx, FloatFx, RollFx } from './fx';
import { groupShrines } from './logic';
import type { ShrineGroup } from './logic';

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
            {f.text}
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
}

/** Round glyph portrait with a life pill; also the player's target button. */
const NO_ROLLS: readonly RollFx[] = [];
const PETALS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export function Portrait({ player, glyph, life: rawLife, maxLife, elements, target, hot, glimpse, lethal, floats, flashes, rolls = NO_ROLLS, finish, onClick, label }: PortraitProps) {
  const flash = flashes.find((f) => f.player === player);
  // AF-08: never below 0 on screen.
  const life = useRolledLife(rawLife, player, rolls);
  const low = life <= Math.max(5, Math.round(maxLife * 0.25));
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
            {glyph}
          </span>
        </span>
      </span>
      <span class={`portrait-life ${low ? 'is-low' : ''}`} data-testid={`${player}-life`}>
        <span class="life-heart" aria-hidden="true">
          ❤
        </span>
        {life}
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
        {icon === 'fallen' ? '🥀' : ''}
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
            {g.glyph}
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
export function EnemyEnergyPips({ duel }: { duel: DuelState }) {
  const ps = duel.players.enemy;
  const groups = groupShrines(ps.shrines);
  const talismans = ps.talismans.filter((t) => (getCardDef(t.defId).produces ?? []).length > 0);
  const ready = groups.reduce((n, g) => n + g.ready, 0) + talismans.filter((t) => !t.exhausted).length + ps.pool.length;
  const total = groups.reduce((n, g) => n + g.total, 0) + talismans.length;
  const threat = duel.active === 'player' && ps.hand.length > 0 && ready > 0 && duel.phase !== 'mulligan' && duel.phase !== 'ended';
  const label = `Energy ready: ${ready} of ${total}`;
  if (total === 0 && ps.pool.length === 0) return <span class="enemy-pips faint tiny">no shrines</span>;
  const pips: Array<{ key: string; cls: string; on: boolean }> = [];
  for (const g of groups) {
    for (let i = 0; i < g.total; i++) pips.push({ key: `${g.key}-${i}`, cls: elementClasses(g.elements), on: i < g.ready });
  }
  for (const t of talismans) pips.push({ key: t.uid, cls: `${elementClasses(getCardDef(t.defId).produces ?? [])} is-talisman`, on: !t.exhausted });
  const many = pips.length > 4;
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

/** Till dawn (5.8): the 🌙 pill at the right edge of the enemy bar, enemy turn only (icon-only at 360). */
export function TillDawnPill({ on, onTap }: { on: boolean; onTap: () => void }) {
  return (
    <button
      type="button"
      class={`till-dawn-pill ${on ? 'is-on' : ''}`}
      aria-pressed={on ? 'true' : 'false'}
      aria-label={BUTTON.tillDawn}
      title={STATIC.tillDawnReminder}
      data-testid="till-dawn"
      onClick={onTap}
    >
      <span aria-hidden="true">🌙</span>
      <span class="till-dawn-label">{BUTTON.tillDawn}</span>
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
  onFallen: () => void;
  /** Till dawn (5.8): shown on the enemy's turn. */
  tillDawn?: { on: boolean; onTap: () => void } | null;
  /** The Glimpse's life delta of the enemy (5.6). */
  glimpse?: string;
  /** AF-02 life rolls and the AF-09 finisher. */
  rolls?: readonly RollFx[];
  finish?: FinishFx | null;
}

export function EnemyBar({ duel, opponent, target, hot, floats, flashes, onPortrait, onFallen, tillDawn, glimpse, rolls, finish }: EnemyBarProps) {
  const ps = duel.players.enemy;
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
      />
      <div class="bar-info">
        <div class="bar-name-row">
          <span class="bar-name">{opponent.name}</span>
          {opponent.tier !== 'normal' && <span class={`tier-tag tier-${opponent.tier}`}>{opponent.tier === 'boss' ? 'Boss' : 'Elite'}</span>}
          {ps.relics.length > 0 && (
            <span class="bar-relics enemy-relics">
              {ps.relics.map((r) => (
                <RelicChip key={r} relic={r} compact />
              ))}
            </span>
          )}
          <EnemyEnergyPips duel={duel} />
        </div>
        <div class="bar-stats">
          <span class="counter-wrap">
            <Counter icon="hand" value={ps.hand.length} label="Cards in hand" at="hand:enemy" />
            <Floats floats={floats} at="h:enemy" />
          </span>
          <Counter icon="deck" value={ps.deck.length} label="Cards in deck" at="deck:enemy" />
          <Counter icon="fallen" value={ps.graveyard.length} label="Fallen pile" at="fallen:enemy" onClick={onFallen} />
          <span class="counter-wrap">
            <PoolChips pool={ps.pool} small />
            <Floats floats={floats} at="e:enemy" />
          </span>
          {ps.extraTurns > 0 && (
            <span class="extra-turn-chip is-small" title="Extra turn coming" aria-label={`${ps.extraTurns} extra turn${ps.extraTurns === 1 ? '' : 's'} coming`}>
              ⏳+{ps.extraTurns}
            </span>
          )}
        </div>
      </div>
      {tillDawn && <TillDawnPill on={tillDawn.on} onTap={tillDawn.onTap} />}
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
        <span aria-hidden="true">📜</span>
      </button>
      <button type="button" class="bar-btn" onClick={onMenu} aria-label="Menu" title="Menu" data-testid="duel-menu">
        <span aria-hidden="true">☰</span>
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

function ShrineChip({ group, flash, paying }: { group: ShrineGroup; flash: boolean; paying?: boolean }) {
  const def = getCardDef(group.defId);
  const lp = useLongPress(() => showCardDetail(def));
  const spent = group.ready === 0;
  return (
    <span
      class={`shrine-chip ${spent ? 'is-spent' : ''} ${flash ? 'is-new' : ''} ${paying ? 'is-paying' : ''}`}
      data-paying={paying ? 'true' : undefined}
      aria-label={`${def.name}: ${group.ready} of ${group.total} ready`}
      title={`${def.name}: ${group.ready}/${group.total} ready`}
      {...lp}
    >
      <span class={`shrine-chip-orb ${elementClasses(group.elements)}`} aria-hidden="true">
        {group.elements.map((e) => (
          <span key={e}>{ELEMENT_INFO[e].glyph}</span>
        ))}
      </span>
      <span class="shrine-chip-num">
        {group.ready}
        <span class="shrine-chip-total">/{group.total}</span>
      </span>
    </span>
  );
}

/**
 * Your energy bar: total energy ready (shrines, energy talismans and floating
 * energy), the floating pool as chips, then your shrines grouped by element.
 */
export function ShrineRow({
  duel,
  newShrines,
  floats = [],
  drop,
  paying,
  vw,
}: {
  duel: DuelState;
  newShrines: Set<string>;
  floats?: FloatFx[];
  drop?: boolean;
  /** The sources a payment preview would exhaust (the stake prompt, 5.4d): outlined. */
  paying?: ReadonlySet<string>;
  /**
   * The viewport width (`useViewport`). Never `window.innerWidth` in a render: reading it
   * forces a layout of everything the render has changed so far (PF-01).
   */
  vw: number;
}) {
  const ps = duel.players.player;
  const groups = groupShrines(ps.shrines);
  const energy = getEnergy(duel, 'player').total;
  const poolW = poolGroups(ps.pool).length * 46;
  const width = groups.reduce((n, g) => n + (g.elements.length > 1 ? 74 : 66), 0) + 104 + poolW;
  const room = Math.min(vw, 480) - 20;
  const crowded = width > room;
  const overflowing = crowded && width - 60 - groups.length * 8 > room;
  return (
    <div class={`shrine-row ${crowded ? 'is-crowded' : ''} ${drop ? 'is-drop-zone' : ''}`} data-testid="player-shrines">
      <span class="energy-total" aria-label={`${energy} energy ready`} title="Energy ready" data-testid="energy-total">
        <span class="energy-icon" aria-hidden="true">
          ✦
        </span>
        <span class="energy-num">{energy}</span>
        <span class="energy-label">energy</span>
        <Floats floats={floats} at="e:player" />
      </span>
      <PoolChips pool={ps.pool} />
      <div class={`shrine-chips ${overflowing ? 'is-overflowing' : ''}`}>
        {groups.length === 0 && <span class="faint tiny">No shrines yet: play one from your hand</span>}
        {groups.map((g) => (
          <ShrineChip key={g.key} group={g} flash={g.uids.some((u) => newShrines.has(u))} paying={!!paying && g.uids.some((u) => paying.has(u))} />
        ))}
      </div>
    </div>
  );
}
