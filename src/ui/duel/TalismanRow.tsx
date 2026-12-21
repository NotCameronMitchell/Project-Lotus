/**
 * A side's talismans: one compact chip each (art, name, the energy it makes),
 * dimmed while exhausted. Tap or long-press a chip for the full card.
 * Talismans never leave play, so the row only grows.
 */
import type { JSX } from 'preact';
import { ELEMENT_INFO, getCardDef } from '../../engine';
import type { PlayerId, TalismanInPlay } from '../../engine';
import { CardArt } from '../art/CardArt';
import { showCardDetail } from '../components/CardDetailSheet';
import { elementClasses } from '../components/elements';
import { Glyph, Icon, IconText } from '../components/icons';
import { useLongPress } from '../components/useLongPress';
import { SpurGemButton } from './Field';
import type { MarkFx } from './fx';
import { producesLabel } from './Talismans';
import { chipNameFit, chipNameRoom } from './tileName';

interface ChipProps {
  t: TalismanInPlay;
  mark?: MarkFx;
  /** LR-07: the ticker's line came from this talisman. */
  badge?: MarkFx;
  compact: boolean;
  /** Close 2 V2: the name's room (px), from the chip count and the screen's width. */
  room: number;
  gem?: 'ready' | 'sick';
  onGem?: (uid: string, el: HTMLElement) => void;
  /** Tap: the screen decides (details, with the Spur button when it can Spur). */
  onOpen?: (uid: string) => void;
}

function TalismanChip({ t, mark, badge, compact, room, gem, onGem, onOpen, paying }: ChipProps & { paying?: boolean }) {
  const def = getCardDef(t.defId);
  const fit = compact ? null : chipNameFit(def.name, room);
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
      {fit && (
        // Close 2 V2: one line, else two broken between words; a cut ends after a whole word.
        <span class={`talisman-name ${fit.lines.length > 1 ? 'is-two' : ''}`} style={fit.squeeze.some((k) => k < 1) ? { width: `${room}px` } : { maxWidth: `${room}px` }} data-cut={fit.cut ? 'true' : undefined}>
          {fit.lines.map((line, i) => (
            <span
              key={i}
              class={`talisman-name-line ${fit.squeeze[i] < 1 ? 'is-sq' : ''} ${fit.hy[i] ? 'is-hy' : ''}`}
              style={fit.squeeze[i] < 1 ? ({ '--sq': fit.squeeze[i] } as JSX.CSSProperties) : undefined}
            >
              {line}
            </span>
          ))}
        </span>
      )}
      {badge && (
        <span class="spirit-badge talisman-badge" data-testid="notice-badge" style={{ '--fx-delay': `${badge.delay}ms` } as JSX.CSSProperties} aria-hidden="true">
          <Glyph g={badge.icon ?? ''} />
        </span>
      )}
      {makes && (
        <span class={`talisman-makes ${makes === '✨' ? 'is-any' : ''}`} aria-hidden="true">
          <IconText text={makes} />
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
  /** The screen's width (px): two named chips share a narrower row at 360 (Close 2 V2). */
  vw?: number;
}

export function TalismanRow({ owner, talismans, marks, gems, onGem, onOpen, paying, vw = 390 }: TalismanRowProps & { paying?: ReadonlySet<string> }) {
  if (talismans.length === 0) return null;
  const compact = talismans.length >= 3;
  // Your Spur talismans' gems take room beside their chips (whether or not a gem shows now, so
  // the names don't re-wrap as gems come and go).
  const spurs = owner === 'player' && talismans.some((t) => getCardDef(t.defId).abilities?.some((a) => a.kind === 'spur'));
  const room = chipNameRoom(talismans.length, vw, spurs);
  return (
    <div class={`talisman-row talisman-row-${owner}`} data-testid={`talismans-${owner}`}>
      <span class="talisman-row-mark" aria-hidden="true" title="Talismans">
        <Icon name="talisman" />
      </span>
      <div class="talisman-chips">
        {talismans.map((t) => (
          <TalismanChip
            key={t.uid}
            t={t}
            mark={marks.find((m) => m.uid === t.uid && m.cls === 'arrive')}
            badge={marks.find((m) => m.uid === t.uid && m.cls === 'badge')}
            compact={compact}
            room={room}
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
