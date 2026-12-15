import { useEffect, useState } from 'preact/hooks';
import { CARDS, CARD_SET_NAME, CARD_SET_ORDER, RELICS, cardSetOf } from '../../data';
import type { CardSetId } from '../../data';
import { ELEMENTS, ELEMENT_INFO } from '../../engine';
import type { CardDef, CardType, Element, MetaState, Rarity, RelicDef } from '../../engine';
import { actions, useStore } from '../store';
import { CardFace } from '../components/CardFace';
import { FIT_DEFER_ATTR } from '../components/cardFit';
import { showCardDetail } from '../components/CardDetailSheet';
import { ElementBadge } from '../components/ElementBadge';
import { RelicInfo } from '../components/RelicChip';
import { TopBar } from '../components/TopBar';
import { Segmented } from './parts/Segmented';
import { useElementWidth } from './parts/useSize';
import { compareByType, unlockDef } from './parts/deckInfo';
import './screens.css';

type Tab = 'cards' | 'relics';

/** Horizontal gap between codex cards (keep in sync with .codex-grid in screens.css). */
const GRID_GAP = 8;
/** Narrowest card we accept before dropping from three columns to two (keeps card text legible). */
const MIN_CARD_W = 110;
const MAX_CARD_W = 150;
type ElementFilter = Element | 'all';
type TypeFilter = CardType | 'all';
type RarityFilter = Rarity | 'all';
type SetFilter = CardSetId | 'all';

const isUnlocked = (meta: MetaState, unlock: string | undefined): boolean =>
  unlock === undefined || (meta.unlocks as readonly string[]).includes(unlock);

function LockNote({ unlock }: { unlock: string }) {
  const u = unlockDef(unlock);
  return (
    <div class="lock-note">
      <span class="lock-note-icon" aria-hidden="true">
        🔒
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

function CodexCard({ def, locked, width }: { def: CardDef; locked: boolean; width?: number }) {
  const open = () => {
    const setName = CARD_SET_NAME[cardSetOf(def.id)];
    const lock = locked && def.unlock ? <LockNote unlock={def.unlock} /> : null;
    showCardDetail(def, setName || lock ? { actions: <>{setName && <SetNote name={setName} />}{lock}</> } : {});
  };
  const u = def.unlock ? unlockDef(def.unlock) : undefined;
  return (
    <div
      class={`codex-slot ${locked ? 'is-locked' : ''}`}
      data-testid="codex-card"
      data-card-id={def.id}
      data-locked={locked || undefined}
      {...{ [FIT_DEFER_ATTR]: '' }}
      style={width ? { '--slot-w': `${width}px` } : undefined}
    >
      <CardFace card={def} size="md" width={width} compact onClick={open} onLongPress={open}>
        {locked && (
          <span class="codex-lock" aria-label={`Locked: ${u?.name ?? ''}`}>
            <span class="codex-lock-icon">🔒</span>
            <span class="codex-lock-name">{u?.name ?? 'Locked'}</span>
          </span>
        )}
      </CardFace>
    </div>
  );
}

const TYPE_OPTIONS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'All types' },
  { value: 'spirit', label: 'Spirits' },
  { value: 'rite', label: 'Rites' },
  { value: 'talisman', label: 'Talismans' },
  { value: 'shrine', label: 'Shrines' },
];

const RARITY_OPTIONS: Array<{ value: RarityFilter; label: string }> = [
  { value: 'all', label: 'Any rarity' },
  { value: 'common', label: 'Common' },
  { value: 'uncommon', label: 'Uncommon' },
  { value: 'rare', label: 'Rare' },
  { value: 'mythic', label: 'Mythic' },
];

/** The named sets, in display order: Small Hours after Echoes (plan 3.1). The core cards have no set name. */
const SET_OPTIONS: Array<{ value: SetFilter; label: string }> = [
  { value: 'all', label: 'All sets' },
  ...CARD_SET_ORDER.flatMap((id) => {
    const name = CARD_SET_NAME[id];
    return name ? [{ value: id, label: name }] : [];
  }),
];

function CardsTab({ meta }: { meta: MetaState }) {
  const [el, setEl] = useState<ElementFilter>('all');
  const [type, setType] = useState<TypeFilter>('all');
  const [rarity, setRarity] = useState<RarityFilter>('all');
  const [set, setSet] = useState<SetFilter>('all');
  const [ref, width] = useElementWidth<HTMLDivElement>();
  // Three cards per row when they stay legible, otherwise two; measured so it never wraps.
  const cols = width > 0 && Math.floor((width - 2 * GRID_GAP) / 3) < MIN_CARD_W ? 2 : 3;
  const cardW = width > 0 ? Math.min(MAX_CARD_W, Math.floor((width - (cols - 1) * GRID_GAP) / cols)) : undefined;
  const all = CARDS.filter((c) => !c.token);
  const shown = all
    .filter((c) => el === 'all' || c.elements.includes(el))
    .filter((c) => type === 'all' || c.type === type)
    .filter((c) => rarity === 'all' || c.rarity === rarity)
    .filter((c) => set === 'all' || cardSetOf(c.id) === set);
  const lockedCount = shown.filter((c) => !isUnlocked(meta, c.unlock)).length;

  // Sections: one per element (single-element cards), then two-element cards, then colorless ones.
  const groups: Array<{ key: string; title: string; element?: Element; cards: CardDef[] }> = [];
  for (const e of ELEMENTS) {
    if (el !== 'all' && el !== e) continue;
    const cards = shown.filter((c) => c.elements.length === 1 && c.elements[0] === e).sort(compareByType);
    if (cards.length) groups.push({ key: e, title: ELEMENT_INFO[e].name, element: e, cards });
  }
  const multi = shown.filter((c) => c.elements.length > 1).sort(compareByType);
  if (multi.length)
    groups.push({
      key: 'multi',
      title: el === 'all' ? 'Two elements' : `${ELEMENT_INFO[el].name} pairs`,
      cards: multi,
    });
  // Colorless cards (most talismans): any deck can use them.
  const colorless = shown.filter((c) => c.elements.length === 0).sort(compareByType);
  if (colorless.length) groups.push({ key: 'colorless', title: 'Colorless', cards: colorless });

  // Sections render one per idle moment: the first visit draws ~350 cards and their art,
  // which as one task froze the tap that opened the Codex.
  const [sectionCount, setSectionCount] = useState(1);
  const pending = width > 0 && sectionCount < groups.length;
  useEffect(() => {
    if (!pending) return;
    const next = () => setSectionCount((n) => n + 1);
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(next, { timeout: 200 });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(next, 16);
    return () => window.clearTimeout(t);
  }, [pending, sectionCount]);

  return (
    <div class="stack" ref={ref}>
      <div class="chip-row" role="group" aria-label="Filter by element">
        <button
          type="button"
          class={`filter-chip ${el === 'all' ? 'is-active' : ''}`}
          aria-pressed={el === 'all'}
          onClick={() => setEl('all')}
        >
          All
        </button>
        {ELEMENTS.map((e) => (
          <button
            type="button"
            key={e}
            class={`filter-chip el-${e} ${el === e ? 'is-active' : ''}`}
            aria-pressed={el === e}
            aria-label={ELEMENT_INFO[e].name}
            title={ELEMENT_INFO[e].name}
            data-testid={`codex-filter-${e}`}
            onClick={() => setEl(el === e ? 'all' : e)}
          >
            <ElementBadge element={e} size="sm" />
          </button>
        ))}
      </div>
      <div class="chip-row chip-row-types" role="group" aria-label="Filter by type">
        {TYPE_OPTIONS.map((t) => (
          <button
            type="button"
            key={t.value}
            class={`filter-chip filter-chip-text ${type === t.value ? 'is-active' : ''}`}
            aria-pressed={type === t.value}
            data-testid={`codex-type-${t.value}`}
            onClick={() => setType(t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div class="chip-row chip-row-types chip-row-rarity" role="group" aria-label="Filter by rarity">
        {RARITY_OPTIONS.map((r) => (
          <button
            type="button"
            key={r.value}
            class={`filter-chip filter-chip-text filter-rarity-${r.value} ${rarity === r.value ? 'is-active' : ''}`}
            aria-pressed={rarity === r.value}
            data-testid={`codex-rarity-${r.value}`}
            onClick={() => setRarity(r.value)}
          >
            {r.value !== 'all' && <span class={`card-gem gem-${r.value} filter-gem`} aria-hidden="true" />}
            {r.label}
          </button>
        ))}
      </div>
      <div class="chip-row chip-row-types chip-row-sets" role="group" aria-label="Filter by set">
        {SET_OPTIONS.map((o) => (
          <button
            type="button"
            key={o.value}
            class={`filter-chip filter-chip-text ${set === o.value ? 'is-active' : ''}`}
            aria-pressed={set === o.value}
            data-testid={`codex-set-${o.value}`}
            onClick={() => setSet(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p class="tiny faint">
        {shown.length} cards{lockedCount > 0 ? ` · ${lockedCount} locked` : ''} · tap a card for details
      </p>
      {/* Cards render once the column width is known: rendering ~350 cards at a
          guessed width and again at the measured one doubled the Codex's open time. */}
      {width > 0 && groups.slice(0, sectionCount).map((g) => (
        <section key={g.key} class="codex-section">
          <h2 class="codex-section-head">
            {g.element ? (
              <ElementBadge element={g.element} size="sm" />
            ) : (
              <span class={g.key === 'colorless' ? 'colorless-mark' : 'pair-mark'} aria-hidden="true" />
            )}
            <span>{g.title}</span>
            <span class="tiny faint">{g.cards.length}</span>
          </h2>
          <div class="codex-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {g.cards.map((c) => (
              <CodexCard key={c.id} def={c} width={cardW} locked={!isUnlocked(meta, c.unlock)} />
            ))}
          </div>
        </section>
      ))}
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
        {locked && <span class="badge">🔒 {u?.name ?? 'Locked'}</span>}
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
  const cards = CARDS.filter((c) => !c.token);
  const cardsOpen = cards.filter((c) => isUnlocked(meta, c.unlock)).length;
  const relics = RELICS.filter((r) => !r.bossOnly);
  const relicsOpen = relics.filter((r) => isUnlocked(meta, r.unlock)).length;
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
          ]}
        />
      </div>
      <div class="screen-body">{tab === 'cards' ? <CardsTab meta={meta} /> : <RelicsTab meta={meta} />}</div>
    </div>
  );
}
