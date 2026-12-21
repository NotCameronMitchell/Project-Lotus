import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { getGameDb } from '../../engine';
import type { RelicDef } from '../../engine';
import { skipPetals } from '../../run';
import { feelState } from '../feel';
import { actions, getState, useStore } from '../store';
import { Button } from '../components/Button';
import { Glyph, Icon } from '../components/icons';
import { CardFace } from '../components/CardFace';
import { RelicInfo } from '../components/RelicChip';
import { TopBar } from '../components/TopBar';
import { DeckList } from './parts/DeckList';
import { lookupOpponent } from './parts/GauntletPath';
import { OfferGrid, openOfferDetail } from './parts/OfferGrid';
import { OfferPreview } from './parts/OfferPreview';
import { TIER_INFO, defOf, unlockDef } from './parts/deckInfo';
import {
  harvestOver,
  harvestStep,
  harvestSteps,
  loadRevealRecord,
  planReveal,
  revealBeats,
  saveRevealRecord,
  withHarvestResult,
  withHarvestSteps,
  PETALS_MS,
} from './parts/harvest';
import type { HarvestChoice, HarvestResults, HarvestStep, RevealBeat } from './parts/harvest';
import { metaMoment } from './parts/moments';
import { OWNED_LABEL_H, offerLayout } from './parts/offerLayout';
import { useCountUp, useDelayedCommit, useHideUnlockToast, useReveal } from './parts/useHarvest';
import { useElementSize } from './parts/useSize';
import './screens.css';

function relicDef(id: string): RelicDef | undefined {
  try {
    return getGameDb().relics[id];
  } catch {
    return undefined;
  }
}

const STEP_LABEL: Record<Exclude<HarvestStep, 'done'>, string> = { card: 'Card', relic: 'Relic', prune: 'Prune' };

/** The steps as dots: done, now, to come. */
function StepDots({ steps, now }: { steps: Exclude<HarvestStep, 'done'>[]; now: HarvestStep }) {
  const at = now === 'done' ? steps.length : steps.indexOf(now);
  return (
    <ol class="harvest-steps" data-testid="harvest-steps" data-step={now} aria-label="Harvest steps">
      {steps.map((s, i) => (
        <li key={s} class={`harvest-step ${i < at ? 'is-done' : i === at ? 'is-now' : ''}`} aria-current={i === at ? 'step' : undefined}>
          <span class="harvest-step-dot" aria-hidden="true">
            {i < at ? '✓' : i + 1}
          </span>
          {STEP_LABEL[s]}
        </li>
      ))}
    </ol>
  );
}

/**
 * The gift from the garden (FC-16): this Harvest's unlocks. On the offer it is a chip
 * (glyphs and a count) that opens the full list; `open` shows the list itself: animated
 * during the reveal, still (with a way back to the offer) when tapped or under calm
 * motion, which plays no reveal (P5-PROD-09). The done summary always lists it in full.
 */
function Gift({ ids, mode, onOpen, onClose }: { ids: string[]; mode: 'chip' | 'reveal' | 'open' | 'list'; onOpen?: () => void; onClose?: () => void }) {
  if (ids.length === 0) return null;
  const defs = ids.map((id) => ({ id, def: unlockDef(id) }));
  if (mode === 'chip') {
    const one = defs.length === 1 ? (defs[0].def?.name ?? defs[0].id) : `${defs.length} gifts`;
    return (
      <button
        type="button"
        class="harvest-gift-chip small"
        data-testid="harvest-gift"
        data-open="false"
        aria-expanded="false"
        aria-label={`A gift from the garden: ${defs.map((u) => u.def?.name ?? u.id).join(', ')}. Show it.`}
        onClick={onOpen}
      >
        <Icon name="gift" class="tint" />
        <span class="harvest-gift-glyphs" aria-hidden="true">
          {defs.map((u, i) => (u.def?.glyph ? <Glyph key={i} g={u.def.glyph} class="tint" /> : <Icon key={i} name="unlock" />))}
        </span>
        <b class="ellipsis">{one}</b>
        <span class="harvest-gift-more" aria-hidden="true">
          ›
        </span>
      </button>
    );
  }
  const animate = mode === 'reveal';
  return (
    <section
      class={mode === 'list' ? 'harvest-gift is-list' : `panel panel-glow harvest-gift ${animate ? '' : 'is-still'}`}
      data-testid="harvest-gift"
      data-open={mode === 'list' ? undefined : 'true'}
      aria-label="A gift from the garden"
    >
      <div class="harvest-gift-title">
        <Icon name="gift" class="tint" /> A gift from the garden
      </div>
      {defs.map((u, i) => (
        <div
          class={`unlock-row is-new ${animate ? 'anim-card-pop' : ''}`}
          key={u.id}
          style={animate ? ({ animationDelay: `calc(${150 + i * 140}ms * var(--anim))` } as JSX.CSSProperties) : undefined}
          data-testid="harvest-gift-row"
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
      {mode === 'open' && (
        <Button variant="secondary" block onClick={onClose} data-testid="harvest-gift-close">
          See the offer
        </Button>
      )}
    </section>
  );
}

/**
 * The Harvest, after a won duel (plan FC-15): one step at a time, card → relic → prune.
 * Take auto-advances after a 1 s flourish with Undo: the choice only reaches the store
 * (its existing action) when the timer ends, or at once if the screen unmounts or the
 * page is hidden; Undo cancels it. Prune defaults to "Keep all", which leaves the
 * Harvest, and so does the last step's take once its Undo ends (P5-PROD-08). The first
 * visit plays the reveal (AF-12, FC-16): the gift from the garden, the petals counting
 * up, the cards dealt face-down and flipping one by one (gold glint for a rare, a burst
 * for a mythic); a tap skips it, and it plays once per Harvest. The Harvest's steps and
 * takes are kept in the same per-Harvest record, so a return to it (Home, a reload)
 * shows the same dots and summary (P5-PROD-07).
 */
export function RewardScreen() {
  const run = useStore((s) => s.run);
  const reward = run?.reward ?? null;
  const offer = reward?.cardOffer ?? null;
  const dealKey = offer ? offer.join(',') : 'none';
  useHideUnlockToast();

  const [cardSel, setCardSel] = useState<{ key: string; id: string | null }>({ key: dealKey, id: null });
  const [relicSel, setRelicSel] = useState<string | null>(null);
  const [pruneSel, setPruneSel] = useState<string | null>(null);
  const [stageRef, stage] = useElementSize<HTMLDivElement>();
  const swallowClick = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Once per Harvest: the reveal plays on the first visit only (a stored record per run).
  // The record also keeps this Harvest's steps as first seen and its takes (P5-PROD-07).
  const [plan] = useState(() => {
    if (!run || !reward) return null;
    const p = planReveal(run, loadRevealRecord());
    const record = withHarvestSteps(p.record, reward);
    saveRevealRecord(record);
    return { ...p, record };
  });
  const record = useRef(plan?.record ?? null);
  const [steps] = useState(() => plan?.record.steps ?? (reward ? harvestSteps(reward) : []));
  const [results, setResults] = useState<HarvestResults>(() => plan?.record.results ?? {});
  const [motion] = useState(() => feelState());
  const gift = plan?.gift ?? [];
  const play = !!plan?.play && !motion.calm && offer !== null;
  // No reveal under calm motion: the gift is shown still before the offer (P5-PROD-09).
  const [giftOpen, setGiftOpen] = useState(() => !!plan?.play && motion.calm && gift.length > 0 && offer !== null);
  const firstOffer = useRef(offer);
  const firstDeal = useRef(dealKey);
  const beats = useMemo(() => revealBeats(firstOffer.current?.length ?? 0, gift.length > 0, motion.fast ? 0.5 : 1), []);

  // Whether the reveal dealt its cards yet: a tap that skips the reveal before the deal
  // still deals once (the cards land face-up; SH-05).
  const dealt = useRef(false);
  const onBeat = (b: RevealBeat) => {
    const cards = firstOffer.current ?? [];
    if (b.phase === 'gift') metaMoment('unlock');
    else if (b.phase === 'petals') {
      if ((reward?.petals ?? 0) > 0) metaMoment('petals.count');
    } else if (b.phase === 'deal' && b.shown === 0) {
      dealt.current = true;
      metaMoment('harvest.deal');
    } else if (b.phase === 'deal') {
      const r = defOf(cards[b.shown - 1] ?? '')?.rarity;
      if (r === 'rare') metaMoment('flip.rare');
      else if (r === 'mythic') metaMoment('flip.mythic');
    }
  };
  const { beat, skip: skipReveal } = useReveal(beats, play, onBeat);
  const revealing = play && beat.phase !== 'done';
  const skip = () => {
    skipReveal();
    if (!dealt.current && firstOffer.current) {
      dealt.current = true;
      metaMoment('harvest.deal');
    }
  };

  // No reveal on a first visit (calm motion): the gift still sounds once, and the offer's
  // deal once it shows (at once, or when the gift is closed).
  const dealtStill = useRef(false);
  const dealStill = () => {
    if (dealtStill.current || !plan?.play || play || offer === null) return;
    dealtStill.current = true;
    metaMoment('harvest.deal');
  };
  useEffect(() => {
    if (plan?.play && !play && gift.length > 0) metaMoment('unlock');
    if (!giftOpen) dealStill();
  }, []);

  const petalsShown = useCountUp(reward?.petals ?? 0, PETALS_MS * (motion.fast ? 0.5 : 1), play && beat.phase === 'petals');

  const commitChoice = (c: HarvestChoice) => {
    let result: HarvestResults;
    if (c.step === 'card') {
      const bonus = run ? skipPetals(run.difficulty) : 0;
      actions.pickRewardCard(c.id);
      result = { card: { id: c.id, petals: c.id === null ? bonus : 0 } };
    } else if (c.step === 'relic') {
      actions.pickRelic(c.id);
      result = { relic: c.id };
    } else {
      actions.pruneCard(c.id);
      result = { pruned: c.id };
      setPruneSel(null);
    }
    setResults((r) => ({ ...r, ...result }));
    if (record.current) {
      record.current = withHarvestResult(record.current, result);
      saveRevealRecord(record.current);
    }
    // The last step's take ends the Harvest (P5-PROD-08), while the player is still on
    // it. A take committed on leaving (Home) or hiding the page keeps its summary.
    const now = getState();
    if (now.screen === 'run' && now.run?.stage === 'reward' && document.visibilityState === 'visible' && harvestOver(now.run.reward)) {
      actions.leaveReward();
    }
  };
  const [commit, pending] = useDelayedCommit<HarvestChoice>(commitChoice);

  if (!run || !reward) return <div class="screen" />;

  const step = harvestStep(reward, false, pending?.value.step ?? null);
  const selected = cardSel.key === dealKey ? cardSel.id : null;
  const selectedDef = selected ? defOf(selected) : undefined;
  const slot = run.gauntlet[run.position];
  const foe = slot ? lookupOpponent(slot.opponentId) : undefined;
  const skipBonus = skipPetals(run.difficulty);
  const relicOffer = reward.relicOffer;
  const relicChoice = relicSel && relicOffer?.includes(relicSel) ? relicSel : null;
  const pruneDef = pruneSel ? defOf(pruneSel) : undefined;
  const owned: Record<string, number> = {};
  for (const id of run.deck) owned[id] = (owned[id] ?? 0) + 1;
  const layout = offerLayout(offer?.length ?? 3, stage.width, stage.height, offer?.some((id) => owned[id]) ? OWNED_LABEL_H : 0);

  const takeCard = (id: string) => {
    if (revealing) return;
    metaMoment('harvest.take');
    commit.start({ step: 'card', id });
  };
  const skipCard = () => {
    if (skipBonus > 0) metaMoment('petals.count');
    commit.start({ step: 'card', id: null });
  };
  const takeRelic = (id: string) => {
    metaMoment('relic.take');
    commit.start({ step: 'relic', id });
  };
  const prune = (id: string) => {
    metaMoment('prune');
    commit.start({ step: 'prune', id });
  };

  // A tap anywhere skips the reveal (and doesn't also select what it landed on).
  const skipProps = revealing
    ? {
        onPointerDownCapture: () => {
          skip();
          if (swallowClick.current) clearTimeout(swallowClick.current);
          swallowClick.current = setTimeout(() => (swallowClick.current = null), 700);
        },
      }
    : {};
  const onClickCapture = (e: MouseEvent) => {
    if (!swallowClick.current) return;
    clearTimeout(swallowClick.current);
    swallowClick.current = null;
    e.preventDefault();
    e.stopPropagation();
  };

  // ---- the body of each step ----
  let body: JSX.Element;
  let footer: JSX.Element;

  if (pending) {
    const v = pending.value;
    let what: JSX.Element;
    if (v.step === 'card' && v.id) {
      const def = defOf(v.id);
      what = (
        <>
          <CardFace card={v.id} size="sm" />
          <p>
            <b>{def?.name ?? v.id}</b> joins your deck.
          </p>
        </>
      );
    } else if (v.step === 'card') {
      what = (
        <p>
          Skipped the card for <b class="gold">+{skipBonus} <Icon name="lotus" class="tint" /></b>.
        </p>
      );
    } else if (v.step === 'relic') {
      const def = relicDef(v.id);
      what = (
        <>
          <span class="harvest-flourish-glyph" aria-hidden="true">
            {def?.glyph ?? <Icon name="energy" />}
          </span>
          <p>
            <b>{def?.name ?? v.id}</b> joins your relics.
          </p>
        </>
      );
    } else {
      const def = defOf(v.id);
      what = (
        <>
          <span class="harvest-flourish-glyph" aria-hidden="true">
            <Icon name="prune" class="tint" />
          </span>
          <p>
            <b>{def?.name ?? v.id}</b> leaves your deck.
          </p>
        </>
      );
    }
    body = (
      <section class="harvest-flourish" data-testid="harvest-flourish" data-step={v.step} key={pending.seq}>
        <span class="harvest-flourish-check" aria-hidden="true">
          ✓
        </span>
        {what}
        <span class="undo-bar" aria-hidden="true">
          <span class="undo-bar-fill" />
        </span>
      </section>
    );
    footer = (
      <Button variant="secondary" size="lg" block icon="↶" onClick={() => commit.undo()} data-testid="reward-undo">
        Undo
      </Button>
    );
  } else if (step === 'card' && offer) {
    // The gift: the full list during the reveal's gift beat (animated), or when opened
    // (still); otherwise a chip in the hint row, in place of the hint (P5-PROD-02, -09).
    const giftMode = beat.phase === 'gift' && revealing ? 'reveal' : giftOpen ? 'open' : null;
    body = (
      <>
        {giftMode && (
          <Gift
            ids={gift}
            mode={giftMode}
            onClose={() => {
              setGiftOpen(false);
              dealStill();
            }}
          />
        )}
        {!giftMode && (
          <>
            <div class="sow-hint">
              {gift.length > 0 ? (
                <Gift ids={gift} mode="chip" onOpen={() => setGiftOpen(true)} />
              ) : (
                <p class="small muted sow-hint-text">Harvest: take one, or skip it for petals.</p>
              )}
              <Button
                variant="secondary"
                size="sm"
                icon="🎲"
                disabled={run.rerolls <= 0 || revealing}
                onClick={() => {
                  metaMoment('reseed');
                  actions.reroll();
                }}
                data-testid="reward-reroll"
              >
                Reseed · {run.rerolls} left
              </Button>
            </div>
            <div class="sow-stage" ref={stageRef}>
              {stage.width > 0 && (
                <>
                  <OfferGrid
                    offer={offer}
                    selected={selected}
                    onSelect={(id) => setCardSel({ key: dealKey, id })}
                    onTake={takeCard}
                    testId="reward-card"
                    owned={owned}
                    dealKey={dealKey}
                    cardW={layout.cardW}
                    cols={layout.cols}
                    shown={play ? (revealing && beat.phase !== 'deal' ? 0 : revealing ? beat.shown : offer.length) : undefined}
                    locked={revealing}
                    glint={play || dealKey !== firstDeal.current}
                  />
                  <OfferPreview
                    id={selected}
                    width={layout.previewW}
                    onOpen={(id) => openOfferDetail(id, takeCard)}
                    hint="Tap a card to see it here. Tap it again to take it."
                  />
                </>
              )}
            </div>
          </>
        )}
      </>
    );
    footer = (
      <div class="row gap-sm reward-card-actions">
        <Button variant="ghost" onClick={skipCard} disabled={revealing} data-testid="reward-skip">
          <span>
            Skip (+{skipBonus} <Icon name="lotus" />)
          </span>
        </Button>
        <Button
          variant="primary"
          class="grow"
          disabled={!selectedDef || revealing}
          onClick={() => {
            if (selected) takeCard(selected);
          }}
          data-testid="reward-take"
        >
          {selectedDef ? `Take ${selectedDef.name}` : 'Tap a card'}
        </Button>
      </div>
    );
  } else if (step === 'relic' && relicOffer) {
    body = (
      <section class="stack-sm harvest-relics" aria-label="Choose a relic">
        <h2 class="h3">Choose a relic</h2>
        <p class="small muted">Tap a box to open it. Tap it again to take the relic.</p>
        <div class="relic-options">
          {relicOffer.map((id, i) => {
            const def = relicDef(id);
            if (!def) return null;
            const isSel = id === relicChoice;
            return (
              <button
                type="button"
                key={id}
                class={`relic-option relic-box ${isSel ? 'is-selected' : ''}`}
                style={{ '--i': i } as JSX.CSSProperties}
                aria-pressed={isSel}
                data-testid="reward-relic"
                data-relic-id={id}
                onClick={() => (isSel ? takeRelic(id) : setRelicSel(id))}
              >
                <span class="relic-box-lid" aria-hidden="true" />
                <span class="relic-box-content">
                  <span class="relic-option-name">{def.name}</span>
                  <RelicInfo relic={def} />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
    footer = (
      <Button
        variant="primary"
        size="lg"
        block
        disabled={!relicChoice}
        onClick={() => {
          if (relicChoice) takeRelic(relicChoice);
        }}
        data-testid="reward-relic-take"
      >
        {relicChoice ? `Take ${relicDef(relicChoice)?.name ?? 'relic'}` : 'Tap a relic'}
      </Button>
    );
  } else if (step === 'prune') {
    body = (
      <section class="stack-sm harvest-prune" aria-label="Prune a card">
        <div class="row between">
          <h2 class="h3">Prune a card?</h2>
          <span class="badge">Optional</span>
        </div>
        <p class="small muted">Remove one card from your deck for good, or keep them all. Shrines re-attune on their own.</p>
        <DeckList deck={run.deck} onPick={(en) => setPruneSel(en.id)} rowTestId="prune-card" />
      </section>
    );
    footer = pruneDef ? (
      <div class="row gap-sm reward-card-actions">
        <Button variant="ghost" onClick={() => setPruneSel(null)} data-testid="reward-prune-cancel">
          Cancel
        </Button>
        <Button variant="danger" class="grow" icon="✂️" onClick={() => pruneSel && prune(pruneSel)} data-testid="reward-prune-confirm">
          Remove {pruneDef.name}
        </Button>
      </div>
    ) : (
      <Button variant="primary" size="lg" block onClick={() => actions.leaveReward()} data-testid="reward-keep-all">
        Keep all & continue
      </Button>
    );
  } else {
    const took = results.card?.id ? defOf(results.card.id) : undefined;
    const relic = results.relic ? relicDef(results.relic) : undefined;
    const pruned = results.pruned ? defOf(results.pruned) : undefined;
    const next = run.gauntlet[run.position + 1];
    const nextFoe = next ? lookupOpponent(next.opponentId) : undefined;
    body = (
      <section class="panel stack-sm harvest-done" data-testid="harvest-done" aria-label="Harvest gathered">
        <h2 class="h3">Harvest gathered</h2>
        <Gift ids={gift} mode="list" />
        <ul class="harvest-summary small">
          {took && (
            <li>
              <span class="good">✓</span> <b>{took.name}</b> joined your deck.
            </li>
          )}
          {results.card && results.card.id === null && (
            <li>
              <span class="good">✓</span> Skipped the card for <b class="gold">+{results.card.petals} <Icon name="lotus" class="tint" /></b>.
            </li>
          )}
          {relic && (
            <li>
              <span class="good">✓</span> <b>{relic.glyph} {relic.name}</b> joined your relics.
            </li>
          )}
          {pruned && (
            <li>
              <span class="good">✓</span> <b>{pruned.name}</b> left your deck.
            </li>
          )}
          {!took && !results.card && !relic && !pruned && <li class="muted">Your picks are in.</li>}
        </ul>
        {nextFoe && (
          <p class="tiny faint">
            Next on the Moonpath: {nextFoe.glyph} {nextFoe.name}
            {next && next.tier !== 'normal' ? ` · ${TIER_INFO[next.tier].label}` : ''}
          </p>
        )}
      </section>
    );
    footer = (
      <Button variant="primary" size="lg" block onClick={() => actions.leaveReward()} data-testid="reward-continue">
        Continue
      </Button>
    );
  }

  return (
    <div
      class="screen screen-fixed reward-screen"
      data-testid="reward-screen"
      data-reveal={play ? beat.phase : 'done'}
      data-step={step}
      {...skipProps}
      onClickCapture={onClickCapture}
    >
      <TopBar title="Harvest" onBack={() => actions.navigate('home')} backLabel="Home (your run is saved)" petals={false} />
      <div class="harvest-head">
        <header class="victory-banner" data-testid="reward-banner">
          <div class="victory-main">
            <div class="victory-title">Victory!</div>
            <div class="victory-sub">
              <span class="small muted ellipsis victory-foe">{foe ? `${foe.glyph} ${foe.name} is beaten` : 'Opponent beaten'}</span>
              <span class="tiny faint victory-where">
                {slot && slot.tier !== 'normal' ? `${TIER_INFO[slot.tier].label} · ` : ''}duel {run.position + 1} of {run.gauntlet.length}
              </span>
            </div>
          </div>
          <div class="victory-side">
            <div class={`victory-petals ${play && beat.phase === 'petals' ? 'is-counting' : ''}`} data-testid="reward-petals">
              +{play && (beat.phase === 'gift' || beat.phase === 'petals') ? petalsShown : reward.petals} <Icon name="lotus" class="tint" />
              <span class="sr-only">petals</span>
            </div>
            <div class="tiny faint victory-run">{run.petalsEarned} this run</div>
          </div>
        </header>
        {steps.length > 1 && <StepDots steps={steps} now={step} />}
      </div>
      <div class={`screen-body harvest-body ${step === 'card' && !pending ? 'sow-body' : 'stack'}`}>{body}</div>
      <div class="screen-footer">{footer}</div>
      {revealing && (
        <p class="harvest-skip-hint tiny" aria-live="polite">
          Tap to skip
        </p>
      )}
    </div>
  );
}
