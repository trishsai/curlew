import { createPlayer } from '../core/speech.js';
import { createSpeech } from '../adapters/adapter.js';
import { notice } from '../../shared/loader.js';
import { toast } from '../../shared/ui.js';
import { h, toggle } from './dom.js';

const when = (at) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const empty = (text) => notice(text);

export function mountHistory(ctx, root) {
  let filter = '';
  let playing = null; // the entry being read aloud
  const player = createPlayer(createSpeech(), () => draw());
  const list = h('div', { class: 'box' });
  const rules = h('div', { class: 'box' });
  const search = h('input', { type: 'search', class: 'field search', placeholder: 'Search history', 'aria-label': 'Search history', oninput: (e) => { filter = e.target.value.toLowerCase(); draw(); } });
  const clear = h('button', { type: 'button', class: 'btn small danger', onclick: clearHistory }, 'Clear history');

  function clearHistory() {
    const saved = ctx.memory.history();
    ctx.memory.clearHistory();
    draw();
    toast(`Cleared ${saved.length} ${saved.length === 1 ? 'entry' : 'entries'}`, { action: 'Undo', onAction: () => { for (const e of saved) ctx.memory.restore(e); draw(); } });
  }

  function remove(entry, node) {
    player.stop();
    node.classList.add('leaving');
    setTimeout(() => {
      ctx.memory.forget(entry.at);
      draw();
      toast('Deleted', { action: 'Undo', onAction: () => { ctx.memory.restore(entry); draw(); } });
    }, 140);
  }

  function row(entry) {
    const speaking = playing === entry.at && player.state === 'speaking';
    const node = h('article', { class: 'entry' },
      h('h3', {}, entry.question),
      h('p', {}, entry.answer),
      h('footer', {},
        h('time', { datetime: new Date(entry.at).toISOString() }, `${when(entry.at)} · ${entry.provider}`),
        player.available && h('button', { type: 'button', class: 'btn small ghost', 'data-read': entry.at, onclick: () => {
          if (speaking) return player.stop();
          player.clear();
          playing = entry.at;
          player.play(entry.answer);
        } }, speaking ? 'Stop' : 'Read aloud'),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => ctx.askAgain(entry.question) }, 'Ask again'),
        h('button', { type: 'button', class: 'btn small ghost', 'aria-label': `Delete: ${entry.question}`, onclick: () => remove(entry, node) }, 'Delete')));
    return node;
  }

  function draw() {
    const settings = ctx.memory.settings();
    const all = ctx.memory.history();
    const found = all.filter((e) => `${e.question} ${e.answer}`.toLowerCase().includes(filter));
    search.hidden = all.length < 2;
    clear.hidden = !all.length;
    const focused = document.activeElement?.dataset?.read;
    list.replaceChildren(...(found.length ? found.map(row) : [empty(
      all.length ? 'Nothing matches that search.' : settings.history ? 'Your next answer will appear here.' : 'History is off. Turn it on to keep answers on this device.')]));
    if (focused) list.querySelector(`[data-read="${focused}"]`)?.focus();
    const learned = ctx.memory.rules();
    rules.replaceChildren(...(learned.length ? learned.map((r) => h('div', { class: 'row' },
      h('span', { class: 'grow' }, `“${r.from}” becomes “${r.to}”`),
      h('button', { type: 'button', class: 'btn small ghost', 'aria-label': `Delete the correction for ${r.from}`, onclick: () => { ctx.memory.removeRule(r.from); draw(); } }, 'Delete')))
      : [h('div', { class: 'row' }, h('small', {}, 'No corrections saved.'))]));
  }

  return {
    show() {
      const settings = ctx.memory.settings();
      root.replaceChildren(
        h('div', { class: 'group box' },
          toggle('Keep history on this device', 'Off by default. Up to 50 answers, in this browser only.', settings.history, (on) => { ctx.memory.setSetting('history', on); draw(); }),
          toggle('Suggest my past corrections', 'If you fix a misread word before sending, Curlew offers the fix next time. It does not train the recognizer.', settings.learning, (on) => { ctx.memory.setSetting('learning', on); draw(); })),
        h('section', { class: 'group' }, h('h2', {}, 'Answers'), search, list, h('div', { class: 'actions' }, clear)),
        h('section', { class: 'group' }, h('h2', {}, 'Corrections'), rules));
      draw();
    },
    hide() { player.stop(); },
  };
}
