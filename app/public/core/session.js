// The question lifecycle, with no DOM or hardware in it.
// idle -> review -> sending -> reply | error
export const MAX_PROMPT = 500;

export function createSession({ ask, onChange = () => {} }) {
  let state = { name: 'idle' };
  let controller = null;
  const set = (next) => { state = next; onChange(state); };
  const stop = () => { controller?.abort(); controller = null; };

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
    // Only an explicit confirmation reaches the provider.
    async confirm(provider) {
      if (state.name !== 'review' || !state.text.trim()) return;
      const question = { recognized: state.recognized, text: state.text.trim(), provider };
      const mine = (controller = new AbortController());
      set({ name: 'sending', ...question });
      try {
        const result = await ask({ text: question.text, provider, consent: true }, mine.signal);
        if (mine === controller) set({ name: 'reply', ...question, ...result });
      } catch (error) {
        if (mine === controller) set({ name: 'error', ...question, message: error.message });
      }
    },
    // Back to the question after an error or a cancelled send.
    revise() {
      if (state.name !== 'sending' && state.name !== 'error') return;
      stop();
      set({ name: 'review', recognized: state.recognized, text: state.text, changes: [] });
    },
    reset() {
      stop();
      set({ name: 'idle' });
    },
  };
}
