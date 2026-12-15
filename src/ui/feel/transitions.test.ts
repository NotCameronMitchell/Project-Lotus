import { afterEach, describe, expect, it, vi } from 'vitest';
import { options } from 'preact';
import {
  HERO_TRANSITION_NAME,
  holdRenderUntil,
  installNavGate,
  navKind,
  navTransitionHeld,
  PREPARE_TIMEOUT_MS,
  startNavTransition,
  viewTransitionsSupported,
} from './transitions';
import type { NavPlace } from './transitions';

const at = (screen: string, stage: string | null = null, rev = 0): NavPlace => ({ screen, stage, rev });
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('navKind (AF-11)', () => {
  it('pushes forward and pops back home', () => {
    expect(navKind(at('home'), at('settings'), false)).toBe('push');
    expect(navKind(at('home'), at('run', 'draft'), false)).toBe('push');
    expect(navKind(at('run', 'draft'), at('run', 'ladder'), false)).toBe('push');
    expect(navKind(at('run', 'ladder'), at('run', 'duel'), false)).toBe('push');
    expect(navKind(at('settings'), at('home'), false)).toBe('pop');
    expect(navKind(at('run', 'ladder'), at('home'), false)).toBe('pop');
  });

  it('calm motion turns every transition into a crossfade', () => {
    expect(navKind(at('home'), at('codex'), true)).toBe('fade');
    expect(navKind(at('codex'), at('home'), true)).toBe('fade');
    expect(navKind(at('run', 'ladder'), at('run', 'duel'), true)).toBe('fade');
  });

  it('takes none for the same place, a remount, or the deck overlay', () => {
    expect(navKind(at('home'), at('home'), false)).toBeNull();
    expect(navKind(at('run', 'duel', 1), at('run', 'reward', 2), false)).toBeNull();
    expect(navKind(at('run', 'ladder'), at('deck', 'ladder'), false)).toBeNull();
    expect(navKind(at('deck', 'ladder'), at('run', 'ladder'), true)).toBeNull();
    // Leaving the deck for somewhere else is still a navigation.
    expect(navKind(at('deck', 'ladder'), at('home', 'ladder'), false)).toBe('pop');
  });

  it('names the shared hero for WP-15', () => {
    expect(HERO_TRANSITION_NAME).toBe('foe-hero');
  });
});

interface FakeVT {
  update: () => Promise<void> | void;
  finish: () => void;
}

function fakeDocument(withApi: boolean) {
  const calls: FakeVT[] = [];
  const dataset: Record<string, string> = {};
  const doc: Record<string, unknown> = {
    visibilityState: 'visible',
    documentElement: { dataset },
  };
  if (withApi) {
    doc.startViewTransition = (update: () => Promise<void> | void) => {
      let finish!: () => void;
      const finished = new Promise<void>((r) => (finish = r));
      const done = Promise.resolve().then(() => update());
      calls.push({ update, finish });
      return { finished, ready: done, updateCallbackDone: done };
    };
  }
  return { doc, calls, dataset };
}

describe('the render gate', () => {
  const realDoc = (globalThis as { document?: unknown }).document;
  afterEach(() => {
    (globalThis as { document?: unknown }).document = realDoc;
    vi.useRealTimers();
  });

  it('without the API the caller falls back to CSS', () => {
    const { doc } = fakeDocument(false);
    (globalThis as { document?: unknown }).document = doc;
    expect(viewTransitionsSupported()).toBe(false);
    expect(startNavTransition('push')).toBe(false);
    expect(navTransitionHeld()).toBe(false);
  });

  it('holds renders until the update callback, then marks and clears data-nav', async () => {
    installNavGate();
    const { doc, calls, dataset } = fakeDocument(true);
    (globalThis as { document?: unknown }).document = doc;
    let resolveChunk!: () => void;
    const chunk = new Promise<void>((r) => (resolveChunk = r));
    expect(startNavTransition('push', () => chunk)).toBe(true);
    expect(dataset.nav).toBe('push');
    expect(navTransitionHeld()).toBe(true);

    const rendered: string[] = [];
    options.debounceRendering!(() => rendered.push('new screen'));
    await flush();
    expect(rendered).toEqual([]); // held: the old screen is still what the snapshot sees

    resolveChunk();
    await flush();
    expect(rendered).toEqual(['new screen']);
    expect(navTransitionHeld()).toBe(false);

    calls[0].finish();
    await flush();
    expect(dataset.nav).toBeUndefined();
  });

  it('a second navigation before the first renders joins it; an old finish never clears a newer mark', async () => {
    installNavGate();
    const { doc, calls, dataset } = fakeDocument(true);
    (globalThis as { document?: unknown }).document = doc;
    let resolveA!: () => void;
    const prepA = vi.fn(() => new Promise<void>((r) => (resolveA = r)));
    const prepB = vi.fn(() => Promise.resolve());
    startNavTransition('push', prepA);
    startNavTransition('pop', prepB); // before the update callback ran
    await flush();
    expect(calls).toHaveLength(1);
    expect(prepB).toHaveBeenCalled(); // the latest place's code is what the callback waits for
    expect(prepA).not.toHaveBeenCalled();
    expect(navTransitionHeld()).toBe(false);
    resolveA?.();

    // A third one after the first rendered starts a new transition.
    startNavTransition('pop');
    expect(dataset.nav).toBe('pop');
    await flush();
    calls[0].finish();
    await flush();
    expect(dataset.nav).toBe('pop');
    calls[1].finish();
    await flush();
    expect(dataset.nav).toBeUndefined();
  });

  it('never waits longer than the prepare timeout for a slow chunk', async () => {
    vi.useFakeTimers();
    installNavGate();
    const { doc } = fakeDocument(true);
    (globalThis as { document?: unknown }).document = doc;
    startNavTransition('push', () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(PREPARE_TIMEOUT_MS - 1);
    expect(navTransitionHeld()).toBe(true);
    await vi.advanceTimersByTimeAsync(2);
    expect(navTransitionHeld()).toBe(false);
  });

  it('holdRenderUntil (the CSS fallback) waits for the screen code, bounded', async () => {
    vi.useFakeTimers();
    installNavGate();
    const rendered: string[] = [];
    holdRenderUntil(new Promise(() => {}));
    options.debounceRendering!(() => rendered.push('screen'));
    await vi.advanceTimersByTimeAsync(10);
    expect(rendered).toEqual([]);
    await vi.advanceTimersByTimeAsync(PREPARE_TIMEOUT_MS);
    expect(rendered).toEqual(['screen']);
  });

  it('a hidden page takes no transition', () => {
    const { doc } = fakeDocument(true);
    doc.visibilityState = 'hidden';
    (globalThis as { document?: unknown }).document = doc;
    expect(startNavTransition('push')).toBe(false);
  });
});
