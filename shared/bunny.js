// A hidden friend. Leave the mouse still for half a minute and a small bunny hops in, sniffs the
// pointer and pretends to nibble it; move, and it lets go and hops away. It never takes a click,
// never hides or moves the real pointer, and is not announced. Mouse and trackpad only, never under
// reduced motion or while motion is paused, and not while you type or a dialog is open.
// While it is away there is one timer and nothing else.
import { motion } from './fx.js';

const SEEN = 'curlew.bunny.at'; // when it last visited, for this tab
const W = 64;
const H = 55;
const MOUTH = { x: 56, y: 33 }; // where the mouth is drawn when it faces right
const TYPING = 'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"])';

const ART = `<svg viewBox="0 0 72 62" width="${W}" height="${H}">
<g class="tail"><circle class="coat" cx="10" cy="41" r="7"/></g>
<g class="ear ear-far"><path class="far" d="M44 20C35 13 28 3 33 1s14 7 17 17z"/></g>
<g class="hind">
  <ellipse class="coat" cx="29" cy="42" rx="21" ry="16"/>
  <path class="shade" d="M14 49c4 7 22 9 33 2-4 7-12 8-18 8s-13-3-15-10z"/>
  <path class="line" d="M17 49c-1-10 8-16 16-12 7 4 8 12 4 17"/>
  <ellipse class="coat" cx="29" cy="56.500" rx="12" ry="4.200"/>
</g>
<g class="paw"><ellipse class="coat" cx="47" cy="56" rx="6.500" ry="4"/></g>
<g class="head">
  <g class="ear ear-near"><path class="coat" d="M47 19C41 10 39 0 45 0s10 9 9 18z"/><path class="rose soft" d="M47.500 15.500C44.500 10 43.500 4 45.800 4s5 6 5 11.500z"/></g>
  <path class="coat" d="M36 30c0-9 6-15 14-15 7 0 12 4 14 10 4 1.500 6 5 5 9-1 4.500-5 6-8 5.500-2.500 3-6.500 4.500-11 4.500-8 0-14-6-14-14z"/>
  <ellipse class="rose cheek" cx="55" cy="36.500" rx="4.200" ry="2.700"/>
  <g class="eye"><circle class="ink" cx="55" cy="28" r="2.600"/><circle class="glint" cx="56" cy="27" r="0.900"/></g>
  <path class="rose nose" d="M66.200 30.800c2 0 3 1 2 2.200l-1.600 1.500c-.4.400-1 .4-1.400 0l-1.200-1.600c-.8-1.200.200-2.100 2.200-2.100z"/>
  <path class="line" d="M66 35.500c-.5 2.200-2.500 3-4.500 2"/>
</g>
<g class="crumbs"><circle class="crumb" cx="68" cy="36" r="1.700"/><circle class="crumb" cx="67" cy="38" r="1.300"/><circle class="crumb" cx="69" cy="34" r="1.100"/></g>
</svg>`;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const spot = (p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;

/** Sits or stands for a while; returns early when the signal says so. */
const wait = (ms, signal) => new Promise((done) => {
  if (signal.aborted) return done();
  const timer = setTimeout(done, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); done(); }, { once: true });
});

/** How much reading or clicking would sit under the bunny here. */
function crowding(at) {
  let cost = 0;
  for (const fx of [0.2, 0.5, 0.8]) for (const fy of [0.25, 0.6, 0.9]) {
    const el = document.elementFromPoint(at.x + W * fx, at.y + H * fy);
    if (!el) continue;
    if (el.closest('a, button, input, textarea, summary, [role="button"]')) cost += 3;
    else if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) cost += 1;
  }
  return cost;
}

/** Beside the pointer, mouth to the arrow, on whichever side covers less. */
function nibblingPlace({ x, y }) {
  const sides = [
    { face: 'right', want: { x: x - MOUTH.x + 1, y: y - MOUTH.y + 9 } },
    { face: 'left', want: { x: x + 3, y: y - MOUTH.y + 11 } }, // the arrow leans right of its tip
  ];
  for (const side of sides) {
    side.at = { x: clamp(side.want.x, 2, innerWidth - W - 2), y: clamp(side.want.y, 2, innerHeight - H - 2) };
    side.cost = crowding(side.at) + Math.hypot(side.at.x - side.want.x, side.at.y - side.want.y) / 3;
  }
  const nearer = x < innerWidth / 2 ? 0 : 1; // the shorter walk in breaks a tie
  return sides[nearer].cost <= sides[1 - nearer].cost ? sides[nearer] : sides[1 - nearer];
}

let started = false;

export function startBunny() {
  if (started) return;
  started = true;
  // The overrides exist so a test does not have to wait minutes.
  const { idle = 30_000, cooldown = 4 * 60_000, stay = 6000 } = globalThis.CURLEW_BUNNY ?? {};
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pointing = matchMedia('(hover: hover) and (pointer: fine)');
  let timer = 0;
  let visit = null;
  let pointer = null; // where the mouse is, or null when it is outside the window
  let last = null;

  const blocked = () => calm.matches || !pointing.matches || !motion.on || document.hidden
    || document.activeElement?.matches?.(TYPING) || document.querySelector('dialog[open], [popover]:popover-open');
  const lastSeen = () => { try { return Number(sessionStorage.getItem(SEEN)) || 0; } catch { return 0; } };
  const remember = () => { try { sessionStorage.setItem(SEEN, String(Date.now())); } catch { /* private mode */ } };

  function schedule(after = idle) {
    clearTimeout(timer);
    timer = setTimeout(arrive, after);
  }

  // ---------- movement: each hop crouches, leaps and lands, on the compositor ----------
  const face = (v, side) => { v.node.dataset.face = side; };
  const phase = (v, name) => { v.node.dataset.phase = name; };

  async function hop(v, to, ms, lift, signal) {
    const from = v.at;
    const top = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - lift };
    const move = v.node.animate([
      { translate: spot(from), scale: '1 1' },
      { translate: spot(from), scale: '1.14 0.84', offset: 0.16 },
      { translate: spot(top), scale: '0.93 1.09', offset: 0.5 },
      { translate: spot(to), scale: '1.13 0.86', offset: 0.86 },
      { translate: spot(to), scale: '1 1' },
    ], { duration: ms, easing: 'cubic-bezier(.3,.4,.6,1)' });
    const swing = (selector, deg) => v.node.querySelector(selector).animate(
      [{ rotate: '0deg' }, { rotate: '0deg', offset: 0.16 }, { rotate: `${deg}deg`, offset: 0.5 }, { rotate: '0deg', offset: 0.86 }, { rotate: '0deg' }], { duration: ms });
    swing('.hind', -12);
    swing('.paw', 24);
    swing('.ear-near', -26);
    swing('.ear-far', -20);
    await move.finished.catch(() => {});
    if (signal.aborted) return;
    v.at = to;
    v.node.style.translate = spot(to);
  }

  async function travel(v, to, stride, ms, signal) {
    const from = v.at;
    const hops = clamp(Math.round(Math.hypot(to.x - from.x, to.y - from.y) / stride), 1, 8);
    face(v, to.x < from.x ? 'left' : 'right');
    for (let i = 1; i <= hops && !signal.aborted; i++) {
      await hop(v, { x: from.x + ((to.x - from.x) * i) / hops, y: from.y + ((to.y - from.y) * i) / hops }, ms, 18, signal);
      if (i < hops) await wait(60, signal);
    }
  }

  function vanish() {
    if (!visit) return;
    visit.stop.abort();
    visit.node.remove();
    visit = null;
  }

  const exitFrom = (at) => ({ x: at.x + W / 2 < innerWidth / 2 ? -W - 12 : innerWidth + 12, y: at.y });

  async function arrive() {
    if (visit) return;
    if (!pointer || blocked()) return schedule();
    const rest = lastSeen() + cooldown - Date.now();
    if (rest > 0) return schedule(rest + 50);
    remember();

    const goal = nibblingPlace(pointer);
    const node = document.createElement('div');
    node.className = 'bunny';
    node.setAttribute('aria-hidden', 'true');
    node.innerHTML = ART; // a constant, not page or user text
    const start = { x: goal.face === 'right' ? -W - 12 : innerWidth + 12, y: clamp(goal.at.y + 30, 2, innerHeight - H - 2) };
    const v = { node, at: start, stop: new AbortController(), fled: false };
    visit = v;
    node.style.translate = spot(start);
    document.body.append(node);
    const { signal } = v.stop;

    phase(v, 'arriving');
    await travel(v, goal.at, 100, 370, signal);
    if (signal.aborted) return; // the mouse moved: flee() has it now
    face(v, goal.face);
    for (const [name, ms] of [['sniffing', 1500], ['nibbling', 2900], ['sitting', stay]]) {
      phase(v, name);
      await wait(ms, signal);
      if (signal.aborted) return;
    }
    // Content, it wanders off on its own.
    phase(v, 'leaving');
    await travel(v, exitFrom(v.at), 100, 380, signal);
    if (visit === v && !signal.aborted) { vanish(); schedule(cooldown); }
  }

  /** The mouse moved: let go at once, start, and hop away. */
  async function flee() {
    const v = visit;
    if (!v || v.fled) return;
    v.fled = true;
    const [x, y = 0] = getComputedStyle(v.node).translate.split(' ').map(parseFloat); // where it is this instant
    v.stop.abort();
    for (const a of v.node.getAnimations({ subtree: true })) a.cancel();
    if (Number.isFinite(x)) v.at = { x, y };
    v.node.style.translate = spot(v.at);
    v.stop = new AbortController();
    const { signal } = v.stop;
    phase(v, 'startled');
    await hop(v, v.at, 250, 20, signal);
    if (signal.aborted) return;
    phase(v, 'leaving');
    await travel(v, exitFrom(v.at), 130, 270, signal);
    if (visit === v) vanish();
  }

  /** Any sign of life sends it off and starts the wait again. */
  function stir() {
    flee();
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
  document.documentElement.addEventListener('pointerleave', () => { pointer = null; last = null; flee(); clearTimeout(timer); });
  document.addEventListener('visibilitychange', () => { vanish(); clearTimeout(timer); if (!document.hidden) schedule(); });
  document.addEventListener('curlew:motion', () => { if (!motion.on) vanish(); schedule(); });
}
