/**
 * The Spur popover (plan 5.7): tapping a ready ✴️ gem opens it near the gem, with the
 * Spur's rules text ("Spur 2🔥: Deal 1 damage to target enemy spirit") and a `Spur`
 * button; a targeted Spur then enters target mode. The card detail sheet has the same
 * button (CardDetailSheet's `spur` option).
 */
import { useEffect, useRef } from 'preact/hooks';
import type { CardDef } from '../../engine';
import { Button } from '../components/Button';
import { Icon, IconText } from '../components/icons';
import { BUTTON, STATIC } from './copy';

export interface SpurPopoverProps {
  def: CardDef;
  /** The Spur's rules text. */
  text: string;
  /** Viewport point under the gem (the popover opens above it). */
  anchor: { x: number; y: number };
  onSpur: () => void;
  onClose: () => void;
}

export function SpurPopover({ def, text, anchor, onSpur, onClose }: SpurPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Any tap outside closes it.
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  const vw = typeof window === 'undefined' ? 390 : window.innerWidth;
  const width = Math.min(280, vw - 16);
  const left = Math.max(8, Math.min(vw - width - 8, anchor.x - width / 2));
  const below = anchor.y < 220;
  const style = below ? { left: `${left}px`, top: `${anchor.y + 12}px`, width: `${width}px` } : { left: `${left}px`, bottom: `${(typeof window === 'undefined' ? 844 : window.innerHeight) - anchor.y + 12}px`, width: `${width}px` };
  return (
    <div class="spur-popover" ref={ref} style={style} role="dialog" aria-label={def.name} data-testid="spur-popover">
      <div class="spur-popover-name">{def.name}</div>
      <div class="spur-popover-text">
        <IconText text={text} />
      </div>
      <div class="spur-popover-note tiny muted">{STATIC.spurReminder}</div>
      <div class="row gap-sm">
        <Button variant="ghost" size="sm" onClick={onClose}>
          {BUTTON.close}
        </Button>
        <Button variant="primary" size="sm" block icon={<Icon name="spur" />} onClick={onSpur} data-testid="spur-use">
          {BUTTON.spur}
        </Button>
      </div>
    </div>
  );
}
