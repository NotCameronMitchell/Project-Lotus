/** Thrown by applyAction when the action is not legal in the given state. */
export class IllegalActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalActionError';
  }
}

/**
 * Thrown when the engine itself misbehaves, e.g. the auto-advance guard of plan R-C3
 * (MAX_AUTO_PASSES passes in one action). Reaching it is an engine bug, never a rule.
 */
export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}
