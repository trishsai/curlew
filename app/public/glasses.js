// The glasses view. Text arrives from the system composer; the band's pinches and swipes arrive as
// Enter and arrow keys; system Back arrives as history.back(). Nothing is sent before "Send".
import { createWebAppAdapter } from './adapters/webapp.js';
import { LABELS, createClient, createPrefs, safeStorage } from './client.js';
import { paginate } from './core/pages.js';
import { createSession } from './core/session.js';
import { createPlayer } from './core/speech.js';

const $ = (id) => document.getElementById(id);
const sim = new URLSearchParams(location.search).has('sim');
const prefs = createPrefs(safeStorage());
const hosted = document.querySelector('meta[name="curlew-mode"]')?.content === 'hosted';

const field = $('composer');
const hardware = sim
  ? (await import('./adapters/simulator.js')).createSimulator({ field })
  : createWebAppAdapter({ field });
$('sim-badge').hidden = !sim;

const client = await createClient({ prefs, hosted });
const session = createSession({ ask: (body, signal) => client.ask(body, signal), onChange: render });
const player = createPlayer(hardware.speech, renderSpeech);

let providers = [];
let provider = prefs.get('provider', 'mock');
let pages = [''];
let page = 0;
let shown = null;

const ready = () => providers.filter((p) => p.ready);
const chosen = () => providers.find((p) => p.id === provider);
const model = () => prefs.get('models', {})[provider];

function screen(name) {
  for (const el of document.querySelectorAll('[data-screen]')) el.hidden = el.dataset.screen !== name;
  if (name === shown) return;
  shown = name;
  const el = document.querySelector(`[data-screen="${name}"]`);
  el.querySelector('[data-focus]')?.focus({ preventScroll: true });
}

function renderProvider() {
  const p = chosen();
  $('provider').textContent = p?.ready ? LABELS[provider] : `${LABELS[provider] ?? 'Provider'}: not set up`;
  $('provider').setAttribute('aria-label', `Who answers: ${$('provider').textContent}. Select to change.`);
  $('where').textContent = provider === 'mock' ? 'Curlew, simulated replies' : `Curlew, ${LABELS[provider]}`;
}

function renderSpeech(state) {
  $('speak').textContent = state === 'speaking' ? 'Stop' : state === 'done' ? 'Replay' : 'Read aloud';
  if (state === 'error') $('meta').textContent = 'This device could not read it aloud.';
}

function showPage(n) {
  page = (n + pages.length) % pages.length;
  $('answer').textContent = pages[page];
  $('more').hidden = pages.length < 2;
  $('more').textContent = `More ${page + 1}/${pages.length}`;
}

function render(state) {
  // One history entry while away from idle, so system Back returns to the start.
  if (state.name !== 'idle' && history.state?.curlew !== true) history.pushState({ curlew: true }, '');
  const changed = shown !== state.name;
  for (const el of document.querySelectorAll('.echo')) el.textContent = state.text ?? '';

  if (state.name === 'idle') {
    const last = state.thread?.at(-1);
    $('context').hidden = !last;
    $('context').textContent = last ? `Following up on: ${last.q}` : '';
    $('prompt').textContent = last ? 'Ask a follow-up' : 'Ask a question';
  }
  if (state.name === 'review') {
    const ok = chosen()?.ready;
    $('send').disabled = !ok;
    $('destination').textContent = !ok ? `${LABELS[provider]} is not set up. Choose another on the first screen.`
      : provider === 'mock' ? 'Simulated reply. Nothing leaves this device.'
      : provider === 'ollama' ? 'Goes to the model on your computer.'
      : `Goes to ${LABELS[provider]}. This may cost money.`;
  }
  if (state.name === 'sending') $('waiting').textContent = provider === 'mock' ? 'Asking' : `Asking ${LABELS[provider]}`;
  if (state.name === 'reply' && changed) {
    pages = paginate(state.answer, 120);
    showPage(0);
    $('speak').disabled = !player.available;
    $('meta').textContent = state.provider === 'mock' ? 'Simulated reply, not AI.' : `${LABELS[state.provider]}, ${state.model}${state.truncated ? '. Cut short.' : ''}`;
  }
  if (state.name === 'error') {
    $('problem').textContent = state.message;
    if (state.code === 'unpaired') return pairing(state.message);
  }
  if (changed) {
    player.clear();
    $('announce').textContent = { idle: '', review: `Send this? ${state.text}`, sending: 'Asking', reply: state.answer, error: state.message }[state.name];
    screen(state.name);
  }
}

function pairing(message = '') {
  $('pair-problem').textContent = message;
  $('pair-problem').hidden = !message;
  screen('pair');
}

async function loadProviders() {
  try {
    providers = await client.providers();
  } catch (error) {
    if (error.code === 'unpaired') return pairing(error.message);
    providers = [{ id: 'mock', ready: false }];
    $('where').textContent = error.message;
    return;
  }
  if (!providers.some((p) => p.id === provider)) provider = 'mock';
  renderProvider();
}

function start() {
  hardware.clear();
  session.reset();
  if (history.state?.curlew) history.back();
}

function review(text = field.value) {
  if (!text.trim()) return field.focus();
  session.receive(text);
}

hardware.onText(review);
$('review').addEventListener('click', () => review());
$('provider').addEventListener('click', () => {
  const list = ready();
  if (!list.length) return;
  provider = list[(list.findIndex((p) => p.id === provider) + 1) % list.length].id;
  prefs.set('provider', provider);
  renderProvider();
  $('announce').textContent = `${LABELS[provider]} will answer.`;
});
$('send').addEventListener('click', () => session.confirm(provider, provider === 'mock' ? undefined : model()));
$('rewrite').addEventListener('click', () => {
  const { text } = session.state;
  session.rewrite();
  field.value = text;
  field.focus();
});
$('cancel').addEventListener('click', () => session.revise());
$('retry').addEventListener('click', () => session.retry());
$('revise').addEventListener('click', () => session.revise());
$('follow').addEventListener('click', () => { hardware.clear(); session.followUp(); });
for (const button of document.querySelectorAll('[data-new]')) button.addEventListener('click', start);
$('more').addEventListener('click', () => { showPage(page + 1); $('announce').textContent = pages[page]; });
$('speak').addEventListener('click', () => player.toggle(session.state.answer));
$('pair').addEventListener('click', async () => {
  const button = $('pair');
  button.disabled = true;
  try {
    await client.pair(location.origin, $('code').value.replace(/\D/g, ''), sim ? 'Simulator' : 'Glasses');
    $('code').value = '';
    shown = null;
    await loadProviders();
    screen('idle');
  } catch (error) {
    pairing(error.message);
  } finally {
    button.disabled = false;
  }
});

// No cursor on the glasses: arrows move between the controls on screen; Enter is the focused control's own.
hardware.onKey((event) => {
  if (event.key === 'Enter') return;
  const items = [...document.querySelectorAll('[data-screen]:not([hidden]) :is(button, input)')].filter((el) => !el.disabled && !el.hidden);
  if (!items.length) return;
  const at = items.indexOf(document.activeElement);
  if (event.target.tagName === 'INPUT' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.target.value) return;
  event.preventDefault();
  const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
  items[at < 0 ? 0 : (at + step + items.length) % items.length].focus();
});

addEventListener('popstate', () => {
  if (session.state.name === 'idle' && !session.state.thread) return;
  hardware.clear();
  session.reset(); // also cancels a request in flight
});
addEventListener('pagehide', () => player.stop());

render(session.state);
if (client.needsPairing) pairing();
else await loadProviders();
