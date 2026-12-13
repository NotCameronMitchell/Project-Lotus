/** Bottom sheets used by the duel screen: log, menu, Fallen piles, opponent info. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { CardInstance, DuelState, LogEntry, OpponentDef } from '../../engine';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { CardFace } from '../components/CardFace';
import { ConfirmModal, Sheet } from '../components/Sheet';
import { OpponentInfo } from './Overlays';

const LOG_ICONS: Array<[RegExp, string]> = [
  [/\(Thorns\)\.$/, '🌵'],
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

/** Duel log, grouped by turn, newest at the bottom (scrolled into view on open). */
export function LogSheet({ open, log, onClose, enemyName }: { open: boolean; log: LogEntry[]; onClose: () => void; enemyName: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 30);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open, log.length]);

  const groups: Array<{ turn: number; lines: string[] }> = [];
  for (const e of log) {
    const g = groups[groups.length - 1];
    if (g && g.turn === e.turn) g.lines.push(e.text);
    else groups.push({ turn: e.turn, lines: [e.text] });
  }
  // The engine says "Enemy"; use the opponent's name in the log.
  const name = (s: string) => s.replace(/\bEnemy's\b/g, `${enemyName}'s`).replace(/\bEnemy\b/g, enemyName);

  return (
    <Sheet open={open} onClose={onClose} title="Duel log" class="log-sheet">
      <div class="duel-log" data-testid="duel-log">
        {groups.length === 0 && <p class="muted small">Nothing has happened yet.</p>}
        {groups.map((g, i) => (
          <section key={i} class="log-turn">
            <div class="log-turn-head">{g.turn === 0 ? 'Setup' : `Turn ${g.turn}`}</div>
            {g.lines.map((l, j) => {
              const icon = logIcon(l);
              return (
                <p key={j} class={`log-line ${/^(You|Your)\b/.test(l) ? 'is-mine' : /^Enemy\b/.test(l) ? 'is-theirs' : ''}`}>
                  {icon && (
                    <span class="log-icon" aria-hidden="true">
                      {icon}
                    </span>
                  )}
                  {name(l)}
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

/** Menu: deck, animation speed, leave (the run is saved), abandon. */
export function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const fast = useStore((s) => s.meta.settings.fastAnimations);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Sheet open={open && !confirm} onClose={onClose} title="Duel menu">
        <div class="stack">
          <label class="list duel-menu-toggle">
            <span class="list-item">
              <span class="list-item-text">
                <span class="list-item-title">Fast animations</span>
                <span class="list-item-sub">Halves enemy turn pauses and effects</span>
              </span>
              <span class="toggle">
                <input
                  type="checkbox"
                  checked={fast}
                  onChange={(e) => actions.setSettings({ fastAnimations: (e.currentTarget as HTMLInputElement).checked })}
                />
                <span class="toggle-track" />
              </span>
            </span>
          </label>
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
            <CardFace key={c.uid} card={c.defId} size="sm" width={84} info />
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
          <span class="badge">✋ {ps.hand.length} in hand</span>
          <span class="badge">🎴 {ps.deck.length} in deck</span>
          <span class="badge">⛩️ {ps.shrines.length} {ps.shrines.length === 1 ? 'shrine' : 'shrines'}</span>
          {ps.talismans.length > 0 && (
            <span class="badge">◈ {ps.talismans.length} {ps.talismans.length === 1 ? 'talisman' : 'talismans'}</span>
          )}
        </div>
        <Button block onClick={onFallen} icon="🥀">
          Fallen pile ({ps.graveyard.length})
        </Button>
      </div>
    </Sheet>
  );
}
