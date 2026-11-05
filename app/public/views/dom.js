// Small DOM builder. Text always goes in as text nodes, never as HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  el.append(...children.flat().filter((c) => c !== undefined && c !== null && c !== false));
  return el;
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

export function toggle(label, note, checked, onChange) {
  const input = h('input', { type: 'checkbox', role: 'switch', onchange: (e) => onChange(e.target.checked) });
  input.checked = checked;
  return h('label', { class: 'switch' }, h('span', {}, label, note && h('small', {}, note)), input);
}

// The read-aloud button for each state of core/speech.js: its name, icon and the words beside it.
export const PLAYER = {
  idle: { name: 'Read aloud', icon: 'play', label: 'Read aloud' },
  speaking: { name: 'Stop', icon: 'stop', label: 'Speaking' },
  done: { name: 'Replay', icon: 'replay', label: 'Replay' },
  blocked: { name: 'Tap to play', icon: 'play', label: 'Tap to play' },
  moved: { name: 'Play again', icon: 'replay', label: 'Sound output changed. Play again' },
  error: { name: 'Read aloud', icon: 'play', label: 'This device could not read it aloud' },
};

export const STATUS = {
  ready: ['Ready', 'ok'], needs_key: ['Needs a key', 'warn'], not_running: ['Not running', 'warn'],
  no_model: ['No model installed', 'warn'], off: ['Off', ''], disconnected: ['Not connected', ''],
  plan_off: ['Plan use not enabled', 'warn'], unavailable: ['Needs your computer', ''],
};
