import { useMemo, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { CARDS, CARD_SET_NAME, RELICS, cardSetOf } from '../../data';
import { ELEMENTS, ELEMENT_INFO } from '../../engine';
import type { CardDef, Element, MetaState, Rarity, RelicDef } from '../../engine';
import { actions, useStore } from '../store';
import { CardFace, isCompactFace, rowGistLines } from '../components/CardFace';
import { FIT_DEFER_ATTR } from '../components/cardFit';
import { showCardDetail } from '../components/CardDetailSheet';
import { ElementBadge } from '../components/ElementBadge';
import { RelicInfo } from '../components/RelicChip';
import { Button } from '../components/Button';
import { Glyph, Icon } from '../components/icons';
import { Sheet } from '../components/Sheet';
import { TopBar } from '../components/TopBar';
import { Segmented } from './parts/Segmented';
import { useElementWidth } from './parts/useSize';
import { unlockDef } from './parts/deckInfo';
import { lockLine, lockLineShort } from './parts/milestones';
import {
  activeFilterCount,
  cardMatches,
  clearSheetFilters,
  codexGroups,
  keywordOptions,
  NO_FILTERS,
  OWNED_OPTIONS,
  RARITY_OPTIONS,
  SET_OPTIONS,
  SOWN_LABEL,
  SPEED_OPTIONS,
  TYPE_OPTIONS,
} from './parts/codexFilter';
import type { CodexFilters, FilterOption } from './parts/codexFilter';
import { useMountWhenNear, useProgressiveCount } from './parts/nearScreen';
import { withPress } from '../feel/press';
import { AlmanacView } from '../almanac/Almanac';
import { ALMANAC_LABEL } from '../almanac/nav';
import './screens.css';

/** The Herbarium's tabs; the Almanac is the gardener's rulebook (FC-01, FC-28's label). */
type Tab = 'cards' | 'relics' | 'almanac';

/** Horizontal gap between codex cards (keep in sync with .codex-row in screens.css). */
const GRID_GAP = 8;
/** Narrowest card we accept before dropping from three columns to two (keeps card text legible). */
const MIN_CARD_W = 110;
const MAX_CARD_W = 150;
/** A desktop's wide Herbarium shows up to this many columns (LR-18). */
const MAX_COLS = 6;

const isUnlocked = (meta: MetaState, unlock: string | undefined): boolean =>
  unlock === undefined || (meta.unlocks as readonly string[]).includes(unlock);

function LockNote({ unlock }: { unlock: string }) {
  const u = unlockDef(unlock);
  return (
    <div class="lock-note">
      <span class="lock-note-icon" aria-hidden="true">
        <Icon name="lock" />
      </span>
      <div>
        <div class="small">
          <b>Locked</b> — unlocked by <b>{u?.name ?? unlock}</b>
        </div>
        {u && <div class="tiny muted">{u.condition}</div>}
      </div>
    </div>
  );
}

/** The card's set in its details, when the set has a name (Echoes, Small Hours; plan 3.1). */
function SetNote({ name }: { name: string }) {
  return (
    <div class="tiny muted codex-set-note" data-testid="codex-set-note">
      Set: <b>{name}</b>
    </div>
  );
}

/** A card slot: always mounted (its size is the card's), the face drawn once it nears the screen (PF-02). */
const CodexCard = memo(function CodexCard({ def, locked, width, rowLines }: { def: CardDef; locked: boolean; width: number; rowLines: 2 | 3 }) {
  const [ref, near] = useMountWhenNear<HTMLDivElement>();
  const open = () => {
    const setName = CARD_SET_NAME[cardSetOf(def.id)];
    const lock = locked && def.unlock ? <LockNote unlock={def.unlock} /> : null;
    showCardDetail(def, setName || lock ? { actions: <>{setName && <SetNote name={setName} />}{lock}</> } : {});
  };
  const u = def.unlock ? unlockDef(def.unlock) : undefined;
  // P9 fix: a compact face has a small art window, so its plaque is one short line over the
  // summary band (the full condition is in the aria-label and the card's details).
  const compactLock = locked && isCompactFace('md', width, true);
  return (
    <div
      ref={ref}
      class={`codex-slot ${locked ? 'is-locked' : ''} ${near ? '' : 'is-pending'}`}
      data-testid="codex-card"
      data-card-id={def.id}
      data-locked={locked || undefined}
      {...{ [FIT_DEFER_ATTR]: '' }}
      style={{ '--slot-w': `${width}px` }}
    >
      {near ? (
        <CardFace card={def} size="md" width={width} compact rowLines={rowLines} onClick={open} onLongPress={open}>
          {locked && (
            // LR-20: a silhouette that keeps the name, the element and the unlock condition.
            <span
              class={`codex-lock ${compactLock ? 'is-compact' : ''}`}
              data-testid="codex-lock"
              role="img"
              aria-label={`Locked. ${u?.condition ?? ''}`}
            >
              <span class="codex-lock-top" aria-hidden="true">
                <span class="codex-lock-icon">
                  <Icon name="lock" />
                </span>
                {def.elements.map((e) => (
                  <ElementBadge key={e} element={e} size="sm" />
                ))}
              </span>
              <span class="codex-lock-cond" data-testid="codex-lock-cond" aria-hidden="true">
                {def.unlock ? (compactLock ? lockLineShort(def.unlock) : lockLine(def.unlock)) : 'Locked'}
              </span>
            </span>
          )}
        </CardFace>
      ) : (
        <div class={`codex-slot-ph el-${def.elements[0] ?? 'none'}`} aria-label={def.name} role="img" />
      )}
    </div>
  );
});

/** A row of choices in the Filter sheet (one picked; tapping the picked one again keeps it). */
function ChoiceRow<T extends string>({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: ReadonlyArray<FilterOption<T>>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <section class="codex-filter-group">
      <h3 class="section-label">{label}</h3>
      <div class="chip-wrap" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            type="button"
            key={o.value}
            class={`filter-chip filter-chip-text ${name === 'rarity' ? `filter-rarity-${o.value}` : ''} ${value === o.value ? 'is-active' : ''}`}
            aria-pressed={value === o.value}
            data-testid={`codex-${name}-${o.value}`}
            onClick={withPress(() => onChange(o.value), { sound: 'ui.toggle' })}
          >
            {name === 'rarity' && o.value !== 'all' && <span class={`card-gem gem-${o.value} filter-gem`} aria-hidden="true" />}
            {o.glyph && (
              <span class="filter-glyph" aria-hidden="true">
                <Glyph g={o.glyph} />
              </span>
            )}
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** The sticky row (plan LR-14): every element, and the Filter button with its count. */
function FilterBar({ filters, onElement, onOpen }: { filters: CodexFilters; onElement: (e: Element | 'all') => void; onOpen: () => void }) {
  const active = activeFilterCount(filters);
  const el = filters.element;
  return (
    <div class="codex-filterbar" data-testid="codex-filterbar">
      {/* No "All" chip: tapping the lit element again shows every element (one row on a 360 px phone). */}
      <div class="chip-row" role="group" aria-label="Filter by element">
        {ELEMENTS.map((e) => (
          <button
            type="button"
            key={e}
            class={`filter-chip el-${e} ${el === e ? 'is-active' : ''}`}
            aria-pressed={el === e}
            aria-label={ELEMENT_INFO[e].name}
            title={ELEMENT_INFO[e].name}
            data-testid={`codex-filter-${e}`}
            onClick={withPress(() => onElement(el === e ? 'all' : e), { sound: 'ui.toggle' })}
          >
            <ElementBadge element={e} size="sm" />
          </button>
        ))}
      </div>
      <button
        type="button"
        class={`filter-chip filter-open ${active > 0 ? 'is-active' : ''}`}
        aria-label={active > 0 ? `Filter, ${active} on` : 'Filter'}
        data-testid="codex-filter-open"
        onClick={withPress(onOpen)}
      >
        <span>Filter</span>
        {active > 0 && (
          <span class="filter-count" data-testid="codex-filter-count">
            {active}
          </span>
        )}
      </button>
    </div>
  );
}

/** The Filter sheet (plan LR-14): type, Windsown or Handsown ("Sown"), rarity, keyword, Spur, unlocked or locked, set. */
function FilterSheet({
  open,
  filters,
  matching,
  onChange,
  onClose,
}: {
  open: boolean;
  filters: CodexFilters;
  matching: number;
  onChange: (f: CodexFilters) => void;
  onClose: () => void;
}) {
  const set = <K extends keyof CodexFilters>(key: K) => (v: CodexFilters[K]) => onChange({ ...filters, [key]: v });
  const active = activeFilterCount(filters);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filter"
      class="codex-filter-sheet"
      footer={
        <div class="row gap-sm">
          <Button variant="ghost" disabled={active === 0} onClick={() => onChange(clearSheetFilters(filters))} data-testid="codex-filter-clear">
            Clear all
          </Button>
          <Button variant="primary" block onClick={onClose} sub={`${matching} cards`} data-testid="codex-filter-done">
            Done
          </Button>
        </div>
      }
    >
      <div class="stack" data-testid="codex-filter-sheet">
        <ChoiceRow label="Type" name="type" options={TYPE_OPTIONS} value={filters.type} onChange={set('type')} />
        <ChoiceRow label={SOWN_LABEL} name="speed" options={SPEED_OPTIONS} value={filters.speed} onChange={set('speed')} />
        <ChoiceRow label="Rarity" name="rarity" options={RARITY_OPTIONS} value={filters.rarity} onChange={set('rarity')} />
        <ChoiceRow label="Keyword" name="keyword" options={KEYWORD_OPTIONS} value={filters.keyword} onChange={set('keyword')} />
        <section class="codex-filter-group">
          <h3 class="section-label">Spurs</h3>
          <div class="chip-wrap">
            <button
              type="button"
              class={`filter-chip filter-chip-text ${filters.spur ? 'is-active' : ''}`}
              aria-pressed={filters.spur}
              data-testid="codex-spur"
              onClick={withPress(() => onChange({ ...filters, spur: !filters.spur }), { sound: 'ui.toggle' })}
            >
              With a Spur
            </button>
          </div>
        </section>
        <ChoiceRow label="Cards" name="owned" options={OWNED_OPTIONS} value={filters.owned} onChange={set('owned')} />
        <ChoiceRow label="Set" name="set" options={SET_OPTIONS} value={filters.set} onChange={set('set')} />
      </div>
    </Sheet>
  );
}

const ALL_CARDS = CARDS.filter((c) => !c.token);
const KEYWORD_OPTIONS = keywordOptions(ALL_CARDS);

/** `list` in rows of `n`. */
function chunk<T>(list: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

/** Space between a section's head and its rows, and between rows (screens.css). */
const SECTION_HEAD_H = 32;
const ROW_GAP = 10;

function CardsTab({ meta, filters }: { meta: MetaState; filters: CodexFilters }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  // Three cards per row when they stay legible, otherwise two; measured so it never wraps.
  // 3 columns on a phone (2 when narrow); up to 6 on a desktop's wider Herbarium (LR-18).
  const cols = Math.max(2, Math.min(MAX_COLS, Math.floor((width + GRID_GAP) / (MIN_CARD_W + GRID_GAP))));
  const cardW = width > 0 ? Math.min(MAX_CARD_W, Math.floor((width - (cols - 1) * GRID_GAP) / cols)) : 0;
  const unlocked = (c: CardDef) => isUnlocked(meta, c.unlock);
  const shown = useMemo(() => ALL_CARDS.filter((c) => cardMatches(c, filters, unlocked(c))), [filters, meta]);
  const lockedCount = shown.filter((c) => !unlocked(c)).length;
  const groups = useMemo(() => codexGroups(shown, filters.element), [shown, filters.element]);
  // Progressive (PF-02): the first slots render at once, the rest a frame at a time, so
  // neither opening the Herbarium nor changing a filter builds every slot in one task.
  const limit = useProgressiveCount(cardW > 0 ? shown.length : 0, [groups, cardW]);
  let budget = limit;

  return (
    <div class="stack" ref={ref}>
      <p class="tiny faint">
        {shown.length} cards{lockedCount > 0 ? ` · ${lockedCount} locked` : ''} · tap a card for details
      </p>
      {/* Slots render once the column width is known (their size is the card's). Each row
          (and each section) skips style, layout and paint while off-screen; faces draw as
          they near the screen (PF-02). */}
      {cardW > 0 &&
        groups.map((g) => {
          const take = Math.min(budget, g.cards.length);
          budget -= take;
          if (take === 0) return null;
          const rows = Math.ceil(g.cards.length / cols);
          const h = SECTION_HEAD_H + rows * Math.round(cardW * 1.4) + (rows - 1) * ROW_GAP;
          return (
            <section key={g.key} class="codex-section" style={{ '--sec-h': `${h}px` }}>
              <h2 class="codex-section-head">
                {g.element ? (
                  <ElementBadge element={g.element} size="sm" />
                ) : (
                  <span class={g.key === 'colorless' ? 'colorless-mark' : 'pair-mark'} aria-hidden="true" />
                )}
                <span>{g.title}</span>
                <span class="tiny faint">{g.cards.length}</span>
              </h2>
              <div class="codex-rows" style={{ '--row-h': `${Math.round(cardW * 1.4)}px` }}>
                {chunk(g.cards.slice(0, take), cols).map((row) => {
                  // P10-ART-01: one summary height per row, so the row keeps one art window.
                  const rowLines = rowGistLines(row, cardW);
                  return (
                    <div class="codex-row" key={row[0].id}>
                      {row.map((c) => (
                        <CodexCard key={c.id} def={c} width={cardW} locked={!unlocked(c)} rowLines={rowLines} />
                      ))}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      {groups.length === 0 && <p class="small muted text-center">No cards match.</p>}
    </div>
  );
}

const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'mythic'];
const RARITY_TITLE: Record<Rarity, string> = {
  common: 'Common relics',
  uncommon: 'Uncommon relics',
  rare: 'Rare relics',
  mythic: 'Mythic relics',
};

function RelicRow({ relic, locked }: { relic: RelicDef; locked: boolean }) {
  const u = relic.unlock ? unlockDef(relic.unlock) : undefined;
  return (
    <div
      class={`codex-relic ${locked ? 'is-locked' : ''}`}
      data-testid="codex-relic"
      data-relic-id={relic.id}
      data-locked={locked || undefined}
    >
      <div class="codex-relic-name">
        {relic.name}
        {locked && (
          <span class="badge">
            <Icon name="lock" /> {u?.name ?? 'Locked'}
          </span>
        )}
      </div>
      <RelicInfo relic={relic} />
      {locked && u && <div class="tiny faint codex-relic-lock">{u.condition}</div>}
    </div>
  );
}

function RelicsTab({ meta }: { meta: MetaState }) {
  const player = RELICS.filter((r) => !r.bossOnly);
  const passives = RELICS.filter((r) => r.bossOnly);
  const unlocked = player.filter((r) => isUnlocked(meta, r.unlock)).length;
  return (
    <div class="stack">
      <p class="tiny faint">
        {unlocked}/{player.length} relics can appear in your runs. Relics are chosen after beating an elite.
      </p>
      {RARITY_ORDER.map((rar) => {
        const list = player
          .filter((r) => r.rarity === rar)
          .sort(
            (a, b) =>
              Number(!isUnlocked(meta, a.unlock)) - Number(!isUnlocked(meta, b.unlock)) || a.name.localeCompare(b.name),
          );
        if (list.length === 0) return null;
        return (
          <section key={rar} class="stack-sm">
            <h2 class="section-label">{RARITY_TITLE[rar]}</h2>
            {list.map((r) => (
              <RelicRow key={r.id} relic={r} locked={!isUnlocked(meta, r.unlock)} />
            ))}
          </section>
        );
      })}
      {passives.length > 0 && (
        <section class="stack-sm">
          <h2 class="section-label">Opponent passives</h2>
          <p class="tiny faint">Carried by elites, bosses and the Thorn. Never offered to you.</p>
          {passives.map((r) => (
            <RelicRow key={r.id} relic={r} locked={false} />
          ))}
        </section>
      )}
    </div>
  );
}

/** Browse every card and relic, with locked ones shown dimmed and their unlock. */
export function CodexScreen() {
  const meta = useStore((s) => s.meta);
  const [tab, setTab] = useState<Tab>('cards');
  const [filters, setFilters] = useState<CodexFilters>(NO_FILTERS);
  const [sheet, setSheet] = useState(false);
  const cards = ALL_CARDS;
  const cardsOpen = cards.filter((c) => isUnlocked(meta, c.unlock)).length;
  const relics = RELICS.filter((r) => !r.bossOnly);
  const relicsOpen = relics.filter((r) => isUnlocked(meta, r.unlock)).length;
  const matching = useMemo(() => (sheet ? ALL_CARDS.filter((c) => cardMatches(c, filters, isUnlocked(meta, c.unlock))).length : 0), [sheet, filters, meta]);
  return (
    <div class="screen screen-fixed codex-screen" data-testid="codex-screen">
      <TopBar title="Herbarium" onBack={() => actions.navigate('home')} />
      <div class="codex-tabs">
        <Segmented<Tab>
          label="Herbarium sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'cards', label: `Cards ${cardsOpen}/${cards.length}`, testId: 'codex-tab-cards' },
            { value: 'relics', label: `Relics ${relicsOpen}/${relics.length}`, testId: 'codex-tab-relics' },
            { value: 'almanac', label: ALMANAC_LABEL, testId: 'codex-tab-almanac' },
          ]}
        />
      </div>
      {tab === 'cards' && <FilterBar filters={filters} onElement={(element) => setFilters({ ...filters, element })} onOpen={() => setSheet(true)} />}
      <div class="screen-body">
        {tab === 'cards' ? (
          <CardsTab meta={meta} filters={filters} />
        ) : tab === 'relics' ? (
          <RelicsTab meta={meta} />
        ) : (
          <div class="codex-almanac">
            <AlmanacView />
          </div>
        )}
      </div>
      <FilterSheet open={sheet && tab === 'cards'} filters={filters} matching={matching} onChange={setFilters} onClose={() => setSheet(false)} />
    </div>
  );
}
