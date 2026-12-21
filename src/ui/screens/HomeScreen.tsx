import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_THORN, THORN_RULES, UNLOCKS, availableDifficulties, enemyLife, petalMultiplier } from '../../run';
import type { RunState } from '../../engine';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { Glyph, Icon, IconText } from '../components/icons';
import { ElementBadge } from '../components/ElementBadge';
import { LotusEmblem } from '../components/LotusEmblem';
import { ConfirmModal, Sheet } from '../components/Sheet';
import { PetalCount } from '../components/TopBar';
import { APP_VERSION } from '../components/version';
import { elementClasses } from '../components/elements';
import { lookupOpponent } from './parts/GauntletPath';
import { HomePond } from './parts/HomePond';
import { TIER_INFO } from './parts/deckInfo';
import { canGrowCount } from './parts/growth';
import { metaMoment } from './parts/moments';
import { defaultThorn, loadLastThorn, saveLastThorn, thornName } from './parts/thornMemory';
import { ALMANAC_LABEL, openAlmanac } from '../almanac/nav';
import { rememberSeen, seenNote, welcomeOn } from '../almanac/seen';
import { WELCOME_IDS, welcomeKind } from '../almanac/welcomeKind';
import type { WelcomeKind } from '../almanac/welcomeKind';
import { chunkFailed } from './parts/appUpdate';

type WelcomeCardComp = typeof import('../almanac/Welcome').WelcomeCard;
/** The welcome page's code: its own chunk, loaded only on the launch that shows it. */
let welcomeCard: WelcomeCardComp | null = null;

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

/** Whether the run stands on the Moonpath with a foe ahead (the band shows that foe). */
const onPath = (run: RunState | null): run is RunState =>
  !!run && (run.stage === 'ladder' || run.stage === 'duel' || run.stage === 'reward') && run.position < run.gauntlet.length;

/**
 * The band under the title (AF-17): the next foe's card while a run is on the Moonpath. A tap
 * goes back to the run, like Continue run.
 */
function NextFoe({ run }: { run: RunState }) {
  const slot = run.gauntlet[run.position];
  const foe = slot ? lookupOpponent(slot.opponentId) : undefined;
  if (!slot || !foe) return null;
  const tier = TIER_INFO[slot.tier];
  return (
    <button type="button" class={`home-foe tier-${slot.tier}`} data-testid="home-foe" onClick={() => actions.continueRun()} aria-label={`Next foe: ${foe.name}. Continue run`}>
      <span class={`home-foe-portrait ${elementClasses(foe.elements)}`} aria-hidden="true">
        <span class="home-foe-glyph">{foe.glyph}</span>
      </span>
      <span class="home-foe-body">
        <span class="home-foe-kicker">
          Next · duel {run.position + 1} of {run.gauntlet.length}
          {slot.tier !== 'normal' && (
            <span class={`badge path-tier tier-${slot.tier}`}>
              <Glyph g={tier.icon} /> {tier.label}
            </span>
          )}
        </span>
        <span class="home-foe-name">{foe.name}</span>
        <span class="home-foe-meta">
          <span class="home-foe-life">
            <Icon name="life" class="tint" /> {enemyLife(foe, run.difficulty)}
          </span>
          {foe.elements.map((e) => (
            <ElementBadge key={e} element={e} size="sm" />
          ))}
        </span>
      </span>
    </button>
  );
}

/** Renders the lazily loaded welcome card. */
function WelcomeCardSlot({ card: Card, ...props }: { card: WelcomeCardComp } & Parameters<WelcomeCardComp>[0]) {
  return <Card {...props} />;
}

/** Title screen: continue / new run (with Thorn picker), Lotus Tree, Herbarium, Settings, stats. */
export function HomeScreen() {
  const meta = useStore((s) => s.meta);
  const run = useStore((s) => s.run);
  const summary = useStore((s) => s.summary);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [pickDifficulty, setPickDifficulty] = useState(false);

  // FC-01, 5.11: the welcome page (or "What's new in the Bud") once, on the first launch of
  // this version. Leaving Home after it showed counts as seen, so it never comes back.
  const [welcome, setWelcome] = useState<WelcomeKind | null>(() =>
    welcomeOn() && !WELCOME_IDS.some(seenNote) ? welcomeKind(meta, run) : null,
  );
  // True only once the page is on screen: a page whose chunk never loaded was not seen (R2).
  const welcomeShown = useRef(welcome !== null && welcomeCard !== null);
  const [, setWelcomeReady] = useState(welcomeCard !== null);
  useEffect(() => {
    if (!welcome || welcomeCard) return undefined;
    let live = true;
    import('../almanac/Welcome').then(
      (m) => {
        welcomeCard = m.WelcomeCard;
        if (!live) return;
        welcomeShown.current = true;
        setWelcomeReady(true);
      },
      (err: unknown) => {
        // Offline with a missing chunk: skip the page this time (it shows on a later launch).
        chunkFailed(err);
        if (live) setWelcome(null);
      },
    );
    return () => {
      live = false;
    };
  }, [welcome]);
  const finishWelcome = () => {
    welcomeShown.current = false;
    rememberSeen(WELCOME_IDS);
    setWelcome(null);
  };
  useEffect(
    () => () => {
      if (welcomeShown.current) rememberSeen(WELCOME_IDS);
    },
    [],
  );

  const difficulties = availableDifficulties(meta);
  // FC-24: the picker starts on the last Thorn (while it is still open).
  const [lastThorn, setLastThorn] = useState(() => loadLastThorn());
  const preferred = defaultThorn(lastThorn, difficulties);
  const startAt = (d: number) => {
    saveLastThorn(d);
    setLastThorn(d);
    actions.newRun(d);
  };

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

  const band = onPath(run) ? run : null;
  // P10-PROD-09: with the next foe's card under it, a short screen shows What's new as a banner.
  const [briefWelcome] = useState(() => !!band && typeof matchMedia === 'function' && matchMedia('(max-height: 700px)').matches);

  return (
    <div class={`screen home${band ? ' has-band' : ''}`} data-testid="home-screen">
      <div class="home-head">
        <span class="tiny faint">v{APP_VERSION}</span>
        <PetalCount value={meta.petals} />
      </div>

      {welcome ? (
        welcomeCard && (
          <WelcomeCardSlot
            card={welcomeCard}
            kind={welcome}
            brief={briefWelcome}
            onDone={finishWelcome}
            onAlmanac={() => {
              finishWelcome();
              openAlmanac({ section: 'start' });
            }}
          />
        )
      ) : (
        <div class="home-hero">
          <div class="home-emblem-wrap">
            <HomePond />
            <div class="home-emblem">
              <LotusEmblem size={176} />
            </div>
          </div>
          <h1 class="home-title">Project Lotus</h1>
          <p class="home-tagline">A spirit-garden card duel</p>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '6px' }}>
            <Button variant="ghost" size="sm" icon={<Icon name="almanac" />} onClick={() => openAlmanac()} data-testid="nav-almanac">
              {ALMANAC_LABEL}
            </Button>
          </div>
        </div>
      )}

      {band && (
        <div class="home-band">
          <NextFoe run={band} />
        </div>
      )}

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
          sub={
            difficulties.length > 1
              ? lastThorn !== null
                ? `${thornName(preferred)} · Thorn 0–${difficulties[difficulties.length - 1]} open`
                : `Thorn 0–${difficulties[difficulties.length - 1]} available`
              : undefined
          }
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

      <Sheet
        open={pickDifficulty}
        onClose={() => setPickDifficulty(false)}
        title="Choose your Thorn"
        footer={
          <Button
            variant="primary"
            block
            // 0b.5: the label stays one word; the sub line names the Thorn it begins at.
            sub={preferred === lastThorn ? `${thornName(preferred)} · as last time` : thornName(preferred)}
            onClick={() => {
              metaMoment('thorn.pick');
              setPickDifficulty(false);
              startAt(preferred);
            }}
            data-testid="difficulty-start"
          >
            Begin
          </Button>
        }
      >
        <p class="small muted" style={{ marginBottom: '10px' }}>
          Each Thorn level stacks with the ones before it.
        </p>
        {difficulties.map((d) => (
          <button
            type="button"
            key={d}
            class={`difficulty-option ${d > 0 ? 'is-thorn' : ''} ${d === preferred ? 'is-default' : ''}`}
            data-testid={`difficulty-${d}`}
            aria-current={d === preferred ? 'true' : undefined}
            onClick={() => {
              metaMoment('thorn.pick');
              setPickDifficulty(false);
              startAt(d);
            }}
          >
            <span class="difficulty-level">{d === 0 ? <Icon name="sprout" class="tint" /> : d}</span>
            <span class="grow">
              <span class="list-item-title">
                {thornName(d)}
                {d === lastThorn && <span class="badge difficulty-last">Last time</span>}
              </span>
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
