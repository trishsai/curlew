// Offline stand-in. No AI, no network, no cost. Answers depend only on the input, so tests can rely on them.
import { CurlewError } from '../core/errors.js';

const ANSWERS = [
  [/orange.*moon|moon.*orange/i, 'A low moon’s light crosses more air. Blue scatters away, leaving orange.'],
  [/curlew/i, 'A curlew is a shorebird with a long, down-curved bill. It probes mud for food.'],
  [/orangr/i, 'I read “orangr”. Did you mean orange? Fix the word and send it again.'],
];

export function reply(text, history = []) {
  const known = ANSWERS.find(([pattern]) => pattern.test(text));
  const body = known ? known[1] : `This is a simulated reply to “${text}”. Choose a real provider to get an answer.`;
  return history.length ? `Following up: ${body}` : body;
}

export const mock = {
  id: 'mock',
  needsKey: false,
  models: () => ['simulator'],
  defaultModel: () => 'simulator',
  async ask({ text, history = [], signal, delayMs = 700 }) {
    await new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const timer = setTimeout(resolve, delayMs);
      signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
    });
    if (/^simulate (an )?error/i.test(text)) throw new CurlewError('provider', 'This is a simulated failure. Retry, or edit the question.');
    return { answer: reply(text, history), model: 'simulator', truncated: false };
  },
};
