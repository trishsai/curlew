import { SAMPLES } from '../adapters/simulator.js';
import { h } from './dom.js';

export function mountSimulator(ctx, root) {
  let frame = null;
  const send = (type, value) => frame?.contentWindow?.postMessage({ curlew: 'sim', type, value }, location.origin);

  function build() {
    frame = h('iframe', { src: 'glasses.html?sim=1', title: 'Simulated glasses display' });
    const stage = h('div', { class: 'sim-stage' }, frame);
    new ResizeObserver(([entry]) => { frame.style.transform = `scale(${entry.contentRect.width / 600})`; }).observe(stage);

    const text = h('input', { type: 'text', class: 'field', maxlength: '500', placeholder: 'What the composer heard', 'aria-label': 'Composer text' });
    const key = (name, label, glyph) => h('button', { type: 'button', class: 'btn', 'data-key': name, 'aria-label': label, onclick: () => send('key', name) }, glyph);

    root.replaceChildren(
      h('p', { class: 'lead' }, 'A simulator. No glasses or band are connected, and nothing here reads your hand.'),
      h('div', { class: 'sim' }, stage, h('div', { class: 'sim-controls' },
        h('section', {}, h('h2', {}, 'Composer'), h('p', { class: 'hint' }, 'Stands in for handwriting: it commits text into the field, mistakes and all.'),
          h('form', { class: 'sim-compose', onsubmit: (e) => { e.preventDefault(); if (text.value.trim()) send('commit', text.value); text.value = ''; } },
            text, h('button', { type: 'submit', class: 'btn' }, 'Commit')),
          h('div', { class: 'sim-samples' }, SAMPLES.map((s) => h('button', { type: 'button', class: 'btn small', 'data-sample-text': s.text, onclick: () => send('commit', s.text) }, s.label)))),
        h('section', {}, h('h2', {}, 'Band'), h('p', { class: 'hint' }, 'The keys Meta documents, plus system Back.'),
          h('div', { class: 'dpad' }, key('ArrowUp', 'Up', '↑'), key('ArrowLeft', 'Left', '←'), key('Enter', 'Select', '●'), key('ArrowRight', 'Right', '→'), key('ArrowDown', 'Down', '↓')),
          h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => send('back') }, 'Back'))))));
  }

  return { show() { if (!frame) build(); } };
}
