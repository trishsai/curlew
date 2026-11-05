// Curlew's loading language: the mark's long bill writes itself and ripples where it touches.
// Every use is tied to a real wait. Appearance is delayed in CSS, so quick work never flashes a loader.
const NS = 'http://www.w3.org/2000/svg';

export const BIRD = '<ellipse class="ripple" cx="52" cy="51" rx="8" ry="3"/><circle class="head" cx="21" cy="25" r="9"/><path class="bill" pathLength="1" d="M24 20C40 16 52 28 52 50"/>';

/** state: loading (writing), done (written once), still (empty), lost (broken, for errors). */
export function bird(state = 'loading', size = 28) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '8 10 54 46');
  svg.setAttribute('width', size);
  svg.setAttribute('height', Math.round(size * 0.85));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `bird ${state}`);
  svg.innerHTML = BIRD; // a constant above, never user text
  return svg;
}

const element = (tag, className, ...children) => {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...children.filter(Boolean));
  return el;
};

/** A wait, announced to screen readers. */
export function loading(text, { size = 40 } = {}) {
  const box = element('div', 'loading', bird('loading', size), element('span', '', text));
  box.setAttribute('role', 'status');
  return box;
}

/** Nothing here yet, or something went wrong. */
export function notice(text, { state = 'still', action, onAction, size = 34 } = {}) {
  const box = element('div', `notice ${state}`, bird(state, size), element('p', '', text));
  if (action) {
    const button = element('button', 'btn small', action);
    button.type = 'button';
    button.addEventListener('click', onAction);
    box.append(button);
  }
  return box;
}

/** Shows the writing bill inside a button while its work is running. */
export function busy(button, on) {
  if (!button) return;
  button.querySelector(':scope > .bird')?.remove();
  button.toggleAttribute('data-busy', on);
  if (on) {
    button.setAttribute('aria-busy', 'true');
    button.prepend(bird('loading', 18));
  } else button.removeAttribute('aria-busy');
}
