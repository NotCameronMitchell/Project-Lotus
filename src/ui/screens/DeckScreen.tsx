import { useRef, useState } from 'preact/hooks';
import { deckElements, fullDeck } from '../../run';
import { actions, getState, useStore } from '../store';
import type { DeckTab } from '../store';
import { Button, IconButton } from '../components/Button';
import { ElementBadge } from '../components/ElementBadge';
import { RelicChip } from '../components/RelicChip';
import { TopBar } from '../components/TopBar';
import { AttunementPanel } from './parts/AttunementPanel';
import { DeckList } from './parts/DeckList';
import { EnergyCurve } from './parts/EnergyCurve';
import { Segmented } from './parts/Segmented';
import { useSwipeDown } from './parts/swipeDown';
import { basicShrines, draftedShrines, groupDeck, splitByType, sumCounts } from './parts/deckInfo';
import './screens.css';

/** Deck overlay: the full deck grouped by type, the energy curve and shrine attunement. */
export function DeckScreen() {
  const run = useStore((s) => s.run);
  // The tab `openDeck` asked for (the ladder's shrine chip opens Shrines).
  const [tab, setTab] = useState<DeckTab>(() => getState().deckTab);
  const [view, setView] = useState<'list' | 'cards'>('list');
  const rootRef = useRef<HTMLDivElement>(null);
  // The deck shows in the app's overlay layer: the swipe moves that layer.
  const swipe = useSwipeDown(
    () => actions.closeDeck(),
    () => rootRef.current?.closest<HTMLElement>('.overlay-screen') ?? rootRef.current,
  );

  if (!run) {
    return (
      <div class="screen">
        <TopBar title="Your deck" onBack={() => actions.closeDeck()} backLabel="Close" petals={false} />
      </div>
    );
  }

  const total = fullDeck(run).length;
  const sections = splitByType(groupDeck(run.deck));
  const spirits = sumCounts(sections.spirits);
  const rites = sumCounts(sections.rites);
  const talismans = sumCounts(sections.talismans);
  const shrines = basicShrines(run) + draftedShrines(run).length;
  const top = deckElements(run).slice(0, 2);
  const locked = run.stage === 'duel';

  return (
    <div class="screen screen-fixed deck-screen" data-testid="deck-screen" ref={rootRef}>
      {/* FC-25: close by ✕, Done or a swipe down on the grip or the header. */}
      <div class="deck-drag" data-testid="deck-drag" {...swipe}>
        <div class="deck-grip" aria-hidden="true" />
        <TopBar
          title="Your deck"
          petals={false}
          right={
            <IconButton label="Close deck" onClick={() => actions.closeDeck()}>
              ✕
            </IconButton>
          }
        />
      </div>
      <div class="screen-body stack">
        <div class="deck-summary">
          <div class="deck-total">
            <span class="deck-total-num">{total}</span>
            <span class="tiny faint">cards</span>
          </div>
          <div class="deck-split">
            <span>
              <b>{spirits}</b> <span class="muted">spirits</span>
            </span>
            <span>
              <b>{rites}</b> <span class="muted">rites</span>
            </span>
            {talismans > 0 && (
              <span data-testid="deck-talisman-count">
                <b>{talismans}</b> <span class="muted">{talismans === 1 ? 'talisman' : 'talismans'}</span>
              </span>
            )}
            <span>
              <b>{shrines}</b> <span class="muted">shrines</span>
            </span>
          </div>
          {top.length > 0 && (
            <div class="deck-top">
              {top.map((e) => (
                <ElementBadge key={e} element={e} size="md" />
              ))}
            </div>
          )}
        </div>

        <Segmented<DeckTab>
          label="Deck sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'cards', label: `Cards · ${spirits + rites + talismans}`, testId: 'deck-tab-cards' },
            { value: 'shrines', label: `Shrines · ${shrines}`, testId: 'deck-tab-shrines' },
          ]}
        />

        {tab === 'cards' ? (
          <>
            <EnergyCurve deck={run.deck} height={56} class="panel panel-tight" />
            <div class="row between">
              <span class="tiny faint">Tap or hold a card for details</span>
              <Segmented<'list' | 'cards'>
                label="View"
                block={false}
                value={view}
                onChange={setView}
                class="segmented-sm"
                options={[
                  { value: 'list', label: '☰ List' },
                  { value: 'cards', label: '▦ Cards' },
                ]}
              />
            </div>
            <DeckList deck={run.deck} basics={run.shrines} view={view} />
          </>
        ) : (
          <>
            <AttunementPanel run={run} locked={locked} />
          </>
        )}

        {run.relics.length > 0 && (
          <section>
            <h2 class="section-label">Relics</h2>
            <div class="row wrap gap-xs">
              {run.relics.map((r) => (
                <RelicChip key={r} relic={r} />
              ))}
            </div>
          </section>
        )}
      </div>
      <div class="screen-footer">
        <Button variant="secondary" size="lg" block onClick={() => actions.closeDeck()} data-testid="deck-close">
          Done
        </Button>
      </div>
    </div>
  );
}
