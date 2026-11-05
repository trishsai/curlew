// App shell: routing, the provider and device chips, theme, and the shared context the views use.
import { LABELS, createClient, createPrefs, safeStorage } from './client.js';
import { createMemory } from './core/memory.js';
import { PROVIDERS } from './providers/info.js';
import { startFx } from '../shared/fx.js';
import { popovers, theme } from '../shared/ui.js';
import { mountAsk } from './views/ask.js';
import { STATUS, h, icon } from './views/dom.js';

const $ = (id) => document.getElementById(id);
const TITLES = { ask: 'Ask', listen: 'Listen', history: 'History', providers: 'Providers', device: 'Device', privacy: 'Privacy', simulator: 'Simulator', diagnostics: 'Diagnostics' };
// Loaded the first time they are opened.
const LAZY = {
  listen: () => import('./views/listen.js').then((m) => m.mountListen),
  history: () => import('./views/history.js').then((m) => m.mountHistory),
  providers: () => import('./views/providers.js').then((m) => m.mountProviders),
  device: () => import('./views/device.js').then((m) => m.mountDevice),
  privacy: () => import('./views/privacy.js').then((m) => m.mountPrivacy),
  simulator: () => import('./views/simulator.js').then((m) => m.mountSimulator),
  diagnostics: () => import('./views/diagnostics.js').then((m) => m.mountDiagnostics),
};

const storage = safeStorage();
const prefs = createPrefs(storage);
const hosted = document.querySelector('meta[name="curlew-mode"]')?.content === 'hosted';
const site = document.querySelector('meta[name="curlew-site"]')?.content;
if (site) for (const a of document.querySelectorAll('[data-site]')) a.href = site;

const client = await createClient({ prefs, hosted });
let providers = [{ id: 'mock', ready: true, status: 'ready', models: ['simulator'] }];
let provider = Object.hasOwn(PROVIDERS, prefs.get('provider', 'mock')) ? prefs.get('provider', 'mock') : 'mock';
const requests = [];
const views = {};
let current = null;

const ctx = {
  client, prefs,
  memory: createMemory(storage),
  providers: () => providers,
  provider: () => provider,
  model: (id) => prefs.get('models', {})[id],
  setModel: (id, model) => prefs.set('models', { ...prefs.get('models', {}), [id]: model }),
  setProvider(id) {
    provider = id;
    prefs.set('provider', id);
    renderChips();
    views.ask.refresh();
  },
  async refresh() {
    try {
      providers = await client.providers();
    } catch (error) {
      providers = [{ id: 'mock', ready: false, status: 'unavailable', models: [], note: error.message }];
    }
    renderChips();
    views.ask.refresh();
  },
  log: (entry) => { requests.unshift(entry); requests.length = Math.min(requests.length, 10); },
  requests: () => requests,
  askAgain(text) {
    location.hash = '#/ask';
    requestAnimationFrame(() => views.ask.ask(text));
  },
};
views.ask = mountAsk(ctx);

function renderChips() {
  const p = providers.find((x) => x.id === provider);
  $('provider-name').textContent = LABELS[provider];
  $('provider-chip').querySelector('.dot').className = `dot${p?.ready ? '' : ' off'}`;
  $('provider-chip').title = p?.ready ? `${PROVIDERS[provider].label} is ready` : `${PROVIDERS[provider].label} needs setup`;
  $('device-name').textContent = client.paired ? 'Paired' : 'This device';
}

$('provider-pop').addEventListener('pop:fill', () => {
  $('provider-pop').replaceChildren(
    h('p', { class: 'pop-title' }, 'Who answers'),
    ...Object.entries(PROVIDERS).map(([id, info]) => {
      const p = providers.find((x) => x.id === id);
      const [status] = STATUS[p?.status] ?? STATUS.unavailable;
      return h('button', { type: 'button', class: 'menu-item', role: 'menuitemradio', 'aria-checked': String(id === provider), 'data-choose': id, onclick: () => {
        if (p?.ready) ctx.setProvider(id);
        else location.hash = '#/providers';
        $('provider-pop').hidePopover();
      } }, h('span', {}, info.label, h('small', {}, p?.ready ? (info.paid ? 'Costs money or plan usage' : 'Free') : `${status}. Set up`)), h('span', { class: 'tick' }, icon('check')));
    }),
    h('a', { class: 'menu-item', href: '#/providers', role: 'menuitem', onclick: () => $('provider-pop').hidePopover() }, 'Provider settings'));
});

$('device-pop').addEventListener('pop:fill', () => {
  $('device-pop').replaceChildren(
    h('p', { class: 'pop-title' }, 'Input'),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Keyboard and touch', h('small', {}, !client.paired ? 'On this device' : client.paired.url === location.origin && client.hostedLink ? 'Paired with your Curlew link' : 'Paired with your computer')), h('span', { class: 'tag ok' }, 'Active')),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Glasses and band', h('small', {}, 'Not connected from this page'))),
    h('a', { class: 'menu-item', href: '#/device', onclick: () => $('device-pop').hidePopover() }, 'Device settings'),
    h('a', { class: 'menu-item', href: '#/simulator', onclick: () => $('device-pop').hidePopover() }, 'Open the simulator'));
});

$('theme-pop').addEventListener('pop:fill', () => {
  for (const b of $('theme-pop').querySelectorAll('[data-theme-value]')) b.setAttribute('aria-checked', String(b.dataset.themeValue === theme.get()));
});
for (const button of $('theme-pop').querySelectorAll('[data-theme-value]')) {
  button.addEventListener('click', () => { theme.set(button.dataset.themeValue); $('theme-pop').hidePopover(); });
}

const sheet = $('more-sheet');
$('more-btn').addEventListener('click', () => sheet.showModal());
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('a, [data-close]')) sheet.close(); });

async function route(first = false) {
  const [path, search] = location.hash.replace(/^#\/?/, '').split('?');
  const name = Object.hasOwn(TITLES, path) ? path : 'ask';
  const query = new URLSearchParams(search);
  for (const a of document.querySelectorAll('[data-route]')) {
    if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (['device', 'privacy', 'simulator', 'diagnostics'].includes(name)) $('more-btn').setAttribute('aria-current', 'page');
  else $('more-btn').removeAttribute('aria-current');
  if (name !== current) {
    views[current]?.hide?.();
    current = name;
    document.body.dataset.route = name;
    for (const el of document.querySelectorAll('[data-view]')) el.hidden = el.dataset.view !== name;
    $('title').textContent = TITLES[name];
    document.title = `${TITLES[name]} · Curlew`;
    scrollTo(0, 0);
    if (!first) $('title').focus({ preventScroll: true });
  }
  views[name] ??= (await LAZY[name]())(ctx, document.querySelector(`[data-view="${name}"]`));
  if (current === name) await views[name].show?.(query);
}

startFx();
popovers(document);
addEventListener('hashchange', () => route());
renderChips();
await route(true);
ctx.refresh();
if ('serviceWorker' in navigator && hosted) navigator.serviceWorker.register('sw.js').catch(() => {});
