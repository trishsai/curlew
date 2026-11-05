// Limits and wording shared by the browser and the local bridge.
export const MAX_PROMPT = 500;
export const MAX_TURNS = 3;          // earlier question/answer pairs sent with a follow-up
export const MAX_TURN_CHARS = 1200;

export const INSTRUCTIONS =
  'You answer questions shown on a small smart-glasses display and sometimes read aloud. ' +
  'Reply in plain text, no markdown, at most three short sentences. ' +
  'The question was handwritten and may contain small recognition mistakes. If it is unclear, ask what was meant.';

/** [{q, a}] -> alternating chat messages, capped. */
export const toMessages = (thread = []) => thread.slice(-MAX_TURNS).flatMap(({ q, a }) => [
  { role: 'user', content: String(q).slice(0, MAX_TURN_CHARS) },
  { role: 'assistant', content: String(a).slice(0, MAX_TURN_CHARS) },
]);
