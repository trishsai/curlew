// The parts that respond to you: springs, light under the pointer, magnetic pull, card tilt, a bubble
// that glides between choices, dock magnification, camera focus brackets and the sky's parallax.
// Delegated, so content added later works too.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const hovers = matchMedia('(hover: hover) and (pointer: fine)');

// Ambient motion can be paused, separately from the system's reduced-motion setting.
const KEY = 'curlew.motion';
let paused = false;
try { paused = localStorage.getItem(KEY) === 'off'; } catch { /* storage blocked */ }
const announce = () => document.dispatchEvent(new Event('curlew:motion'));
export const motion = {
  get on() { return !paused && !calm.matches; },
  get paused() { return paused; },
  set paused(value) {
    paused = value;
    document.documentElement.dataset.motion = value ? 'off' : 'on';
    try { localStorage.setItem(KEY, value ? 'off' : 'on'); } catch { /* lasts until reload */ }
    announce();
  },
};
if (paused) document.documentElement.dataset.motion = 'off';
calm.addEventListener('change', announce);

// Ambient motion also rests once nothing has happened for a few seconds, and carries on from the same
// place at the next sign of life, so a page left open costs the processor next to nothing.
const REST_AFTER = 5000;
let restTimer = 0;
let restedAt = 0; // when the current rest began
let rested = 0; // time spent resting so far
motion.resting = false;
/** The clock ambient motion is drawn from. It stands still during a rest, so nothing jumps afterwards. */
motion.time = (now = performance.now()) => (motion.resting ? restedAt : now) - rested;
function setResting(value) {
  if (value === motion.resting) return;
  if (value) restedAt = performance.now();
  else rested += performance.now() - restedAt;
  motion.resting = value;
  document.documentElement.toggleAttribute('data-rest', value);
  document.dispatchEvent(new Event('curlew:rest'));
}
function stir() {
  setResting(false);
  clearTimeout(restTimer);
  restTimer = setTimeout(() => setResting(true), REST_AFTER);
}
for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart', 'focusin', 'resize']) addEventListener(type, stir, { passive: true, capture: true });
document.addEventListener('visibilitychange', stir);
stir();

/** Runs `work` once per frame with the newest event, however fast the mouse reports. */
function perFrame(work) {
  let latest = null;
  let queued = false;
  const run = () => { queued = false; if (latest) work(latest); };
  const handler = (e) => {
    latest = e;
    if (!queued) { queued = true; requestAnimationFrame(run); }
  };
  handler.cancel = () => { latest = null; };
  return handler;
}

// One frame loop for every spring.
const moving = new Set();
let last = 0;
function frame(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000 || 1 / 60);
  last = now;
  for (const s of moving) if (s.step(dt)) moving.delete(s);
  if (moving.size) requestAnimationFrame(frame);
  else last = 0;
}

/** A damped spring toward a target. Retargeting keeps the current velocity, so it never jerks. */
export function spring(update, { stiffness = 280, damping = 22, value = 0 } = {}) {
  const s = {
    x: value, v: 0, target: value,
    step(dt) {
      for (let i = 0, n = Math.ceil(dt * 120); i < n; i++) {
        const h = dt / n;
        s.v += (-stiffness * (s.x - s.target) - damping * s.v) * h;
        s.x += s.v * h;
      }
      const done = Math.abs(s.v) < 0.02 && Math.abs(s.x - s.target) < 0.002;
      if (done) { s.x = s.target; s.v = 0; }
      update(s.x, done);
      return done;
    },
    set(target) {
      if (calm.matches) return s.jump(target);
      s.target = target;
      if (!moving.size) requestAnimationFrame(frame);
      moving.add(s);
    },
    jump(to) { s.x = s.target = to; s.v = 0; moving.delete(s); update(to, true); },
  };
  return s;
}

const LIT = '.btn, .menu-item, [data-lit], [data-tilt]';
const FOCUSABLE = '.btn, [data-af], .rail-link, .tabbar > *, summary, .switch input';

function brackets() {
  const box = document.createElement('div');
  box.className = 'af';
  box.setAttribute('aria-hidden', 'true');
  box.append(...[0, 1, 2, 3].map(() => document.createElement('i')));
  let target = null;
  let settling = 4;
  const draw = () => {
    box.style.translate = `${x.x}px ${y.x}px`;
    box.style.width = `${w.x}px`;
    box.style.height = `${h.x}px`;
  };
  const make = () => spring((_, done) => {
    draw();
    if (done && --settling === 0 && target) box.classList.add('locked'); // focus found
  }, { stiffness: 520, damping: 36 });
  const x = make(), y = make(), w = make(), h = make();

  const show = (el, keyboard = false) => {
    if (el === target) return;
    const host = el.closest('dialog, [popover]') ?? document.body; // stay above top-layer content
    if (box.parentElement !== host) host.append(box);
    const first = !target;
    target = el;
    box.classList.remove('locked');
    box.classList.add('on');
    fit(first && !keyboard ? 14 : 0);
  };
  // `from` starts the brackets a little wide, so they close in on a new subject.
  const fit = (from = 0) => {
    if (!target) return;
    if (!target.isConnected || !target.getClientRects().length) return hide();
    const r = target.getBoundingClientRect();
    const host = box.parentElement;
    // a transformed or filtered host moves the origin of fixed children
    const base = host === document.body ? { left: 0, top: 0 } : host.getBoundingClientRect();
    const pad = 5;
    const to = [r.left - base.left - pad, r.top - base.top - pad, r.width + pad * 2, r.height + pad * 2];
    settling = 4;
    [x, y, w, h].forEach((s, i) => {
      if (from) s.jump(to[i] + (i < 2 ? -from : from * 2));
      s.set(to[i]);
    });
  };
  const hide = () => { target = null; box.classList.remove('on', 'locked'); };

  addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const el = e.target.closest?.(FOCUSABLE);
    if (el && !el.disabled) show(el);
    else if (target && !target.contains(e.target)) hide();
  }, { passive: true });
  addEventListener('focusin', (e) => {
    const el = e.target.closest?.(FOCUSABLE);
    if (el && e.target.matches(':focus-visible')) show(el, true);
  });
  addEventListener('focusout', () => { if (target && !target.matches(':hover')) hide(); });
  addEventListener('pointerdown', () => { box.classList.remove('locked'); requestAnimationFrame(() => fit()); }, { passive: true });
  addEventListener('scroll', hide, { capture: true, passive: true });
  addEventListener('resize', hide);
  addEventListener('hashchange', hide);
  addEventListener('click', () => setTimeout(() => fit(), 60), { passive: true }); // the subject may have moved
}

function pointerLight() {
  let magnet = null;
  let tilted = null;
  const state = new WeakMap();
  const springsFor = (el, names, apply) => {
    let s = state.get(el);
    if (!s) {
      const values = {};
      s = Object.fromEntries(names.map((n) => [n, spring((v) => { values[n] = v; apply(el, values); }, { stiffness: 320, damping: 20 })]));
      state.set(el, s);
    }
    return s;
  };
  const pull = (el, tx, ty) => {
    const s = springsFor(el, ['tx', 'ty'], (node, v) => {
      node.style.setProperty('--tx', `${v.tx ?? 0}px`);
      node.style.setProperty('--ty', `${v.ty ?? 0}px`);
    });
    s.tx.set(tx);
    s.ty.set(ty);
  };
  const lean = (el, rx, ry) => {
    const s = springsFor(el, ['rx', 'ry'], (node, v) => {
      node.style.transform = v.rx || v.ry ? `perspective(900px) rotateX(${v.rx ?? 0}deg) rotateY(${v.ry ?? 0}deg)` : '';
    });
    s.rx.set(rx);
    s.ry.set(ry);
  };

  const follow = perFrame((e) => {
    const nx = e.clientX / innerWidth - 0.5;
    const ny = e.clientY / innerHeight - 0.5;
    const sky = document.querySelector('.sky');
    if (sky && hovers.matches && motion.on) {
      sky.style.setProperty('--px', nx.toFixed(3));
      sky.style.setProperty('--py', ny.toFixed(3));
    }

    const lit = e.target.closest?.(LIT);
    if (lit) {
      const r = lit.getBoundingClientRect();
      lit.style.setProperty('--mx', `${e.clientX - r.left}px`);
      lit.style.setProperty('--my', `${e.clientY - r.top}px`);
    }
    if (!hovers.matches || calm.matches) return;

    const near = e.target.closest?.('.btn.primary, [data-magnetic]');
    if (magnet && magnet !== near) pull(magnet, 0, 0);
    magnet = near && !near.disabled ? near : null;
    if (magnet) {
      const r = magnet.getBoundingClientRect();
      pull(magnet, (e.clientX - r.left - r.width / 2) * 0.16, (e.clientY - r.top - r.height / 2) * 0.28);
    }

    const card = e.target.closest?.('[data-tilt]');
    if (tilted && tilted !== card) lean(tilted, 0, 0);
    tilted = card;
    if (card) {
      const r = card.getBoundingClientRect();
      const max = Number(card.dataset.tilt) || 5;
      lean(card, -((e.clientY - r.top) / r.height - 0.5) * max, ((e.clientX - r.left) / r.width - 0.5) * max);
    }
  });
  addEventListener('pointermove', follow, { passive: true });

  document.documentElement.addEventListener('pointerleave', () => {
    follow.cancel();
    if (magnet) pull(magnet, 0, 0);
    if (tilted) lean(tilted, 0, 0);
    magnet = tilted = null;
  });
}

// A soft bubble that slides to whichever choice the pointer or the keyboard is on.
function glide() {
  const bubbles = new WeakMap();
  const to = (box, el) => {
    let b = bubbles.get(box);
    if (!b) {
      const node = document.createElement('span');
      node.className = 'glide';
      node.setAttribute('aria-hidden', 'true');
      box.prepend(node);
      const at = { x: 0, y: 0, w: 0, h: 0 };
      const draw = () => {
        node.style.translate = `${at.x}px ${at.y}px`;
        node.style.width = `${at.w}px`;
        node.style.height = `${at.h}px`;
      };
      const springs = Object.fromEntries(Object.keys(at).map((k) => [k, spring((v) => { at[k] = v; draw(); }, { stiffness: 420, damping: 32 })]));
      b = { node, springs };
      bubbles.set(box, b);
    }
    const outer = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const next = { x: r.left - outer.left + box.scrollLeft, y: r.top - outer.top + box.scrollTop, w: r.width, h: r.height };
    const fresh = !b.node.classList.contains('on');
    for (const [k, v] of Object.entries(next)) fresh ? b.springs[k].jump(v) : b.springs[k].set(v);
    b.node.classList.add('on');
  };
  const off = (box) => bubbles.get(box)?.node.classList.remove('on');
  const enter = (e) => {
    const box = e.target.closest?.('[data-glide]');
    const el = box && e.target.closest('a, button');
    if (el && box.contains(el)) to(box, el);
  };
  const leave = (e) => {
    const box = e.target.closest?.('[data-glide]');
    if (box && !box.contains(e.relatedTarget)) off(box);
  };
  addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') enter(e); }, { passive: true });
  addEventListener('pointerout', leave, { passive: true });
  addEventListener('focusin', (e) => { if (e.target.matches?.(':focus-visible')) enter(e); });
  addEventListener('focusout', leave);
}

// Dock magnification: items grow with proximity, from their base, and never move away from the pointer.
function dock() {
  let open = null;
  const rest = () => {
    for (const item of open?.children ?? []) item.style.removeProperty('--mag');
    open = null;
  };
  const follow = perFrame((e) => {
    const box = hovers.matches && !calm.matches ? e.target.closest?.('[data-dock]') : null;
    if (open && open !== box) rest();
    if (!box) return;
    open = box;
    const upright = box.dataset.dock === 'y';
    for (const item of box.children) {
      if (item.classList.contains('glide')) continue;
      const r = item.getBoundingClientRect();
      const away = upright ? e.clientY - r.top - r.height / 2 : e.clientX - r.left - r.width / 2;
      const near = Math.max(0, 1 - Math.abs(away) / 110);
      item.style.setProperty('--mag', (1 + near * near * 0.14).toFixed(3));
    }
  });
  addEventListener('pointermove', follow, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { follow.cancel(); rest(); });
}

let started = false;
export function startFx() {
  if (started) return;
  started = true;
  brackets();
  pointerLight();
  glide();
  dock();
}
