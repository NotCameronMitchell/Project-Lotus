import { afterEach, describe, expect, it } from 'vitest';
import {
  applyUpdate,
  checkForUpdate,
  chunkFailed,
  dismissUpdate,
  installAppUpdates,
  resetAppUpdatesForTests,
  UPDATE_CHECK_MS,
  updateCheckDue,
  updateState,
  waitingAction,
} from './appUpdate';
import type { UpdateHost } from './appUpdate';

const PAGE = '/lotus/assets/index-a1.js';

/** A worker that answers `lotus-sw-info` with its entry and records what it is sent. */
class FakeWorker extends EventTarget {
  sent: string[] = [];
  state = 'installed';
  constructor(public entry: string | null) {
    super();
  }
  postMessage(msg: { type: string }, ports?: MessagePort[]) {
    this.sent.push(msg.type);
    if (msg.type === 'lotus-sw-info' && ports?.[0]) ports[0].postMessage({ type: 'lotus-sw-info', version: 'v', protocol: 1, entry: this.entry });
  }
}

class FakeRegistration extends EventTarget {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  updates = 0;
  async update() {
    this.updates += 1;
  }
}

class FakeContainer extends EventTarget {
  controller: FakeWorker | null;
  reg = new FakeRegistration();
  constructor(controlled: boolean) {
    super();
    this.controller = controlled ? new FakeWorker(PAGE) : null;
  }
  async register() {
    return this.reg;
  }
}

function setup({ controlled = true, waiting = null as FakeWorker | null } = {}) {
  const sw = new FakeContainer(controlled);
  sw.reg.waiting = waiting;
  let reloads = 0;
  let now = 1_000_000;
  let foreground: () => void = () => {};
  const host: UpdateHost = {
    sw: sw as unknown as ServiceWorkerContainer,
    pageEntry: PAGE,
    reload: () => {
      reloads += 1;
    },
    now: () => now,
    later: (cb, ms) => setTimeout(cb, Math.min(ms, 50)),
    onForeground: (cb) => (foreground = cb),
  };
  return {
    sw,
    host,
    reloads: () => reloads,
    advance: (ms: number) => (now += ms),
    foreground: () => foreground(),
  };
}

const tick = () => new Promise((r) => setTimeout(r, 5));

afterEach(() => resetAppUpdatesForTests());

describe('waitingAction', () => {
  it('activates silently only when the waiting worker holds this very build', () => {
    expect(waitingAction(PAGE, { version: 'v', protocol: 1, entry: PAGE })).toBe('activate');
    expect(waitingAction(PAGE, { version: 'v', protocol: 1, entry: '/lotus/assets/index-b2.js' })).toBe('toast');
    expect(waitingAction(PAGE, { version: 'v', protocol: 1, entry: null })).toBe('toast');
    expect(waitingAction(PAGE, null)).toBe('toast');
    expect(waitingAction(null, { version: 'v', protocol: 1, entry: PAGE })).toBe('toast');
  });

  it('checks for updates at most every UPDATE_CHECK_MS', () => {
    expect(updateCheckDue(5, null)).toBe(true);
    expect(updateCheckDue(UPDATE_CHECK_MS - 1, 0)).toBe(false);
    expect(updateCheckDue(UPDATE_CHECK_MS, 0)).toBe(true);
  });
});

describe('the update toast (FC-08)', () => {
  it('offers Refresh when a different build waits; Refresh activates it and reloads on the takeover', async () => {
    const waiting = new FakeWorker('/lotus/assets/index-b2.js');
    const t = setup({ waiting });
    await installAppUpdates(t.host);
    await tick();
    expect(updateState().ready).toBe(true);
    applyUpdate();
    expect(waiting.sent).toContain('lotus-skip-waiting');
    expect(updateState().refreshing).toBe(true);
    expect(t.reloads()).toBe(0);
    t.sw.controller = waiting;
    t.sw.dispatchEvent(new Event('controllerchange'));
    expect(t.reloads()).toBe(1);
  });

  it('activates a worker that holds this build without a toast or a reload', async () => {
    const waiting = new FakeWorker(PAGE);
    const t = setup({ waiting });
    await installAppUpdates(t.host);
    await tick();
    expect(waiting.sent).toEqual(['lotus-sw-info', 'lotus-skip-waiting']);
    expect(updateState().ready).toBe(false);
    t.sw.controller = waiting;
    t.sw.dispatchEvent(new Event('controllerchange'));
    await tick();
    expect(t.reloads()).toBe(0);
    expect(updateState().ready).toBe(false);
  });

  it('a worker found later (updatefound → installed) is handled the same way', async () => {
    const t = setup();
    await installAppUpdates(t.host);
    const next = new FakeWorker('/lotus/assets/index-b2.js');
    next.state = 'installing';
    t.sw.reg.installing = next;
    t.sw.reg.dispatchEvent(new Event('updatefound'));
    next.state = 'installed';
    t.sw.reg.waiting = next;
    next.dispatchEvent(new Event('statechange'));
    await tick();
    expect(updateState().ready).toBe(true);
    dismissUpdate();
    expect(updateState().ready).toBe(false);
  });

  it('the first install takes control quietly', async () => {
    const t = setup({ controlled: false });
    await installAppUpdates(t.host);
    t.sw.controller = new FakeWorker(PAGE);
    t.sw.dispatchEvent(new Event('controllerchange'));
    await tick();
    expect(t.reloads()).toBe(0);
    expect(updateState().ready).toBe(false);
  });

  it('a tab left on an older build after another tab refreshed is offered Refresh, which just reloads', async () => {
    const t = setup();
    await installAppUpdates(t.host);
    t.sw.controller = new FakeWorker('/lotus/assets/index-b2.js');
    t.sw.dispatchEvent(new Event('controllerchange'));
    await tick();
    expect(updateState().ready).toBe(true);
    applyUpdate();
    expect(t.reloads()).toBe(1);
  });

  it('a lazy chunk that fails to load online offers Refresh; offline it does not', () => {
    chunkFailed(new Error('Failed to fetch dynamically imported module'), false);
    expect(updateState().ready).toBe(false);
    chunkFailed(new Error('Failed to fetch dynamically imported module'), true);
    expect(updateState().ready).toBe(true);
  });

  it('checks for a new version when the app comes back, throttled', async () => {
    const t = setup();
    await installAppUpdates(t.host);
    t.foreground();
    expect(t.sw.reg.updates).toBe(0);
    t.advance(UPDATE_CHECK_MS);
    t.foreground();
    expect(t.sw.reg.updates).toBe(1);
    t.foreground();
    expect(t.sw.reg.updates).toBe(1);
    await checkForUpdate(true);
    expect(t.sw.reg.updates).toBe(2);
  });
});
