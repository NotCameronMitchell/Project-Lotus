/**
 * PF-01: the messages between the duel screen and the AI worker (`aiWorker.ts`), and the one
 * function both sides of the fallback share. The worker and the in-thread fallback answer a
 * request with the same `answerAiRequest`, on the same state (the worker gets a structured
 * clone), so a duel plays the same with workers or without them (the AI is deterministic for
 * a state: plan 4.1, and it reads no clock).
 */
import { chooseAiAction } from '../../ai';
import type { Action, AiStyle, DuelState, PlayerId } from '../../engine';

/** A decision asked of the AI. `id` ties the reply to its request. */
export interface AiRequest {
  id: number;
  state: DuelState;
  player: PlayerId;
  style: AiStyle;
}

/** The AI's answer: an action, or an error message (the caller then decides in-thread). */
export type AiReply = { id: number; action: Action } | { id: number; error: string };

/** Answer one request (the worker's handler and the in-thread fallback). Never throws. */
export function answerAiRequest(req: AiRequest, decide: (s: DuelState, p: PlayerId, st: AiStyle) => Action = chooseAiAction): AiReply {
  try {
    return { id: req.id, action: decide(req.state, req.player, req.style) };
  } catch (err) {
    return { id: req.id, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Whether `x` looks like an `AiReply` (a worker message is untyped). */
export function isAiReply(x: unknown): x is AiReply {
  if (!x || typeof x !== 'object') return false;
  const r = x as { id?: unknown; action?: unknown; error?: unknown };
  return typeof r.id === 'number' && ((!!r.action && typeof r.action === 'object') || typeof r.error === 'string');
}
