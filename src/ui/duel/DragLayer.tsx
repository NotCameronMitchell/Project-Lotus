/**
 * The card being dragged from the hand (a lifted, tilted copy that follows the
 * finger) and the bursts where played cards land. Fixed over the whole screen,
 * never takes pointer events. Positions are written by drag.ts directly.
 */
import type { JSX } from 'preact';
import { tryGetCardDef } from '../../engine';
import { CardFace } from '../components/CardFace';
import type { HandDrag } from './drag';

export interface DragLayerProps {
  drag: HandDrag;
  /** The held card can be played now. */
  ok: boolean;
  /** Why not (short), shown on the card while it is held. */
  reason?: string;
  /** FC-21: what a release does ("Release to summon"), shown above the held card. */
  label?: string;
  /** The release would play it now (the label lights). */
  hot?: boolean;
}

const SPARKS = [0, 1, 2, 3, 4, 5, 6, 7];

function burstClass(defId: string): string {
  try {
    const def = tryGetCardDef(defId);
    return def && def.elements.length ? `el-${def.elements[0]}` : 'el-none';
  } catch {
    return 'el-none';
  }
}

export function DragLayer({ drag, ok, reason, label, hot }: DragLayerProps) {
  const v = drag.view;
  const h = v ? v.width * 1.4 : 0;
  return (
    <div class="drag-layer" aria-hidden="true">
      {v && (
        <div
          ref={drag.ghostRef}
          key={`${v.uid}`}
          class={`drag-ghost phase-${v.phase} over-${v.hover.kind} ${ok ? 'is-ok' : 'is-bad'}`}
          style={{ transform: `translate3d(${(v.x0 - v.width / 2).toFixed(1)}px, ${(v.y0 - h / 2).toFixed(1)}px, 0)`, '--gx': `${Math.round(v.x0 - v.width / 2)}px`, '--gw': `${Math.round(v.width)}px` } as JSX.CSSProperties}
          data-testid="drag-ghost"
          data-ok={ok ? 'true' : 'false'}
          data-hover={v.hover.kind}
        >
          <div class="drag-ghost-inner">
            <CardFace card={v.defId} size="sm" width={v.width} onLongPress={false} noFoil />
          </div>
          {ok && label && v.phase === 'drag' && v.hover.kind !== 'hand' && (
            <div class={`drag-ghost-label ${hot ? 'is-hot' : ''}`} data-testid="drag-label">
              {label}
            </div>
          )}
          {!ok && reason && v.phase === 'drag' && (
            <div class="drag-ghost-reason" data-testid="drag-reason">
              {reason}
            </div>
          )}
        </div>
      )}
      {drag.bursts.map((b) => (
        <span key={b.id} class={`drop-burst ${burstClass(b.defId)}`} style={{ left: `${b.x}px`, top: `${b.y}px` } as JSX.CSSProperties}>
          <span class="drop-burst-ring" />
          <span class="drop-burst-ring drop-burst-ring-2" />
          {SPARKS.map((i) => (
            <span key={i} class="drop-burst-spark" style={{ '--a': `${i * 45 + 22}deg` } as JSX.CSSProperties} />
          ))}
        </span>
      ))}
    </div>
  );
}
