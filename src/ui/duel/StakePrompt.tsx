/**
 * The stake prompt (plan 5.4d, R-N3): an enemy Stake Nip unfurled against your budding item and
 * you can pay. A compact card (at most 30% of the height), so the board stays visible:
 *
 * - the item's mini, the question ("Stake 2 to keep Cinder Arrow budding?", wrapping, never
 *   cut), the subline naming the Nip from the choice's `nipDefId`, and the payment preview (the
 *   pips `planStakePayment` would spend; the screen outlines its shrines and talismans);
 * - anchored above the phase bar, or below the enemy bar when the item's target lies under
 *   that spot, so it never covers the Bud chip or the item's target (measured, 5.12);
 * - the answers are the phase bar's `Stake 2` and `Don't stake` (its title hidden meanwhile);
 *   no default and no timeout.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { getCardDef } from '../../engine';
import { CardArt } from '../art/CardArt';
import { CHOICE } from './copy';
import type { StakeModel } from './choices';
import { refKey } from './logic';

function rectOf(sel: string): DOMRect | null {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0 ? r : null;
}

const overlaps = (a: DOMRect, b: { top: number; bottom: number }) => a.top < b.bottom && a.bottom > b.top;

/** Where the card goes (5.4d): above the phase bar unless the item's target would be under it. */
function anchorFor(model: StakeModel, height: number): { top: number; where: 'bar' | 'enemy' } | null {
  const bar = rectOf('[data-testid="phase-bar"]');
  const enemyBar = rectOf('.enemy-bar');
  if (!bar || !enemyBar) return null;
  const above = { top: bar.top - 8 - height, bottom: bar.top - 8 };
  const key = model.target ? refKey(model.target) : null;
  const sel = key?.startsWith('s:') ? `[data-testid="spirit"][data-uid="${key.slice(2)}"]` : key?.startsWith('p:') ? `[data-testid="${key.slice(2)}-portrait"]` : null;
  const target = sel ? rectOf(sel) : null;
  if (target && overlaps(target, above)) return { top: enemyBar.bottom + 8, where: 'enemy' };
  return { top: Math.max(enemyBar.bottom + 8, above.top), where: 'bar' };
}

export function StakePrompt({ model }: { model: StakeModel }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; where: 'bar' | 'enemy' } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const h = ref.current?.getBoundingClientRect().height ?? 0;
      const next = anchorFor(model, h);
      setPos((cur) => (cur && next && cur.top === next.top && cur.where === next.where ? cur : next));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [model.question, model.target ? refKey(model.target) : '']);
  const def = getCardDef(model.defId);
  const pips = Array.from({ length: model.amount }, (_, i) => i);
  return (
    <div
      ref={ref}
      class={`stake-prompt ${pos ? `is-${pos.where}` : 'is-measuring'}`}
      role="dialog"
      aria-live="assertive"
      aria-label={model.question}
      data-testid="stake-prompt"
      data-anchor={pos?.where}
      style={pos ? ({ top: `${pos.top}px` } as JSX.CSSProperties) : undefined}
    >
      <span class="stake-mini" aria-hidden="true">
        <CardArt def={def} variant="portrait" />
      </span>
      <span class="stake-text">
        <span class="stake-question" data-testid="stake-question">
          {model.question}
        </span>
        <span class="stake-subline small">{model.subline}</span>
        <span class="stake-preview small" data-testid="stake-preview">
          <span class="stake-preview-label">{CHOICE.pays}</span>
          {pips.map((i) => (
            <span key={i} class={`stake-pip ${i < model.poolPips ? 'is-pool' : ''}`} aria-hidden="true" />
          ))}
          <span class="sr-only">{model.amount}</span>
        </span>
      </span>
    </div>
  );
}
