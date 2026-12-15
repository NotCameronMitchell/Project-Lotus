/**
 * PF-01: the AI in a Web Worker (a module worker). The duel screen posts each enemy decision
 * here as a structured clone of the state, so the AI's search never blocks a frame (2.5,
 * 5.3). The worker registers the card database itself (`initGameDb`): it shares no memory
 * with the page. The engine, the AI and the card data are bundled into this worker's chunk
 * and also stay in the page for the in-thread fallback (`aiClient.ts`).
 */
import { initGameDb } from '../../data';
import { answerAiRequest } from './aiProtocol';
import type { AiRequest } from './aiProtocol';

initGameDb();

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<AiRequest>) => void) | null;
  postMessage: (msg: unknown) => void;
};

scope.onmessage = (e: MessageEvent<AiRequest>) => {
  scope.postMessage(answerAiRequest(e.data));
};
