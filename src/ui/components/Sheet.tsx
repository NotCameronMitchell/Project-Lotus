import { useEffect, useRef } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import type { ComponentChildren } from 'preact';
import { useBackLayer } from '../backNav';
import { Button } from './Button';
import { withPress } from '../feel/press';

export interface SheetProps {
  open: boolean;
  /** Called on backdrop tap, the close button and Escape (omit to make it non-dismissible). */
  onClose?: () => void;
  title?: ComponentChildren;
  /** 'sheet' (default) = bottom sheet; 'modal' = centered dialog. */
  variant?: 'sheet' | 'modal';
  /** Sticky area under the scrolling body (buttons). */
  footer?: ComponentChildren;
  /** Hide the ✕ button in the header. */
  hideClose?: boolean;
  class?: string;
  children?: ComponentChildren;
}

function portalTarget(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById('lotus-overlays');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lotus-overlays';
    document.body.appendChild(el);
  }
  return el;
}

/**
 * Bottom sheet (or centered modal) rendered in a portal above everything.
 * The body scrolls; header has the title and a ✕ button.
 */
export function Sheet({ open, onClose, title, variant = 'sheet', footer, hideClose, class: cls, children }: SheetProps) {
  useEffect(() => {
    if (!open || !onClose) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Android back / browser Back closes the sheet (a non-dismissible one just swallows it).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useBackLayer(open, () => closeRef.current?.());

  // Only a tap that *starts* on the backdrop closes the sheet (ignores stray release clicks).
  const downOnBackdrop = useRef(false);

  // Swipe down on the grip/header to dismiss (bottom sheets with onClose).
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; t: number; dy: number } | null>(null);
  const canSwipe = variant === 'sheet' && !!onClose;
  const setOffset = (dy: number, animate: boolean) => {
    const el = panelRef.current;
    if (!el) return;
    // The entry animation's fill would override an inline transform.
    el.style.animation = 'none';
    el.style.transition = animate ? 'transform 160ms ease-out' : 'none';
    el.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
  };
  const dragHandlers = canSwipe
    ? {
        onPointerDown: (e: PointerEvent) => {
          if ((e.target as HTMLElement | null)?.closest('button')) return;
          drag.current = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0 };
          try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        },
        onPointerMove: (e: PointerEvent) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          d.dy = Math.max(0, e.clientY - d.y);
          setOffset(d.dy, false);
        },
        onPointerUp: (e: PointerEvent) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          drag.current = null;
          const speed = d.dy / Math.max(1, e.timeStamp - d.t);
          if (d.dy > 80 || (d.dy > 24 && speed > 0.6)) {
            setOffset(0, false);
            onClose?.();
          } else {
            setOffset(0, true);
          }
        },
        onPointerCancel: () => {
          drag.current = null;
          setOffset(0, true);
        },
      }
    : {};

  const target = portalTarget();
  if (!open || !target) return null;

  return createPortal(
    <div class={`overlay overlay-${variant}`}>
      <div
        class="overlay-backdrop"
        onPointerDown={() => {
          downOnBackdrop.current = true;
        }}
        onClick={() => {
          if (downOnBackdrop.current) onClose?.();
          downOnBackdrop.current = false;
        }}
      />
      <div class={`${variant} ${cls ?? ''}`} role="dialog" aria-modal="true" ref={panelRef}>
        {variant === 'sheet' && (
          <div class={`sheet-grip-zone${canSwipe ? ' can-swipe' : ''}`} aria-hidden="true" {...dragHandlers}>
            <div class="sheet-grip" />
          </div>
        )}
        {(title !== undefined || (onClose && !hideClose)) && (
          <div class={`sheet-head${canSwipe ? ' can-swipe' : ''}`} {...dragHandlers}>
            <div class="sheet-title">{title}</div>
            {onClose && !hideClose && (
              <button type="button" class="icon-btn sheet-close" aria-label="Close" onClick={withPress(() => onClose(), { sound: 'ui.back' })} data-testid="sheet-close">
                ✕
              </button>
            )}
          </div>
        )}
        <div class="sheet-body">{children}</div>
        {footer !== undefined && <div class="sheet-foot">{footer}</div>}
      </div>
    </div>,
    target,
  );
}

/** Centered dialog: same props as Sheet. */
export function Modal(props: Omit<SheetProps, 'variant'>) {
  return <Sheet {...props} variant="modal" />;
}

export interface ConfirmModalProps {
  open: boolean;
  title: ComponentChildren;
  message?: ComponentChildren;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Style the confirm button as dangerous (red). */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Yes/no confirmation dialog. */
export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      hideClose
      footer={
        <div class="row gap-sm">
          <Button variant="ghost" block onClick={onCancel} data-testid="confirm-cancel">
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} block onClick={onConfirm} data-testid="confirm-ok">
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {message !== undefined && <div class="confirm-msg">{message}</div>}
    </Modal>
  );
}
