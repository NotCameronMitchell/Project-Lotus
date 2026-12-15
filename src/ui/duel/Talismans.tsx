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
import { SpurGemButton } from './Field';
import type { MarkFx } from './fx';

/** "✨" for a talisman that makes any element, else the element glyphs ("" if it makes no energy). */
export function producesLabel(produces: readonly string[] | undefined): string {
  if (!produces || produces.length === 0) return '';
  if (ELEMENTS.every((e) => produces.includes(e))) return '✨';
  return produces.map((e) => ELEMENT_INFO[e as keyof typeof ELEMENT_INFO]?.glyph ?? '').join('');
}

interface ChipProps {
  t: TalismanInPlay;
  mark?: MarkFx;
  compact: boolean;
  gem?: 'ready' | 'sick';
  onGem?: (uid: string, el: HTMLElement) => void;
  /** Tap: the screen decides (details, with the Spur button when it can Spur). */
  onOpen?: (uid: string) => void;
}

function TalismanChip({ t, mark, compact, gem, onGem, onOpen, paying }: ChipProps & { paying?: boolean }) {
  const def = getCardDef(t.defId);
  const open = () => (onOpen ? onOpen(t.uid) : showCardDetail(def));
  const lp = useLongPress(open, { onClick: open });
  const makes = producesLabel(def.produces);
  const label = `${t.owner === 'player' ? 'Your' : 'Enemy'} talisman ${def.name}${makes ? `, makes ${makes === '✨' ? 'any' : (def.produces ?? []).map((e) => ELEMENT_INFO[e].name).join(' or ')} energy` : ''}${t.exhausted ? ', exhausted' : ''}`;
  return (
    <span class="talisman-slot">
    <button
      type="button"
      class={`talisman-chip rarity-${def.rarity} ${t.exhausted ? 'is-exhausted' : ''} ${mark ? 'is-new' : ''} ${compact ? 'is-compact' : ''} ${gem ? 'has-gem' : ''} ${paying ? 'is-paying' : ''}`}
      data-paying={paying ? 'true' : undefined}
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
    {gem && <SpurGemButton state={gem} name={def.name} onTap={(el) => onGem?.(t.uid, el)} />}
    </span>
  );
}

export interface TalismanRowProps {
  owner: PlayerId;
  talismans: readonly TalismanInPlay[];
  marks: readonly MarkFx[];
  /** Spur gems by uid (5.7). */
  gems?: ReadonlyMap<string, { state: 'ready' | 'sick' }>;
  onGem?: (uid: string, el: HTMLElement) => void;
  onOpen?: (uid: string) => void;
}

export function TalismanRow({ owner, talismans, marks, gems, onGem, onOpen, paying }: TalismanRowProps & { paying?: ReadonlySet<string> }) {
  if (talismans.length === 0) return null;
  const compact = talismans.length >= 3;
  return (
    <div class={`talisman-row talisman-row-${owner}`} data-testid={`talismans-${owner}`}>
      <span class="talisman-row-mark" aria-hidden="true" title="Talismans">
        ◈
      </span>
      <div class="talisman-chips">
        {talismans.map((t) => (
          <TalismanChip
            key={t.uid}
            t={t}
            mark={marks.find((m) => m.uid === t.uid && m.cls === 'arrive')}
            compact={compact}
            gem={gems?.get(t.uid)?.state}
            onGem={onGem}
            onOpen={onOpen}
            paying={!!paying?.has(t.uid)}
          />
        ))}
      </div>
    </div>
  );
}
