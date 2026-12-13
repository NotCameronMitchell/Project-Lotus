import { useState } from 'preact/hooks';
import { getGameDb } from '../../engine';
import type { RelicDef } from '../../engine';
import { Modal } from './Sheet';

function lookupRelic(id: string): RelicDef | undefined {
  try {
    return getGameDb().relics[id];
  } catch {
    return undefined;
  }
}

export interface RelicChipProps {
  /** Relic definition or id. */
  relic: RelicDef | string;
  /** Glyph only (round). */
  compact?: boolean;
  /** Override the tap action (default: open a small dialog with the relic text). */
  onClick?: () => void;
  /** Highlight (e.g. a chosen relic offer). */
  selected?: boolean;
  class?: string;
}

/** Relic glyph + name pill; tap shows its text. */
export function RelicChip({ relic, compact, onClick, selected, class: cls }: RelicChipProps) {
  const [open, setOpen] = useState(false);
  const def = typeof relic === 'string' ? lookupRelic(relic) : relic;
  if (!def) return null;
  return (
    <>
      <button
        type="button"
        class={`relic-chip rarity-${def.rarity} ${compact ? 'relic-compact' : ''} ${selected ? 'is-selected' : ''} ${cls ?? ''}`}
        title={`${def.name}: ${def.text}`}
        aria-label={`${def.name}: ${def.text}`}
        onClick={(e) => {
          e.stopPropagation();
          if (onClick) onClick();
          else setOpen(true);
        }}
      >
        <span class="relic-glyph" aria-hidden="true">
          {def.glyph}
        </span>
        {!compact && <span class="relic-name">{def.name}</span>}
      </button>
      {!onClick && (
        <Modal open={open} onClose={() => setOpen(false)} title={def.name}>
          <RelicInfo relic={def} />
        </Modal>
      )}
    </>
  );
}

/** Big glyph + rarity + text block (used by the chip dialog; handy for relic offers). */
export function RelicInfo({ relic }: { relic: RelicDef }) {
  return (
    <div class="relic-info">
      <div class={`relic-info-glyph rarity-${relic.rarity}`} aria-hidden="true">
        {relic.glyph}
      </div>
      <div class="relic-info-body">
        <span class={`badge badge-${relic.rarity}`}>{relic.bossOnly ? 'Passive' : `${relic.rarity} relic`}</span>
        <p class="relic-info-text">{relic.text}</p>
      </div>
    </div>
  );
}
