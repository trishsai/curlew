// The question lifecycle, with no DOM or hardware in it.
// idle -> review -> sending -> reply | error
import { MAX_PROMPT, MAX_TURNS } from './limits.js';

export { MAX_PROMPT };

export function createSession({ ask, onChange = () => {} }) {
  let state = { name: 'idle' };
  let thread = []; // earlier {q, a} pairs, only after "Follow up"
  let controller = null;
  const set = (next) => { state = thread.length ? { ...next, thread } : next; onChange(state); };
  const stop = () => { controller?.abort(); controller = null; };

  async function send(question) {
    const mine = (controller = new AbortController());
    set({ name: 'sending', ...question });
    try {
      const body = { text: question.text, provider: question.provider, consent: true };
      if (question.model) body.model = question.model;
      if (thread.length) body.thread = thread;
      const result = await ask(body, mine.signal);
      if (mine === controller) set({ name: 'reply', ...question, ...result });
    } catch (error) {
      if (mine === controller) set({ name: 'error', ...question, message: error.message, code: error.code });
    }
  }

  return {
    get state() { return state; },
    // Text arrived from the composer. Nothing is sent from here.
    receive(recognized, suggested = recognized, changes = []) {
      if (state.name === 'sending') return;
      const text = suggested.trim().slice(0, MAX_PROMPT);
      if (!text) return;
      set({ name: 'review', recognized: recognized.trim(), text, changes });
    },
    edit(text) {
      if (state.name === 'review') set({ ...state, text: text.slice(0, MAX_PROMPT) });
    },
    // Only an explicit confirmation reaches the provider. A second call while sending does nothing.
    async confirm(provider, model) {
      if (state.name !== 'review' || !state.text.trim()) return;
      await send({ recognized: state.recognized, text: state.text.trim(), provider, model });
    },
    // Send the same confirmed question again after a failure.
    async retry() {
      if (state.name !== 'error') return;
      const { recognized, text, provider, model } = state;
      await send({ recognized, text, provider, model });
    },
    // Back to the question after an error or a cancelled send.
    revise() {
      if (state.name !== 'sending' && state.name !== 'error') return;
      stop();
      set({ name: 'review', recognized: state.recognized, text: state.text, changes: [] });
    },
    // Back to the composer to write it again. Follow-up context is kept.
    rewrite() {
      if (state.name === 'review') set({ name: 'idle' });
    },
    // Keep this exchange as context for the next question.
    followUp() {
      if (state.name !== 'reply') return;
      thread = [...thread, { q: state.text, a: state.answer }].slice(-MAX_TURNS);
      set({ name: 'idle' });
    },
    dropContext() {
      if (state.name === 'sending') return;
      thread = [];
      const { thread: _, ...rest } = state;
      set(rest);
    },
    reset() {
      stop();
      thread = [];
      set({ name: 'idle' });
    },
  };
}
