import { createSimulator } from './adapters/simulator.js';
import { createWebAppAdapter } from './adapters/webapp.js';
import { createMemory } from './core/memory.js';
import { paginate } from './core/pages.js';
import { createSession } from './core/session.js';

const $ = (id) => document.getElementById(id);
const glasses = new URLSearchParams(location.search).has('glasses');
document.body.classList.toggle('glasses', glasses);

let storage;
try { storage = window.localStorage; } catch { storage = { getItem: () => null, setItem() { throw new Error('blocked'); }, removeItem() {} }; }
const memory = createMemory(storage);
const field = $('composer');
const hardware = glasses ? createWebAppAdapter({ field }) : createSimulator({ field, controls: $('controls') });
const lens = document.querySelector('.lens-app');

async function ask(body, signal) {
  let response;
  try {
    response = await fetch('/api/ask', { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Cannot reach the Curlew server. Is it still running?');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.answer) throw new Error(data?.error?.message ?? 'Something went wrong. Try again.');
  return data;
}

let providers = [];
let pages = [''];
let page = 0;
let speaking = false;
let shown = 'idle';
const session = createSession({ ask, onChange: render });
const providerLabel = (id) => providers.find((p) => p.id === id)?.label ?? id;

function stopSpeaking() {
  speaking = false;
  hardware.speech.stop();
  $('speak').textContent = 'Read aloud';
}

function showPage(n) {
  page = (n + pages.length) % pages.length;
  $('answer').textContent = pages[page];
  $('more').hidden = pages.length < 2;
  $('more').textContent = `More (${page + 1} of ${pages.length})`;
}

function render(state) {
  const changed = state.name !== shown;
  // One history entry while away from idle, so the glasses' system Back returns here.
  if (state.name !== 'idle' && history.state?.curlew !== true) history.pushState({ curlew: true }, '');
  for (const screen of lens.querySelectorAll('[data-screen]')) screen.hidden = screen.dataset.screen !== state.name;
  for (const echo of lens.querySelectorAll('.echo')) echo.textContent = state.text ?? '';
  if (changed) stopSpeaking();

  if (state.name === 'review') {
    if ($('draft').value !== state.text) $('draft').value = state.text;
    $('send').disabled = !state.text.trim();
    $('changes').hidden = state.changes.length === 0;
    $('changes').querySelector('span').textContent = `Suggested from your corrections: ${state.changes.map((c) => `“${c.from}” to “${c.to}”`).join(', ')}.`;
    const provider = $('provider').value;
    $('destination').textContent = provider === 'mock' ? 'Offline simulation. Nothing leaves this computer.' : `Send to ${providerLabel(provider)}. This may cost money.`;
  }
  if (state.name === 'reply') {
    pages = paginate(state.answer);
    showPage(0);
    $('speak').disabled = !hardware.speech.available;
    $('meta').textContent = `${state.provider === 'mock' ? 'Simulated reply, not AI' : `${providerLabel(state.provider)}, ${state.model}`}${state.truncated ? '. Cut short.' : ''}`;
  }
  if (state.name === 'error') $('problem').textContent = state.message;

  if (changed) {
    shown = state.name;
    $('announce').textContent = { idle: '', review: 'Check your question before sending', sending: 'Asking', reply: state.answer, error: state.message }[state.name];
    lens.querySelector(`[data-screen="${state.name}"] [data-focus]`)?.focus({ preventScroll: true });
  }
}

function discard() {
  hardware.clear();
  session.reset();
  if (history.state?.curlew) history.back();
}

function received(recognized) {
  const { text, changes } = memory.suggest(recognized);
  session.receive(recognized, text, changes);
}

hardware.onText(received);
$('review-btn').addEventListener('click', () => received(field.value));
$('draft').addEventListener('input', (e) => session.edit(e.target.value));
$('keep').addEventListener('click', () => {
  const { recognized } = session.state;
  session.reset();
  session.receive(recognized);
});
$('send').addEventListener('click', async () => {
  const { recognized, changes } = session.state;
  await session.confirm($('provider').value);
  const state = session.state;
  if (state.name !== 'reply') return;
  // Learn only from text the person confirmed. A suggestion they typed back over is forgotten.
  for (const c of changes) if (state.text.includes(c.from)) memory.removeRule(c.from.toLowerCase());
  memory.learn(recognized, state.text);
  memory.record({ question: state.text, answer: state.answer, provider: providerLabel(state.provider) });
  renderPrivacy();
});
$('cancel').addEventListener('click', () => session.revise());
$('retry').addEventListener('click', () => session.revise());
for (const button of lens.querySelectorAll('[data-discard]')) button.addEventListener('click', discard);
$('more').addEventListener('click', () => { showPage(page + 1); $('announce').textContent = pages[page]; });
$('speak').addEventListener('click', () => {
  if (speaking) return stopSpeaking();
  speaking = true;
  $('speak').textContent = 'Stop';
  hardware.speech.speak(session.state.answer, {
    onEnd: stopSpeaking,
    onError: () => { if (speaking) { stopSpeaking(); $('meta').textContent = 'Could not read aloud on this device.'; } },
  });
});

// The glasses give no cursor: arrows move focus between the controls on screen; Enter activates.
hardware.onKey((event) => {
  if (event.key === 'Enter' || !lens.contains(event.target)) return;
  if (event.target.tagName === 'TEXTAREA' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return;
  const items = [...lens.querySelectorAll('[data-screen]:not([hidden]) :is(button, textarea)')].filter((el) => !el.disabled && el.offsetParent);
  if (!items.length) return;
  event.preventDefault();
  const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
  const at = items.indexOf(document.activeElement);
  items[(at + step + items.length) % items.length].focus();
});

addEventListener('popstate', () => {
  if (session.state.name === 'idle') return;
  hardware.clear();
  session.reset(); // also cancels a request in flight
});
addEventListener('pagehide', stopSpeaking);

function item(text, label, remove) {
  const li = document.createElement('li');
  const span = document.createElement('span');
  const button = document.createElement('button');
  span.textContent = text;
  button.type = 'button';
  button.className = 'link';
  button.textContent = 'Delete';
  button.setAttribute('aria-label', label);
  button.addEventListener('click', () => { remove(); renderPrivacy(); });
  li.append(span, button);
  return li;
}

function renderPrivacy() {
  const settings = memory.settings();
  $('opt-history').checked = settings.history;
  $('opt-learning').checked = settings.learning;
  $('history').replaceChildren(...memory.history().map((e) =>
    item(`${e.question} → ${e.answer} (${e.provider})`, `Delete question: ${e.question}`, () => memory.forget(e.at))));
  $('rules').replaceChildren(...memory.rules().map((r) =>
    item(`“${r.from}” becomes “${r.to}”`, `Delete correction for ${r.from}`, () => memory.removeRule(r.from))));
}

$('opt-history').addEventListener('change', (e) => { memory.setSetting('history', e.target.checked); renderPrivacy(); });
$('opt-learning').addEventListener('change', (e) => { memory.setSetting('learning', e.target.checked); renderPrivacy(); });
$('erase').addEventListener('click', () => {
  memory.clearAll();
  renderPrivacy();
  $('erased').textContent = 'Saved history, corrections and settings were erased.';
});

function providerNote() {
  const p = providers.find((x) => x.id === $('provider').value);
  $('provider-note').textContent = !p ? '' : p.id === 'mock' ? 'Free. No key needed.'
    : p.ready ? `Model: ${p.model}. API usage is billed to your key.` : 'No key found. See the app README to add one.';
}
$('provider').addEventListener('change', () => { providerNote(); if (session.state.name === 'review') render(session.state); });
fetch('/api/providers').then((r) => r.json()).then((list) => {
  providers = list;
  $('provider').replaceChildren(...list.map((p) => new Option(p.ready ? p.label : `${p.label}, no key`, p.id)));
  providerNote();
}).catch(() => { $('provider-note').textContent = 'Could not load providers. Reload the page.'; });

renderPrivacy();
