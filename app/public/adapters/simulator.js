// SIMULATOR. Stands in for the glasses and band. It reads no muscle signals and recognizes no handwriting:
// the parent page sends the text a system composer would have committed, and the D-pad keys.
import { KEYS } from './adapter.js';
import { createWebAppAdapter } from './webapp.js';

export const SAMPLES = [
  { label: 'Clean', text: 'why orange moon?' },
  { label: 'With a mistake', text: 'why orangr moon?' },
  { label: 'Another', text: 'what is a curlew?' },
  { label: 'Failure', text: 'simulate an error' },
];

export function createSimulator({ field, target = window, scope = window, parent = window.parent }) {
  const base = createWebAppAdapter({ field, target, scope });
  // Clicking the simulator's buttons moves focus out of the frame, so remember where the glasses cursor was.
  let cursor = null;
  field.ownerDocument?.addEventListener('focusin', (event) => { cursor = event.target; });
  scope.addEventListener?.('message', (event) => {
    if (event.origin !== scope.location.origin || event.source !== parent || event.data?.curlew !== 'sim') return;
    const { type, value } = event.data;
    if (type === 'commit' && !field.closest('[hidden]')) { // the composer only exists on its own screen
      field.value = String(value);
      field.dispatchEvent(new Event('change'));
    } else if (type === 'key' && KEYS.includes(value)) {
      const doc = field.ownerDocument;
      const visible = doc.querySelector('[data-screen]:not([hidden])');
      const at = visible?.contains(cursor) && !cursor.disabled ? cursor : visible?.querySelector('[data-focus]');
      at?.focus();
      if (value === 'Enter') at?.click();
      else (at ?? doc.body).dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
    } else if (type === 'back' && scope.history.state?.curlew) {
      scope.history.back(); // only our own entry: the frame shares history with the page around it
    }
  });
  return { ...base, id: 'simulator', simulated: true };
}
