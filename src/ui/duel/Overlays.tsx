/** Full-board overlays: opponent intro, opening hand (mulligan), game over, and the effects layer. */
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
import type { FxState } from './fx';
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
            Mulligan
          </Button>
          <Button variant="primary" block onClick={onKeep} data-testid="keep-hand">
            Keep hand
          </Button>
        </div>
        <div class="tiny faint text-center mull-note">
          {left === 0
            ? 'No mulligans left.'
            : freeLeft > 0
              ? `${freeLeft} free mulligan${freeLeft === 1 ? '' : 's'} (full 7 cards) · ${left} left in total`
              : `Each further mulligan draws one card fewer · ${left} left`}
        </div>
      </div>
    </div>
  );
}

export function GameOverOverlay({ won, opponent, rebirths, onContinue }: {
  won: boolean;
  opponent: OpponentDef;
  rebirths: number;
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
    </>
  );
}

/** Cast spotlight, the wheel's vortex and notices. Purely visual (never blocks taps). */
export function FxLayer({ fx }: { fx: FxState }) {
  return (
    <div class="fx-layer" aria-hidden="true">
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
      {fx.spots.map((s) => (
        <div
          key={s.id}
          class={`spot spot-${s.owner}`}
          style={{ '--fx-delay': `${s.delay}ms`, '--spot-dur': `${s.duration}ms` } as JSX.CSSProperties}
        >
          <div class="spot-caption">{s.caption}</div>
          <CardFace card={s.defId} size="md" width={s.owner === 'enemy' ? 168 : 132} onLongPress={false} />
          {s.detail && <div class="spot-detail">{s.detail}</div>}
        </div>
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
