import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { deckElements, fullDeck, petalMultiplier } from '../../run';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { Glyph, Icon } from '../components/icons';
import { ElementBadge } from '../components/ElementBadge';
import { LotusEmblem } from '../components/LotusEmblem';
import { RelicChip } from '../components/RelicChip';
import { GauntletMini, lookupOpponent } from './parts/GauntletPath';
import { plural, unlockDef } from './parts/deckInfo';
import { canGrowAfterBanking } from './parts/growth';
import { metaMomentOnce } from './parts/moments';
import { useHideUnlockToast } from './parts/useHarvest';
import './screens.css';

/** End of a run (stage victory/defeat): result, progress, petals, unlocks, Return home. */
export function RunEndScreen() {
  const run = useStore((s) => s.run);
  const meta = useStore((s) => s.meta);
  const banked = meta.petals;
  // This screen lists the run's unlocks: no unlock toast on top of it (FC-16).
  useHideUnlockToast();
  // The petals bank and the unlocks land (SH-05 moments): once per run end, so a
  // second visit (Home and back before Finish) stays quiet.
  useEffect(() => {
    if (!run) return;
    const key = `${run.seed}:${run.stage}:${run.position}:${run.duelsWon}`;
    if (run.petalsEarned > 0) metaMomentOnce('petals.count', key);
    if (run.newUnlocks.length > 0) metaMomentOnce('unlock', key);
  }, []);
  if (!run) return <div class="screen" />;
  // FC-17: after banking, can the Lotus Tree grow? Then a second way out: straight to it.
  const canGrow = canGrowAfterBanking(meta, run.petalsEarned);

  const won = run.stage === 'victory';
  const slot = run.gauntlet[run.position];
  const foe = slot ? lookupOpponent(slot.opponentId) : undefined;
  const bonusPct = Math.round((petalMultiplier(run.difficulty) - 1) * 100);
  const top = deckElements(run).slice(0, 2);
  const unlocks = run.newUnlocks.map((id) => ({ id, def: unlockDef(id) }));

  return (
    <div class={`screen screen-fixed runend-screen ${won ? 'is-won' : 'is-lost'}`} data-testid="run-end">
      <div class="screen-body stack runend-body">
        <header class="runend-hero">
          <div class="runend-emblem anim-card-pop" aria-hidden="true">
            {won ? <LotusEmblem size={150} /> : <span class="runend-wilt">
                <Icon name="fallen" class="tint" />
              </span>}
          </div>
          <div class="runend-kicker tiny">{won ? 'Run complete' : 'Run over'}</div>
          <h1 class="runend-title">{won ? 'The garden is yours' : 'The petals scatter'}</h1>
          <p class="small muted">
            {won
              ? `All ${run.gauntlet.length} duels won${run.difficulty > 0 ? ` at Thorn ${run.difficulty}` : ''}.`
              : foe
                ? `${foe.glyph} ${foe.name} ended your run in duel ${run.position + 1} of ${run.gauntlet.length}.`
                : 'Your run has ended.'}
          </p>
        </header>

        <GauntletMini gauntlet={run.gauntlet} position={run.position} fell={!won} />

        <section class="runend-stats" aria-label="Run results">
          <div class="runend-stat">
            <span class="runend-stat-val">
              {run.duelsWon}
              <span class="runend-stat-of">/{run.gauntlet.length}</span>
            </span>
            <span class="tiny faint">duels won</span>
          </div>
          <div class="runend-stat is-petals" data-testid="run-end-petals">
            <span class="runend-stat-val gold">+{run.petalsEarned} <Icon name="lotus" class="tint" /></span>
            <span class="tiny faint">petals earned</span>
          </div>
          <div class="runend-stat">
            <span class="runend-stat-val">{fullDeck(run).length}</span>
            <span class="tiny faint">final deck</span>
          </div>
        </section>

        <p class="tiny muted text-center runend-note">
          {run.difficulty > 0
            ? `Includes the Thorn ${run.difficulty} bonus (+${bonusPct}% petals). `
            : 'Raise the Thorn level for +20% petals per level. '}
          Petals are banked when you return home ({banked} → {banked + run.petalsEarned} <Icon name="lotus" class="tint" />).
        </p>

        {(top.length > 0 || run.relics.length > 0) && (
          <section class="panel panel-tight stack-sm">
            {top.length > 0 && (
              <div class="row wrap gap-sm">
                <span class="tiny faint">Your elements</span>
                {top.map((e) => (
                  <ElementBadge key={e} element={e} size="sm" showName />
                ))}
              </div>
            )}
            {run.relics.length > 0 && (
              <div class="row wrap gap-xs">
                <span class="tiny faint">Relics</span>
                {run.relics.map((r) => (
                  <RelicChip key={r} relic={r} compact />
                ))}
              </div>
            )}
          </section>
        )}

        {unlocks.length > 0 && (
          <section class="stack-sm" aria-label="New unlocks">
            <h2 class="section-label">New unlocks · {plural(unlocks.length, 'gift')} from the garden</h2>
            {unlocks.map((u, i) => (
              <div
                class="unlock-row is-new anim-card-pop"
                key={u.id}
                style={{ animationDelay: `calc(${200 + i * 120}ms * var(--anim))` } as JSX.CSSProperties}
                data-testid="run-end-unlock"
              >
                <span class="unlock-glyph" aria-hidden="true">
                  {u.def?.glyph ? <Glyph g={u.def.glyph} class="tint" /> : <Icon name="unlock" />}
                </span>
                <span class="grow">
                  <span class="unlock-name">{u.def?.name ?? u.id}</span>
                  <span class="unlock-text">{u.def?.reward ?? ''}</span>
                </span>
                <span class="badge badge-gold">New</span>
              </div>
            ))}
          </section>
        )}
      </div>

      <div class="screen-footer stack-sm">
        <Button
          variant="primary"
          size="lg"
          block
          icon="🪷"
          sub={`Bank ${run.petalsEarned} petals`}
          onClick={() => actions.finishRun()}
          data-testid="run-finish"
        >
          Return home
        </Button>
        {canGrow > 0 && (
          <Button
            variant="secondary"
            block
            icon={<Icon name="lotusTree" />}
            sub={`${canGrow} can grow`}
            onClick={() => {
              actions.finishRun();
              actions.navigate('tree');
            }}
            data-testid="run-grow-tree"
          >
            Grow the Lotus Tree
          </Button>
        )}
      </div>
    </div>
  );
}
