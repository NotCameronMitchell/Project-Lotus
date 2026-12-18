/**
 * The phase bar between the two battlefields (plan 5.2): the Bud chip in its left slot,
 * the day track (FC-13), a title and hint, and the one big "go on" button at the thumb,
 * with End turn on the far side from it (FC-09).
 *
 * - Every relabel of a button ignores taps for 350 ms, so a double tap on `End turn`
 *   never also fires `To dawn` (5.2).
 * - The enemy-turn button offers hold-to-fast-forward (FC-04) via `onHold`.
 * - A button may carry the auto-end ring (FC-11) or the armed "End turn?" state (FC-09).
 */
import { useRef } from 'preact/hooks';
import { useBeforePaint } from '../components/beforePaint';
import type { ComponentChildren, JSX } from 'preact';
import { Button } from '../components/Button';
import { IconText } from '../components/icons';
import type { CueId } from '../feel';
import { DAY_TRACK } from './copy';
import { duelCue } from './cues';
import type { BannerFx } from './fx';
import { AUTO_END_MS, RELABEL_DEBOUNCE_MS } from './pacing';
import { titleShrinkSizes } from './titleFit';

export interface PhaseButton {
  label: string;
  sub?: string;
  icon?: string;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  testId?: string;
  /** Slip in is set (5.8): a pressed state. */
  pressed?: boolean;
  /** FC-09: "End turn?" is armed. */
  armed?: boolean;
  /** FC-11: the auto-end ring runs on this button. */
  ring?: boolean;
  /** FC-04: hold-to-fast-forward (the button stays pressable for the hold even when disabled). */
  onHold?: (on: boolean) => void;
  /** Not rendered: a surface above the bar holds the answer (the order sheet, P4-PROD-05). */
  hidden?: boolean;
  /** The tap's sound (6.10): `ui.tap` unless set (`ui.toggle` for Slip in, `bud.stake`…). */
  cue?: CueId;
}

export interface PhaseBarProps {
  /** The Bud chip (left slot); replaces v0.2's `T{turn}` chip (5.2). */
  budChip?: ComponentChildren;
  /** The lit dot of the day track (FC-13); null hides the track. */
  dayDot: number | null;
  /** Headline: "Your turn", "Old Ruo's turn", "Budding · Cinder Arrow → …". */
  title: string;
  /** Second line: what to do, or what the enemy is doing. */
  hint: string;
  /** A shorter second line, shown when the title takes two lines and `hint` doesn't fit (WP14-PHONE-03). */
  hintShort?: string;
  tone: 'mine' | 'theirs' | 'alert' | 'target';
  primary: PhaseButton;
  secondary?: PhaseButton | null;
  /** Small pulsing dots while the enemy is thinking. */
  thinking?: boolean;
  /** Two buttons with long labels: tighten the main button. */
  wide?: boolean;
  /** Small gold chip after the title (e.g. "⏳+1" for a queued extra turn). */
  badge?: { text: string; label: string } | null;
  /** A decision beat is playing (smoke reads `data-beat`). */
  beat?: string | null;
  /** The visual wake pulse (5.1: the iPhone gets this instead of a haptic). */
  wake?: boolean;
  /** The title is hidden (the stake prompt card asks the question, 5.4d; the order sheet, 5.4b). */
  titleHidden?: boolean;
  /** AF-10: a turn banner replaces the bar's contents while it plays (crossfade 150 ms). */
  banner?: BannerFx | null;
}

/** Ignores taps for RELABEL_DEBOUNCE_MS after the label changes (5.2). */
function useDebounced(label: string, onClick: (() => void) | undefined, sound: CueId = 'ui.tap'): { click: (() => void) | undefined; at: number } {
  // A button that just appeared counts as relabelled: the stake prompt's `Don't stake` is new
  // (5.4d: both answers ignore taps for 350 ms after the prompt appears).
  const last = useRef({ label, at: Date.now() });
  if (last.current.label !== label) last.current = { label, at: Date.now() };
  const at = last.current.at;
  if (!onClick) return { click: undefined, at };
  return {
    click: () => {
      if (Date.now() - last.current.at < RELABEL_DEBOUNCE_MS) return;
      duelCue(sound);
      onClick();
    },
    at,
  };
}

/** A phase-bar button (exported for the order sheet's `Let them bud`, 5.4b: same look, same debounce). */
export function ActionButton({ b, main }: { b: PhaseButton; main: boolean }) {
  // `data-relabel-at` (when the label last changed) lets the smoke bots wait out the debounce.
  const { click, at: relabelAt } = useDebounced(b.label, b.onClick, b.cue);
  const hold = b.onHold;
  const holdProps: Record<string, unknown> = hold
    ? {
        onPointerDown: () => hold(true),
        onPointerUp: () => hold(false),
        onPointerCancel: () => hold(false),
        onPointerLeave: () => hold(false),
        onContextMenu: (e: Event) => e.preventDefault(),
      }
    : {};
  const cls = [
    main ? 'phase-btn-main' : 'phase-btn-secondary',
    b.pressed ? 'is-pressed' : '',
    b.armed ? 'is-armed' : '',
    b.ring ? 'has-ring' : '',
    hold ? 'can-hold' : '',
    b.disabled ? 'is-disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Button
      variant={b.variant ?? (main ? 'primary' : 'ghost')}
      size={main ? undefined : 'sm'}
      // A fast-forward button stays enabled for the hold; a tap on it does nothing.
      disabled={b.disabled && !hold}
      aria-disabled={b.disabled ? 'true' : undefined}
      aria-pressed={b.pressed ? 'true' : undefined}
      onClick={b.disabled ? undefined : click}
      sub={b.sub}
      icon={b.icon}
      data-testid={b.testId ?? (main ? 'main-action' : 'secondary-action')}
      data-label={b.label}
      data-relabel-at={relabelAt}
      class={cls}
      style={b.ring ? ({ '--ring-ms': `${AUTO_END_MS}ms` } as JSX.CSSProperties) : undefined}
      {...holdProps}
    >
      {b.label}
      {b.ring && <span class="auto-end-ring" aria-hidden="true" />}
    </Button>
  );
}

/**
 * Plan 5.2: a long "Budding · <name> → <target>" title wraps to two lines and the card name is
 * never cut. Once laid out, while the two-line title still overflows, its font steps down a
 * pixel at a time (at most 3, never under LR-01's 12 px floor: `titleShrinkSizes`); if it still
 * overflows, the "→ target" part is dropped (the Bud sheet and the target line show it) and the
 * name alone is fitted the same way.
 */
function fitTitle(el: HTMLElement): void {
  const target = el.querySelector<HTMLElement>('.phase-title-target');
  el.style.fontSize = '';
  if (target) target.hidden = false;
  const over = () => el.scrollHeight > el.clientHeight + 1;
  if (!over()) return;
  const base = parseFloat(getComputedStyle(el).fontSize) || 15;
  for (const withTarget of target ? [true, false] : [false]) {
    if (target) target.hidden = !withTarget;
    el.style.fontSize = '';
    if (!over()) return;
    for (const px of titleShrinkSizes(base)) {
      el.style.fontSize = `${px}px`;
      if (!over()) return;
    }
  }
}

/**
 * One line of text wider than its box. `scrollWidth` and `clientWidth` are rounded to whole
 * pixels, so a text 0.5 px too wide ("Attack or end tu…" at 360) reads as fitting; the text's
 * own box is measured too.
 */
function overflowsLine(el: HTMLElement): boolean {
  if (el.scrollWidth > el.clientWidth + 1) return true;
  const range = document.createRange();
  range.selectNodeContents(el);
  const cs = getComputedStyle(el);
  const inner = el.getBoundingClientRect().width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  return range.getBoundingClientRect().width > inner + 0.25;
}

/**
 * A hint too long for one line (the slip-in's "Lost Among the Reeds → your Cinder Arrow", the
 * block how-to at 360) takes two lines while the title takes one, so its end (the target, the
 * instruction) stays readable; under a two-line title it keeps one line and its ellipsis.
 * LR-22: the block how-to ("Tap a blocker, then an attacker. Tap again to add a Thicket.")
 * beside two buttons may need a third line; it gets one, with the day track folded away so
 * the bar barely grows.
 */
function fitHint(hint: HTMLElement, title: HTMLElement): void {
  const bar = hint.closest('.phase-bar');
  hint.classList.remove('is-two-line', 'is-three-line', 'is-short');
  bar?.classList.remove('has-three-line-hint');
  if (!overflowsLine(hint)) return;
  const line = parseFloat(getComputedStyle(title).lineHeight) || 18;
  if (title.getBoundingClientRect().height > line * 1.5) {
    // Under a two-line title the hint keeps one line: its short form, when it has one
    // ("Slip in or Unfurl" for the Budding reminder, WP14-PHONE-03), rather than an ellipsis.
    if (hint.querySelector('.hint-short')) hint.classList.add('is-short');
    return;
  }
  hint.classList.add('is-two-line');
  if (hint.scrollHeight <= hint.clientHeight + 1) return;
  hint.classList.add('is-three-line');
  bar?.classList.add('has-three-line-hint');
}

export function PhaseBar({ budChip, dayDot, title, hint, hintShort, tone, primary, secondary, thinking, wide, badge, beat, wake, titleHidden, banner }: PhaseBarProps) {
  const titleRef = useRef<HTMLSpanElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const arrow = title.indexOf(' → ');
  const titleName = arrow >= 0 ? title.slice(0, arrow) : title;
  const titleTarget = arrow >= 0 ? title.slice(arrow) : '';
  // PF-01: fitted in the next frame's animation callback, before that frame paints: the layout
  // the measuring needs is then the frame's own, not forced inside the task that changed the
  // state (where it would add the whole board's layout to that task). Nothing paints unfitted.
  useBeforePaint(() => {
    if (titleRef.current) fitTitle(titleRef.current);
    if (hintRef.current && titleRef.current) fitHint(hintRef.current, titleRef.current);
  }, [title, hint, hintShort, thinking, wide, badge?.text, primary.label, primary.sub, secondary?.label]);
  return (
    <div
      class={`phase-bar tone-${tone} ${wide ? 'is-wide-actions' : ''} ${wake ? 'is-wake' : ''} ${titleHidden ? 'is-title-hidden' : ''} ${banner ? 'has-banner' : ''}`}
      data-testid="phase-bar"
      data-beat={beat ?? undefined}
      style={banner ? ({ '--fx-delay': `${banner.delay}ms`, '--life': `${banner.life ?? 700}ms` } as JSX.CSSProperties) : undefined}
    >
      {banner && (
        <div
          key={banner.id}
          class={`turn-banner phase-banner ${banner.mine ? 'is-mine' : 'is-theirs'} ${banner.extra ? 'is-extra' : ''}`}
          data-testid={banner.extra ? 'extra-turn-banner' : 'turn-banner'}
          aria-hidden="true"
        >
          <span class="turn-banner-text title-display">{banner.text}</span>
          {banner.sub && <span class="turn-banner-sub">{banner.sub}</span>}
        </div>
      )}
      <div class="phase-bud-slot">{budChip}</div>
      <div class="phase-info">
        {dayDot !== null && (
          <div class="day-track" aria-label={DAY_TRACK[dayDot]} title={DAY_TRACK[dayDot]} data-testid="day-track" data-dot={dayDot}>
            {DAY_TRACK.map((name, i) => (
              <i key={i} class={i === dayDot ? 'is-lit' : ''} data-name={name} />
            ))}
          </div>
        )}
        <div class="phase-title" hidden={titleHidden}>
          <span class="phase-title-text" data-testid="phase-title" ref={titleRef}>
            {titleName}
            {titleTarget && <span class="phase-title-target">{titleTarget}</span>}
          </span>
          {badge && (
            <span class="extra-turn-chip" title={badge.label} aria-label={badge.label} data-testid="extra-turn-chip">
              <IconText text={badge.text} />
            </span>
          )}
          {thinking && (
            <span class="thinking-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </div>
        <div class="phase-hint" aria-live="polite" data-testid="phase-hint" ref={hintRef} hidden={titleHidden && !hint}>
          {hintShort ? (
            <>
              <span class="hint-full">
                <IconText text={hint} />
              </span>
              <span class="hint-short" aria-hidden="true">
                <IconText text={hintShort} />
              </span>
            </>
          ) : (
            <IconText text={hint} />
          )}
        </div>
      </div>
      <div class="phase-actions">
        {/* FC-09: End turn sits on the far side from the primary. */}
        {secondary && !secondary.hidden && <ActionButton b={secondary} main={false} />}
        {!primary.hidden && <ActionButton b={primary} main />}
      </div>
    </div>
  );
}
