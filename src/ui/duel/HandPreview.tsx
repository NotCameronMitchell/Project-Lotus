/**
 * FC-19: tapping a hand card lifts a large preview of it above the hand (about 60% of the
 * screen's width, its full text readable) with what it costs, why it can't be played yet, and
 * Play inline (or "Play · choose target"); in a window too. A press-and-hold on the preview
 * opens the card's full details (the face's default long-press). A tap on the board, on the
 * close button or on the same hand card puts it down; a tap on another hand card swaps it.
 */
import { useEffect, useRef } from 'preact/hooks';
import type { JSX } from 'preact';
import type { CardDef } from '../../engine';
import { Button } from '../components/Button';
import { CardFace } from '../components/CardFace';
import { CostPips } from '../components/CostPips';
import { BUTTON, SHORT } from './copy';
import type { PlayCheck } from './logic';

/** Room kept under the preview for its cost line, reason and buttons (px). */
const FOOT_H = 104;
/** Room kept above it for the enemy's bar (px). */
const TOP_ROOM = 64;

/**
 * The preview card's width: 60% of the (phone-wide) screen, less if the screen is too short to
 * show the whole card between the enemy's bar and the hand (`handW` is the hand cards' width;
 * the hand stands about 1.4 × that plus its padding).
 */
export function previewCardWidth(viewport: { width: number; height: number }, handW: number): number {
  const byWidth = Math.min(viewport.width, 480) * 0.6;
  const handH = handW * 1.4 + 38;
  const byHeight = (viewport.height - handH - FOOT_H - TOP_ROOM) / 1.4;
  return Math.floor(Math.max(120, Math.min(byWidth, byHeight)));
}

/**
 * The Play button's label and sub-line: a shrine, a card that asks for a target (`Play` with
 * the sub "choose target", so the label keeps 0b.5's 12 characters; WP14-PHONE-08), or a plain play.
 */
export function playLabel(check: PlayCheck): { label: string; sub?: string } {
  if (check.kind === 'shrine') return { label: BUTTON.playShrine };
  if (check.needsChoice && !check.autoTarget) return { label: BUTTON.play, sub: SHORT.chooseTarget };
  return { label: BUTTON.play };
}

export interface HandPreviewProps {
  def: CardDef;
  check: PlayCheck;
  /** Energy ready now (shown beside the cost). */
  energy: number;
  width: number;
  /** A beat is playing out: Play waits. */
  busy: boolean;
  onPlay: () => void;
  onClose: () => void;
}

export function HandPreview({ def, check, energy, width, busy, onPlay, onClose }: HandPreviewProps) {
  const close = useRef(onClose);
  close.current = onClose;
  const play = playLabel(check);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="hand-preview" data-testid="hand-preview" role="dialog" aria-label={def.name} style={{ '--pv-w': `${width}px` } as JSX.CSSProperties}>
      <CardFace card={def} size="md" width={width} class="hand-preview-card" />
      <div class="hand-preview-foot">
        {def.type !== 'shrine' && (
          <div class="play-cost small muted" data-testid="preview-cost">
            <span>Cost</span>
            <CostPips cost={def.cost} size="md" showZero />
            <span class="faint">· {energy} energy ready</span>
          </div>
        )}
        {!check.ok && check.reason && (
          <div class="play-reason" data-testid="preview-reason">
            {check.reason}
          </div>
        )}
        <div class="hand-preview-buttons">
          <Button variant="ghost" onClick={onClose} data-testid="preview-close" aria-label={`${BUTTON.close} ${def.name}`}>
            {BUTTON.close}
          </Button>
          <Button variant="primary" block disabled={!check.ok || busy} onClick={onPlay} data-testid="play-card" sub={play.sub}>
            {play.label}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Covers the board while the preview is up: a tap anywhere but the hand puts it down. */
export function HandPreviewScrim({ onClose }: { onClose: () => void }) {
  return <div class="hand-preview-scrim" data-testid="preview-scrim" onClick={onClose} aria-hidden="true" />;
}
