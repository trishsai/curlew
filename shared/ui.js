// Behaviour for the shared components. No dependencies.
// Popovers use the native Popover API, so outside click, Escape and top-layer stacking come free.

/** Place a popover next to its trigger, keep it on screen, and grow it from the trigger. */
export function place(pop, trigger) {
  const gap = 8;
  const edge = 12;
  const t = trigger.getBoundingClientRect();
  // offset sizes ignore the entrance transform, so placement is stable mid-animation
  const width = pop.offsetWidth;
  const height = pop.offsetHeight;
  const view = document.documentElement;
  // On a narrow phone, menus and island panels become a sheet within reach of the thumb.
  const sheet = view.clientWidth <= 480 && (pop.getAttribute('role') === 'menu' || pop.hasAttribute('data-over'));
  pop.classList.toggle('sheet', sheet);
  if (sheet) {
    pop.style.left = pop.style.top = '';
    pop.style.setProperty('--from', 'inset(100% 0px 0px 0px round 24px)');
    return;
  }
  const below = view.clientHeight - t.bottom - gap - edge;
  const above = t.top - gap - edge;
  // [data-over] panels take their trigger's place and expand from it, like an island.
  const over = pop.hasAttribute('data-over');
  const side = !over && height > below && above > below ? 'top' : 'bottom';
  const alignEnd = t.left + width > view.clientWidth - edge;
  const wanted = over ? t.left + t.width / 2 - width / 2 : alignEnd ? t.right - width : t.left;
  const left = Math.max(edge, Math.min(wanted, view.clientWidth - width - edge));
  const top = over ? Math.max(edge, Math.min(t.top, view.clientHeight - height - edge))
    : side === 'bottom' ? t.bottom + gap : Math.max(edge, t.top - gap - height);
  pop.dataset.side = side;
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  // the trigger's outline in the panel's own coordinates: the shape it opens from and closes into
  const inX = (v) => Math.max(0, Math.min(width, v - left));
  const inY = (v) => Math.max(0, Math.min(height, v - top));
  const x1 = inX(t.left), x2 = inX(t.right);
  const y1 = over ? inY(t.top) : side === 'bottom' ? 0 : height - Math.min(height, t.height);
  const y2 = over ? inY(t.bottom) : side === 'bottom' ? Math.min(height, t.height) : height;
  pop.style.setProperty('--from', `inset(${Math.round(y1)}px ${Math.round(width - x2)}px ${Math.round(height - y2)}px ${Math.round(x1)}px round ${Math.round(t.height / 2)}px)`);
}

// How much of the window an on-screen keyboard covers, so sheets can sit above it.
if (typeof visualViewport !== 'undefined' && visualViewport) {
  const lift = () => document.documentElement.style.setProperty('--kb', `${Math.max(0, Math.round(innerHeight - visualViewport.height - visualViewport.offsetTop))}px`);
  visualViewport.addEventListener('resize', lift);
  visualViewport.addEventListener('scroll', lift);
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function unfold(pop) {
  if (still()) return;
  pop.animate([{ clipPath: pop.style.getPropertyValue('--from') }, { clipPath: 'inset(0px 0px 0px 0px round 18px)' }],
    { duration: 440, easing: getComputedStyle(pop).getPropertyValue('--ease-spring') || 'ease-out' });
  [...pop.children].forEach((child, i) => child.animate([{ opacity: 0, filter: 'blur(5px)', translate: '0 -5px' }, { opacity: 1, filter: 'blur(0px)', translate: '0 0' }],
    { duration: 260, delay: 60 + Math.min(i, 8) * 22, easing: 'ease-out', fill: 'backwards' }));
}

const items = (pop) => [...pop.querySelectorAll('[role^="menuitem"]:not(:disabled), a[href], button:not(:disabled)')];

/** Wire every [data-pop] trigger inside root to the popover it names. */
export function popovers(root = document) {
  for (const trigger of root.querySelectorAll('[data-pop]')) {
    if (trigger.dataset.wired) continue;
    trigger.dataset.wired = '1';
    const pop = document.getElementById(trigger.dataset.pop);
    trigger.setAttribute('popovertarget', pop.id); // native toggle: rapid clicks can't desync it
    trigger.setAttribute('aria-haspopup', pop.getAttribute('role') === 'menu' ? 'menu' : 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    let openedByKeyboard = false;
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') openedByKeyboard = true;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        openedByKeyboard = true;
        pop.showPopover({ source: trigger });
      }
    });
    trigger.addEventListener('pointerdown', () => { openedByKeyboard = false; });
    pop.addEventListener('beforetoggle', (e) => {
      if (e.newState === 'open') pop.dispatchEvent(new CustomEvent('pop:fill', { bubbles: false }));
    });
    pop.addEventListener('toggle', (e) => {
      const open = e.newState === 'open';
      trigger.setAttribute('aria-expanded', String(open && pop.matches(':popover-open')));
      if (open && pop.matches(':popover-open')) {
        place(pop, trigger);
        unfold(pop);
        const list = items(pop);
        const current = list.find((el) => el.getAttribute('aria-checked') === 'true') ?? list[0];
        if (openedByKeyboard || pop.contains(document.activeElement) || document.activeElement === trigger) current?.focus({ preventScroll: true });
      } else if (!open && (pop.contains(document.activeElement) || document.activeElement === document.body)) {
        trigger.focus({ preventScroll: true });
      }
    });
    pop.addEventListener('keydown', (e) => {
      const list = items(pop);
      const at = list.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
      if (to !== undefined && list.length) {
        e.preventDefault();
        list[(to + list.length) % list.length].focus();
      }
      if (e.key === 'Tab') pop.hidePopover();
    });
    const follow = () => {
      if (!trigger.isConnected) { // re-rendered away: stop listening
        removeEventListener('resize', follow);
        removeEventListener('scroll', follow, true);
      } else if (pop.matches(':popover-open')) place(pop, trigger);
    };
    addEventListener('resize', follow);
    addEventListener('scroll', follow, { capture: true, passive: true });
  }
}

/** Segmented control: radios or tabs with one sliding indicator. onChange(value) */
export function segmented(el, onChange = () => {}) {
  const buttons = [...el.querySelectorAll('button')];
  const tabs = el.getAttribute('role') === 'tablist';
  const state = tabs ? 'aria-selected' : 'aria-checked';
  const thumb = el.querySelector('.seg-thumb') ?? el.insertBefore(Object.assign(document.createElement('span'), { className: 'seg-thumb' }), el.firstChild);
  thumb.setAttribute('aria-hidden', 'true');
  const draw = () => {
    const on = buttons.find((b) => b.getAttribute(state) === 'true');
    if (!on) return;
    thumb.style.width = `${on.offsetWidth}px`;
    thumb.style.transform = `translateX(${on.offsetLeft}px)`;
  };
  const set = (value, notify = false) => {
    for (const b of buttons) {
      const on = b.dataset.value === value;
      b.setAttribute(state, String(on));
      b.tabIndex = on ? 0 : -1;
    }
    draw();
    if (notify) onChange(value);
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) set(b.dataset.value, true);
  });
  el.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = buttons.findIndex((b) => b.getAttribute(state) === 'true');
    const next = buttons[(at + step + buttons.length) % buttons.length];
    set(next.dataset.value, true);
    next.focus();
  });
  new ResizeObserver(draw).observe(el);
  set((buttons.find((b) => b.getAttribute(state) === 'true') ?? buttons[0]).dataset.value);
  return { set };
}

/** Copy text and confirm on the button that was pressed. */
export async function copy(button, text, done = 'Copied') {
  const label = button.querySelector('[data-label]') ?? button;
  const rest = button.dataset.rest ?? (button.dataset.rest = label.textContent);
  try {
    await navigator.clipboard.writeText(text);
    label.textContent = done;
  } catch {
    label.textContent = 'Press ⌘C or Ctrl+C';
    const range = document.createRange();
    const source = button.closest('.code')?.querySelector('pre');
    if (source) { range.selectNodeContents(source); getSelection().removeAllRanges(); getSelection().addRange(range); }
  }
  clearTimeout(button.timer);
  button.timer = setTimeout(() => { label.textContent = rest; }, 1600);
}

/** Theme: 'system', 'light' or 'dark', remembered on this device only. */
export const theme = {
  get() {
    try { return localStorage.getItem('curlew.theme') ?? 'system'; } catch { return 'system'; }
  },
  set(value) {
    if (value === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
    try { localStorage.setItem('curlew.theme', value); } catch { /* storage blocked: lasts until reload */ }
  },
};

let toastTimer;
export function toast(message, { action, onAction, timeout = 6000 } = {}) {
  let host = document.querySelector('.toast-host');
  if (!host) {
    host = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toast-host' }));
    host.setAttribute('role', 'status');
  }
  clearTimeout(toastTimer);
  const box = Object.assign(document.createElement('div'), { className: 'toast' });
  box.append(Object.assign(document.createElement('span'), { textContent: message }));
  const close = () => {
    box.classList.add('leaving');
    setTimeout(() => box.remove(), 220);
  };
  if (action) {
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: action });
    button.addEventListener('click', () => { onAction?.(); close(); });
    box.append(button);
  }
  host.replaceChildren(box);
  toastTimer = setTimeout(close, timeout);
}
