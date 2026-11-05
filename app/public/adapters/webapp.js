// Meta Ray-Ban Display web app adapter, written from Meta's docs. NOT YET TESTED ON HARDWARE.
// The system composer (handwriting, dictation, keyboard) commits into a normal text field.
import { KEYS, createSpeech } from './adapter.js';

export function createWebAppAdapter({ field, target = window, scope = window }) {
  let textHandler = () => {};
  let keyHandler = () => {};
  let last = '';
  const commit = () => {
    const value = field.value.trim();
    if (!value || value === last) return;
    last = value;
    textHandler(value);
  };
  field.addEventListener('change', commit); // not 'input': it may fire before the text is final
  field.addEventListener('focus', () => { last = ''; });
  target.addEventListener('keydown', (event) => {
    if (!KEYS.includes(event.key)) return; // the app decides what keys do inside fields
    keyHandler(event);
  });
  return {
    id: 'meta-webapp',
    simulated: false,
    onText(fn) { textHandler = fn; },
    onKey(fn) { keyHandler = fn; },
    clear() { field.value = ''; last = ''; },
    speech: createSpeech(scope),
  };
}
