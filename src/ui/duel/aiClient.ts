/**
 * PF-01: the duel screen's side of the AI worker. `decide` posts a state to the module worker
 * (`aiWorker.ts`, a structured clone) and resolves with its action, so the AI's search runs
 * off the main thread (2.5: it never blocks a frame). Without workers (no `Worker`, the worker
 * failed to load, or turned off) the same `answerAiRequest` runs in-thread: a duel plays the
 * same either way, since the AI is deterministic for a state.
 *
 * Replies are matched to their request by id. A reply that comes back for a state that is no
 * longer current (the caller's `isCurrent` says so: the duel moved on, the screen paused or
 * unmounted) is dropped: `decide` resolves null and `stats.dropped` counts it.
 */
import type { Action, AiStyle, DuelState, PlayerId } from '../../engine';
import { answerAiRequest, isAiReply } from './aiProtocol';
import type { AiReply, AiRequest } from './aiProtocol';

/** The part of a Worker the client uses (a fake one in tests). */
export interface WorkerLike {
  postMessage(msg: unknown): void;
  terminate(): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onmessageerror?: ((e: unknown) => void) | null;
}

export type WorkerFactory = () => WorkerLike;

/** One decision: the action, how long it took from the request (ms), and where it ran. */
export interface AiDecision {
  action: Action;
  ms: number;
  via: 'worker' | 'thread';
}

export interface DecideOptions {
  /**
   * Checked when the answer is ready: false drops it (a reply for a state that is no longer
   * current), and `decide` resolves null.
   */
  isCurrent?: (s: DuelState) => boolean;
}

/** A worker that hasn't answered in this long is given up on (a bug, never a pacing rule). */
export const WORKER_TIMEOUT_MS = 8000;

interface Pending {
  req: AiRequest;
  t0: number;
  opts: DecideOptions;
  resolve: (d: AiDecision | null) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface AiClientStats {
  /** Decisions answered by the worker. */
  worker: number;
  /** Decisions answered in-thread (no worker, turned off, or the fallback after a failure). */
  thread: number;
  /** Answers dropped because their state was no longer current. */
  dropped: number;
  /** Times the worker failed (load error, error reply, timeout); it is then not used again. */
  failures: number;
}

export interface AiClientOptions {
  /** Makes the worker; null: no workers here (decide in-thread). */
  factory: WorkerFactory | null;
  /** The AI (tests); default `chooseAiAction` through `answerAiRequest`. */
  decide?: (s: DuelState, p: PlayerId, st: AiStyle) => Action;
  now?: () => number;
}

export class AiClient {
  readonly stats: AiClientStats = { worker: 0, thread: 0, dropped: 0, failures: 0 };
  private worker: WorkerLike | null = null;
  private broken = false;
  private enabled = true;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly now: () => number;

  constructor(private readonly opts: AiClientOptions) {
    this.now = opts.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  /** Whether decisions go to the worker now. */
  get usesWorker(): boolean {
    return this.enabled && !this.broken && this.opts.factory !== null;
  }

  /** Turn the worker off (decide in-thread) or back on. Pending requests are answered in-thread. */
  setWorkerEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.shutDown('thread');
  }

  /** Start the worker ahead of the first decision (its chunk loads and registers the cards). */
  warm(): void {
    if (this.usesWorker) this.ensureWorker();
  }

  /**
   * Ask the AI for `player`'s next action at `state`. Resolves with the decision, or null when
   * `opts.isCurrent` says the state is no longer current once the answer is ready.
   */
  decide(state: DuelState, player: PlayerId, style: AiStyle, opts: DecideOptions = {}): Promise<AiDecision | null> {
    const req: AiRequest = { id: this.nextId++, state, player, style };
    const t0 = this.now();
    const w = this.usesWorker ? this.ensureWorker() : null;
    if (!w) return Promise.resolve(this.inThread(req, t0, opts));
    return new Promise((resolve) => {
      const p: Pending = { req, t0, opts, resolve, timer: null };
      p.timer = setTimeout(() => this.fail(`no reply in ${WORKER_TIMEOUT_MS} ms`), WORKER_TIMEOUT_MS);
      this.pending.set(req.id, p);
      try {
        w.postMessage(req);
      } catch (err) {
        this.fail(err instanceof Error ? err.message : String(err));
      }
    });
  }

  /** Stop the worker (the duel screen left); pending requests are dropped (resolve null). */
  dispose(): void {
    this.shutDown('drop');
  }

  // ---- internals -------------------------------------------------------------

  private ensureWorker(): WorkerLike | null {
    if (this.worker) return this.worker;
    const make = this.opts.factory;
    if (!make || this.broken) return null;
    try {
      const w = make();
      w.onmessage = (e) => this.onReply(e.data);
      w.onerror = (e) => this.fail(errorText(e));
      w.onmessageerror = () => this.fail('a reply could not be read');
      this.worker = w;
      return w;
    } catch (err) {
      this.broken = true;
      this.stats.failures++;
      warn(`the AI worker could not start (${errorText(err)}); the AI runs in-thread`);
      return null;
    }
  }

  private onReply(data: unknown): void {
    if (!isAiReply(data)) return;
    const p = this.pending.get(data.id);
    // No request waits for it (answered in-thread after a failure, or never asked): ignore.
    if (!p) return;
    this.pending.delete(data.id);
    if (p.timer) clearTimeout(p.timer);
    if ('error' in data) {
      // The worker couldn't answer (it shouldn't: the AI never throws). Answer this one and
      // every later one in-thread.
      this.fail(data.error);
      p.resolve(this.inThread(p.req, p.t0, p.opts));
      return;
    }
    this.stats.worker++;
    p.resolve(this.finish(p.req, data.action, p.t0, 'worker', p.opts));
  }

  private inThread(req: AiRequest, t0: number, opts: DecideOptions): AiDecision | null {
    const reply: AiReply = answerAiRequest(req, this.opts.decide);
    this.stats.thread++;
    if ('error' in reply) {
      warn(`the AI failed: ${reply.error}`);
      return null;
    }
    return this.finish(req, reply.action, t0, 'thread', opts);
  }

  private finish(req: AiRequest, action: Action, t0: number, via: AiDecision['via'], opts: DecideOptions): AiDecision | null {
    if (opts.isCurrent && !opts.isCurrent(req.state)) {
      this.stats.dropped++;
      return null;
    }
    return { action, ms: Math.max(0, this.now() - t0), via };
  }

  /** The worker failed: stop it for good and answer what waits on it in-thread. */
  private fail(why: string): void {
    if (!this.broken) {
      this.stats.failures++;
      warn(`the AI worker failed (${why}); the AI runs in-thread from now on`);
    }
    this.broken = true;
    this.shutDown('thread');
  }

  /** Stop the worker; what waits on it is answered in-thread, or dropped. */
  private shutDown(pending: 'thread' | 'drop'): void {
    const w = this.worker;
    this.worker = null;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      try {
        w.terminate();
      } catch {
        /* already gone */
      }
    }
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const p of waiting) {
      if (p.timer) clearTimeout(p.timer);
      if (pending === 'thread') p.resolve(this.inThread(p.req, p.t0, p.opts));
      else {
        this.stats.dropped++;
        p.resolve(null);
      }
    }
  }
}

function errorText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') return (e as { message: string }).message;
  return String(e);
}

function warn(text: string): void {
  if (typeof console !== 'undefined') console.warn(`[lotus] ${text}`);
}

/** The module worker (Vite bundles `aiWorker.ts` and its imports into its own chunk). */
function makeWorker(): WorkerLike {
  return new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module', name: 'lotus-ai' }) as unknown as WorkerLike;
}

/** The duel screen's AI: the worker where the browser has one, else in-thread. */
export const aiClient = new AiClient({ factory: typeof Worker === 'function' ? makeWorker : null });
