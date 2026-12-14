import { useEffect, useRef, useState } from 'preact/hooks';
import { ELEMENTS, ELEMENT_INFO } from '../../engine';
import { deckElements, energyTalismanCount, offerSize } from '../../run';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { ElementBadge } from '../components/ElementBadge';
import { showCardDetail } from '../components/CardDetailSheet';
import { TopBar } from '../components/TopBar';
import { EnergyCurve } from './parts/EnergyCurve';
import { OfferGrid } from './parts/OfferGrid';
import { basicShrines, defOf, draftedShrines, groupDeck, plural } from './parts/deckInfo';
import type { DeckEntry } from './parts/deckInfo';
import './screens.css';

/** Vertical px used by the top bar, pick header, tool row and footer (the offer gets the rest). */
const DRAFT_RESERVE = 290;

/** Pick progress: one segment per pick. */
function PickProgress({ done, total }: { done: number; total: number }) {
  return (
    <div
      class="pick-progress"
      role="progressbar"
      aria-label="Sowing progress"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} class={`pick-seg ${i < done ? 'is-done' : i === done ? 'is-now' : ''}`} />
      ))}
    </div>
  );
}

function CardChips({ entries }: { entries: DeckEntry[] }) {
  return (
    <div class="el-group-cards">
      {entries.map((en) => (
        <button type="button" key={en.id} class="chip" onClick={() => showCardDetail(en.def)}>
          <span aria-hidden="true">{en.def.glyph}</span>
          <span class="chip-text">{en.def.name}</span>
          {en.count > 1 && <b>×{en.count}</b>}
        </button>
      ))}
    </div>
  );
}

/** Opening draft: choose 1 of 3 (or 4) cards, 14 times (DRAFT_PICKS). Tap to select, then Take. */
export function DraftScreen() {
  const run = useStore((s) => s.run);
  const meta = useStore((s) => s.meta);
  const draft = run?.draft ?? null;
  const dealKey = draft ? `${draft.picksLeft}:${draft.offer.join(',')}` : 'none';
  const [sel, setSel] = useState<{ key: string; id: string | null }>({ key: dealKey, id: null });
  const selected = sel.key === dealKey ? sel.id : null;
  const bodyRef = useRef<HTMLDivElement>(null);

  // A new offer was dealt: bring it into view.
  useEffect(() => {
    bodyRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
  }, [dealKey]);

  if (!run || !draft) {
    return (
      <div class="screen">
        <TopBar title="Sowing" onBack={() => actions.navigate('home')} backLabel="Home" />
      </div>
    );
  }

  const pickNo = draft.totalPicks - draft.picksLeft + 1;
  const selectedDef = selected ? defOf(selected) : undefined;
  const take = (id: string) => actions.draftPick(id);

  // --- deck summary ---
  const owned: Record<string, number> = {};
  for (const id of run.deck) owned[id] = (owned[id] ?? 0) + 1;
  const top = deckElements(run).slice(0, 2);
  const entries = groupDeck(run.deck);
  const byElement = ELEMENTS.map((e) => {
    const cards = entries.filter((en) => en.def.type !== 'shrine' && en.def.elements.includes(e));
    return { e, cards, count: cards.reduce((s, en) => s + en.count, 0) };
  }).filter((g) => g.cards.length > 0);
  // Colorless cards (most talismans) fit any deck: listed on their own.
  const colorless = entries.filter((en) => en.def.type !== 'shrine' && en.def.elements.length === 0);
  const colorlessCount = colorless.reduce((s, en) => s + en.count, 0);
  const duals = groupDeck(draftedShrines(run));
  const dualCount = duals.reduce((s, d) => s + d.count, 0);
  const energyTalismans = energyTalismanCount(run);
  const guided = pickNo > 2;

  return (
    <div class="screen screen-fixed draft-screen" data-testid="draft-screen">
      <TopBar
        title={`Sowing · seed ${pickNo} of ${draft.totalPicks}`}
        onBack={() => actions.navigate('home')}
        backLabel="Home (your run is saved)"
        petals={false}
      />
      <div class="screen-body stack" ref={bodyRef}>
        <div class="draft-head stack-sm">
          <PickProgress done={pickNo - 1} total={draft.totalPicks} />
          <p class="small muted text-center">
            Choose 1 of {draft.offer.length}
            {offerSize(meta) > 3 ? ' (Wider Petals)' : ''} · hold a card for details
          </p>
        </div>

        <OfferGrid
          offer={draft.offer}
          selected={selected}
          onSelect={(id) => setSel({ key: dealKey, id })}
          onTake={take}
          testId="offer-card"
          owned={owned}
          dealKey={dealKey}
          reserveHeight={DRAFT_RESERVE}
        />

        <div class="draft-tools">
          <Button
            variant="secondary"
            size="sm"
            icon="🎲"
            disabled={run.rerolls <= 0}
            onClick={() => actions.reroll()}
            data-testid="draft-reroll"
            title={run.rerolls > 0 ? 'Replace this offer' : 'Reseeds come from the Wandering Eye upgrade'}
          >
            Reseed · {run.rerolls} left
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="🃏"
            onClick={() => actions.openDeck()}
            data-testid="draft-view-deck"
          >
            View deck
          </Button>
        </div>

        <section class="panel stack-sm draft-summary" aria-label="Your picks so far">
          <div class="row between">
            <h2 class="h3">Your picks</h2>
            <span class="small muted">{plural(run.deck.length, 'card')}</span>
          </div>

          {run.deck.length === 0 ? (
            <p class="small muted">
              Your deck starts with only shrines. Picks 1–2 are open across all five elements; after that, offers lean
              toward your two main elements.
            </p>
          ) : (
            <>
              {top.length > 0 && (
                <div class="row wrap gap-sm top-elements">
                  <span class="tiny faint">{guided ? 'Offers lean toward' : 'Main elements'}</span>
                  {top.map((e) => (
                    <ElementBadge key={e} element={e} size="sm" showName />
                  ))}
                </div>
              )}

              <div class="el-groups">
                {byElement.map((g) => (
                  <div class="el-group" key={g.e}>
                    <div class="el-group-head">
                      <ElementBadge element={g.e} size="sm" />
                      <span class="el-group-name">{ELEMENT_INFO[g.e].name}</span>
                      <span class="el-group-count">×{g.count}</span>
                    </div>
                    <CardChips entries={g.cards} />
                  </div>
                ))}
                {colorless.length > 0 && (
                  <div class="el-group" data-testid="draft-colorless">
                    <div class="el-group-head">
                      <span class="colorless-mark" aria-hidden="true" />
                      <span class="el-group-name">Colorless</span>
                      <span class="el-group-count">×{colorlessCount}</span>
                    </div>
                    <CardChips entries={colorless} />
                  </div>
                )}
                {duals.length > 0 && (
                  <div class="el-group">
                    <div class="el-group-head">
                      <span class="el-group-name">Dual shrines</span>
                      <span class="el-group-count">×{dualCount}</span>
                    </div>
                    <CardChips entries={duals} />
                  </div>
                )}
              </div>

              <EnergyCurve deck={run.deck} height={48} />
            </>
          )}

          <div class="row wrap gap-xs shrine-line">
            <span class="tiny faint">
              {basicShrines(run) + dualCount} shrines{run.attunement === 'auto' ? ' (auto)' : ''}:
            </span>
            {ELEMENTS.filter((e) => (run.shrines[e] ?? 0) > 0).map((e) => (
              <ElementBadge key={e} element={e} size="sm" count={run.shrines[e]} />
            ))}
            {dualCount > 0 && <span class="tiny muted">+ {dualCount} dual</span>}
            {energyTalismans > 0 && (
              <span class="tiny muted">
                + {energyTalismans} energy talisman{energyTalismans === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </section>
      </div>

      <div class="screen-footer">
        <Button
          variant="primary"
          size="lg"
          block
          disabled={!selectedDef}
          onClick={() => {
            if (selected) take(selected);
          }}
          data-testid="draft-take"
        >
          {selectedDef ? `Take ${selectedDef.name}` : 'Tap a card to choose'}
        </Button>
      </div>
    </div>
  );
}
