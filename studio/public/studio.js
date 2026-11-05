// The owner dashboard. The server holds one document; every change is applied here first and saved
// with the version it was based on, so two open windows cannot silently overwrite each other.
import { PRIORITIES, STATUSES, TYPES, milestoneDone, publicView } from './data.js';
import { startBunny } from './shared/bunny.js';
import { mountClasp } from './shared/clasp.js';
import { motion, startFx } from './shared/fx.js';
import { bird, busy, notice } from './shared/loader.js';
import { place, segmented, theme, toast, unfold } from './shared/ui.js';

const $ = (id) => document.getElementById(id);
const STATUS_NAMES = { backlog: 'Backlog', progress: 'In progress', blocked: 'Blocked', done: 'Completed' };
const TYPE_NAMES = { task: 'Task', bug: 'Bug', idea: 'Idea', research: 'Research', hardware: 'Hardware test', feature: 'Feature' };
const COLLECTIONS = { bugs: ['bug', 'Bugs', 'Nothing is known to be broken.'], research: ['research', 'Research questions', 'No open questions.'], hardware: ['hardware', 'Hardware tests', 'No hardware checks yet.'], ideas: ['idea', 'Ideas', 'Park ideas here so they stop nagging.'] };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const today = () => new Date().toLocaleDateString('en-CA');
const newId = () => crypto.randomUUID();
const nice = (date) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  el.append(...children.flat().filter((c) => c !== undefined && c !== null && c !== false));
  return el;
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// ---------- server ----------
async function api(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(`/api/${path}`, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch {
    return { status: 0, body: { error: { message: 'You are offline.' } } };
  }
  return { status: response.status, body: await response.json().catch(() => ({ error: { message: 'The server sent an unreadable reply.' } })) };
}

let data = null;
let etag = null;
const pending = []; // changes not yet saved
let saving = false;

/** The save line: the bill writes while a change is on its way, and finishes its stroke when it lands. */
function setSaved(text, state) {
  $('saved').replaceChildren(...(text ? [bird(state, 20), h('span', { class: 'label' }, text)] : []));
  $('saved').classList.toggle('bad', state === 'lost');
}

// ---------- changes and undo ----------
const PARTS = ['items', 'milestones', 'updates'];
const history = []; // each entry puts back exactly what one change touched

/** What it takes to reverse the difference between two snapshots, entry by entry. */
function reverse(before, after) {
  const steps = [];
  for (const part of PARTS) {
    const was = new Map(before[part].map((e, at) => [e.id, { e, at }]));
    const is = new Map(after[part].map((e) => [e.id, e]));
    for (const [id, { e, at }] of was) {
      const now = is.get(id);
      if (!now) steps.push((d) => { if (!d[part].some((x) => x.id === id)) d[part].splice(at, 0, structuredClone(e)); });
      else if (JSON.stringify(now) !== JSON.stringify(e)) steps.push((d) => { const i = d[part].findIndex((x) => x.id === id); if (i >= 0) d[part][i] = structuredClone(e); });
    }
    for (const id of is.keys()) if (!was.has(id)) steps.push((d) => { d[part] = d[part].filter((x) => x.id !== id); });
    const order = before[part].map((e) => e.id);
    if (order.join() !== after[part].map((e) => e.id).filter((id) => was.has(id)).join()) steps.push((d) => { d[part].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); });
  }
  return (d) => { for (const step of steps) step(d); };
}

let publishing = false;

function mutate(change, { say, undoable = true } = {}) {
  const before = structuredClone(data);
  change(data);
  if (undoable) {
    history.push(reverse(before, data));
    if (history.length > 40) history.shift();
  }
  pending.push(change);
  render({ move: true });
  flush();
  if (say) toast(say, { action: 'Undo', onAction: undo, timeout: 8000 });
}

function undo() {
  const back = history.pop();
  if (!back) return toast('Nothing left to undo.', { timeout: 2000 });
  mutate(back, { undoable: false });
  setSaved('Undone', 'done');
}

async function flush() {
  if (saving) return;
  saving = true;
  let conflicts = 0;
  while (pending.length) {
    setSaved(publishing ? 'Publishing…' : 'Saving…', 'loading');
    const count = pending.length;
    const { status, body } = await api('data', 'PUT', { data, etag });
    if (status === 200) {
      etag = body.etag;
      pending.splice(0, count);
      if (!pending.length) { data = body.data; setSaved(publishing ? 'Published' : 'Saved', 'done'); publishing = false; }
    } else if (status === 409 && body.data && conflicts++ < 3) {
      data = body.data; // someone else saved: take theirs, then apply ours again
      etag = body.etag;
      for (const change of pending) change(data);
      render();
    } else if (status === 401) {
      setSaved('Not saved', 'lost');
      showGate('Your session ended. Sign in again to save your change.');
      break;
    } else {
      setSaved('Not saved', 'lost');
      toast(body.error?.message ?? 'Could not save.', { action: 'Retry', onAction: flush, timeout: 20_000 });
      break;
    }
  }
  saving = false;
}
addEventListener('beforeunload', (e) => { if (pending.length) e.preventDefault(); });

// ---------- sign in ----------
let clasp = null;
let bunny = null;
function showGate(message = '') {
  for (const id of ['editor', 'palette', 'confirm', 'keys']) $(id).close();
  $('boot').hidden = true;
  $('workspace').hidden = true;
  $('gate').hidden = false;
  $('gate-problem').textContent = message;
  $('gate-problem').hidden = !message;
  $('password').focus();
  clasp ??= mountClasp($('gate-clasp'), { sky: 'shared/sky/dusk-moon.webp' });
  if (!clasp) $('gate-clasp').hidden = true;
}

async function open() {
  const { status, body } = await api('data');
  if (status === 401) return showGate();
  if (status !== 200) return unreachable(body.error?.message);
  if (pending.length) { etag = body.etag; data = body.data; for (const change of pending) change(data); } // resume unsaved work
  else ({ data, etag } = body);
  $('boot').hidden = true;
  $('gate').hidden = true;
  $('workspace').hidden = false;
  render();
  if (pending.length) flush();
  else setSaved('');
}

/** The server could not be reached: say so, and offer the one thing that helps. */
function unreachable(message) {
  $('boot').hidden = true;
  $('gate').hidden = true;
  $('workspace').hidden = false;
  $('panel').replaceChildren(notice(message ?? 'The studio could not be reached.', { state: 'lost', action: 'Try again', onAction: start, size: 56 }));
}

async function start() {
  if (!data) $('panel').replaceChildren();
  const session = await api('session');
  if (session.status !== 200) return unreachable(session.body.error?.message);
  if (session.body.owner) return open();
  showGate(session.body.configured === false ? 'No owner password is set up for this deployment yet.' : '');
}

$('login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = e.target.querySelector('[type="submit"]');
  busy(button, true);
  button.disabled = true;
  const { status, body } = await api('login', 'POST', { password: $('password').value });
  busy(button, false);
  button.disabled = false;
  if (status !== 200) return showGate(body.error?.message);
  $('password').value = '';
  await open();
});

async function signOut(everywhere) {
  const { status, body } = await api(everywhere ? 'logout-all' : 'logout', 'POST', {});
  if (status !== 200) return toast(body.error?.message ?? 'Could not sign out.');
  data = null;
  pending.length = 0;
  history.length = 0;
  $('panel').replaceChildren();
  showGate(everywhere ? 'Signed out on every device.' : '');
}

function confirmThen(title, text, yes, run) {
  const dialog = $('confirm');
  $('confirm-title').textContent = title;
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yes;
  dialog.returnValue = '';
  dialog.addEventListener('close', () => { if (dialog.returnValue === 'yes') run(); }, { once: true });
  dialog.showModal();
}

// ---------- changing items ----------
const find = (id) => data.items.find((i) => i.id === id);
const patch = (id, fields, options) => mutate((d) => {
  const item = d.items.find((i) => i.id === id);
  if (!item) return;
  Object.assign(item, fields, { updatedAt: new Date().toISOString() });
  if (item.status !== 'done') item.completedAt = null;
  else item.completedAt ??= item.updatedAt;
}, options);

function setStatus(id, status) {
  const item = find(id);
  if (!item || item.status === status) return;
  patch(id, { status }, { say: status === 'done' ? `Done: ${item.title}` : undefined });
}

/** The tick draws first, then the row settles into its new place. */
function toggleDone(id, box) {
  const done = find(id)?.status !== 'done';
  if (!done || !motion.on) return setStatus(id, done ? 'done' : 'backlog');
  box.setAttribute('aria-checked', 'true');
  box.closest('.item')?.classList.add('completing');
  setTimeout(() => setStatus(id, 'done'), 420);
}

let shine = null; // the row that was just published gets one pass of light

function setPublic(id, value) {
  const item = find(id);
  publishing = value;
  shine = value ? id : null;
  patch(id, { public: value }, { say: value ? `Public: “${item.title}” and its public summary.` : `Private again: “${item.title}”.` });
}

function remove(id) {
  const item = find(id);
  mutate((d) => { d.items = d.items.filter((i) => i.id !== id); }, { say: `Deleted: ${item.title}` });
}

function createItem(fields) {
  const at = new Date().toISOString();
  const item = { id: newId(), title: '', type: 'task', status: 'backlog', priority: 'normal', due: '', notes: '', nextStep: '', checklist: [], milestoneId: '', public: false, publicSummary: '', createdAt: at, updatedAt: at, completedAt: null, ...fields };
  mutate((d) => { d.items.push(item); }, { say: `Added: ${item.title}` });
  return item;
}

// ---------- one popover for every menu ----------
const actPop = $('act-pop');
let source = null; // the button that asked
let menuFor = null;

function menuItem(label, run, { checked, detail, danger } = {}) {
  return h('button', { type: 'button', class: `menu-item${danger ? ' danger' : ''}`, role: checked === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': checked === undefined ? undefined : String(checked), onclick: () => { actPop.hidePopover(); run(); } },
    h('span', {}, label, detail && h('small', {}, detail)), checked !== undefined && h('span', { class: 'tick' }, icon('check')));
}

const MENUS = {
  status: (id) => [h('p', { class: 'pop-title' }, 'Status'), ...STATUSES.map((s) => menuItem(STATUS_NAMES[s], () => { setStatus(id, s); refocus(id, '.status'); }, { checked: find(id).status === s }))],
  priority: (id) => [h('p', { class: 'pop-title' }, 'Priority'), ...[...PRIORITIES].reverse().map((p) => menuItem(cap(p), () => { patch(id, { priority: p }); refocus(id, '.priority'); }, { checked: find(id).priority === p }))],
  item: (id) => {
    const item = find(id);
    return [h('p', { class: 'pop-title' }, TYPE_NAMES[item.type]),
      menuItem('Open details', () => edit(id), { detail: 'Notes, checklist, deadline' }),
      menuItem(item.public ? 'Make private' : 'Publish', () => setPublic(id, !item.public), { detail: item.public ? 'Remove from the public site' : 'Title, public summary, type, status' }),
      ...STATUSES.filter((s) => s !== item.status).map((s) => menuItem(`Move to ${STATUS_NAMES[s].toLowerCase()}`, () => setStatus(id, s))),
      menuItem('Delete', () => remove(id), { danger: true })];
  },
  owner: () => [
    menuItem('Undo last change', undo, { detail: '⌘Z' }),
    menuItem('Keyboard shortcuts', () => $('keys').showModal(), { detail: '?' }),
    menuItem('Switch light or dark', () => {
      const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
      theme.set(dark ? 'light' : 'dark');
    }),
    menuItem(motion.paused ? 'Play background motion' : 'Pause background motion', () => { motion.paused = !motion.paused; }),
    menuItem(bunny.enabled ? 'Turn the idle bunny off' : 'Turn the idle bunny on', () => { bunny.enabled = !bunny.enabled; }),
    menuItem('Export a backup', exportBackup),
    menuItem('Restore from a backup', () => $('import-file').click()),
    menuItem('Sign out', () => signOut(false)),
    menuItem('Sign out everywhere', () => confirmThen('Sign out everywhere?', 'Every browser signed in to the dashboard will need the password again.', 'Sign out', () => signOut(true))),
  ],
  more: () => [
    h('p', { class: 'pop-title' }, 'Go to'),
    ...[['changelog', 'Changelog'], ['public', 'Public view'], ['bugs', 'Bugs'], ['research', 'Research'], ['hardware', 'Hardware tests'], ['ideas', 'Ideas']].map(([v, label]) => menuItem(label, () => { location.hash = v; })),
    menuItem('Search', openPalette),
    h('p', { class: 'pop-title' }, 'Owner'),
    ...MENUS.owner(),
  ],
};

const menuTrigger = (kind, id, props, ...children) => h('button', {
  type: 'button', popovertarget: 'act-pop', 'aria-haspopup': 'menu', ...props,
  onclick: (e) => { source = e.currentTarget; menuFor = [kind, id]; },
}, ...children);

for (const button of document.querySelectorAll('[data-menu]')) button.addEventListener('click', () => { source = button; menuFor = [button.dataset.menu]; });
for (const button of document.querySelectorAll('[data-new]')) button.addEventListener('click', () => { source = button; });

function wire(pop, fill, first) {
  pop.addEventListener('beforetoggle', (e) => { if (e.newState === 'open') fill(); });
  pop.addEventListener('toggle', (e) => {
    const open = e.newState === 'open' && pop.matches(':popover-open');
    source?.setAttribute('aria-expanded', String(open));
    if (open) {
      place(pop, source);
      unfold(pop);
      first()?.focus({ preventScroll: true });
    } else if (document.activeElement === document.body) source?.focus({ preventScroll: true });
  });
}
wire(actPop, () => { if (menuFor) actPop.replaceChildren(...MENUS[menuFor[0]](menuFor[1])); }, () => actPop.querySelector('[aria-checked="true"], button'));
actPop.addEventListener('keydown', (e) => {
  const list = [...actPop.querySelectorAll('button')];
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  list[(list.indexOf(document.activeElement) + step + list.length) % list.length].focus();
});

const refocus = (id, part) => requestAnimationFrame(() => document.querySelector(`.item[data-id="${id}"] ${part}`)?.focus({ preventScroll: true }));

// ---------- quick add ----------
const newPop = $('new-pop');
$('new-type').append(...TYPES.map((t) => h('option', { value: t }, TYPE_NAMES[t])));
wire(newPop, () => {
  $('new-type').value = COLLECTIONS[view]?.[0] ?? 'task';
  const chosen = $('new-milestone').value;
  $('new-milestone').replaceChildren(h('option', { value: '' }, 'None'), ...data.milestones.map((m) => h('option', { value: m.id }, m.title)));
  $('new-milestone').value = data.milestones.some((m) => m.id === chosen) ? chosen : '';
}, () => $('new-title'));
$('new-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('new-title').value.trim();
  if (!title) return $('new-title').focus();
  createItem({ title, type: $('new-type').value, milestoneId: $('new-milestone').value });
  $('new-title').value = '';
  newPop.hidePopover();
  source?.focus({ preventScroll: true });
});

function openNew() {
  if (newPop.matches(':popover-open')) return;
  source = [...document.querySelectorAll('[data-new]')].find((b) => b.getClientRects().length);
  newPop.showPopover({ source });
}

// ---------- rows ----------
const sizes = CSS.supports('field-sizing', 'content');
function grow(field) {
  if (sizes) return;
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}
let named = new Set(); // view-transition names must be unique on the page

function row(item, { quiet = false } = {}) {
  const steps = item.checklist.length;
  const late = item.due && item.status !== 'done' && item.due < today();
  const title = h('textarea', { class: 'item-title', rows: '1', maxlength: '160', 'aria-label': `Title: ${item.title}`, 'data-key': `${item.id}-title`, autocomplete: 'off', oninput: (e) => grow(e.target), onchange: (e) => {
    const next = e.target.value.replace(/\s+/g, ' ').trim();
    if (next) patch(item.id, { title: next });
    else e.target.value = item.title;
  }, onkeydown: (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    if (e.key === 'Escape') { e.target.value = item.title; e.target.blur(); }
  } });
  title.value = item.title;
  const li = h('li', { class: `item ${item.status}${shine === item.id ? ' shine' : ''}`, 'data-id': item.id },
    h('button', { type: 'button', class: 'check', role: 'checkbox', 'aria-checked': String(item.status === 'done'), 'aria-label': `Done: ${item.title}`, onclick: (e) => toggleDone(item.id, e.currentTarget) }, icon('check')),
    h('div', { class: 'item-main' }, title,
      h('p', { class: 'item-meta' },
        h('span', {}, TYPE_NAMES[item.type]),
        item.due && h('span', { class: late ? 'late' : '' }, `${late ? 'Overdue' : 'Due'} ${nice(item.due)}`),
        steps > 0 && h('span', {}, `${item.checklist.filter((c) => c.done).length}/${steps} steps`),
        item.nextStep && !quiet && h('span', { class: 'next' }, `Next: ${item.nextStep}`))),
    !quiet && h('div', { class: 'item-tools' },
    menuTrigger('priority', item.id, { class: `priority ${item.priority}`, 'aria-label': `Priority: ${cap(item.priority)}`, 'data-tip': `${cap(item.priority)} priority` }, icon('flag')),
    h('button', { type: 'button', class: 'publish', 'aria-pressed': String(item.public), 'aria-label': item.public ? `Public: ${item.title}` : `Private: ${item.title}`, 'data-tip': item.public ? 'Public' : 'Private', onclick: () => setPublic(item.id, !item.public) }, icon(item.public ? 'eye' : 'lock')),
    menuTrigger('status', item.id, { class: `status ${item.status}` }, STATUS_NAMES[item.status])),
    h('button', { type: 'button', class: 'icon-btn details', 'aria-label': `Details: ${item.title}`, 'data-tip': 'Details', 'data-tip-end': true, onclick: () => edit(item.id) }, icon('open')));
  if (!named.has(item.id)) {
    named.add(item.id);
    li.style.viewTransitionName = `item-${item.id}`;
  }
  return li;
}

const rank = (i) => ({ progress: 0, blocked: 1, backlog: 2, done: 3 })[i.status];
const order = (a, b) => rank(a) - rank(b) || PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority)
  || (a.due || '9999').localeCompare(b.due || '9999') || a.createdAt.localeCompare(b.createdAt);
const list = (items, options) => h('ul', { class: 'items' }, items.map((i) => row(i, options)));

// ---------- progress ----------
let lastShare = new Map();
/** The milestones on one line. Each node is a ring filled by the share of its items that are done. */
function timeline() {
  const nodes = data.milestones.map((m, index) => {
    const items = data.items.filter((i) => i.milestoneId === m.id);
    const done = items.filter((i) => i.status === 'done').length;
    const complete = milestoneDone(data, m.id);
    const share = items.length ? done / items.length : 0;
    const node = h('span', { class: 'node' }, h('b', {}, complete ? icon('check') : String(index + 1)));
    const before = lastShare.get(m.id);
    node.style.setProperty('--share', String(before ?? share));
    if (before !== undefined && before !== share) requestAnimationFrame(() => requestAnimationFrame(() => node.style.setProperty('--share', String(share))));
    lastShare.set(m.id, share);
    return h('li', { class: complete ? 'done' : done ? 'going' : '' },
      h('button', { type: 'button', popovertarget: 'act-pop', 'aria-haspopup': 'menu', onclick: (e) => { source = e.currentTarget; menuFor = ['milestone', m.id]; } },
        node,
        h('span', { class: 'node-title' }, m.title),
        h('span', { class: 'node-count' }, complete ? 'Complete' : `${done} of ${items.length}`, !m.public && ' · private')));
  });
  return h('ol', { class: 'timeline' }, nodes);
}

// A milestone opens into what is left to do in it.
MENUS.milestone = (id) => {
  const m = data.milestones.find((x) => x.id === id);
  const items = data.items.filter((i) => i.milestoneId === id).sort(order);
  return [h('p', { class: 'pop-title' }, m.title),
    ...(items.length ? items.map((i) => menuItem(i.title, () => edit(i.id), { detail: STATUS_NAMES[i.status] })) : [h('p', { class: 'hint pad' }, 'No items yet. Add one and pick this milestone.')]),
    menuItem('Edit milestones', () => { location.hash = 'roadmap'; })];
};

// ---------- views ----------
function panel(title, ...aside) {
  return h('header', { class: 'view-head' }, h('h1', {}, title), h('div', { class: 'view-aside' }, aside));
}
const section = (title, content, extra) => h('section', { class: 'lane' }, h('div', { class: 'lane-head' }, h('h2', {}, title), extra), content);
const empty = (text) => notice(text);
const quietLine = (text) => h('p', { class: 'quiet-line' }, text);

/** The one thing to do now, set in type rather than boxed. */
function lead(item) {
  if (!item) return h('section', { class: 'lead' }, h('p', { class: 'eyebrow' }, 'Next'), h('p', { class: 'lead-title' }, 'Nothing is waiting.'), h('p', { class: 'lead-meta' }, 'Press N to add the next thing.'));
  const doing = item.status === 'progress';
  const steps = item.checklist.length;
  return h('section', { class: 'lead', 'data-lead': item.id },
    h('p', { class: 'eyebrow' }, doing ? 'In progress' : 'Next'),
    h('p', { class: 'lead-title' }, h('button', { type: 'button', onclick: () => edit(item.id) }, item.title)),
    h('p', { class: 'lead-meta' },
      h('span', {}, TYPE_NAMES[item.type]),
      (item.priority === 'high' || item.priority === 'urgent') && h('span', { class: item.priority === 'urgent' ? 'late' : 'warn' }, `${cap(item.priority)} priority`),
      item.due && h('span', { class: item.due < today() ? 'late' : '' }, `${item.due < today() ? 'Overdue' : 'Due'} ${nice(item.due)}`),
      steps > 0 && h('span', {}, `${item.checklist.filter((c) => c.done).length} of ${steps} steps`),
      item.nextStep && h('span', { class: 'next' }, item.nextStep)),
    h('div', { class: 'lead-actions' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => setStatus(item.id, doing ? 'done' : 'progress') }, doing ? 'Mark done' : 'Start'),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => edit(item.id) }, 'Open details')));
}

function todayView() {
  const open = data.items.filter((i) => i.status !== 'done');
  const queue = open.filter((i) => i.status !== 'blocked').sort(order);
  const next = queue.slice(1, 6);
  const blocked = open.filter((i) => i.status === 'blocked').sort(order);
  const soon = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString('en-CA');
  const due = open.filter((i) => i.due && i.due <= soon).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 5);
  const recent = data.items.filter((i) => i.status === 'done' && i.completedAt).sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 4);
  const done = data.milestones.filter((m) => milestoneDone(data, m.id)).length;
  const view = publicView(data).progress;
  return [
    panel('Today', h('p', { class: 'muted' }, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))),
    lead(queue[0]),
    h('section', { class: 'horizon', 'aria-labelledby': 'horizon-title' },
      h('div', { class: 'lane-head' }, h('h2', { id: 'horizon-title' }, `${done} of ${data.milestones.length} milestones complete`),
        h('p', { class: 'hint' }, `The public site shows ${view.completed} of ${view.total}.`)),
      timeline()),
    h('div', { class: 'split' },
      section('After that', next.length ? list(next) : quietLine('Nothing else is queued.'), h('a', { class: 'btn small ghost', href: '#tasks' }, 'All tasks')),
      h('div', { class: 'stack' },
        section('Blocked', blocked.length ? list(blocked) : quietLine('Nothing is blocked.')),
        section('Deadlines', due.length ? list(due, { quiet: true }) : quietLine('None in the next 30 days.')),
        section('Recently done', recent.length ? list(recent, { quiet: true }) : quietLine('Finished work shows up here.')))),
  ];
}

let filter = 'open';
let layout = 'list';
let search = '';

function itemsView(type, title, nothing) {
  const holder = h('div', {});
  const wanted = (i) => (!type || i.type === type) && `${i.title} ${i.notes} ${i.nextStep}`.toLowerCase().includes(search);
  const draw = () => {
    named = new Set();
    const items = data.items.filter(wanted).sort(order);
    if (layout === 'board') return holder.replaceChildren(board(items));
    const groups = STATUSES.map((s) => [s, items.filter((i) => i.status === s)])
      .filter(([s, group]) => group.length && (filter === 'all' || (filter === 'open' ? s !== 'done' : s === filter)))
      .sort(([a], [b]) => rank({ status: a }) - rank({ status: b }));
    holder.replaceChildren(...(groups.length
      ? groups.map(([s, group]) => h('section', { class: `group ${s}` }, h('div', { class: 'lane-head' }, h('h2', {}, STATUS_NAMES[s], h('span', { class: 'n' }, String(group.length)))), list(group)))
      : [empty(search ? 'Nothing matches that search.' : type ? nothing : 'Nothing here. Press N to add something.')]));
  };
  const chips = h('div', { class: 'seg filters', role: 'radiogroup', 'aria-label': 'Status' },
    [['open', 'Open'], ['progress', 'Doing'], ['blocked', 'Blocked'], ['done', 'Done'], ['all', 'All']].map(([v, label]) => h('button', { type: 'button', role: 'radio', 'data-value': v, 'aria-checked': String(filter === v) }, label)));
  segmented(chips, (v) => { filter = v; transition(draw); });
  const shape = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Layout' },
    [['list', 'List'], ['board', 'Board']].map(([v, label]) => h('button', { type: 'button', role: 'radio', 'data-value': v, 'aria-checked': String(layout === v) }, label)));
  segmented(shape, (v) => { layout = v; chips.hidden = v === 'board'; transition(draw); });
  chips.hidden = layout === 'board';

  const quick = h('input', { class: 'field quick', maxlength: '160', placeholder: type ? `Add to ${title.toLowerCase()} and press Enter` : 'Add a task and press Enter', 'aria-label': 'Quick add', 'data-key': 'quick', autocomplete: 'off', onkeydown: (e) => {
    if (e.key !== 'Enter' || !e.target.value.trim()) return;
    const value = e.target.value.trim();
    e.target.value = '';
    createItem({ title: value, type: type ?? 'task' });
  } });
  const find = h('input', { type: 'search', class: 'field find', placeholder: 'Filter', 'aria-label': 'Filter items', value: search, 'data-key': 'filter', oninput: (e) => { search = e.target.value.toLowerCase(); draw(); } });
  draw();
  return [panel(title, shape), h('div', { class: 'toolbar' }, quick, find), chips, holder];
}

function board(items) {
  return h('div', { class: 'columns' }, STATUSES.map((status) => {
    const group = items.filter((i) => i.status === status);
    const column = h('section', { class: 'column', 'aria-label': STATUS_NAMES[status] },
      h('h2', {}, STATUS_NAMES[status], h('span', { class: 'n' }, String(group.length))),
      group.length ? h('ul', {}, group.map((item) => {
        const card = h('li', { class: 'tile', draggable: 'true', 'data-id': item.id, 'data-lit': true },
          h('button', { type: 'button', class: 'tile-open', onclick: () => edit(item.id) }, item.title),
          h('p', { class: 'item-meta' }, h('span', {}, TYPE_NAMES[item.type]), (item.priority === 'high' || item.priority === 'urgent') && h('span', { class: item.priority === 'urgent' ? 'late' : 'warn' }, cap(item.priority)), item.public && h('span', {}, 'Public')),
          menuTrigger('item', item.id, { class: 'icon-btn tile-more', 'aria-label': `Move or publish: ${item.title}` }, icon('dots')));
        card.style.viewTransitionName = `item-${item.id}`;
        card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', item.id); e.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging'); });
        card.addEventListener('dragend', () => card.classList.remove('dragging'));
        return card;
      })) : h('p', { class: 'hint pad' }, 'Drop a card here.'));
    column.addEventListener('dragover', (e) => { e.preventDefault(); column.classList.add('over'); });
    column.addEventListener('dragleave', (e) => { if (!column.contains(e.relatedTarget)) column.classList.remove('over'); });
    column.addEventListener('drop', (e) => { e.preventDefault(); column.classList.remove('over'); setStatus(e.dataTransfer.getData('text/plain'), status); });
    return column;
  }));
}

// ---------- roadmap and changelog ----------
const change = (part, id, key, value) => mutate((d) => { const entry = d[part].find((x) => x.id === id); if (entry) entry[key] = value; });
const publicSwitch = (part, entry, what) => {
  const input = h('input', { type: 'checkbox', role: 'switch', 'data-key': `${entry.id}-public`, onchange: (e) => change(part, entry.id, 'public', e.target.checked) });
  input.checked = entry.public;
  return h('label', { class: 'switch' }, input, h('span', {}, `Public ${what}`));
};
const textField = (part, entry, key, label, props = {}) => {
  const control = h(props.rows ? 'textarea' : 'input', { class: 'field bare', 'aria-label': label, 'data-key': `${entry.id}-${key}`, ...props });
  control.value = entry[key];
  control.addEventListener('change', () => {
    if (key === 'title' && !control.value.trim()) { control.value = entry[key]; return; }
    change(part, entry.id, key, control.value.trim());
  });
  return control;
};
function removeEntry(part, entry, what) {
  mutate((d) => {
    d[part] = d[part].filter((x) => x.id !== entry.id);
    if (part === 'milestones') for (const i of d.items) if (i.milestoneId === entry.id) i.milestoneId = '';
  }, { say: `${what} deleted.` });
}

function roadmapView() {
  const move = (index, by) => mutate((d) => { const [m] = d.milestones.splice(index, 1); d.milestones.splice(index + by, 0, m); });
  const name = h('input', { class: 'field', maxlength: '120', placeholder: 'New milestone', 'aria-label': 'New milestone title', 'data-key': 'new-milestone' });
  return [
    panel('Roadmap'),
    h('p', { class: 'hint note' }, 'A milestone is complete when every item in it is done, private ones included. Progress is counted from your items; there is nothing to type in.'),
    h('ol', { class: 'path' }, data.milestones.map((m, index) => {
      const items = data.items.filter((i) => i.milestoneId === m.id);
      const done = items.filter((i) => i.status === 'done').length;
      const complete = milestoneDone(data, m.id);
      const node = h('li', { class: complete ? 'done' : '', 'data-milestone': m.id },
        h('span', { class: 'node' }, complete ? icon('check') : String(index + 1)),
        h('div', { class: 'entry' },
          h('div', { class: 'entry-row' }, h('div', { class: 'grow strong' }, textField('milestones', m, 'title', 'Milestone title', { maxlength: '120' })),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Move ${m.title} up`, 'data-tip': 'Move up', disabled: index === 0, onclick: () => move(index, -1) }, icon('up')),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Move ${m.title} down`, 'data-tip': 'Move down', disabled: index === data.milestones.length - 1, onclick: () => move(index, 1) }, icon('down')),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Delete ${m.title}`, 'data-tip': 'Delete', 'data-tip-end': true, onclick: () => removeEntry('milestones', m, 'Milestone') }, icon('close'))),
          textField('milestones', m, 'summary', 'Milestone summary', { maxlength: '300', placeholder: 'One sentence about what done means' }),
          h('div', { class: 'entry-row spread' },
            menuTrigger('milestone', m.id, { class: 'btn small' }, complete ? 'Complete' : `${done} of ${items.length} items done`),
            publicSwitch('milestones', m, 'milestone'))));
      node.style.viewTransitionName = `milestone-${m.id}`;
      return node;
    })),
    h('form', { class: 'entry-row add', onsubmit: (e) => {
      e.preventDefault();
      if (!name.value.trim()) return name.focus();
      const entry = { id: newId(), title: name.value.trim(), summary: '', public: false };
      mutate((d) => { d.milestones.push(entry); }, { say: `Added milestone: ${entry.title}` });
    } }, h('div', { class: 'grow' }, name), h('button', { type: 'submit', class: 'btn' }, 'Add milestone')),
  ];
}

function changelogView() {
  const title = h('input', { class: 'field', maxlength: '160', placeholder: 'What changed?', 'aria-label': 'New update title', 'data-key': 'new-update' });
  const sorted = [...data.updates].reverse().sort((a, b) => b.date.localeCompare(a.date));
  return [
    panel('Changelog'),
    h('form', { class: 'entry-row', onsubmit: (e) => {
      e.preventDefault();
      if (!title.value.trim()) return title.focus();
      const entry = { id: newId(), date: today(), title: title.value.trim(), body: '', public: false };
      mutate((d) => { d.updates.push(entry); }, { say: 'Draft added.' });
    } }, h('div', { class: 'grow' }, title), h('button', { type: 'submit', class: 'btn primary' }, 'Add draft')),
    h('p', { class: 'hint note' }, 'New entries are private drafts until you turn them public.'),
    h('div', { class: 'log' }, sorted.length ? sorted.map((u) => {
      const entry = h('article', { class: 'entry dated', 'data-update': u.id },
        textField('updates', u, 'date', 'Date', { type: 'date' }),
        h('div', { class: 'entry-body' },
          h('div', { class: 'entry-row' }, h('div', { class: 'grow strong' }, textField('updates', u, 'title', 'Title', { maxlength: '160' })),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Delete ${u.title}`, 'data-tip': 'Delete', 'data-tip-end': true, onclick: () => removeEntry('updates', u, 'Update') }, icon('close'))),
          textField('updates', u, 'body', 'Details', { rows: '2', maxlength: '2000', placeholder: 'Details' }),
          publicSwitch('updates', u, 'entry')));
      entry.style.viewTransitionName = `update-${u.id}`;
      return entry;
    }) : empty('No entries yet.')),
  ];
}

// ---------- what the world sees ----------
async function checkLive(out, button) {
  busy(button, true);
  const { status, body } = await api('public');
  busy(button, false);
  if (status !== 200) return void (out.textContent = body.error?.message ?? 'The public feed did not answer.');
  const same = JSON.stringify([body.progress, body.milestones, body.items, body.updates]) === JSON.stringify((({ progress, milestones, items, updates }) => [progress, milestones, items, updates])(publicView(data)));
  out.className = `live-result ${same ? 'ok' : 'wait'}`;
  out.textContent = same
    ? `Live. The public feed matches what you see here: ${body.progress.completed} of ${body.progress.total} milestones.`
    : `Not there yet. The feed still shows ${body.progress.completed} of ${body.progress.total} milestones and ${body.items.length} items. It refreshes within a few minutes of a save.`;
}

function publicPage() {
  const view = publicView(data);
  const hidden = data.items.filter((i) => !i.public).length;
  const out = h('p', { class: 'live-result', role: 'status' });
  const group = (title, items) => items.length > 0 && [h('h3', {}, title), h('ul', {}, items.map((i) => h('li', {}, i.title, i.summary && h('small', {}, i.summary))))];
  return [
    panel('Public view', h('button', { type: 'button', class: 'btn small primary', onclick: (e) => checkLive(out, e.currentTarget) }, 'Check the live site feed')),
    out,
    h('p', { class: 'hint note' }, `This is everything the public site receives. ${hidden} private item${hidden === 1 ? '' : 's'}, all notes, checklists, deadlines and priorities stay here.`),
    h('article', { class: 'lens', id: 'preview' },
      h('p', { class: 'big' }, `${view.progress.completed} of ${view.progress.total} milestones complete`),
      h('h3', {}, 'Roadmap'),
      h('ul', {}, view.milestones.map((m) => h('li', {}, m.title, h('small', {}, m.done ? 'Complete' : `${m.itemsDone} of ${m.itemsTotal} public items done`)))),
      group('In progress', view.items.filter((i) => i.status === 'progress')),
      group('Blocked', view.items.filter((i) => i.status === 'blocked')),
      group('Upcoming', view.items.filter((i) => i.status === 'backlog')),
      group('Completed', view.items.filter((i) => i.status === 'done')),
      h('h3', {}, 'Changelog'),
      h('ul', {}, view.updates.map((u) => h('li', {}, `${nice(u.date)}: ${u.title}`, u.body && h('small', {}, u.body))))),
  ];
}

// ---------- item editor ----------
/** On a phone the sheet follows the finger down, and lets go if dragged or flicked far enough. */
function swipeAway(sheet, handle, leave) {
  handle.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !matchMedia('(max-width: 480px)').matches || e.target.closest('button')) return;
    handle.setPointerCapture(e.pointerId);
    const from = e.clientY;
    const at = e.timeStamp;
    let by = 0;
    sheet.style.transition = 'none';
    const move = (m) => { by = Math.max(0, m.clientY - from); sheet.style.translate = `0 ${by}px`; };
    const end = (u) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      sheet.style.transition = sheet.style.translate = '';
      if (u.type === 'pointerup' && (by > 140 || (by > 30 && by / (u.timeStamp - at) > 0.5))) leave();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  });
}

function edit(id) {
  const dialog = $('editor');
  const item = structuredClone(find(id));
  if (!item) return;
  const from = document.activeElement;
  let dirty = false;
  const opener = () => document.querySelector(`.item[data-id="${id}"] .details, .tile[data-id="${id}"] .tile-open`) ?? (from?.isConnected ? from : null);
  const field = (label, control) => h('label', { class: 'stacked' }, label, control);
  const bind = (key, control) => { control.value = item[key]; control.addEventListener('input', () => { item[key] = control.value; dirty = true; }); return control; };
  const radios = (key, values, names, label) => {
    const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, values.map((v) => h('button', { type: 'button', role: 'radio', 'data-value': v, 'aria-checked': String(item[key] === v) }, names(v))));
    segmented(seg, (value) => { item[key] = value; dirty = true; });
    return h('fieldset', {}, h('legend', {}, label), seg);
  };

  const steps = h('div', { class: 'drawer-steps' });
  const drawSteps = (focusLast = false) => {
    steps.replaceChildren(...item.checklist.map((step, index) => {
      const box = h('input', { type: 'checkbox', 'aria-label': `Done: step ${index + 1}`, onchange: (e) => { step.done = e.target.checked; dirty = true; } });
      box.checked = step.done;
      const words = h('input', { class: 'field', maxlength: '200', value: step.text, 'aria-label': `Step ${index + 1}`, oninput: (e) => { step.text = e.target.value; dirty = true; }, onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        item.checklist.splice(index + 1, 0, { text: '', done: false });
        dirty = true;
        drawSteps();
        steps.querySelectorAll('.check-row .field')[index + 1].focus();
      } });
      return h('div', { class: 'check-row' }, box, words, h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Remove step ${index + 1}`, onclick: () => { item.checklist.splice(index, 1); dirty = true; drawSteps(); } }, icon('close')));
    }), h('button', { type: 'button', class: 'btn small ghost', onclick: () => { item.checklist.push({ text: '', done: false }); dirty = true; drawSteps(true); } }, 'Add a step'));
    if (focusLast) [...steps.querySelectorAll('.check-row .field')].at(-1)?.focus();
  };
  drawSteps();

  const publish = h('div', { class: `publish-box${item.public ? ' on' : ''}` });
  const summary = bind('publicSummary', h('textarea', { class: 'field', rows: '2', maxlength: '500' }));
  const toggle = h('input', { type: 'checkbox', role: 'switch', onchange: (e) => { item.public = e.target.checked; dirty = true; publish.classList.toggle('on', item.public); } });
  toggle.checked = item.public;
  publish.append(
    h('label', { class: 'switch' }, h('strong', {}, 'Show on the public site'), toggle),
    field('Public summary', summary),
    h('p', { class: 'hint' }, 'Visible when public: title, this summary, type, status and milestone. Notes, checklist, next step, priority and due date stay private.'));

  const milestone = bind('milestoneId', h('select', { class: 'field' }, h('option', { value: '' }, 'None'), data.milestones.map((m) => h('option', { value: m.id }, m.title))));
  milestone.value = item.milestoneId;
  const type = bind('type', h('select', { class: 'field' }, TYPES.map((t) => h('option', { value: t }, TYPE_NAMES[t]))));
  type.value = item.type;

  const close = () => { dialog.close(); opener()?.focus(); };
  const leave = () => (dirty ? confirmThen('Discard your changes?', 'This item has edits that are not saved.', 'Discard', close) : close());

  const form = h('form', { onsubmit: (e) => {
    e.preventDefault();
    if (!item.title.trim()) return form.querySelector('[name="title"]').focus();
    item.checklist = item.checklist.filter((c) => c.text.trim());
    item.updatedAt = new Date().toISOString();
    if (item.status !== 'done') item.completedAt = null;
    close();
    if (dirty) mutate((d) => { const at = d.items.findIndex((i) => i.id === id); if (at >= 0) d.items[at] = item; else d.items.push(item); }, { say: 'Saved.' });
    opener()?.focus();
  } },
    h('div', { class: 'drawer-head' }, h('h2', { id: 'editor-title' }, 'Edit item'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: leave }, icon('close'))),
    h('div', { class: 'drawer-body' },
      field('Title', bind('title', h('input', { class: 'field', name: 'title', maxlength: '160', required: true }))),
      radios('status', STATUSES, (s) => (s === 'progress' ? 'Doing' : STATUS_NAMES[s]), 'Status'),
      radios('priority', PRIORITIES, cap, 'Priority'),
      h('div', { class: 'pair' }, field('Type', type), field('Deadline', bind('due', h('input', { class: 'field', type: 'date' })))),
      field('Milestone', milestone),
      field('Next step or blocker', bind('nextStep', h('input', { class: 'field', maxlength: '300' }))),
      field('Private notes', bind('notes', h('textarea', { class: 'field', rows: '5', maxlength: '8000' }))),
      h('fieldset', {}, h('legend', {}, 'Checklist'), steps),
      publish),
    h('div', { class: 'drawer-foot' },
      h('button', { type: 'button', class: 'btn danger', onclick: () => { dialog.close(); remove(id); } }, 'Delete'),
      h('button', { type: 'button', class: 'btn', onclick: leave }, 'Cancel'),
      h('button', { type: 'submit', class: 'btn primary' }, 'Save')));

  dialog.replaceChildren(form);
  swipeAway(dialog, form.querySelector('.drawer-head'), leave);
  dialog.oncancel = (e) => { e.preventDefault(); leave(); };
  dialog.showModal();
}

// ---------- search and commands ----------
const palette = $('palette');
let choices = [];
let chosen = 0;

function drawPalette() {
  const q = $('palette-input').value.trim().toLowerCase();
  const commands = [
    ['New item', 'N', openNew],
    ...[['today', 'Today'], ['tasks', 'Tasks'], ['roadmap', 'Roadmap'], ['changelog', 'Changelog'], ['public', 'Public view']].map(([v, label]) => [`Go to ${label}`, 'View', () => { location.hash = v; }]),
    ['Undo last change', '⌘Z', undo],
    ['Export a backup', 'File', exportBackup],
  ].filter(([label]) => label.toLowerCase().includes(q));
  const items = q ? data.items.filter((i) => `${i.title} ${i.notes} ${i.nextStep}`.toLowerCase().includes(q)).sort(order).slice(0, 8)
    .map((i) => [i.title, STATUS_NAMES[i.status], () => edit(i.id)]) : [];
  choices = [...items, ...commands];
  chosen = Math.min(chosen, Math.max(0, choices.length - 1));
  $('palette-list').replaceChildren(...(choices.length ? choices.map(([label, hint], index) => h('li', { id: `choice-${index}`, role: 'option', 'aria-selected': String(index === chosen), onpointermove: () => { if (chosen !== index) { chosen = index; mark(); } }, onclick: () => pick(index) }, h('span', {}, label), h('small', {}, hint))) : [h('li', { class: 'empty' }, 'No matches.')]));
  $('palette-input').setAttribute('aria-activedescendant', choices.length ? `choice-${chosen}` : '');
}
function mark() {
  [...$('palette-list').children].forEach((li, i) => li.setAttribute('aria-selected', String(i === chosen)));
  $('palette-input').setAttribute('aria-activedescendant', `choice-${chosen}`);
  $(`choice-${chosen}`)?.scrollIntoView({ block: 'nearest' });
}
function pick(index) {
  const run = choices[index]?.[2];
  if (!run) return;
  palette.close();
  setTimeout(run, 0); // after the dialog has given focus back
}
function openPalette() {
  if (palette.open) return;
  $('palette-input').value = '';
  chosen = 0;
  drawPalette();
  palette.showModal();
}
$('palette-input').addEventListener('input', () => { chosen = 0; drawPalette(); });
$('palette-input').addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step && choices.length) {
    e.preventDefault();
    chosen = (chosen + step + choices.length) % choices.length;
    mark();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    pick(chosen);
  }
});
palette.addEventListener('click', (e) => { if (e.target === palette) palette.close(); });
$('search-open').addEventListener('click', openPalette);

addEventListener('keydown', (e) => {
  if (!data || $('workspace').hidden) return;
  const typing = e.target.closest?.('input, textarea, select');
  const command = e.metaKey || e.ctrlKey;
  if (command && e.key.toLowerCase() === 'k') { e.preventDefault(); return openPalette(); }
  if (typing || document.querySelector('dialog[open]')) return;
  if (command && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  else if (!command && !e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); openNew(); }
  else if (!command && e.key === '/') { e.preventDefault(); openPalette(); }
  else if (!command && e.key === '?') { e.preventDefault(); $('keys').showModal(); }
  else if (!command && !e.altKey && !document.querySelector('[popover]:popover-open') && /^[1-5]$/.test(e.key)) location.hash = ['today', 'tasks', 'roadmap', 'changelog', 'public'][e.key - 1];
});

// ---------- backup ----------
function exportBackup() {
  const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: `curlew-studio-${today()}.json` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  toast('Backup downloaded. It contains your private notes.');
}
$('import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let restored;
  try {
    restored = JSON.parse(await file.text());
    if (!PARTS.every((part) => Array.isArray(restored[part]))) throw new Error('shape');
  } catch {
    return toast('That file is not a Curlew Studio backup.');
  }
  confirmThen('Replace everything with this backup?', `${restored.items.length} items will replace your ${data.items.length}. Public settings come from the backup too.`, 'Replace', () =>
    mutate((d) => { for (const part of PARTS) d[part] = restored[part]; }, { say: 'Backup restored.' }));
});

// ---------- shell ----------
const VIEWS = {
  today: todayView,
  tasks: () => itemsView(null, 'Tasks'),
  ...Object.fromEntries(Object.entries(COLLECTIONS).map(([key, [type, title, nothing]]) => [key, () => itemsView(type, title, nothing)])),
  roadmap: roadmapView,
  changelog: changelogView,
  public: publicPage,
};
const fromHash = () => (Object.hasOwn(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : 'today');
let view = fromHash();
let drawn = null;

/** The selection is one shape that travels to wherever you are. */
function markDock() {
  const mark = $('dock-mark');
  const current = document.querySelector('.side a[aria-current]');
  mark.hidden = !current?.offsetHeight;
  if (mark.hidden) return;
  const at = current.getBoundingClientRect().top - current.closest('.side').getBoundingClientRect().top;
  mark.style.translate = `0 ${at}px`;
}
addEventListener('resize', () => { if (data) markDock(); });

// Rows glide to their new places instead of jumping.
function transition(run) {
  if (!document.startViewTransition || !motion.on || document.hidden) return run();
  document.startViewTransition(run);
}

function paint() {
  if (!data) return;
  const active = document.activeElement;
  const key = active?.dataset?.key;
  const spot = key && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  const draft = key === 'quick' || key?.startsWith('new-') ? active.value : null;
  named = new Set();
  const content = h('div', { class: view === drawn ? 'view' : 'view view-in' }, VIEWS[view]());
  drawn = view;
  $('panel').replaceChildren(content);
  shine = null;
  if (!sizes) for (const field of content.querySelectorAll('.item-title')) grow(field);
  for (const a of document.querySelectorAll('[data-view]')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  markDock();
  const open = data.items.filter((i) => i.status !== 'done');
  for (const badge of document.querySelectorAll('[data-count]')) {
    const n = badge.dataset.count === 'open' ? open.length : open.filter((i) => i.type === badge.dataset.count).length;
    badge.textContent = n || '';
  }
  if (key) {
    const again = $('panel').querySelector(`[data-key="${key}"]`);
    if (again) {
      if (draft) again.value = draft;
      again.focus({ preventScroll: true });
      if (spot && again.setSelectionRange && again.type !== 'date') again.setSelectionRange(...spot);
    }
  }
}
const render = ({ move = false } = {}) => (move && view === drawn ? transition(paint) : paint());

addEventListener('hashchange', () => {
  if (location.hash === '#panel') return;
  view = fromHash();
  search = '';
  render();
  scrollTo(0, 0);
});

startFx();
bunny = startBunny();
await start();
