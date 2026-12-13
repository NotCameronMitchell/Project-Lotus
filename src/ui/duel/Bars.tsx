/** Enemy bar, player bar, shrine row and the player portraits (life + target). */
import { useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { ELEMENT_INFO, getCardDef, getEnergy, getGameDb } from '../../engine';
import type { DuelState, OpponentDef, PlayerId, RelicDef } from '../../engine';
import { showCardDetail } from '../components/CardDetailSheet';
import { elementClasses } from '../components/elements';
import { RelicChip, RelicInfo } from '../components/RelicChip';
import { Modal } from '../components/Sheet';
import { useLongPress } from '../components/useLongPress';
import type { FlashFx, FloatFx } from './fx';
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

export interface PortraitProps {
  player: PlayerId;
  glyph: string;
  life: number;
  maxLife: number;
  elements: OpponentDef['elements'];
  /** Valid target for the card being cast. */
  target?: boolean;
  /** Preview of incoming combat damage (blocking). */
  incoming?: number;
  floats: FloatFx[];
  flashes: FlashFx[];
  onClick?: () => void;
  label: string;
}

/** Round glyph portrait with a life pill; also the player's target button. */
export function Portrait({ player, glyph, life, maxLife, elements, target, incoming, floats, flashes, onClick, label }: PortraitProps) {
  const flash = flashes.find((f) => f.player === player);
  const low = life <= Math.max(5, Math.round(maxLife * 0.25));
  return (
    <button
      type="button"
      class={`portrait portrait-${player} ${target ? 'is-target' : ''} ${flash ? `flash-${flash.cls}` : ''}`}
      style={flash ? ({ '--fx-delay': `${flash.delay}ms` } as JSX.CSSProperties) : undefined}
      data-testid={player === 'player' ? 'player-portrait' : 'enemy-portrait'}
      aria-label={`${label}: ${life} life${target ? ' (tap to target)' : ''}`}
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
      {incoming !== undefined && incoming > 0 && (
        <span class={`portrait-incoming ${incoming >= life ? 'is-lethal' : ''}`} aria-label={`${incoming} incoming damage`}>
          -{incoming}
        </span>
      )}
      <Floats floats={floats} at={`p:${player}`} />
    </button>
  );
}

/** Small counter: CSS icon + number. */
function Counter({ icon, value, label, onClick, children }: {
  icon: 'hand' | 'deck' | 'fallen';
  value: number;
  label: string;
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
      <button type="button" class="counter is-button" aria-label={`${label}: ${value}`} title={label} onClick={onClick}>
        {content}
      </button>
    );
  }
  return (
    <span class="counter" aria-label={`${label}: ${value}`} title={label}>
      {content}
    </span>
  );
}

function ShrinePips({ groups }: { groups: ShrineGroup[] }) {
  if (groups.length === 0) return <span class="shrine-pips faint tiny">no shrines</span>;
  if (groups.length > 3) {
    // Many kinds: one dot per kind + the total, so it always fits.
    const ready = groups.reduce((n, g) => n + g.ready, 0);
    const total = groups.reduce((n, g) => n + g.total, 0);
    return (
      <span class="shrine-pips" aria-label={`Shrines: ${ready} of ${total} ready`}>
        <span class="shrine-pip">
          <span class="shrine-dots" aria-hidden="true">
            {groups.map((g) => (
              <span key={g.key} class={`shrine-dot ${elementClasses(g.elements)} ${g.ready === 0 ? 'is-spent' : ''}`} />
            ))}
          </span>
          <span class="shrine-pip-num">
            {ready}
            <span class="faint">/{total}</span>
          </span>
        </span>
      </span>
    );
  }
  return (
    <span class="shrine-pips" aria-label={`Shrines: ${groups.map((g) => `${g.ready} of ${g.total} ${g.elements.map((e) => ELEMENT_INFO[e].name).join('/')}`).join(', ')}`}>
      {groups.map((g) => (
        <span key={g.key} class="shrine-pip">
          <span class={`shrine-dot ${elementClasses(g.elements)}`} aria-hidden="true" />
          <span class="shrine-pip-num">
            {g.ready}
            <span class="faint">/{g.total}</span>
          </span>
        </span>
      ))}
    </span>
  );
}

export interface EnemyBarProps {
  duel: DuelState;
  opponent: OpponentDef;
  target: boolean;
  floats: FloatFx[];
  flashes: FlashFx[];
  onPortrait: () => void;
  onFallen: () => void;
}

export function EnemyBar({ duel, opponent, target, floats, flashes, onPortrait, onFallen }: EnemyBarProps) {
  const ps = duel.players.enemy;
  const groups = groupShrines(ps.shrines);
  return (
    <header class="duel-bar enemy-bar">
      <Portrait
        player="enemy"
        glyph={opponent.glyph}
        life={ps.life}
        maxLife={ps.maxLife}
        elements={opponent.elements}
        target={target}
        floats={floats}
        flashes={flashes}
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
        </div>
        <div class="bar-stats">
          <span class="counter-wrap">
            <Counter icon="hand" value={ps.hand.length} label="Cards in hand" />
            <Floats floats={floats} at="h:enemy" />
          </span>
          <Counter icon="deck" value={ps.deck.length} label="Cards in deck" />
          <Counter icon="fallen" value={ps.graveyard.length} label="Fallen pile" onClick={onFallen} />
          <ShrinePips groups={groups} />
        </div>
      </div>
    </header>
  );
}

export interface PlayerBarProps {
  duel: DuelState;
  target: boolean;
  incoming?: number;
  floats: FloatFx[];
  flashes: FlashFx[];
  onPortrait: () => void;
  onFallen: () => void;
  onLog: () => void;
  onMenu: () => void;
}

export function PlayerBar({ duel, target, incoming, floats, flashes, onPortrait, onFallen, onLog, onMenu }: PlayerBarProps) {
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
        incoming={incoming}
        floats={floats}
        flashes={flashes}
        onClick={onPortrait}
        label="You"
      />
      <div class="bar-counters">
        <Counter icon="deck" value={ps.deck.length} label="Cards in your deck" />
        <Counter icon="fallen" value={ps.graveyard.length} label="Your Fallen pile" onClick={onFallen} />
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

function ShrineChip({ group, flash }: { group: ShrineGroup; flash: boolean }) {
  const def = getCardDef(group.defId);
  const lp = useLongPress(() => showCardDetail(def));
  const spent = group.ready === 0;
  return (
    <span
      class={`shrine-chip ${spent ? 'is-spent' : ''} ${flash ? 'is-new' : ''}`}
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

/** Your shrines grouped by element (ready/total) and total ready energy. */
export function ShrineRow({ duel, newShrines }: { duel: DuelState; newShrines: Set<string> }) {
  const ps = duel.players.player;
  const groups = groupShrines(ps.shrines);
  const energy = getEnergy(duel, 'player').total;
  const width = groups.reduce((n, g) => n + (g.elements.length > 1 ? 74 : 66), 0) + 104;
  const crowded = width > Math.min(typeof window === 'undefined' ? 390 : window.innerWidth, 480) - 20;
  const overflowing = crowded && width - 60 - groups.length * 8 > Math.min(typeof window === 'undefined' ? 390 : window.innerWidth, 480) - 20;
  return (
    <div class={`shrine-row ${crowded ? 'is-crowded' : ''}`} data-testid="player-shrines">
      <span class="energy-total" aria-label={`${energy} energy ready`} title="Energy ready">
        <span class="energy-icon" aria-hidden="true">
          ✦
        </span>
        <span class="energy-num">{energy}</span>
        <span class="energy-label">energy</span>
      </span>
      <div class={`shrine-chips ${overflowing ? 'is-overflowing' : ''}`}>
        {groups.length === 0 && <span class="faint tiny">No shrines yet: play one from your hand</span>}
        {groups.map((g) => (
          <ShrineChip key={g.key} group={g} flash={g.uids.some((u) => newShrines.has(u))} />
        ))}
      </div>
    </div>
  );
}
