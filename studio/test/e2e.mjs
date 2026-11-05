// Walks the owner's journey in headless Chrome against a throwaway data file.
// Run: npm run e2e [screenshot-folder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { launch } from '../../scripts/browser.mjs';
import { createDevServer } from '../dev.mjs';
import { hashPassword } from '../lib/auth.js';
import { fileStore } from '../lib/store.js';

const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

const dir = mkdtempSync(`${tmpdir()}/curlew-studio-e2e-`);
const env = { CURLEW_OWNER_HASH: await hashPassword('correct horse battery'), CURLEW_SESSION_SECRET: 'e2e-'.repeat(12) };
const server = createDevServer({ env, store: fileStore(`${dir}/studio.json`) });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await launch();
const { js, until, click, press, type, size, goto, sleep, send } = browser;
const q = JSON.stringify;
const shot = async (name, options) => { if (!shots) return; await sleep(700); await browser.shot(`${shots}/${name}.png`, options); };
const text = (selector) => js(`document.querySelector(${q(selector)})?.textContent ?? ''`);
const count = (selector) => js(`document.querySelectorAll(${q(selector)}).length`);
const saved = () => until(`/Saved|Published/.test(document.getElementById('saved').textContent)`, 'saved');
const settle = () => until(`!document.getAnimations().some((a) => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity)`, 'animations to finish').catch(() => {});
const go = async (view) => { await js(`location.hash = ${q(view)}`); await until(`document.querySelector('.view-head h1') !== null`); await sleep(80); };
const stored = () => JSON.parse(readFileSync(`${dir}/studio.json`, 'utf8')).data ?? JSON.parse(readFileSync(`${dir}/studio.json`, 'utf8'));
const publicFeed = () => fetch(`${url}api/public`).then((r) => r.text());
const noOverflow = async (label) => assert.equal(await js(`document.documentElement.scrollWidth - document.documentElement.clientWidth`), 0, `horizontal overflow: ${label}`);
const rowId = (title) => js(`[...document.querySelectorAll('.item')].find((li) => li.querySelector('.item-title').value === ${q(title)})?.dataset.id ?? ''`);
const step = (name) => process.stdout.write(`  ${name}\n`);

let failed = true;
try {
  step('sign in');
  await size(1360, 900);
  await browser.media({ 'prefers-color-scheme': 'light' });
  await goto(url);
  await until(`!document.getElementById('gate').hidden`, 'the sign-in page');
  await shot('gate');
  await type('wrong password');
  await press('Enter');
  await until(`!document.getElementById('gate-problem').hidden`, 'a refusal');
  await js(`document.getElementById('password').value = ''`);
  await click('#password');
  await type('correct horse battery');
  await press('Enter');
  await until(`!document.getElementById('workspace').hidden`, 'the workspace');
  assert.equal(await js(`document.getElementById('boot').hidden`), true, 'the loader leaves once there is something to show');

  step('today');
  await until(`document.querySelectorAll('.timeline li').length === 7`);
  await noOverflow('today 1360');
  await shot('today');

  step('quick add from anywhere with N');
  await click('#panel');
  await press('n');
  await until(`document.getElementById('new-pop').matches(':popover-open')`, 'quick add');
  await until(`document.activeElement.id === 'new-title'`, 'title focus');
  await shot('quick-add');
  await type('Measure answer latency on a phone');
  await press('Enter');
  await saved();
  assert.ok(stored().items.some((i) => i.title === 'Measure answer latency on a phone' && i.public === false), 'new items are private');
  await press('n');
  await until(`document.getElementById('new-pop').matches(':popover-open')`);
  await press('Escape');
  await until(`!document.getElementById('new-pop').matches(':popover-open')`, 'Escape closes it');

  step('tasks: edit in place, status, priority, tick and undo');
  await go('tasks');
  const id = await rowId('Measure answer latency on a phone');
  assert.ok(id, 'the new item is listed');
  const row = `.item[data-id="${id}"]`;
  await click(`${row} .item-title`);
  await js(`document.activeElement.select()`);
  await type('Measure answer latency on a mid-range phone');
  await press('Enter');
  await saved();
  await click(`${row} .status`);
  await until(`document.getElementById('act-pop').matches(':popover-open')`, 'status menu');
  await until(`document.getElementById('act-pop').contains(document.activeElement)`, 'focus in the menu');
  await shot('status-menu');
  await press('ArrowDown');
  await press('Enter');
  await until(`document.querySelector(${q(`${row} .status`)}).textContent === 'In progress'`, 'status change');
  await click(`${row} .priority`);
  await until(`document.getElementById('act-pop').matches(':popover-open')`, 'priority menu');
  await click('#act-pop .menu-item:nth-of-type(1)');
  await until(`document.querySelector(${q(`${row} .priority`)}).classList.contains('urgent')`, 'priority change');
  await click(`${row} .check`);
  await until(`!document.querySelector(${q(row)})`, 'a finished item leaves the open list');
  await click('.toast button');
  await until(`document.querySelector(${q(row)}) !== null`, 'undo brings it back');
  await saved();
  assert.equal(stored().items.find((i) => i.id === id).status, 'progress');
  await shot('tasks');

  step('filter, search, board and the command palette');
  await click('.filters [data-value="done"]');
  await until(`[...document.querySelectorAll('.item')].every((li) => li.classList.contains('done'))`, 'done only');
  await click('.filters [data-value="all"]');
  await click('.find');
  await type('latency');
  await until(`document.querySelectorAll('.item').length === 1`, 'search narrows');
  await js(`(() => { const f = document.querySelector('.find'); f.value = 'zzzz'; f.dispatchEvent(new Event('input')); })()`);
  await until(`document.querySelector('#panel .notice') !== null`, 'empty search state');
  await js(`(() => { const f = document.querySelector('.find'); f.value = ''; f.dispatchEvent(new Event('input')); })()`);
  await click('.view-head [data-value="board"]');
  await until(`document.querySelectorAll('.column').length === 4`, 'board');
  await noOverflow('board');
  await shot('board');
  await click('.view-head [data-value="list"]');
  await press('k', { modifiers: 4 });
  await until(`document.getElementById('palette').open`, 'palette');
  await type('mid-range');
  await until(`document.querySelector('#choice-0 span').textContent.includes('mid-range')`, 'a result');
  await shot('palette');
  await press('Enter');
  await until(`document.getElementById('editor').open`, 'the item opens');

  step('details drawer');
  await settle();
  await click('#editor textarea[rows="5"]');
  await type('PRIVATE-NOTE-e2e: try on a two year old phone');
  await click('.drawer-steps > .btn');
  await until(`document.activeElement.matches('.check-row .field')`, 'a new step, focused');
  await type('Record ten runs');
  await shot('drawer');
  await click('#editor [type="submit"]');
  await saved();
  await until(`!document.getElementById('editor').open`);
  assert.equal(stored().items.find((i) => i.id === id).checklist[0].text, 'Record ten runs');

  step('delete and undo');
  await click(`${row} .details`);
  await until(`document.getElementById('editor').open`);
  await click('#editor .drawer-foot .danger');
  await until(`!document.querySelector(${q(row)})`, 'deleted');
  await click('.toast button');
  await until(`document.querySelector(${q(row)}) !== null`, 'restored');
  await saved();

  step('publish one item, keep its notes private');
  assert.ok(!(await publicFeed()).includes('mid-range'), 'private until published');
  await click(`${row} .publish`);
  await saved();
  let feed = await publicFeed();
  assert.ok(feed.includes('mid-range'), 'published');
  assert.ok(!feed.includes('PRIVATE-NOTE-e2e') && !feed.includes('Record ten runs'), 'notes and steps stay private');

  step('roadmap and changelog');
  await go('roadmap');
  await noOverflow('roadmap');
  await shot('roadmap');
  const summary = '[data-milestone="pilot"] [aria-label="Milestone summary"]';
  await js(`(() => { const f = document.querySelector(${q(summary)}); f.value = 'Ten people, two weeks.'; f.dispatchEvent(new Event('change')); })()`);
  await saved();
  await go('changelog');
  await click('#panel [aria-label="New update title"]');
  await type('Latency check added to the plan');
  await press('Enter');
  await saved();
  assert.ok(!(await publicFeed()).includes('Latency check'), 'a draft is private');
  await click('#panel article.entry:first-of-type .switch input');
  await saved();
  await shot('changelog');

  step('public view matches the live feed');
  await go('public');
  assert.ok((await text('#preview')).includes('Latency check added'), 'preview');
  assert.ok(!(await text('#preview')).includes('PRIVATE-NOTE'), 'preview is the public copy');
  await click('.view-head .btn');
  await until(`document.querySelector('.live-result').textContent.length > 0`, 'a live check');
  await shot('public');

  step('a reload keeps everything');
  await js(`location.hash = 'tasks'`);
  await goto(`${url}?again#tasks`);
  await until(`document.querySelector('.item') !== null`, 'items after reload');
  assert.ok(await rowId('Measure answer latency on a mid-range phone'));

  step('a failed save says so and can be retried');
  await send('Network.enable');
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await click('.quick');
  await type('Written while offline');
  await press('Enter');
  await until(`document.getElementById('saved').textContent === 'Not saved'`, 'the failure is visible');
  await shot('offline');
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await click('.toast button');
  await saved();
  assert.ok(stored().items.some((i) => i.title === 'Written while offline'));
  browser.errors.length = 0; // the refused sign-in and the offline save are expected to log

  step('phones: 320 to 430 wide');
  for (const width of [320, 375, 390, 430]) {
    await size(width, 780, true);
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    for (const view of ['today', 'tasks', 'roadmap', 'changelog', 'public', 'hardware']) {
      await go(view);
      await settle();
      await noOverflow(`${view} at ${width}`);
    }
    await go('today');
    await settle();
    const small = await js(`[...document.querySelectorAll('.tabbar > :not(.glide), .side .btn, .side-search, .view .btn, .status, .publish, .priority, .icon-btn')].filter((e) => e.checkVisibility()).map((e) => [e.className || e.textContent.trim(), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]).filter(([, w, h]) => h < 36 || w < 36)`);
    assert.deepEqual(small, [], `small touch targets at ${width}`);
    if (width === 320 || width === 390) await shot(`phone-${width}-today`);
    await go('tasks');
    if (width === 390) await shot('phone-tasks');
  }
  await click('.tabbar .tab-new');
  await until(`document.getElementById('new-pop').matches(':popover-open')`, 'quick add on a phone');
  const box = await js(`(() => { const r = document.getElementById('new-pop').getBoundingClientRect(); return [r.left, r.top, r.right - innerWidth, r.bottom - innerHeight]; })()`);
  await settle();
  assert.ok(box[0] >= 0 && box[1] >= 0 && box[2] <= 0 && box[3] <= 0, `quick add fits the screen: ${box}`);
  await shot('phone-quick-add');
  await press('Escape');
  await click('.item .details');
  await until(`document.getElementById('editor').open`);
  await settle();
  await shot('phone-drawer');
  await click('.drawer-head .icon-btn');
  await until(`!document.getElementById('editor').open`, 'the drawer closes');
  await click('.tabbar [data-menu="more"]');
  await until(`document.getElementById('act-pop').matches(':popover-open')`, 'the More menu');
  await settle();
  const sheet = await js(`(() => { const r = document.getElementById('act-pop').getBoundingClientRect(); return [r.left, innerWidth - r.right, innerHeight - r.bottom, r.top]; })()`);
  assert.ok(sheet[0] >= 0 && sheet[1] >= 0 && sheet[2] >= 0 && sheet[3] >= 0, `the More sheet fits: ${sheet}`);
  await shot('phone-more');
  await press('Escape');

  step('rapid clicks leave one menu, closed');
  await size(1360, 900);
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await go('tasks');
  await settle();
  const first = await js(`document.querySelector('.item').dataset.id`);
  for (let i = 0; i < 6; i++) await click(`.item[data-id="${first}"] .status`);
  await sleep(500);
  assert.equal(await count('[popover]:popover-open'), 0, 'six clicks end closed');

  step('reduced motion');
  await browser.media({ 'prefers-reduced-motion': 'reduce' });
  await go('today');
  await sleep(600);
  assert.deepEqual(await js(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => (a.animationName || a.transitionProperty || 'script') + ' on ' + (a.effect.target?.className?.baseVal ?? a.effect.target?.className) + (a.effect.pseudoElement ?? ''))`), [], 'nothing keeps moving');
  await browser.media({ 'prefers-reduced-motion': '', 'prefers-color-scheme': 'light' });

  step('dark, then sign out');
  await browser.media({ 'prefers-color-scheme': 'dark' });
  await go('today');
  await shot('dark-today');
  await click('[data-menu="owner"]');
  await js(`[...document.querySelectorAll('#act-pop .menu-item')].find((b) => b.textContent === 'Sign out').setAttribute('data-test', 'out')`);
  await click('#act-pop [data-test="out"]');
  await until(`!document.getElementById('gate').hidden`, 'signed out');
  assert.equal((await fetch(`${url}api/data`)).status, 401);
  assert.equal(await js(`document.getElementById('panel').childElementCount`), 0, 'nothing private stays on screen');

  assert.deepEqual(browser.errors.filter((e) => !/401/.test(e)), [], 'no errors in the console');
  failed = false;
  console.log('Dashboard E2E passed.');
} finally {
  if (failed) {
    console.log('console:', browser.errors);
    if (shots) await browser.shot(`${shots}/failure.png`).catch(() => {});
  }
  await browser.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
