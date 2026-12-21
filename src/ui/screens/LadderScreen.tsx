import { useEffect, useState } from 'preact/hooks';
import type { OpponentDef, RunState } from '../../engine';
import { enemyLife, enemyRelics, fullDeck, petalMultiplier, startingLives } from '../../run';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { Glyph, Icon, IconText } from '../components/icons';
import { ElementBadge } from '../components/ElementBadge';
import { RelicChip } from '../components/RelicChip';
import { ConfirmModal, Modal } from '../components/Sheet';
import { TopBar } from '../components/TopBar';
import { elementClasses } from '../components/elements';
import { ShrineWarning } from './parts/AttunementPanel';
import { GauntletPath, lookupOpponent } from './parts/GauntletPath';
import { TIER_INFO, plural } from './parts/deckInfo';
import { loadPlantedSeed, savePlantedSeed, showPlanted } from './parts/deckStrip';
import { nearMilestones } from './parts/milestones';
import { Planted } from './parts/Planted';
import { prewarmOrder } from './parts/artPrewarm';
import { prewarmCardArt } from '../art/CardArt';
import './screens.css';

/** Who goes first (LR-21): a rising sun on the side that starts, a moon on the other. */
function TurnToken({ first }: { first: boolean }) {
  return (
    <span class={`turn-token ${first ? 'is-first' : 'is-second'}`} data-first={first ? 'true' : 'false'}>
      <Icon name={first ? 'sunrise' : 'moon'} class="tint" /> {first ? 'Goes first' : 'Second'}
    </span>
  );
}

function OpponentCard({
  opponent,
  run,
  index,
  preview,
}: {
  opponent: OpponentDef;
  run: RunState;
  index: number;
  preview?: boolean;
}) {
  const meta = useStore((s) => s.meta);
  const base = enemyLife(opponent, run.difficulty);
  const bonus = base - opponent.life;
  // Starting life after relics on both sides (e.g. Withering Bell, Crown of Blight).
  let lives = { player: 20, enemy: base };
  try {
    lives = startingLives(run, meta, index);
  } catch {
    /* unknown opponent: keep the base numbers */
  }
  const life = lives.enemy;
  const relicDelta = life - base;
  const passives = enemyRelics(opponent, run.difficulty);
  const tier = TIER_INFO[opponent.tier];
  return (
    <article class={`foe tier-${opponent.tier}`} data-testid={preview ? undefined : 'next-opponent'}>
      {/* The next opponent's portrait is the ladder hero: it morphs into the duel's opening hand (AF-11). */}
      <div class={`foe-portrait ${elementClasses(opponent.elements)}${preview ? '' : ' is-hero'}`} aria-hidden="true">
        <span class="foe-glyph">{opponent.glyph}</span>
      </div>
      <div class="foe-body">
        <div class="foe-kicker tiny">
          {preview
            ? index < run.position || run.gauntlet[index]?.defeated
              ? 'Beaten'
              : index === run.position
                ? 'Next'
                : 'Ahead'
            : `Next · duel ${index + 1} of ${run.gauntlet.length}`}
          {opponent.tier !== 'normal' && (
            <span class={`badge path-tier tier-${opponent.tier}`}>
              <Glyph g={tier.icon} /> {tier.label}
            </span>
          )}
        </div>
        <h2 class="foe-name">{opponent.name}</h2>
        <div class="foe-title small muted">{opponent.title}</div>
        <div class="row wrap gap-sm foe-stats">
          {opponent.elements.map((e) => (
            <ElementBadge key={e} element={e} size="sm" showName />
          ))}
        </div>
      </div>
      {/* LR-21: a versus row, the foe against your lotus, life under each and a sun on whoever goes first. */}
      <div class="versus" data-testid={preview ? undefined : 'versus-row'}>
        <div class="versus-side is-foe">
          <span class="versus-who">
            <span class="versus-glyph" aria-hidden="true">
              {opponent.glyph}
            </span>
            {/* The title above names the foe; here the short "Foe" never needs an ellipsis (P9 fix). */}
            <span class="versus-name" title={opponent.name}>
              Foe
            </span>
          </span>
          <span class="versus-life" title="Their starting life">
            <Icon name="life" class="tint" /> {life}
          </span>
          {(bonus > 0 || relicDelta !== 0) && (
            <span class="versus-note tiny">
              {bonus > 0 && <span class="bad">+{bonus} Thorn</span>}
              {bonus > 0 && relicDelta !== 0 && ' · '}
              {relicDelta !== 0 && (
                <span class={relicDelta < 0 ? 'good' : 'bad'}>
                  {relicDelta > 0 ? '+' : '−'}
                  {Math.abs(relicDelta)} relics
                </span>
              )}
            </span>
          )}
          <TurnToken first={!!opponent.goesFirst} />
        </div>
        <span class="versus-vs" aria-hidden="true">
          vs
        </span>
        <div class="versus-side is-you">
          <span class="versus-who">
            <span class="versus-glyph" aria-hidden="true">
              <Icon name="lotus" class="tint" />
            </span>
            <span class="versus-name">Your lotus</span>
          </span>
          <span class="versus-life" title="Your starting life" data-testid={preview ? undefined : 'your-start-life'}>
            <Icon name="life" class="tint" /> {lives.player}
          </span>
          <TurnToken first={!opponent.goesFirst} />
        </div>
      </div>
      {passives.length > 0 && (
        <div class="foe-passives">
          <span class="tiny faint">Passives</span>
          <div class="row wrap gap-xs">
            {passives.map((r) => (
              <RelicChip key={r} relic={r} />
            ))}
          </div>
        </div>
      )}
      {opponent.taunt && <blockquote class="foe-taunt">“{opponent.taunt}”</blockquote>}
    </article>
  );
}

/** The gauntlet: next opponent, run status, the 8-duel path, Begin duel. */
export function LadderScreen() {
  const run = useStore((s) => s.run);
  const meta = useStore((s) => s.meta);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const [plantedSeen, setPlantedSeen] = useState(() => loadPlantedSeed());
  // P9-PROD-01: build the deck's art in idle time while the Ladder is read, so the duel's
  // opening frames show scenes that are already built (and the art chunk is already in).
  const warmKey = run ? `${run.seed}:${run.position}:${run.deck.length}` : '';
  useEffect(() => {
    if (!run) return undefined;
    const slotNow = run.gauntlet[run.position];
    return prewarmCardArt(prewarmOrder(run, slotNow ? lookupOpponent(slotNow.opponentId) : undefined));
  }, [warmKey]);

  if (!run) return <div class="screen" />;
  // Once per run, straight after the Sowing: the garden planted (FC-22).
  if (showPlanted(run, plantedSeen)) {
    return (
      <Planted
        run={run}
        onWalk={() => {
          savePlantedSeed(run.seed);
          setPlantedSeen(run.seed);
        }}
        onHome={() => actions.navigate('home')}
      />
    );
  }
  const slot = run.gauntlet[run.position];
  const opponent = slot ? lookupOpponent(slot.opponentId) : undefined;
  const deckSize = fullDeck(run).length;
  const bonusPct = Math.round((petalMultiplier(run.difficulty) - 1) * 100);
  const previewSlot = preview !== null ? run.gauntlet[preview] : undefined;
  const previewOpp = previewSlot ? lookupOpponent(previewSlot.opponentId) : undefined;

  return (
    <div class="screen screen-fixed ladder-screen" data-testid="ladder-screen">
      <TopBar
        title="The Moonpath"
        onBack={() => actions.navigate('home')}
        backLabel="Home (your run is saved)"
        petals={false}
      />
      <div class="screen-body stack">
        {opponent ? (
          <OpponentCard opponent={opponent} run={run} index={run.position} />
        ) : (
          <div class="panel small muted">No opponent found for this duel.</div>
        )}

        {/* FC-23: the nearest milestones this run can still reach. */}
        {(() => {
          const near = nearMilestones(meta, run);
          return near.length > 0 ? (
            <div class="milestone-chips" aria-label="Milestones in reach">
              {near.map((m) => (
                <span key={m.id} class={`milestone-chip${m.wins === 1 ? ' is-near' : ''}`} data-testid="milestone-chip" data-unlock={m.id}>
                  <Icon name="unlock" class="tint" /> {m.text}
                </span>
              ))}
            </div>
          ) : null;
        })()}

        <section class="run-status" aria-label="Run status">
          <div class="status-grid">
            <div class="status-cell" title="Rebirths: retries after a lost duel">
              <span class="status-val">
                <span class="heart" aria-hidden="true">
                  <Icon name="life" />
                </span>{' '}
                {run.rebirths}
              </span>
              <span class="status-label">{run.rebirths === 1 ? 'Rebirth' : 'Rebirths'}</span>
            </div>
            <button type="button" class="status-cell" onClick={() => actions.openDeck()} title="View deck">
              <span class="status-val">
                <Icon name="cards" /> {deckSize}
              </span>
              <span class="status-label">Deck</span>
            </button>
            <div class="status-cell" title={run.difficulty > 0 ? `+${bonusPct}% petals` : 'No Thorn'}>
              <span class="status-val">
                <Icon name="nettle" class="tint" /> {run.difficulty}
              </span>
              <span class="status-label">Thorn</span>
            </div>
            <div class="status-cell" title="Petals earned this run">
              <span class="status-val">
                <Icon name="lotus" class="tint" /> {run.petalsEarned}
              </span>
              <span class="status-label">Earned</span>
            </div>
          </div>
          <div class="status-relics">
            <span class="tiny faint">Relics</span>
            {run.relics.length > 0 ? (
              <div class="row wrap gap-xs">
                {run.relics.map((r) => (
                  <RelicChip key={r} relic={r} />
                ))}
              </div>
            ) : (
              <span class="tiny muted">None yet — beat an elite to choose one.</span>
            )}
          </div>
          <ShrineWarning run={run} onClick={() => actions.openDeck('shrines')} />
        </section>

        <section aria-label="The Moonpath">
          <h2 class="section-label">The path · {plural(run.duelsWon, 'duel')} won</h2>
          <GauntletPath gauntlet={run.gauntlet} position={run.position} onNode={(i) => setPreview(i)} />
        </section>

        <div class="text-center">
          <button type="button" class="link-btn" onClick={() => setConfirmAbandon(true)} data-testid="abandon-run">
            Abandon run
          </button>
        </div>
      </div>

      <div class="screen-footer">
        <div class="row gap-sm">
          <Button variant="secondary" size="lg" icon="🃏" onClick={() => actions.openDeck()} data-testid="ladder-deck">
            Deck
          </Button>
          <Button
            variant="primary"
            size="lg"
            class="grow"
            icon="⚔️"
            disabled={!opponent}
            onClick={() => actions.startDuel()}
            data-testid="begin-duel-ladder"
          >
            Begin duel
          </Button>
        </div>
      </div>

      <Modal
        open={previewOpp !== undefined}
        onClose={() => setPreview(null)}
        title={preview !== null ? `Duel ${preview + 1} of ${run.gauntlet.length}` : undefined}
      >
        {previewOpp && preview !== null && <OpponentCard opponent={previewOpp} run={run} index={preview} preview />}
      </Modal>

      <ConfirmModal
        open={confirmAbandon}
        title="Abandon this run?"
        message={
          run.petalsEarned > 0
            ? <IconText text={`The run ends now. You keep the ${run.petalsEarned} 🪷 earned so far.`} tint />
            : 'The run ends now. No petals have been earned yet.'
        }
        confirmLabel="Abandon run"
        danger
        onCancel={() => setConfirmAbandon(false)}
        onConfirm={() => {
          setConfirmAbandon(false);
          actions.abandonRun();
        }}
      />
    </div>
  );
}
