/**
 * A side's talismans: one compact chip each (art, name, the energy it makes),
 * dimmed while exhausted. Tap or long-press a chip for the full card.
 * Talismans never leave play, so the row only grows.
 */
import type { JSX } from 'preact';
import { ELEMENTS, ELEMENT_INFO, getCardDef } from '../../engine';
import type { PlayerId, TalismanInPlay } from '../../engine';
import { CardArt } from '../art/CardArt';
import { showCardDetail } from '../components/CardDetailSheet';
import { elementClasses } from '../components/elements';
import { useLongPress } from '../components/useLongPress';
import type { MarkFx } from './fx';

/** "✨" for a talisman that makes any element, else the element glyphs ("" if it makes no energy). */
export function producesLabel(produces: readonly string[] | undefined): string {
  if (!produces || produces.length === 0) return '';
  if (ELEMENTS.every((e) => produces.includes(e))) return '✨';
  return produces.map((e) => ELEMENT_INFO[e as keyof typeof ELEMENT_INFO]?.glyph ?? '').join('');
}

function TalismanChip({ t, mark, compact }: { t: TalismanInPlay; mark?: MarkFx; compact: boolean }) {
  const def = getCardDef(t.defId);
  const open = () => showCardDetail(def);
  const lp = useLongPress(open, { onClick: open });
  const makes = producesLabel(def.produces);
  const label = `${t.owner === 'player' ? 'Your' : 'Enemy'} talisman ${def.name}${makes ? `, makes ${makes === '✨' ? 'any' : (def.produces ?? []).map((e) => ELEMENT_INFO[e].name).join(' or ')} energy` : ''}${t.exhausted ? ', exhausted' : ''}`;
  return (
    <button
      type="button"
      class={`talisman-chip rarity-${def.rarity} ${t.exhausted ? 'is-exhausted' : ''} ${mark ? 'is-new' : ''} ${compact ? 'is-compact' : ''}`}
      style={mark ? ({ '--fx-delay': `${mark.delay}ms` } as JSX.CSSProperties) : undefined}
      data-testid="talisman"
      data-uid={t.uid}
      data-exhausted={t.exhausted ? 'true' : 'false'}
      aria-label={label}
      title={def.name}
      {...lp}
    >
      <span class={`talisman-art ${elementClasses(def.elements)}`}>
        <CardArt def={def} variant="portrait" foil={def.rarity === 'mythic'} />
      </span>
      {!compact && <span class="talisman-name">{def.name}</span>}
      {makes && (
        <span class={`talisman-makes ${makes === '✨' ? 'is-any' : ''}`} aria-hidden="true">
          {makes}
        </span>
      )}
    </button>
  );
}

export function TalismanRow({ owner, talismans, marks }: { owner: PlayerId; talismans: readonly TalismanInPlay[]; marks: readonly MarkFx[] }) {
  if (talismans.length === 0) return null;
  const compact = talismans.length >= 3;
  return (
    <div class={`talisman-row talisman-row-${owner}`} data-testid={`talismans-${owner}`}>
      <span class="talisman-row-mark" aria-hidden="true" title="Talismans">
        ◈
      </span>
      <div class="talisman-chips">
        {talismans.map((t) => (
          <TalismanChip key={t.uid} t={t} mark={marks.find((m) => m.uid === t.uid && m.cls === 'arrive')} compact={compact} />
        ))}
      </div>
    </div>
  );
}
