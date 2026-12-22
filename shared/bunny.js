// A small secret: rest the pointer for a while and a bunny may peek out of a cloud at the bottom edge,
// near where you left off. It never takes a click, never interrupts typing, leaves at the first sign of
// activity, rarely comes back, and can be switched off. Pointer devices only; not under reduced motion.
import { motion } from './fx.js';

const PREF = 'curlew.bunny';
const SEEN = 'curlew.bunny.seen'; // { at, times } for this browser tab

const ART = `
<g class="bunny-body">
  <path class="ear" d="M48 48C41 33 38 13 46 10s15 15 14 35z"/>
  <path class="inner" d="M49 42c-4-10-6-23-2.5-24.500S54 28 55 41z"/>
  <path class="ear ear-flop" d="M64 46c1-17 10-29 21-27 9 2 10 13 3 18-3.500 2.500-7 1-6.500-2.500.4-3.500-3-4-6-1-3.500 3.500-4.500 8-4.500 14z"/>
  <ellipse class="head" cx="60" cy="61" rx="26" ry="21"/>
  <g class="eyes"><circle cx="50.500" cy="58" r="2.700"/><circle cx="69.500" cy="58" r="2.700"/></g>
  <ellipse class="nose" cx="60" cy="64.500" rx="3" ry="2.100"/>
  <path class="mouth" d="M60 66.500c0 3-3 4-5 2.500M60 66.500c0 3 3 4 5 2.500"/>
</g>
<g class="puff"><circle cx="20" cy="94" r="16"/><circle cx="40" cy="92" r="18"/><circle cx="63" cy="96" r="20"/><circle cx="86" cy="91" r="18"/><circle cx="104" cy="96" r="14"/><rect x="16" y="94" width="90" height="12"/></g>
<g class="paws"><ellipse cx="45" cy="77" rx="7" ry="5"/><ellipse cx="75" cy="77" rx="7" ry="5"/></g>`;

const store = {
  get enabled() { try { return localStorage.getItem(PREF) !== 'off'; } catch { return true; } },
  set enabled(value) { try { localStorage.setItem(PREF, value ? 'on' : 'off'); } catch { /* lasts until reload */ } },
  get seen() { try { return JSON.parse(sessionStorage.getItem(SEEN)) ?? { at: 0, times: 0 }; } catch { return { at: 0, times: 0 }; } },
  set seen(value) { try { sessionStorage.setItem(SEEN, JSON.stringify(value)); } catch { /* private mode */ } },
};

let started = null;

export function startBunny() {
  if (started) return started;
  // The overrides exist so a test does not have to wait minutes.
  const { idle = 25_000, cooldown = 6 * 60_000, most = 3, stay = 5200 } = globalThis.CURLEW_BUNNY ?? {};
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pointing = matchMedia('(hover: hover) and (pointer: fine)');
  let node = null;
  let timer = 0;
  let leaving = 0;
  let pointer = null; // where the cursor was last, or null when it is outside the window
  let last = null;

  const busy = () => document.activeElement?.matches?.('input, textarea, select, [contenteditable="true"]')
    || document.querySelector('dialog[open], [popover]:popover-open');
  const allowed = () => store.enabled && !calm.matches && pointing.matches && motion.on && !document.hidden && pointer && !busy();

  function vanish() {
    clearTimeout(leaving);
    node?.remove();
    node = null;
  }

  function peek() {
    const seen = store.seen;
    if (node || !allowed() || seen.times >= most) return;
    const wait = seen.at + cooldown - Date.now();
    if (seen.at && wait > 0) return schedule(wait + 50);
    store.seen = { at: Date.now(), times: seen.times + 1 };
    node = document.createElement('div');
    node.className = 'bunny';
    node.setAttribute('aria-hidden', 'true');
    node.innerHTML = `<svg viewBox="0 0 120 96" width="120" height="96">${ART}</svg>`; // a constant, not page or user text
    node.style.left = `${Math.max(12, Math.min(innerWidth - 132, pointer.x - 60))}px`;
    document.body.append(node);
    leaving = setTimeout(() => {
      node?.classList.add('going');
      leaving = setTimeout(vanish, 520);
    }, stay);
  }

  function schedule(after = idle) {
    clearTimeout(timer);
    timer = setTimeout(peek, after);
  }

  /** Any sign of life: it is gone at once, and the wait starts again. */
  function stir() {
    if (node) vanish();
    schedule();
  }

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer = { x: e.clientX, y: e.clientY };
    // a hand resting on a trackpad jitters by a pixel; that is still resting
    if (last && Math.hypot(pointer.x - last.x, pointer.y - last.y) < 3) return;
    last = pointer;
    stir();
  }, { passive: true });
  for (const type of ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart', 'focusin', 'resize']) addEventListener(type, stir, { passive: true, capture: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer = null; vanish(); clearTimeout(timer); });
  document.addEventListener('visibilitychange', () => { vanish(); clearTimeout(timer); });
  document.addEventListener('curlew:motion', stir);

  started = {
    get enabled() { return store.enabled; },
    set enabled(value) {
      store.enabled = value;
      if (!value) { vanish(); clearTimeout(timer); }
    },
  };
  return started;
}
