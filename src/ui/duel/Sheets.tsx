/** Bottom sheets used by the duel screen: log, menu, Fallen piles, opponent info. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { getGameDb } from '../../engine';
import type { CardInstance, DuelState, LogEntry, OpponentDef } from '../../engine';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { Glyph, Icon } from '../components/icons';
import { CardFace } from '../components/CardFace';
import { showCardDetail } from '../components/CardDetailSheet';
import { ConfirmModal, Sheet } from '../components/Sheet';
import { buzz, haptics } from '../feel';
import { Segmented } from '../screens/parts/Segmented';
import { CALM_COPY, WAKE_COPY } from '../screens/SettingsScreen';
import { MENU } from './copy';
import { OpponentInfo } from './Overlays';
import { duelCue } from './cues';
import { ALMANAC_LABEL, openAlmanac } from '../almanac/nav';

const LOG_ICONS: Array<[RegExp, string]> = [
  [/\(Nettle\)\.$/, '🌵'],
  [/\(Perennial\)\.$/, '🔁'],
  [/\(Riteflare\)\.$/, '🕯️'],
  [/\bfinds? (no |a |an )?.* in (your|its) deck\.$/, '🔍'],
  [/\boffers? up\b/, '🩸'],
  [/\bextra turn\b/, '⏳'],
  [/shuffles their hand and Fallen pile/, '🌀'],
  [/\bgains? \d+ (\w+ )?energy\b/, '✨'],
];

/** A small glyph for log lines about v0.2 mechanics (search, sacrifice, extra turns...). */
export function logIcon(line: string): string | null {
  for (const [re, icon] of LOG_ICONS) if (re.test(line)) return icon;
  return null;
}

/** A log line split into text and card names (FC-10: card chips). */
export type LogSegment = { text: string; defId?: string };

let nameMatcher: { re: RegExp; byName: Map<string, string> } | null = null;

/** One regex over every card name, longest first (so "Pillar Sage" wins over a shorter name). */
function matcher(): { re: RegExp; byName: Map<string, string> } {
  if (nameMatcher) return nameMatcher;
  const byName = new Map<string, string>();
  for (const def of Object.values(getGameDb().cards)) if (def.name && !byName.has(def.name)) byName.set(def.name, def.id);
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A whole name: not inside a word, and followed by no letter but a possessive ("Pillar Sage's ability").
  nameMatcher = { re: new RegExp(`(?<![\\w'])(${names.map(esc).join('|')})(?!\\w)(?!'(?!s\\b)\\w)`, 'g'), byName };
  return nameMatcher;
}

/** FC-10: split a log line around the card names it mentions. Pure (given the card database). */
export function logSegments(line: string): LogSegment[] {
  const { re, byName } = matcher();
  const out: LogSegment[] = [];
  let at = 0;
  re.lastIndex = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > at) out.push({ text: line.slice(at, m.index) });
    out.push({ text: m[1], defId: byName.get(m[1]) });
    at = m.index + m[1].length;
  }
  if (at < line.length) out.push({ text: line.slice(at) });
  return out;
}

/** FC-10: who a log line is about: you (🪷), the opponent (their glyph), or neither. */
export function logActor(line: string): 'player' | 'enemy' | null {
  if (/^(You|Your)\b/.test(line)) return 'player';
  if (/^Enemy\b/.test(line)) return 'enemy';
  return null;
}

/** Duel log, grouped by turn, newest at the bottom (scrolled into view on open). */
export function LogSheet({ open, log, onClose, enemyName, enemyGlyph = '👤', turn }: {
  open: boolean;
  log: LogEntry[];
  onClose: () => void;
  enemyName: string;
  /** The opponent's portrait glyph (the actor icon of their lines). */
  enemyGlyph?: string;
  turn: number;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 30);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open, log.length]);

  // Closed, the sheet draws nothing: build no lines (a long log costs every render, PF-01).
  if (!open) return <Sheet open={false} onClose={onClose} />;
  const groups: Array<{ turn: number; lines: string[] }> = [];
  for (const e of log) {
    const g = groups[groups.length - 1];
    if (g && g.turn === e.turn) g.lines.push(e.text);
    else groups.push({ turn: e.turn, lines: [e.text] });
  }
  // The engine says "Enemy"; use the opponent's name in the log.
  const name = (s: string) => s.replace(/\bEnemy's\b/g, `${enemyName}'s`).replace(/\bEnemy\b/g, enemyName);

  return (
    <Sheet open={open} onClose={onClose} title={turn > 0 ? MENU.logTitle(turn) : 'Duel log'} class="log-sheet">
      <div class="duel-log" data-testid="duel-log">
        {groups.length === 0 && <p class="muted small">Nothing has happened yet.</p>}
        {groups.map((g, i) => (
          <section key={i} class="log-turn">
            <div class="log-turn-head">{g.turn === 0 ? 'Setup' : `Turn ${g.turn}`}</div>
            {g.lines.map((l, j) => {
              const icon = logIcon(l);
              const actor = logActor(l);
              return (
                <p key={j} class={`log-line ${actor === 'player' ? 'is-mine' : actor === 'enemy' ? 'is-theirs' : ''}`} data-testid="log-line">
                  {actor && (
                    <span class={`log-actor is-${actor}`} aria-hidden="true">
                      {actor === 'player' ? <Icon name="lotus" class="tint" /> : enemyGlyph}
                    </span>
                  )}
                  {icon && (
                    <span class="log-icon" aria-hidden="true">
                      <Glyph g={icon} class="tint" />
                    </span>
                  )}
                  {logSegments(name(l)).map((seg, k) =>
                    seg.defId ? (
                      <button key={k} type="button" class="log-chip" data-testid="log-chip" onClick={() => showCardDetail(seg.defId!)}>
                        {seg.text}
                      </button>
                    ) : (
                      seg.text
                    ),
                  )}
                </p>
              );
            })}
          </section>
        ))}
        <div ref={end} />
      </div>
    </Sheet>
  );
}

function MenuToggle({ title, sub, checked, onChange, testId }: { title: string; sub?: string; checked: boolean; onChange: (v: boolean) => void; testId: string }) {
  return (
    <label class="list duel-menu-toggle">
      <span class="list-item">
        <span class="list-item-text">
          <span class="list-item-title">{title}</span>
          {sub && <span class="list-item-sub">{sub}</span>}
        </span>
        <span class="toggle">
          <input
            type="checkbox"
            checked={checked}
            data-testid={testId}
            onChange={(e) => {
              duelCue('ui.toggle');
              onChange((e.currentTarget as HTMLInputElement).checked);
            }}
          />
          <span class="toggle-track" />
        </span>
      </span>
    </label>
  );
}

/**
 * The duel menu: the turn number (moved here from the phase bar, 5.2), the Feel and Duel
 * settings without leaving the duel (5.10: wake, auto-end and tips; 5.8: the wake setting),
 * deck, leave, abandon.
 */
export function MenuSheet({ open, onClose, turn }: { open: boolean; onClose: () => void; turn: number }) {
  const settings = useStore((s) => s.meta.settings);
  const [confirm, setConfirm] = useState(false);
  const set = actions.setSettings;
  return (
    <>
      <Sheet open={open && !confirm} onClose={onClose} title={MENU.title}>
        <div class="stack duel-menu">
          {turn > 0 && (
            <div class="duel-menu-turn small muted" data-testid="menu-turn">
              {MENU.turn(turn)}
            </div>
          )}
          <section class="duel-menu-group" data-testid="duel-menu-settings">
            <h3 class="section-label">{MENU.duel}</h3>
            <div class="duel-menu-choice">
              <span class="list-item-title">{MENU.wake}</span>
              <Segmented
                label={MENU.wake}
                value={settings.wake}
                onChange={(v) => set({ wake: v })}
                options={[
                  { value: 'light', label: 'Light sleep', testId: 'menu-wake-light' },
                  { value: 'wide', label: 'Wide awake', testId: 'menu-wake-wide' },
                ]}
              />
              <span class="list-item-sub">{WAKE_COPY[settings.wake]}</span>
            </div>
            <MenuToggle title={MENU.autoEnd} sub={MENU.autoEndHint} checked={settings.autoEnd} onChange={(v) => set({ autoEnd: v })} testId="menu-auto-end" />
            <MenuToggle title={MENU.tips} sub={MENU.tipsHint} checked={settings.tips} onChange={(v) => set({ tips: v })} testId="menu-tips" />
            <h3 class="section-label">{MENU.feel}</h3>
            <MenuToggle title={MENU.sound} checked={settings.sfxVolume > 0} onChange={(v) => actions.setSound(v)} testId="menu-sound" />
            <MenuToggle
              title={MENU.haptics}
              checked={settings.haptics}
              onChange={(v) => {
                haptics.setEnabled(v);
                set({ haptics: v });
                if (v) buzz('light');
              }}
              testId="menu-haptics"
            />
            <MenuToggle title={MENU.fast} checked={settings.fastAnimations} onChange={(v) => set({ fastAnimations: v })} testId="menu-fast" />
            <div class="duel-menu-choice">
              <span class="list-item-title">{MENU.calm}</span>
              <Segmented
                label={MENU.calm}
                value={settings.calmMotion}
                onChange={(v) => set({ calmMotion: v })}
                options={[
                  { value: 'system', label: 'System', testId: 'menu-calm-system' },
                  { value: 'on', label: 'On', testId: 'menu-calm-on' },
                  { value: 'off', label: 'Off', testId: 'menu-calm-off' },
                ]}
              />
              <span class="list-item-sub">{CALM_COPY[settings.calmMotion]}</span>
            </div>
          </section>
          <Button
            block
            icon="🎴"
            onClick={() => {
              onClose();
              actions.openDeck();
            }}
          >
            View deck
          </Button>
          <Button
            block
            icon={<Icon name="almanac" />}
            onClick={() => {
              onClose();
              openAlmanac();
            }}
            data-testid="menu-almanac"
          >
            {ALMANAC_LABEL}
          </Button>
          <Button
            block
            icon="🏡"
            sub="The duel is saved: continue any time"
            onClick={() => {
              onClose();
              actions.navigate('home');
            }}
          >
            Back to home
          </Button>
          <Button block variant="ghost" icon="🥀" onClick={() => setConfirm(true)}>
            Abandon run
          </Button>
        </div>
      </Sheet>
      <ConfirmModal
        open={confirm}
        title="Abandon this run?"
        message="The run ends now. Petals you earned so far are kept."
        confirmLabel="Abandon"
        danger
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          onClose();
          actions.abandonRun();
        }}
      />
    </>
  );
}

/** A Fallen pile (graveyard) as small cards, newest first. */
export function PileSheet({ open, title, cards, onClose }: { open: boolean; title: string; cards: CardInstance[]; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {cards.length === 0 ? (
        <p class="muted small">Empty. Fallen spirits and spent rites rest here.</p>
      ) : (
        <div class="card-grid pile-grid">
          {[...cards].reverse().map((c) => (
            // LR-15: no ⓘ button over the name; tapping the card opens its details.
            <CardFace key={c.uid} card={c.defId} size="sm" width={84} onClick={() => showCardDetail(c.defId)} />
          ))}
        </div>
      )}
    </Sheet>
  );
}

/** Opponent details (tap the enemy portrait). */
export function OpponentSheet({ open, opponent, duel, onClose, onFallen }: {
  open: boolean;
  opponent: OpponentDef;
  duel: DuelState;
  onClose: () => void;
  onFallen: () => void;
}) {
  const ps = duel.players.enemy;
  return (
    <Sheet open={open} onClose={onClose} title={opponent.name}>
      <div class="stack">
        <OpponentInfo opponent={opponent} life={ps.life} relics={ps.relics} compact />
        <div class="row center gap-sm wrap">
          <span class="badge">
            <Icon name="hand" /> {ps.hand.length} in hand
          </span>
          <span class="badge">
            <Icon name="deck" /> {ps.deck.length} in deck
          </span>
          <span class="badge">
            <Icon name="shrine" /> {ps.shrines.length} {ps.shrines.length === 1 ? 'shrine' : 'shrines'}
          </span>
          {ps.talismans.length > 0 && (
            <span class="badge">
              <Icon name="talisman" /> {ps.talismans.length} {ps.talismans.length === 1 ? 'talisman' : 'talismans'}
            </span>
          )}
        </div>
        <Button block onClick={onFallen} icon="🥀">
          Fallen pile ({ps.graveyard.length})
        </Button>
      </div>
    </Sheet>
  );
}
