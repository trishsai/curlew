// Keyboard and touch text entry on a computer or phone: the everyday input, no hardware involved.
import { createSpeech } from './adapter.js';

export function createKeyboardAdapter({ form, field, scope = window }) {
  let textHandler = () => {};
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (field.value.trim()) textHandler(field.value);
  });
  // Enter reviews, Shift+Enter adds a line. Never while an input method is composing.
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  return {
    id: 'keyboard',
    simulated: false,
    onText(fn) { textHandler = fn; },
    onKey() {},
    clear() { field.value = ''; },
    speech: createSpeech(scope),
  };
}
