import { useRef, useState } from 'preact/hooks';
import { getGameDb } from '../../engine';
import type { RelicDef } from '../../engine';
import { skipPetals } from '../../run';
import { feelState } from '../feel';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { CardFace } from '../components/CardFace';
import { RelicInfo } from '../components/RelicChip';
import { ConfirmModal, Sheet } from '../components/Sheet';
import { TopBar } from '../components/TopBar';
import { DeckList } from './parts/DeckList';
import { lookupOpponent } from './parts/GauntletPath';
import { OfferGrid } from './parts/OfferGrid';
import { TIER_INFO, defOf } from './parts/deckInfo';
import './screens.css';

function relicDef(id: string): RelicDef | undefined {
  try {
    return getGameDb().relics[id];
  } catch {
    return undefined;
  }
}

/**
 * Vertical px used around the card offer (top bar, banner, section header, buttons, footer).
 * Sized so all three offers plus the Skip/Take row fit on a 390x844 screen.
 */
const REWARD_RESERVE = 470;

/** Bring an element fully into view inside its scrolling screen body (after the next paint). */
function revealSoon(el: HTMLElement | null) {
  if (!el) return;
  requestAnimationFrame(() => {
    // Calm motion (the setting, or "System" with the OS asking for reduced motion) jumps instead of scrolling.
    el.scrollIntoView({ block: 'nearest', behavior: feelState().calm ? 'auto' : 'smooth' });
  });
}

/** Card pick result kept locally so the screen can say what happened. */
type CardResult = { kind: 'took'; id: string } | { kind: 'skipped'; petals: number } | null;

/** After a won duel: pick a card (or skip for petals), a relic after elites, an optional prune. */
export function RewardScreen() {
  const run = useStore((s) => s.run);
  const reward = run?.reward ?? null;
  const offer = reward?.cardOffer ?? null;
  const dealKey = offer ? offer.join(',') : 'none';

  const [cardSel, setCardSel] = useState<{ key: string; id: string | null }>({ key: dealKey, id: null });
  const [cardResult, setCardResult] = useState<CardResult>(null);
  const [relicSel, setRelicSel] = useState<string | null>(null);
  const [relicTaken, setRelicTaken] = useState<string | null>(null);
  const [pruneOpen, setPruneOpen] = useState(false);
  const [pruneAsk, setPruneAsk] = useState<string | null>(null);
  const [pruned, setPruned] = useState<string | null>(null);
  const cardActionsRef = useRef<HTMLDivElement>(null);
  const relicTakeRef = useRef<HTMLDivElement>(null);

  if (!run || !reward) return <div class="screen" />;

  const selected = cardSel.key === dealKey ? cardSel.id : null;
  const selectedDef = selected ? defOf(selected) : undefined;
  const slot = run.gauntlet[run.position];
  const foe = slot ? lookupOpponent(slot.opponentId) : undefined;
  const skipBonus = skipPetals(run.difficulty);
  const relicOffer = reward.relicOffer;
  const relicChoice = relicSel && relicOffer?.includes(relicSel) ? relicSel : null;
  const cardDone = offer === null;
  const relicDone = relicOffer === null;
  const canContinue = cardDone && relicDone;

  const owned: Record<string, number> = {};
  for (const id of run.deck) owned[id] = (owned[id] ?? 0) + 1;

  const takeCard = (id: string) => {
    actions.pickRewardCard(id);
    setCardResult({ kind: 'took', id });
  };
  const skipCard = () => {
    actions.pickRewardCard(null);
    setCardResult({ kind: 'skipped', petals: skipBonus });
  };
  const takeRelic = (id: string) => {
    actions.pickRelic(id);
    setRelicTaken(id);
  };

  const tookDef = cardResult?.kind === 'took' ? defOf(cardResult.id) : undefined;
  const prunedDef = pruned ? defOf(pruned) : undefined;
  const pruneAskDef = pruneAsk ? defOf(pruneAsk) : undefined;
  const takenRelic = relicTaken ? relicDef(relicTaken) : undefined;

  let continueHint: string | undefined;
  if (!cardDone) continueHint = 'Take a card or skip it first';
  else if (!relicDone) continueHint = 'Choose a relic first';

  return (
    <div class="screen screen-fixed reward-screen" data-testid="reward-screen">
      <TopBar
        title="Reward"
        onBack={() => actions.navigate('home')}
        backLabel="Home (your run is saved)"
        petals={false}
      />
      <div class="screen-body stack">
        <header class="victory-banner anim-card-pop" data-testid="reward-banner">
          <div class="victory-main">
            <div class="victory-title">Victory!</div>
            <div class="small muted ellipsis">{foe ? `${foe.glyph} ${foe.name} is beaten` : 'Opponent beaten'}</div>
            <div class="tiny faint">
              {slot && slot.tier !== 'normal' ? `${TIER_INFO[slot.tier].label} · ` : ''}duel {run.position + 1} of{' '}
              {run.gauntlet.length}
            </div>
          </div>
          <div class="victory-side">
            <div class="victory-petals" data-testid="reward-petals">
              +{reward.petals} <span aria-hidden="true">🪷</span>
              <span class="sr-only">petals</span>
            </div>
            <div class="tiny faint">{run.petalsEarned} this run</div>
          </div>
        </header>

        {/* ---- card ---- */}
        <section class="panel stack-sm reward-section" aria-label="Card reward">
          <div class="row between">
            <h2 class="h3">{cardDone ? 'Card reward' : 'Choose a card'}</h2>
            {!cardDone && (
              <Button
                variant="ghost"
                size="sm"
                icon="🎲"
                disabled={run.rerolls <= 0}
                onClick={() => actions.reroll()}
                data-testid="reward-reroll"
              >
                {run.rerolls} left
              </Button>
            )}
          </div>
          {offer ? (
            <>
              <OfferGrid
                offer={offer}
                selected={selected}
                onSelect={(id) => {
                  setCardSel({ key: dealKey, id });
                  if (id) revealSoon(cardActionsRef.current);
                }}
                onTake={takeCard}
                testId="reward-card"
                owned={owned}
                dealKey={dealKey}
                reserveHeight={REWARD_RESERVE}
              />
              <div class="row gap-sm reward-card-actions" ref={cardActionsRef}>
                <Button variant="ghost" onClick={skipCard} data-testid="reward-skip">
                  Skip (+{skipBonus} 🪷)
                </Button>
                <Button
                  variant="primary"
                  class="grow"
                  disabled={!selectedDef}
                  onClick={() => {
                    if (selected) takeCard(selected);
                  }}
                  data-testid="reward-take"
                >
                  {selectedDef ? `Take ${selectedDef.name}` : 'Tap a card'}
                </Button>
              </div>
            </>
          ) : (
            <div class="reward-done">
              {tookDef ? (
                <>
                  <CardFace card={tookDef} size="sm" />
                  <div class="small">
                    <span class="good">✓</span> <b>{tookDef.name}</b> joins your deck.
                  </div>
                </>
              ) : cardResult?.kind === 'skipped' ? (
                <div class="small">
                  <span class="good">✓</span> Skipped the card for <b class="gold">+{cardResult.petals} 🪷</b>.
                </div>
              ) : (
                <div class="small muted">✓ Card reward claimed.</div>
              )}
            </div>
          )}
        </section>

        {/* ---- relic (after elites) ---- */}
        {(relicOffer || takenRelic) && (
          <section class="panel stack-sm reward-section panel-glow" aria-label="Relic reward">
            <h2 class="h3">{relicOffer ? 'Choose a relic' : 'Relic'}</h2>
            {relicOffer ? (
              <>
                <div class="relic-options">
                  {relicOffer.map((id) => {
                    const def = relicDef(id);
                    if (!def) return null;
                    const isSel = id === relicChoice;
                    return (
                      <button
                        type="button"
                        key={id}
                        class={`relic-option ${isSel ? 'is-selected' : ''}`}
                        aria-pressed={isSel}
                        data-testid="reward-relic"
                        data-relic-id={id}
                        onClick={() => {
                          setRelicSel(isSel ? null : id);
                          if (!isSel) revealSoon(relicTakeRef.current);
                        }}
                      >
                        <span class="relic-option-name">{def.name}</span>
                        <RelicInfo relic={def} />
                        {isSel && (
                          <span class="offer-check" aria-hidden="true">
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div ref={relicTakeRef}>
                  <Button
                    variant="primary"
                    block
                    disabled={!relicChoice}
                    onClick={() => {
                      if (relicChoice) takeRelic(relicChoice);
                    }}
                    data-testid="reward-relic-take"
                  >
                    {relicChoice ? `Take ${relicDef(relicChoice)?.name ?? 'relic'}` : 'Tap a relic'}
                  </Button>
                </div>
              </>
            ) : (
              takenRelic && (
                <div class="small">
                  <span class="good">✓</span>{' '}
                  <b>
                    {takenRelic.glyph} {takenRelic.name}
                  </b>{' '}
                  joins your relics.
                </div>
              )
            )}
          </section>
        )}

        {/* ---- prune ---- */}
        {(reward.canPrune || prunedDef) && (
          <section class="panel stack-sm reward-section" aria-label="Prune a card">
            <div class="row between">
              <h2 class="h3">Prune a card</h2>
              <span class="badge">Optional</span>
            </div>
            {reward.canPrune ? (
              <>
                <p class="small muted">Thin your deck: remove one card for good. Shrines re-attune automatically.</p>
                <Button variant="secondary" icon="✂️" onClick={() => setPruneOpen(true)} data-testid="reward-prune">
                  Choose a card to remove
                </Button>
              </>
            ) : (
              prunedDef && (
                <div class="small">
                  <span class="good">✓</span> <b>{prunedDef.name}</b> was removed from your deck.
                </div>
              )
            )}
          </section>
        )}
      </div>

      <div class="screen-footer">
        <Button
          variant="primary"
          size="lg"
          block
          disabled={!canContinue}
          sub={continueHint}
          onClick={() => actions.leaveReward()}
          data-testid="reward-continue"
        >
          Continue
        </Button>
      </div>

      <Sheet open={pruneOpen && reward.canPrune} onClose={() => setPruneOpen(false)} title="Remove a card">
        <p class="small muted" style={{ marginBottom: '10px' }}>
          Tap a card to remove one copy. Hold for details.
        </p>
        <DeckList deck={run.deck} onPick={(en) => setPruneAsk(en.id)} rowTestId="prune-card" />
      </Sheet>

      <ConfirmModal
        open={!!pruneAskDef}
        title={`Remove ${pruneAskDef?.name ?? 'this card'}?`}
        message="One copy leaves your deck for the rest of this run."
        confirmLabel="Remove"
        danger
        onCancel={() => setPruneAsk(null)}
        onConfirm={() => {
          const id = pruneAsk;
          setPruneAsk(null);
          setPruneOpen(false);
          if (id) {
            actions.pruneCard(id);
            setPruned(id);
          }
        }}
      />
    </div>
  );
}
