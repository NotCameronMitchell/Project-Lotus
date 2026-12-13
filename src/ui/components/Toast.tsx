import { actions, useStore } from '../store';

/** Global toast (store.toast). Mounted once by App; tap to dismiss. */
export function Toast() {
  const toast = useStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div class="toast-wrap" role="status" aria-live="polite">
      <button type="button" class="toast" key={toast} onClick={() => actions.clearToast()}>
        {toast}
      </button>
    </div>
  );
}
