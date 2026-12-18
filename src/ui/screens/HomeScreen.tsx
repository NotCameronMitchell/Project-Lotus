import { useState } from 'preact/hooks';
import { MAX_THORN, THORN_RULES, UNLOCKS, availableDifficulties, petalMultiplier } from '../../run';
import type { RunState } from '../../engine';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { Icon, IconText } from '../components/icons';
import { LotusEmblem } from '../components/LotusEmblem';
import { ConfirmModal, Sheet } from '../components/Sheet';
import { PetalCount } from '../components/TopBar';
import { APP_VERSION } from '../components/version';
import { canGrowCount } from './parts/growth';
import { metaMoment } from './parts/moments';

const STAGE_LABEL: Record<RunState['stage'], string> = {
  draft: 'Sowing',
  ladder: 'On the path',
  duel: 'Mid-duel',
  reward: 'Harvest',
  victory: 'Victory!',
  defeat: 'Run over',
};

function runProgress(run: RunState): string {
  const thorn = run.difficulty > 0 ? ` · Thorn ${run.difficulty}` : '';
  if (run.stage === 'draft' && run.draft) {
    const pick = run.draft.totalPicks - run.draft.picksLeft + 1;
    return `Sowing · seed ${pick} of ${run.draft.totalPicks}${thorn}`;
  }
  const duel = Math.min(run.position + 1, run.gauntlet.length);
  return `${STAGE_LABEL[run.stage]} · duel ${duel}/${run.gauntlet.length}${thorn}`;
}

function thornSummary(level: number): string {
  if (level === 0) return THORN_RULES[0] ?? 'The garden as it is.';
  const bonus = Math.round((petalMultiplier(level) - 1) * 100);
  return `${THORN_RULES[level] ?? ''} +${bonus}% petals.`;
}

/** Title screen: continue / new run (with Thorn picker), Lotus Tree, Herbarium, Settings, stats. */
export function HomeScreen() {
  const meta = useStore((s) => s.meta);
  const run = useStore((s) => s.run);
  const summary = useStore((s) => s.summary);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [pickDifficulty, setPickDifficulty] = useState(false);

  const difficulties = availableDifficulties(meta);

  const beginNewRun = () => {
    if (difficulties.length > 1) setPickDifficulty(true);
    else actions.newRun(0);
  };

  const onNewRun = () => {
    if (run) setConfirmAbandon(true);
    else beginNewRun();
  };

  const st = meta.stats;
  // FC-17: how many Lotus Tree upgrades the banked petals can buy now.
  const canGrow = canGrowCount(meta);

  return (
    <div class="screen home" data-testid="home-screen">
      <div class="home-head">
        <span class="tiny faint">v{APP_VERSION}</span>
        <PetalCount value={meta.petals} />
      </div>

      <div class="home-hero">
        <div class="home-emblem">
          <LotusEmblem size={176} />
        </div>
        <h1 class="home-title">Project Lotus</h1>
        <p class="home-tagline">A spirit-garden card duel</p>
      </div>

      {summary && (
        <div class={`panel panel-tight home-summary anim-card-pop ${summary.won ? 'panel-glow' : ''}`}>
          <div class="row between">
            <div class="grow">
              <div class="h3">
                {summary.won ? <Icon name="cup" class="tint" /> : <Icon name="fallen" class="tint" />}{' '}
                {summary.won ? 'The garden is yours!' : 'The run has ended'}
              </div>
              <div class="small muted">
                {summary.duelsWon} {summary.duelsWon === 1 ? 'duel' : 'duels'} won · +{summary.petalsEarned} <Icon name="lotus" class="tint" />
              </div>
              {summary.newUnlocks.length > 0 && (
                <div class="small gold">
                  Unlocked: {summary.newUnlocks.map((u) => UNLOCKS.find((d) => d.id === u)?.name ?? u).join(', ')}
                </div>
              )}
            </div>
            <button type="button" class="icon-btn" aria-label="Dismiss" onClick={() => actions.clearSummary()}>
              ✕
            </button>
          </div>
        </div>
      )}

      <nav class="home-menu" aria-label="Main menu">
        {run && (
          <Button variant="primary" size="lg" block icon="🌙" sub={runProgress(run)} onClick={() => actions.continueRun()} data-testid="continue-run">
            Continue run
          </Button>
        )}
        <Button
          variant={run ? 'secondary' : 'primary'}
          size="lg"
          block
          icon="🌱"
          sub={difficulties.length > 1 ? `Thorn 0–${difficulties[difficulties.length - 1]} available` : undefined}
          onClick={onNewRun}
          data-testid="new-run"
        >
          New run
        </Button>
        <div class="home-menu-row">
          <span class="nav-tree-wrap">
            <Button
              variant="secondary"
              icon="🪷"
              onClick={() => actions.navigate('tree')}
              data-testid="nav-tree"
              aria-label={canGrow > 0 ? `Lotus Tree: ${canGrow} can grow` : undefined}
            >
              Lotus Tree
            </Button>
            {canGrow > 0 && (
              <span class="can-grow-badge" data-testid="tree-can-grow" aria-hidden="true">
                {canGrow} can grow
              </span>
            )}
          </span>
          <Button variant="secondary" icon="📖" onClick={() => actions.navigate('codex')} data-testid="nav-codex">
            Herbarium
          </Button>
          <Button variant="secondary" icon="⚙️" onClick={() => actions.navigate('settings')} data-testid="nav-settings">
            Settings
          </Button>
        </div>
      </nav>

      <footer class="home-foot small faint">
        Runs {st.runsStarted} · Wins {st.runsWon} · Duels won {st.duelsWon}
        {st.bossesBeaten > 0 && <> · Bosses {st.bossesBeaten}</>}
      </footer>

      <ConfirmModal
        open={confirmAbandon}
        title="Abandon current run?"
        message={
          run ? (
            <>
              Your run ({runProgress(run)}) will end.
              {run.petalsEarned > 0 ? <IconText text={` You keep the ${run.petalsEarned} 🪷 earned so far.`} tint /> : ''}
            </>
          ) : undefined
        }
        confirmLabel="Abandon & start"
        danger
        onCancel={() => setConfirmAbandon(false)}
        onConfirm={() => {
          setConfirmAbandon(false);
          beginNewRun();
        }}
      />

      <Sheet open={pickDifficulty} onClose={() => setPickDifficulty(false)} title="Choose your Thorn">
        <p class="small muted" style={{ marginBottom: '10px' }}>
          Each Thorn level stacks with the ones before it.
        </p>
        {difficulties.map((d) => (
          <button
            type="button"
            key={d}
            class={`difficulty-option ${d > 0 ? 'is-thorn' : ''}`}
            data-testid={`difficulty-${d}`}
            onClick={() => {
              metaMoment('thorn.pick');
              setPickDifficulty(false);
              actions.newRun(d);
            }}
          >
            <span class="difficulty-level">{d === 0 ? <Icon name="sprout" class="tint" /> : d}</span>
            <span class="grow">
              <span class="list-item-title">{d === 0 ? 'Gentle garden' : `Thorn ${d}`}</span>
              <span class="list-item-sub" style={{ display: 'block' }}>
                {thornSummary(d)}
              </span>
            </span>
          </button>
        ))}
        {difficulties.length <= MAX_THORN && (
          <p class="tiny faint text-center" style={{ marginTop: '12px' }}>
            Win a run at your highest Thorn to unlock the next.
          </p>
        )}
      </Sheet>
    </div>
  );
}
