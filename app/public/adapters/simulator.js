// SIMULATOR. Stands in for the glasses and band on a computer. It reads no muscle signals and
// recognizes no handwriting: you type what the system composer would have committed.
import { createWebAppAdapter } from './webapp.js';

export const SAMPLES = ['why orange moon?', 'why orangr moon?', 'what is a curlew?'];

export function createSimulator({ field, controls, target = window, scope = window }) {
  const base = createWebAppAdapter({ field, target, scope });
  controls.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.sample !== undefined) {
      field.value = SAMPLES[Number(button.dataset.sample)];
      field.dispatchEvent(new Event('change'));
    } else if (button.dataset.key) {
      const active = document.activeElement;
      const lens = document.querySelector('.lens-app');
      const at = lens.contains(active) ? active : lens.querySelector('[data-screen]:not([hidden]) [data-focus]');
      at?.focus();
      if (button.dataset.key === 'Enter') at?.click();
      else (at ?? lens).dispatchEvent(new KeyboardEvent('keydown', { key: button.dataset.key, bubbles: true }));
    } else if (button.dataset.back !== undefined) {
      history.back();
    }
  });
  return { ...base, id: 'simulator', simulated: true };
}
