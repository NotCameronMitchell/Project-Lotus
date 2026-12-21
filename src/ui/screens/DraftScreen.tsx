import { useEffect, useRef, useState } from 'preact/hooks';
import { ELEMENT_INFO } from '../../engine';
import { draftLean, offerSize } from '../../run';
import { feelState } from '../feel';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { ElementIcon } from '../components/icons';
import { TopBar } from '../components/TopBar';
import { DeckStrip } from './parts/DeckStrip';
import { OfferGrid, openOfferDetail } from './parts/OfferGrid';
import { OfferPreview } from './parts/OfferPreview';
import { TakeFlight, planFlight } from './parts/TakeFlight';
import type { Flight } from './parts/TakeFlight';
import { defOf } from './parts/deckInfo';
import { metaMoment, metaMomentOnce } from './parts/moments';
import { OWNED_LABEL_H, offerLayout } from './parts/offerLayout';
import { useElementSize } from './parts/useSize';
import './screens.css';

/** The offered card's face inside a screen (the flight starts there). */
export function offerFace(root: HTMLElement | null, testId: string, id: string): Element | null {
  if (!root) return null;
  for (const slot of root.querySelectorAll(`[data-testid="${testId}"]`)) {
    if ((slot as HTMLElement).dataset.cardId === id) return slot.querySelector('.card');
  }
  return null;
}

/**
 * The Sowing (the opening draft): choose 1 of 3 (4 with Wider Petals), once per pick
 * (`draft.totalPicks`, from `DRAFT_PICKS`).
 * Compact faces sit 3-across with a large preview of the selected one above Take
 * (LR-17); tap a card to select it, tap it again (or Take) to take it, and it flies
 * into the sticky deck strip (FC-14). Each deal glints; the progress segment fills (AF-12).
 */
export function DraftScreen() {
  const run = useStore((s) => s.run);
  const meta = useStore((s) => s.meta);
  const draft = run?.draft ?? null;
  const dealKey = draft ? `${draft.picksLeft}:${draft.offer.join(',')}` : 'none';
  const [sel, setSel] = useState<{ key: string; id: string | null }>({ key: dealKey, id: null });
  const selected = sel.key === dealKey ? sel.id : null;
  const rootRef = useRef<HTMLDivElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const [stageRef, stage] = useElementSize<HTMLDivElement>();
  const [flight, setFlight] = useState<Flight | null>(null);
  const flights = useRef(0);

  // Each offer dealt face-up (the first, after a take, after a Reseed): the deal cue,
  // once per offer (coming back to the same offer from Home stays quiet; SH-05).
  useEffect(() => {
    if (run && draft) metaMomentOnce('sowing.deal', `${run.seed}:${dealKey}`);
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
  const owned: Record<string, number> = {};
  for (const id of run.deck) owned[id] = (owned[id] ?? 0) + 1;
  const layout = offerLayout(draft.offer.length, stage.width, stage.height, draft.offer.some((id) => owned[id]) ? OWNED_LABEL_H : 0);
  // The offer's own lean (none for the uniform opening seeds, OPEN_DRAFT_PICKS).
  const lean = draftLean(run, pickNo - 1);

  const take = (id: string) => {
    // Inside the tap: the cue and the haptic (6.11), then the flight, then the store.
    metaMoment('sowing.take');
    if (!feelState().calm) {
      const f = planFlight(++flights.current, id, offerFace(rootRef.current, 'offer-card', id), countRef.current, rootRef.current);
      if (f) setFlight(f);
    }
    actions.draftPick(id);
  };

  return (
    <div class="screen screen-fixed draft-screen" data-testid="draft-screen" ref={rootRef}>
      <TopBar
        title={`Sowing · seed ${pickNo} of ${draft.totalPicks}`}
        onBack={() => actions.navigate('home')}
        backLabel="Home (your run is saved)"
        petals={false}
      />
      <DeckStrip
        run={run}
        progress={{ done: pickNo - 1, total: draft.totalPicks }}
        onOpen={() => actions.openDeck()}
        countRef={countRef}
      />
      <div class="screen-body sow-body">
        <div class="sow-hint">
          <p class="small muted sow-hint-text">
            Choose 1 of {draft.offer.length}
            {offerSize(meta) > 3 ? ' (Wider Petals)' : ''}
            {lean.length > 0 && (
              <span class="sow-lean" title={`Offers lean toward ${lean.map((e) => ELEMENT_INFO[e].name).join(' and ')}`}>
                {' '}
                · leaning{' '}
                {lean.map((e) => (
                  <span key={e} aria-label={ELEMENT_INFO[e].name}>
                    <ElementIcon e={e} />
                  </span>
                ))}
              </span>
            )}
          </p>
          <Button
            variant="secondary"
            size="sm"
            icon="🎲"
            disabled={run.rerolls <= 0}
            onClick={() => {
              metaMoment('reseed');
              actions.reroll();
            }}
            data-testid="draft-reroll"
            title={run.rerolls > 0 ? 'Replace this offer' : 'Reseeds come from the Seed Swap upgrade'}
          >
            Reseed · {run.rerolls} left
          </Button>
        </div>
        <div class="sow-stage" ref={stageRef}>
          {stage.width > 0 && (
            <>
              <OfferGrid
                offer={draft.offer}
                selected={selected}
                onSelect={(id) => setSel({ key: dealKey, id })}
                onTake={take}
                testId="offer-card"
                owned={owned}
                dealKey={dealKey}
                cardW={layout.cardW}
                cols={layout.cols}
              />
              <OfferPreview id={selected} width={layout.previewW} onOpen={(id) => openOfferDetail(id, take)} />
            </>
          )}
        </div>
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
      {flight && <TakeFlight key={flight.key} flight={flight} onDone={() => setFlight((f) => (f?.key === flight.key ? null : f))} />}
    </div>
  );
}
