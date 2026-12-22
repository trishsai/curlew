import { createKeyboardAdapter } from '../adapters/keyboard.js';
import { MAX_PROMPT } from '../core/limits.js';
import { createSession } from '../core/session.js';
import { createPlayer } from '../core/speech.js';
import { PROVIDERS } from '../providers/info.js';
import { motion } from '../../shared/fx.js';
import { liquid } from '../../shared/liquid.js';
import { copy } from '../../shared/ui.js';

const $ = (id) => document.getElementById(id);
const FIXABLE = ['no_key', 'auth', 'auth_expired', 'ollama_down', 'no_model', 'unavailable', 'unpaired'];

export function mountAsk(ctx) {
  const view = document.querySelector('[data-view="ask"]');
  const field = $('composer');
  const draft = $('draft');
  const adapter = createKeyboardAdapter({ form: $('compose'), field });
  const player = createPlayer(adapter.speech, renderPlayer);
  let shown = 'idle';
  let pending = []; // corrections offered for the question being sent

  const session = createSession({
    onChange: render,
    async ask(body, signal) {
      const started = performance.now();
      try {
        const result = await ctx.client.ask(body, signal);
        ctx.log({ provider: body.provider, ok: true, ms: Math.round(performance.now() - started) });
        return result;
      } catch (error) {
        ctx.log({ provider: body.provider, ok: false, code: signal.aborted ? 'cancelled' : error.code, ms: Math.round(performance.now() - started) });
        throw error;
      }
    },
  });

  for (let i = 0; i < 18; i++) view.querySelector('.wave').append(document.createElement('i'));

  const label = (id) => PROVIDERS[id]?.short ?? id;
  const focusEnd = (el) => { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); };

  // The dusk pours into the lens: the same liquid as the website's opening, on a smaller stage.
  function pour(lens) {
    const pool = lens.querySelector('.pool');
    pool.style.clipPath = '';
    if (!motion.on || !CSS.supports('clip-path', 'path(evenodd, "M0 0H1V1Z")')) return;
    const started = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - started) / 760);
      if (t >= 1 || !lens.offsetWidth) { pool.style.clipPath = ''; return; }
      const eased = 0.18 + 0.82 * (1 - (1 - t) ** 2);
      pool.style.clipPath = `path(evenodd, "${liquid(eased, lens.offsetWidth, lens.offsetHeight)}")`;
      requestAnimationFrame(step);
    };
    step(started);
  }

  // Words arrive one after another. The text itself is unchanged for copying and screen readers.
  function write(el, text) {
    let i = 0;
    el.replaceChildren(...text.split(/(\s+)/).map((part) => {
      if (!part.trim()) return part;
      const span = document.createElement('span');
      span.textContent = part;
      span.style.setProperty('--i', Math.min(i++, 40));
      return span;
    }));
  }

  function composerState() {
    const n = field.value.length;
    $('review-btn').disabled = !field.value.trim();
    $('count').textContent = n > MAX_PROMPT - 80 ? `${MAX_PROMPT - n} characters left` : '';
  }

  function destination(state) {
    const id = ctx.provider();
    const info = PROVIDERS[id];
    const current = ctx.providers().find((p) => p.id === id);
    const ready = Boolean(current?.ready);
    const note = $('destination');
    note.className = `destination${!ready || info.paid ? ' warn' : ''}`;
    const strong = (text) => Object.assign(document.createElement('strong'), { textContent: text });
    if (!ready) {
      const link = Object.assign(document.createElement('a'), { href: '#/providers', textContent: 'Set it up' });
      note.replaceChildren(`${info.label} isn’t ready. `, link, ' or pick another above.');
    } else if (info.paid) {
      note.replaceChildren(`Sends to ${info.label}. ${info.billing}`);
    } else if (id === 'mock') {
      note.replaceChildren('A simulated reply, not AI. Nothing leaves this device.');
    } else {
      note.replaceChildren('Goes to ', strong('Ollama on your computer'), '. It does not leave it.');
    }
    $('send').disabled = !ready || !state.text.trim();
    $('send').textContent = id === 'mock' ? 'Send' : `Send to ${label(id)}`;
  }

  function render(state) {
    const changed = state.name !== shown;
    for (const el of view.querySelectorAll('[data-state]')) el.hidden = el.dataset.state !== state.name;
    for (const el of view.querySelectorAll('.echo')) el.textContent = state.text ?? '';

    const last = state.thread?.at(-1);
    $('context').hidden = !(state.name === 'idle' && last);
    $('context-text').textContent = last?.q ?? '';
    $('prompt').textContent = last ? 'Ask a follow-up' : 'What do you want to ask?';

    if (state.name === 'review') {
      if (draft.value !== state.text) draft.value = state.text;
      $('changes').hidden = state.changes.length === 0;
      $('changes-text').textContent = `Fixed from your corrections: ${state.changes.map((c) => `“${c.from}” → “${c.to}”`).join(', ')}.`;
      destination(state);
    }
    if (state.name === 'sending') $('waiting').textContent = state.provider === 'mock' ? 'Asking the simulator' : `Asking ${label(state.provider)}`;
    if (state.name === 'error') {
      $('problem').textContent = state.message;
      $('fix').hidden = !FIXABLE.includes(state.code);
    }
    if (state.name === 'reply' && changed) {
      write($('answer'), state.answer);
      $('meta').textContent = state.provider === 'mock' ? 'Simulated reply, not AI' : `${label(state.provider)} · ${state.model}${state.truncated ? ' · cut short' : ''}`;
      $('speak').disabled = !player.available;
      record(state);
    }
    if (!changed) return;
    shown = state.name;
    player.clear();
    $('announce').textContent = { idle: '', review: 'Check your question before sending', sending: 'Asking', reply: 'Answer ready', error: state.message }[state.name];
    if (view.hidden) return;
    if (state.name === 'sending') pour(view.querySelector('[data-state="sending"] .lens'));
    if (state.name === 'review') focusEnd(draft);
    if (state.name === 'sending') $('cancel').focus({ preventScroll: true });
    if (state.name === 'reply') $('answer').focus({ preventScroll: true });
    if (state.name === 'error') $('retry').focus({ preventScroll: true });
  }

  function record(state) {
    for (const c of pending) if (state.text.includes(c.from)) ctx.memory.removeRule(c.from.toLowerCase());
    pending = [];
    ctx.memory.learn(state.recognized, state.text);
    ctx.memory.record({ question: state.text, answer: state.answer, provider: label(state.provider) });
  }

  function renderPlayer(state) {
    $('player').classList.toggle('speaking', state === 'speaking');
    const [name, glyph] = { idle: ['Read aloud', 'play'], speaking: ['Stop', 'stop'], done: ['Replay', 'replay'], error: ['Read aloud', 'play'] }[state];
    $('speak').setAttribute('aria-label', name);
    $('speak').querySelector('use').setAttribute('href', `#i-${glyph}`);
    $('player-label').textContent = state === 'speaking' ? 'Speaking' : state === 'error' ? 'This device could not read it aloud' : name;
    if (!player.available) $('player-label').textContent = 'Read aloud isn’t available in this browser';
  }

  function receive(text) {
    const value = text.trim();
    if (!value) return;
    const suggestion = ctx.memory.suggest(value);
    session.receive(value, suggestion.text, suggestion.changes);
  }

  function discard() {
    adapter.clear();
    session.reset();
    composerState();
    focusEnd(field);
  }

  async function send() {
    if ($('send').disabled) return;
    pending = session.state.changes ?? [];
    const id = ctx.provider();
    await session.confirm(id, id === 'mock' ? undefined : ctx.model(id));
  }

  adapter.onText(receive);
  field.addEventListener('input', composerState);
  for (const sample of view.querySelectorAll('[data-sample]')) sample.addEventListener('click', () => receive(sample.dataset.sample));
  draft.addEventListener('input', () => { session.edit(draft.value); });
  draft.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); });
  $('keep').addEventListener('click', () => {
    const { recognized } = session.state;
    session.rewrite();
    session.receive(recognized);
  });
  $('send').addEventListener('click', send);
  $('cancel').addEventListener('click', () => session.revise());
  $('retry').addEventListener('click', () => session.retry());
  $('revise').addEventListener('click', () => session.revise());
  $('follow').addEventListener('click', () => {
    adapter.clear();
    session.followUp();
    composerState();
    focusEnd(field);
  });
  $('drop-context').addEventListener('click', () => { session.dropContext(); field.focus(); });
  $('copy').addEventListener('click', (e) => copy(e.currentTarget, session.state.answer));
  $('speak').addEventListener('click', () => player.toggle(session.state.answer));
  for (const button of view.querySelectorAll('[data-discard]')) button.addEventListener('click', discard);
  view.addEventListener('keydown', (e) => { if (e.key === 'Escape' && session.state.name === 'sending') session.revise(); });
  addEventListener('pagehide', () => player.stop());
  composerState();
  renderPlayer('idle');

  return {
    show() { if (session.state.name === 'review') render(session.state); },
    hide() { player.stop(); },
    refresh() { if (session.state.name === 'review') destination(session.state); },
    ask(text) {
      session.reset();
      adapter.clear();
      receive(text);
    },
    reset: discard,
  };
}
