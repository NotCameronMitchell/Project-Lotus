import type { ComponentChildren } from 'preact';
import { ELEMENTS, KEYWORD_INFO } from '../../../engine';
import { speedOf } from '../../../data';
import type { CardDef, Element } from '../../../engine';
import { CardFace } from '../../components/CardFace';
import { showCardDetail } from '../../components/CardDetailSheet';
import { CostPips } from '../../components/CostPips';
import { Icon, KeywordIcon } from '../../components/icons';
import { elementClasses } from '../../components/elements';
import { useLongPress } from '../../components/useLongPress';
import { CardArt } from '../../art/CardArt';
import { producesLabel } from '../../duel/Talismans';
import { defOf, groupDeck, splitByType, sumCounts } from './deckInfo';
import type { DeckEntry } from './deckInfo';

export interface CardRowProps {
  def: CardDef;
  count?: number;
  /** Tap action (default: open the card details). Long-press always opens details. */
  onClick?: () => void;
  /** Extra content at the right end (e.g. a "Remove" hint). */
  trailing?: ComponentChildren;
  disabled?: boolean;
  class?: string;
  testId?: string;
}

/** One compact deck row: cost, glyph, name + type, stats, ×count. */
export function CardRow({ def, count, onClick, trailing, disabled, class: cls, testId }: CardRowProps) {
  const detail = () => showCardDetail(def);
  const lp = useLongPress(detail, { onClick: disabled ? undefined : (onClick ?? detail) });
  const kws = def.keywords ?? [];
  const mythic = def.rarity === 'mythic';
  let sub: string;
  if (def.type === 'spirit') sub = 'Spirit';
  else if (def.type === 'rite') sub = 'Rite';
  else if (def.type === 'talisman') {
    const makes = producesLabel(def.produces);
    sub = makes ? `Talisman · makes ${makes}` : 'Talisman';
  } else sub = def.basic ? 'Basic shrine' : def.elements.length > 1 ? 'Dual shrine' : 'Shrine';
  if (mythic) sub = `Mythic ${sub.charAt(0).toLowerCase()}${sub.slice(1)}`;
  return (
    <button
      type="button"
      class={`card-row ${def.type === 'talisman' ? 'is-talisman' : ''} ${mythic ? 'is-mythic' : ''} ${disabled ? 'is-disabled' : ''} ${cls ?? ''}`}
      data-testid={testId}
      data-card-id={def.id}
      aria-label={`${def.name}${count && count > 1 ? `, ${count} copies` : ''}`}
      aria-disabled={disabled || undefined}
      {...lp}
    >
      <span class="card-row-cost">
        <CostPips cost={def.cost} size="sm" />
      </span>
      <span class={`card-row-glyph ${elementClasses(def.elements)}`} aria-hidden="true">
        <span class="card-row-glyph-char">{def.glyph}</span>
        {def.type !== 'shrine' && <CardArt def={def} variant="portrait" foil={mythic} />}
      </span>
      <span class="card-row-text">
        <span class="card-row-name">{def.name}</span>
        <span class="card-row-sub">
          {sub}
          {kws.length > 0 && (
            <span class="card-row-kws" aria-label={kws.map((k) => KEYWORD_INFO[k].name).join(', ')}>
              {' · '}
              {kws.map((k) => (
                <KeywordIcon key={k} k={k} />
              ))}
            </span>
          )}
        </span>
      </span>
      {def.type === 'spirit' && (
        <span class="card-row-pt">
          {def.power ?? 0}/{def.toughness ?? 0}
        </span>
      )}
      {def.type === 'rite' && (
        <span class={`card-row-rite is-${speedOf(def)}`} aria-hidden="true">
          <Icon name={speedOf(def)} />
        </span>
      )}
      {def.type === 'talisman' && (
        <span class="card-row-rite card-row-talisman" aria-hidden="true">
          <Icon name="talisman" />
        </span>
      )}
      {count !== undefined && count > 1 && <span class="card-row-count">×{count}</span>}
      {trailing}
    </button>
  );
}

export interface DeckListProps {
  /** Drafted cards (spirits, rites, talismans, dual shrines). */
  deck: readonly string[];
  /** Basic shrine counts, listed with the shrines (omit to leave them out). */
  basics?: Record<Element, number>;
  /** 'list' = compact rows (default), 'cards' = small card grid. */
  view?: 'list' | 'cards';
  /** Tap action per card (default: details). Long-press always shows details. */
  onPick?: (entry: DeckEntry) => void;
  /** Only these cards can be picked (others are dimmed). */
  canPick?: (entry: DeckEntry) => boolean;
  /** data-testid for each pickable row. */
  rowTestId?: string;
}

function Section({ title, count, children }: { title: string; count: number; children: ComponentChildren }) {
  return (
    <section class="deck-section">
      <h3 class="section-label deck-section-head">
        <span>{title}</span>
        <span class="deck-section-count">{count}</span>
      </h3>
      {children}
    </section>
  );
}

/** The deck grouped into Spirits / Rites / Talismans / Shrines, sorted by cost. */
export function DeckList({ deck, basics, view = 'list', onPick, canPick, rowTestId }: DeckListProps) {
  const sections = splitByType(groupDeck(deck));
  const basicEntries: DeckEntry[] = basics
    ? ELEMENTS.filter((e) => (basics[e] ?? 0) > 0).flatMap((e) => {
        const def = defOf(`shrine_${e}`);
        return def ? [{ id: def.id, def, count: basics[e] }] : [];
      })
    : [];
  const shrineEntries = [...sections.shrines, ...basicEntries];

  const render = (entries: DeckEntry[]) => {
    if (view === 'cards') {
      return (
        <div class="deck-card-grid">
          {entries.map((en) => {
            const pickable = !onPick || !canPick || canPick(en);
            return (
              <div class="deck-card-slot" key={en.id} data-testid={onPick ? rowTestId : undefined} data-card-id={en.id}>
                <CardFace
                  card={en.def}
                  size="sm"
                  count={en.count > 1 ? en.count : undefined}
                  disabled={!pickable}
                  onClick={onPick ? () => onPick(en) : () => showCardDetail(en.def)}
                />
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div class="card-rows">
        {entries.map((en) => {
          const pickable = !onPick || !canPick || canPick(en);
          return (
            <CardRow
              key={en.id}
              def={en.def}
              count={en.count}
              disabled={!pickable}
              testId={onPick ? rowTestId : undefined}
              onClick={onPick ? () => onPick(en) : undefined}
            />
          );
        })}
      </div>
    );
  };

  return (
    <div class="deck-list">
      {sections.spirits.length > 0 && (
        <Section title="Spirits" count={sumCounts(sections.spirits)}>
          {render(sections.spirits)}
        </Section>
      )}
      {sections.rites.length > 0 && (
        <Section title="Rites" count={sumCounts(sections.rites)}>
          {render(sections.rites)}
        </Section>
      )}
      {sections.talismans.length > 0 && (
        <Section title="Talismans" count={sumCounts(sections.talismans)}>
          {render(sections.talismans)}
        </Section>
      )}
      {shrineEntries.length > 0 && (
        <Section title="Shrines" count={sumCounts(shrineEntries)}>
          {render(shrineEntries)}
        </Section>
      )}
      {sections.spirits.length + sections.rites.length + sections.talismans.length + shrineEntries.length === 0 && (
        <p class="small muted text-center deck-empty">No cards yet — sow some!</p>
      )}
    </div>
  );
}
