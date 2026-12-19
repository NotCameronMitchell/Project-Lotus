import type { JSX } from 'preact';
import { UNLOCKS, UPGRADES, upgradeCost, upgradeLevel } from '../../run';
import type { UpgradeDef } from '../../run';
import type { MetaState } from '../../engine';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { Glyph, Icon } from '../components/icons';
import { TopBar } from '../components/TopBar';
import { metaMoment } from './parts/moments';
import './screens.css';

function LevelPips({ level, max }: { level: number; max: number }) {
  return (
    <span class="level-pips" aria-label={`Level ${level} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} class={`level-pip ${i < level ? 'is-on' : ''}`} />
      ))}
      <span class="level-text">
        {level}/{max}
      </span>
    </span>
  );
}

function UpgradeNode({ def, meta }: { def: UpgradeDef; meta: MetaState }) {
  const level = upgradeLevel(meta, def.id);
  const cost = upgradeCost(meta, def.id);
  const maxed = cost === null;
  const affordable = !maxed && meta.petals >= cost;
  return (
    <li class={`tree-node ${level > 0 ? 'is-grown' : ''} ${maxed ? 'is-maxed' : ''}`} data-testid={`upgrade-${def.id}`}>
      <span class="tree-twig" aria-hidden="true" />
      <div class="tree-card">
        <div class="tree-card-head">
          <span class="tree-glyph" key={level} aria-hidden="true">
            {def.glyph}
          </span>
          <div class="grow">
            <div class="tree-name">{def.name}</div>
            <LevelPips level={level} max={def.maxLevel} />
          </div>
        </div>
        <p class="tree-text small">{def.text}</p>
        {maxed ? (
          <div class="tree-maxed small">✓ Fully grown</div>
        ) : (
          <Button
            variant={affordable ? 'primary' : 'secondary'}
            size="sm"
            block
            disabled={!affordable}
            onClick={() => {
              metaMoment('tree.grow');
              actions.buyUpgrade(def.id);
            }}
            data-testid={`buy-${def.id}`}
            aria-label={`${level === 0 ? 'Grow' : 'Grow further'}: ${def.name} for ${cost} petals`}
          >
            <span>
              {level === 0 ? 'Grow' : `Level ${level + 1}`} · {cost} <Icon name="lotus" />
            </span>
          </Button>
        )}
        {!maxed && !affordable && <div class="tiny faint tree-need">Needs {cost - meta.petals} more <Icon name="lotus" class="tint" /></div>}
      </div>
    </li>
  );
}

/** Meta progression: spend petals on upgrades; see milestone unlocks. */
export function LotusTreeScreen() {
  const meta = useStore((s) => s.meta);
  const owned = new Set<string>(meta.unlocks);
  const grown = UPGRADES.reduce((s, u) => s + upgradeLevel(meta, u.id), 0);
  const maxGrowth = UPGRADES.reduce((s, u) => s + u.maxLevel, 0);
  const unlockedCount = UNLOCKS.filter((u) => owned.has(u.id)).length;

  return (
    <div class="screen screen-fixed tree-screen" data-testid="tree-screen">
      <TopBar title="Lotus Tree" onBack={() => actions.navigate('home')} />
      <div class="screen-body stack-lg">
        <header class="tree-hero">
          <div class="tree-balance" data-testid="tree-balance">
            <span class="tree-balance-glyph" aria-hidden="true">
              <Icon name="lotus" class="tint" />
            </span>
            <span class="tree-balance-num">{meta.petals}</span>
          </div>
          <p class="small muted">Petals carry over between runs. Grow the tree to start every run stronger.</p>
          <div
            class="tree-growth"
            role="progressbar"
            aria-label="Tree growth"
            aria-valuemin={0}
            aria-valuemax={maxGrowth}
            aria-valuenow={grown}
          >
            <span style={{ width: `${(grown / Math.max(1, maxGrowth)) * 100}%` } as JSX.CSSProperties} />
          </div>
          <span class="tiny faint">
            {grown} of {maxGrowth} blossoms grown
          </span>
        </header>

        <section aria-label="Upgrades">
          <h2 class="section-label">Upgrades</h2>
          <ol class="tree">
            {UPGRADES.map((u) => (
              <UpgradeNode key={u.id} def={u} meta={meta} />
            ))}
          </ol>
        </section>

        <section aria-label="Unlocks">
          <h2 class="section-label">
            Milestones · {unlockedCount}/{UNLOCKS.length} unlocked
          </h2>
          <div class="stack-sm">
            {UNLOCKS.map((u) => {
              const has = owned.has(u.id);
              return (
                <div class={`unlock-row ${has ? 'is-owned' : 'is-locked'}`} key={u.id} data-testid={`unlock-${u.id}`}>
                  <span class="unlock-glyph" aria-hidden="true">
                    {has ? <Glyph g={u.glyph} class="tint" /> : <Icon name="lock" />}
                  </span>
                  <span class="grow">
                    <span class="unlock-name">
                      {u.name}
                      {!has && (
                        <span class="unlock-glyph-faint">
                          {' '}
                          <Glyph g={u.glyph} />
                        </span>
                      )}
                    </span>
                    <span class="unlock-text">{has ? u.reward : u.condition}</span>
                    {!has && <span class="unlock-reward tiny faint">Gives: {u.reward}</span>}
                  </span>
                  {has ? <span class="badge badge-gold">✓</span> : <span class="badge">Locked</span>}
                </div>
              );
            })}
          </div>
        </section>

        <section aria-label="Garden records">
          <h2 class="section-label">Garden records</h2>
          <div class="records">
            <div>
              <b>{meta.stats.runsStarted}</b>
              <span class="tiny faint">runs</span>
            </div>
            <div>
              <b>{meta.stats.runsWon}</b>
              <span class="tiny faint">runs won</span>
            </div>
            <div>
              <b>{meta.stats.duelsWon}</b>
              <span class="tiny faint">duels won</span>
            </div>
            <div>
              <b>{meta.stats.elitesBeaten}</b>
              <span class="tiny faint">elites</span>
            </div>
            <div>
              <b>{meta.stats.bossesBeaten}</b>
              <span class="tiny faint">bosses</span>
            </div>
            <div>
              <b>{meta.highestThornWon < 0 ? '—' : meta.highestThornWon}</b>
              <span class="tiny faint">best Thorn</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
