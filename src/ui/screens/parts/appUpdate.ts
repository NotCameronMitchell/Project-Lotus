/**
 * The page side of the service worker (plan FC-07, FC-08): registration, the
 * update toast's state and the Refresh flow. The worker is public/sw.js.
 *
 * - A new version installs and waits (sw.js). The page asks the waiting worker
 *   which build it holds (`lotus-sw-info` → its entry chunk). When that is the
 *   page's own build (the page was loaded fresh from the network while the old
 *   worker was still in charge) the worker is activated silently; otherwise the
 *   update toast offers **Refresh**.
 * - Refresh posts `lotus-skip-waiting` and reloads once the new worker takes
 *   control. The run and duel are saved after every action, and the screen
 *   survives a reload, so a refresh mid-duel resumes it (plan 2.4, K11).
 * - A tab whose worker was replaced by another tab's Refresh, or whose lazy
 *   chunk is gone from the server, is stale: it shows the same toast.
 * - The app checks for a new version when it comes back to the foreground (an
 *   installed app can stay open for days), at most every UPDATE_CHECK_MS.
 */

/** What a worker says about itself (sw.js `lotus-sw-info`). */
export interface SwInfo {
  version: string;
  protocol: number;
  /** The build's entry chunk as a path, e.g. `/project-lotus/assets/index-Ab12.js`. */
  entry: string | null;
}

/** At most one background update check per this many ms. */
export const UPDATE_CHECK_MS = 10 * 60_000;
/** How long to wait for a worker to answer `lotus-sw-info`. */
export const INFO_TIMEOUT_MS = 3000;

/**
 * What to do about a waiting worker: activate it silently when it holds this very
 * build, else offer the update toast (also when the worker can't say).
 */
export function waitingAction(pageEntry: string | null, info: SwInfo | null): 'activate' | 'toast' {
  if (pageEntry && info?.entry && info.entry === pageEntry) return 'activate';
  return 'toast';
}

/** Whether a background update check is due (the last one was at `last`, or never). */
export function updateCheckDue(now: number, last: number | null): boolean {
  return last === null || now - last >= UPDATE_CHECK_MS;
}

// ---------------------------------------------------------------------------
// The toast's state
// ---------------------------------------------------------------------------

export interface UpdateState {
  /** A new version is ready (a worker waits, or this tab is stale). */
  ready: boolean;
  /** Refresh was tapped: the page reloads once the new worker is in charge. */
  refreshing: boolean;
}

let state: UpdateState = { ready: false, refreshing: false };
const listeners = new Set<() => void>();

export function updateState(): UpdateState {
  return state;
}

export function onUpdateChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function setUpdate(next: Partial<UpdateState>): void {
  const merged = { ...state, ...next };
  if (merged.ready === state.ready && merged.refreshing === state.refreshing) return;
  state = merged;
  for (const cb of [...listeners]) cb();
}

/** Show the update toast (a new version waits, or this build is stale). */
export function offerUpdate(): void {
  setUpdate({ ready: true });
}

/** Hide the toast until the next check finds the update again. */
export function dismissUpdate(): void {
  setUpdate({ ready: false });
}

// ---------------------------------------------------------------------------
// The worker client
// ---------------------------------------------------------------------------

/** The browser pieces the client uses (injectable for tests). */
export interface UpdateHost {
  sw: ServiceWorkerContainer;
  /** The page's own entry chunk path. */
  pageEntry: string | null;
  reload(): void;
  now(): number;
  later(cb: () => void, ms: number): unknown;
  /** Calls `cb` whenever the page comes back to the foreground. */
  onForeground(cb: () => void): void;
}

let host: UpdateHost | null = null;
let registration: ServiceWorkerRegistration | null = null;
let lastCheck: number | null = null;

/** Ask a worker what it holds; null when it doesn't answer in time. */
export function askInfo(worker: ServiceWorker, h: Pick<UpdateHost, 'later'>): Promise<SwInfo | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: SwInfo | null) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    try {
      const channel = new MessageChannel();
      channel.port1.onmessage = (e: MessageEvent) => {
        const d = e.data as Partial<SwInfo> & { type?: string };
        finish(d && d.type === 'lotus-sw-info' ? { version: String(d.version ?? ''), protocol: Number(d.protocol ?? 0), entry: d.entry ?? null } : null);
      };
      worker.postMessage({ type: 'lotus-sw-info' }, [channel.port2]);
      h.later(() => finish(null), INFO_TIMEOUT_MS);
    } catch {
      finish(null);
    }
  });
}

/** A worker finished installing and waits: activate it silently or offer the toast. */
async function onWaiting(worker: ServiceWorker): Promise<void> {
  const h = host;
  if (!h || !h.sw.controller) return;
  const action = waitingAction(h.pageEntry, await askInfo(worker, h));
  if (action === 'activate') worker.postMessage({ type: 'lotus-skip-waiting' });
  else offerUpdate();
}

function watchRegistration(reg: ServiceWorkerRegistration): void {
  if (reg.waiting) void onWaiting(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && reg.waiting === worker) void onWaiting(worker);
    });
  });
}

/** Look for a new version now (throttled unless `force`). */
export function checkForUpdate(force = false): Promise<void> {
  const h = host;
  const reg = registration;
  if (!h || !reg) return Promise.resolve();
  const now = h.now();
  if (!force && !updateCheckDue(now, lastCheck)) return Promise.resolve();
  lastCheck = now;
  return reg.update().then(
    () => undefined,
    () => undefined,
  );
}

/**
 * Refresh: activate the waiting worker and reload once it takes control. With no
 * worker waiting (a stale tab), just reload.
 */
export function applyUpdate(): void {
  const h = host;
  if (!h) return;
  setUpdate({ refreshing: true });
  const waiting = registration?.waiting;
  if (waiting) waiting.postMessage({ type: 'lotus-skip-waiting' });
  else h.reload();
}

/** Register the worker and watch for new versions. Returns the registration promise. */
export function installAppUpdates(h: UpdateHost, scriptUrl = './sw.js'): Promise<ServiceWorkerRegistration | null> {
  host = h;
  let controlled = !!h.sw.controller;
  h.sw.addEventListener('controllerchange', () => {
    if (state.refreshing) {
      h.reload();
      return;
    }
    // The first install takes control of this page: nothing to offer.
    if (!controlled) {
      controlled = true;
      return;
    }
    // Another tab refreshed: this page may be an older build than its new worker.
    const ctrl = h.sw.controller;
    if (ctrl)
      void askInfo(ctrl, h).then((info) => {
        if (waitingAction(h.pageEntry, info) === 'toast') offerUpdate();
      });
  });
  h.onForeground(() => void checkForUpdate());
  return h.sw.register(scriptUrl).then(
    (reg) => {
      // Registration can be blocked (some browsers' private modes, test harnesses).
      if (!reg) return null;
      registration = reg;
      lastCheck = h.now();
      watchRegistration(reg);
      return reg;
    },
    (err) => {
      console.warn('[lotus] service worker registration failed', err);
      return null;
    },
  );
}

/**
 * A lazy chunk failed to load. Online that almost always means this build is
 * gone from the server (a new version was deployed): offer Refresh. Offline the
 * screen's own panel asks to try again.
 */
export function chunkFailed(err: unknown, online = typeof navigator === 'undefined' || navigator.onLine !== false): void {
  console.warn('[lotus] a part of the app failed to load', err);
  if (online) offerUpdate();
}

/** Tests only: forget the client's state. */
export function resetAppUpdatesForTests(): void {
  host = null;
  registration = null;
  lastCheck = null;
  state = { ready: false, refreshing: false };
  listeners.clear();
}
