import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { UNLOCKS, UPGRADES, upgradeCost, upgradeLevel } from '../../run';
import type { UpgradeDef } from '../../run';
import type { MetaState, UnlockId } from '../../engine';
import { actions, getState, useStore } from '../store';
import { Button } from '../components/Button';
import { Glyph, Icon } from '../components/icons';
import { TopBar } from '../components/TopBar';
import { useFeel } from '../feel/useFeel';
import { GROW_FX, centreOf, landsAt, streamPetals, tweenValue } from './parts/growFx';
import { milestoneProgress } from './parts/milestones';
import type { RunLike } from './parts/milestones';
import { metaMoment } from './parts/moments';
import './screens.css';

/**
 * The balance, counted from its last shown value to `value` over GROW_FX.count ms (AF-16);
 * at once under calm motion, and on the first render.
 */
function useCountTo(value: number, speed: number, calm: boolean): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const a = from.current;
    if (a === value || calm || typeof requestAnimationFrame !== 'function') {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const ms = GROW_FX.count * speed;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = (now - t0) / ms;
      const v = tweenValue(a, value, t);
      from.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, calm, speed]);
  return shown;
}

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

function UpgradeNode({
  def,
  meta,
  blooming,
  onGrow,
}: {
  def: UpgradeDef;
  meta: MetaState;
  /** The blossom is opening (AF-16): the petals have just landed on this branch. */
  blooming: boolean;
  onGrow: (def: UpgradeDef, glyph: Element | null) => void;
}) {
  const level = upgradeLevel(meta, def.id);
  const cost = upgradeCost(meta, def.id);
  const maxed = cost === null;
  const affordable = !maxed && meta.petals >= cost;
  const glyphRef = useRef<HTMLSpanElement>(null);
  return (
    <li
      class={`tree-node ${level > 0 ? 'is-grown' : ''} ${maxed ? 'is-maxed' : ''} ${blooming ? 'is-blooming' : ''}`}
      data-testid={`upgrade-${def.id}`}
      data-blooming={blooming ? 'true' : undefined}
    >
      <span class="tree-twig" aria-hidden="true" />
      <div class="tree-card">
        <div class="tree-card-head">
          <span class="tree-glyph" key={level} aria-hidden="true" ref={glyphRef}>
            {def.glyph}
            {blooming && <span class="tree-bloom" />}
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
            onClick={() => onGrow(def, glyphRef.current)}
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

/** FC-23: a locked milestone's progress, as a counter and a thin bar. */
function MilestoneBar({ id, meta, run }: { id: UnlockId; meta: MetaState; run: RunLike | null }) {
  const p = milestoneProgress(id, meta, run);
  if (!p) return null;
  return (
    <span class="unlock-progress" data-testid="unlock-progress" data-done={p.done} data-need={p.need}>
      <span class="unlock-progress-bar" aria-hidden="true">
        <span style={{ width: `${(p.done / Math.max(1, p.need)) * 100}%` } as JSX.CSSProperties} />
      </span>
      <span class="unlock-progress-text">{p.label}</span>
    </span>
  );
}

/** Meta progression: spend petals on upgrades; see milestone unlocks. */
export function LotusTreeScreen() {
  const meta = useStore((s) => s.meta);
  const run = useStore((s) => s.run);
  const owned = new Set<string>(meta.unlocks);
  const feel = useFeel();
  const balance = useCountTo(meta.petals, feel.speed, feel.calm);
  const balanceRef = useRef<HTMLSpanElement>(null);
  // AF-16: which branch is blooming (its petals have landed), keyed so a second growth replays it.
  const [bloom, setBloom] = useState<{ id: string; n: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const grow = (def: UpgradeDef, glyph: Element | null) => {
    const before = getState().meta;
    // The chord and the haptic, inside the tap (iOS ticks only there).
    metaMoment('tree.grow');
    actions.buyUpgrade(def.id);
    if (upgradeLevel(getState().meta, def.id) === upgradeLevel(before, def.id)) return;
    const from = centreOf(balanceRef.current);
    const to = centreOf(glyph);
    const flew = !feel.calm && from && to ? streamPetals(from, to, feel.speed) : 0;
    if (timer.current) clearTimeout(timer.current);
    const n = (bloom?.n ?? 0) + 1;
    timer.current = setTimeout(() => setBloom({ id: def.id, n }), flew ? landsAt(feel.speed) : 0);
  };
  const grown = UPGRADES.reduce((s, u) => s + upgradeLevel(meta, u.id), 0);
  const maxGrowth = UPGRADES.reduce((s, u) => s + u.maxLevel, 0);
  const unlockedCount = UNLOCKS.filter((u) => owned.has(u.id)).length;

  return (
    <div class="screen screen-fixed tree-screen" data-testid="tree-screen">
      <TopBar title="Lotus Tree" onBack={() => actions.navigate('home')} />
      <div class="screen-body stack-lg">
        <header class="tree-hero">
          <div class="tree-balance" data-testid="tree-balance" data-value={meta.petals}>
            <span class="tree-balance-glyph" aria-hidden="true" ref={balanceRef}>
              <Icon name="lotus" class="tint" />
            </span>
            <span class="tree-balance-num">{balance}</span>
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
              <UpgradeNode key={bloom?.id === u.id ? `${u.id}:${bloom.n}` : u.id} def={u} meta={meta} blooming={bloom?.id === u.id} onGrow={grow} />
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
                    {!has && <MilestoneBar id={u.id} meta={meta} run={run} />}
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
