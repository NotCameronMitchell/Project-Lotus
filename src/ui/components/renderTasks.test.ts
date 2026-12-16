/**
 * PF-01: while the duel is up, Preact's re-renders run in a task of their own (renderTasks.ts), so
 * a tap's handler, the board's re-render and the next frame's layout are three tasks, not one;
 * a render asked for inside a frame's `beforePaint` callbacks stays in that frame.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component, options } from 'preact';

type Mod = typeof import('./renderTasks');
type Paint = typeof import('./beforePaint');
let rt: Mod;
let bp: Paint;

const microtasks = async (n = 5) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};
const aTask = () => new Promise<void>((r) => setTimeout(r, 5));
/** A component that is never mounted: its setState only asks for a render. */
class Probe extends Component {
  render() {
    return null;
  }
}

beforeEach(async () => {
  vi.resetModules();
  options.debounceRendering = undefined;
  rt = await import('./renderTasks');
  bp = await import('./beforePaint');
});
afterEach(() => {
  options.debounceRendering = undefined;
  vi.unstubAllGlobals();
});

describe('installRenderTasks', () => {
  it("sets Preact's debounceRendering while installed and puts the previous one back", () => {
    const off = rt.installRenderTasks();
    expect(options.debounceRendering).toBe(rt.renderInOwnTask);
    expect(rt.renderTasksInstalled()).toBe(true);
    off();
    expect(options.debounceRendering).toBeUndefined();
    expect(rt.renderTasksInstalled()).toBe(false);
  });

  it('hands each render, in its own task, to the debounce it found (the navigation gate can hold it)', async () => {
    // The P6 gate: replacing the app's navigation gate let the render that leaves the duel run
    // before the view transition captured the board, so leaving the duel never pushed or popped.
    const gate: (() => void)[] = [];
    const mine = (cb: () => void) => {
      gate.push(cb);
    };
    options.debounceRendering = mine;
    const off = rt.installRenderTasks();
    expect(options.debounceRendering).not.toBe(mine);
    const order: string[] = [];
    options.debounceRendering!(() => order.push('render'));
    await microtasks();
    expect(gate).toHaveLength(0); // not inside the asking task
    await aTask();
    expect(gate).toHaveLength(1); // the render's own task reached the gate, which holds it
    expect(order).toEqual([]);
    gate[0]();
    expect(order).toEqual(['render']);
    off();
    expect(options.debounceRendering).toBe(mine);
  });

  it('counts nested installs: the last one out restores, and a second call of the same off is ignored', () => {
    const a = rt.installRenderTasks();
    const b = rt.installRenderTasks();
    a();
    a();
    expect(options.debounceRendering).toBe(rt.renderInOwnTask);
    b();
    expect(options.debounceRendering).toBeUndefined();
  });
});

describe('renderInOwnTask', () => {
  it('runs a render after the current task and its microtasks, not inside them', async () => {
    const ran = vi.fn();
    rt.renderInOwnTask(ran);
    await microtasks();
    expect(ran).not.toHaveBeenCalled();
    await aTask();
    expect(ran).toHaveBeenCalledTimes(1);
  });

  it('runs every render asked for before the task in that one task, in order', async () => {
    const order: string[] = [];
    rt.renderInOwnTask(() => order.push('a'));
    rt.renderInOwnTask(() => order.push('b'));
    await aTask();
    expect(order).toEqual(['a', 'b']);
    rt.renderInOwnTask(() => order.push('c'));
    await aTask();
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it("keeps a render asked for inside a frame's beforePaint callbacks in that frame (a microtask)", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const ran = vi.fn();
    bp.beforePaint(() => {
      expect(bp.inBeforePaintFrame()).toBe(true);
      rt.renderInOwnTask(ran);
    });
    expect(frames).toHaveLength(1);
    frames[0](16);
    expect(ran).not.toHaveBeenCalled();
    await microtasks(1);
    expect(ran).toHaveBeenCalledTimes(1);
    // After the frame's task, renders go back to a task of their own.
    await aTask();
    expect(bp.inBeforePaintFrame()).toBe(false);
    const later = vi.fn();
    rt.renderInOwnTask(later);
    await microtasks();
    expect(later).not.toHaveBeenCalled();
    await aTask();
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('runs a waiting render first when an input event arrives (capture listeners while installed)', async () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const off = rt.installRenderTasks();
    const order: string[] = [];
    rt.renderInOwnTask(() => order.push('render'));
    // A handler on the target runs after the window's capture listener in a real DOM; here the
    // window is the target itself, so its capture listener (added first) runs before this one.
    target.addEventListener('pointerdown', () => order.push('handler'));
    target.dispatchEvent(new Event('pointerdown'));
    expect(order).toEqual(['render', 'handler']);
    // An event of an input made before the render was asked for (a drop's pointerup asked for
    // it; the touchend of the same touch follows) leaves it to its own task.
    rt.renderInOwnTask(() => order.push('own task'));
    const early = new Event('touchend');
    Object.defineProperty(early, 'timeStamp', { value: 1 });
    target.dispatchEvent(early);
    expect(order).toEqual(['render', 'handler']);
    await aTask();
    expect(order).toEqual(['render', 'handler', 'own task']);
    // Nothing waiting: an input event runs nothing, and the posted task finds nothing left.
    target.dispatchEvent(new Event('click'));
    await aTask();
    expect(order).toEqual(['render', 'handler', 'own task']);
    off();
    rt.renderInOwnTask(() => order.push('later'));
    target.dispatchEvent(new Event('pointerdown'));
    expect(order).toEqual(['render', 'handler', 'own task', 'handler']);
    await aTask();
    expect(order).toEqual(['render', 'handler', 'own task', 'handler', 'later']);
    expect([...rt.FLUSH_EVENTS]).toEqual(expect.arrayContaining(['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown']));
  });

  it('renders a waiting batch in this frame when a frame callback changes state (it would join the batch)', async () => {
    const off = rt.installRenderTasks();
    try {
      // A render posted earlier (a tap's), still waiting when the frame comes.
      const tap = vi.fn();
      rt.renderInOwnTask(tap);
      // A frame callback that only reads leaves it to its task.
      rt.renderInThisFrame(() => {});
      await microtasks();
      expect(tap).not.toHaveBeenCalled();
      // One that changes state (Preact would only add it to the waiting batch) renders the batch
      // in this frame's microtasks, before the paint.
      const c = new Probe();
      rt.renderInThisFrame(() => c.setState({ n: 1 }));
      await microtasks(2);
      expect(tap).toHaveBeenCalledTimes(1);
    } finally {
      off();
    }
  });

  it("runs every beforePaint callback through renderInThisFrame while installed, and restores Preact's setState", async () => {
    const plainSet = Component.prototype.setState;
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const off = rt.installRenderTasks();
    expect(Component.prototype.setState).not.toBe(plainSet);
    const waiting = vi.fn();
    rt.renderInOwnTask(waiting);
    const c = new Probe();
    bp.beforePaint(() => c.setState({ fit: 2 }));
    frames[0](16);
    await microtasks(2);
    expect(waiting).toHaveBeenCalledTimes(1);
    off();
    expect(Component.prototype.setState).toBe(plainSet);
    await aTask(); // the frame is over
    // Uninstalled: a frame callback runs plainly (nothing waits on it).
    const later = vi.fn();
    rt.renderInOwnTask(later);
    bp.beforePaint(() => c.setState({ fit: 3 }));
    frames[1](32);
    await microtasks(2);
    expect(later).not.toHaveBeenCalled();
    await aTask();
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('lets go of the focus on a pointer click, before its handlers; a keyboard click and a text field keep it', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const body = { tagName: 'BODY' };
    const blurred: string[] = [];
    const el = (tagName: string, editable = false) => ({ tagName, isContentEditable: editable, blur: () => blurred.push(tagName) });
    const doc = { body, activeElement: el('BUTTON') as unknown };
    vi.stubGlobal('document', doc);
    const click = (detail: number) => {
      const e = new Event('click');
      Object.defineProperty(e, 'detail', { value: detail });
      return e;
    };
    const off = rt.installRenderTasks();
    try {
      let seen: unknown[] = [];
      target.addEventListener('click', () => seen.push(blurred.length));
      target.dispatchEvent(click(1));
      expect(blurred).toEqual(['BUTTON']);
      expect(seen).toEqual([1]); // before the handler
      seen = [];
      target.dispatchEvent(click(0)); // Enter or Space on the button
      expect(blurred).toEqual(['BUTTON']);
      for (const kept of [el('INPUT'), el('TEXTAREA'), el('SELECT'), el('DIV', true), body, null]) {
        doc.activeElement = kept;
        target.dispatchEvent(click(1));
      }
      expect(blurred).toEqual(['BUTTON']);
    } finally {
      off();
    }
    doc.activeElement = el('BUTTON');
    target.dispatchEvent(click(1));
    expect(blurred).toEqual(['BUTTON']); // uninstalled
  });

  it('falls back to a timer where MessageChannel is missing', async () => {
    vi.stubGlobal('MessageChannel', undefined);
    vi.resetModules();
    const fresh: Mod = await import('./renderTasks');
    const ran = vi.fn();
    fresh.renderInOwnTask(ran);
    await microtasks();
    expect(ran).not.toHaveBeenCalled();
    await aTask();
    expect(ran).toHaveBeenCalledTimes(1);
  });
});
