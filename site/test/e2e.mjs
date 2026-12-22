// Walks a visitor's journey through the public site in headless Chrome.
// Run: node site/test/e2e.mjs [screenshot-folder]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../scripts/browser.mjs';

const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

const root = fileURLToPath(new URL('../..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };
let broken = false; // makes the roadmap data fail, to see the error state
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  // Stands in for the dashboard's public feed, so the tests never depend on the deployed one.
  if (path === '/feed/api/public') path = '/data/roadmap.json';
  const base = join(root, path.startsWith('/shared/') ? 'shared' : 'site') + sep;
  const file = normalize(join(base, path.startsWith('/shared/') ? path.slice(8) : path.slice(1) || 'index.html'));
  try {
    if (!file.startsWith(base) || (broken && path.endsWith('roadmap.json'))) throw new Error('no');
    let body = await readFile(file);
    if (file.endsWith('index.html')) body = body.toString().replace(/(<meta name="curlew-studio" content=")[^"]*/, '$1/feed');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await launch();
const { js, until, click, press, size, goto, sleep, send } = browser;
const q = JSON.stringify;
const shot = async (name) => { if (shots) await browser.shot(`${shots}/${name}.png`); };
const step = (name) => process.stdout.write(`  ${name}\n`);
const noOverflow = async (label) => assert.equal(await js(`document.documentElement.scrollWidth - document.documentElement.clientWidth`), 0, `horizontal overflow: ${label}`);
const scrollTo = async (y) => { await js(`scrollTo({ top: ${y}, behavior: 'instant' })`); await sleep(750); };
const geometry = () => js(`(() => { const s = document.getElementById('how'); return { top: s.getBoundingClientRect().top + scrollY, travel: s.offsetHeight - s.querySelector('.story-stage').offsetHeight, live: s.classList.contains('live') }; })()`);
const state = () => js(`(() => ({ clip: document.querySelector('.story-lens').style.clipPath, flyer: document.querySelector('.flyer').style.transform + document.querySelector('.flyer').classList.contains('on'), cloud: document.querySelector('.cloudbreak')?.classList.contains('on') ?? false, scenes: [...document.querySelectorAll('.scene')].map((e) => e.style.opacity).join() }))()`);
const ready = async () => {
  await goto(url);
  await until(`document.getElementById('meter-done').textContent.includes('of')`, 'roadmap');
  await sleep(900);
};

let failed = true;
try {
  step('arrive');
  await size(1440, 900);
  await browser.media({ 'prefers-color-scheme': 'light' });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__vitals = { cls: 0, lcp: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __vitals.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) __vitals.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  ` });
  await ready();
  await noOverflow('1440');
  const vitals = await js('window.__vitals');
  console.log(`    LCP ${Math.round(vitals.lcp)} ms, CLS ${vitals.cls.toFixed(3)} (local)`);
  assert.ok(vitals.cls < 0.1, 'the page does not jump around while loading');
  await shot('hero');

  step('the progress chip opens into the milestones and closes again');
  await click('#hero-progress');
  await until(`document.getElementById('road-peek').matches(':popover-open')`);
  await sleep(500);
  await shot('peek');
  await press('Escape');
  await until(`!document.getElementById('road-peek').matches(':popover-open')`);
  assert.equal(await js('document.activeElement.id'), 'hero-progress', 'focus returns');
  for (let i = 0; i < 6; i++) await click('#hero-progress').catch(() => press('Escape'));
  await press('Escape');
  await sleep(500);
  assert.equal(await js(`document.querySelectorAll('[popover]:popover-open').length`), 0, 'rapid clicks do not leave it stuck');

  step('cloud and liquid run the same forwards and backwards');
  const g = await geometry();
  assert.ok(g.live, 'the moving story is on');
  const marks = [g.top - 450, g.top - 200, g.top + g.travel * 0.1, g.top + g.travel * 0.4];
  const down = [];
  for (const y of marks) { await scrollTo(y); await sleep(500); down.push(await state()); }
  await scrollTo(g.top + g.travel + 900);
  for (let i = marks.length - 1; i >= 0; i--) {
    await scrollTo(marks[i]);
    await sleep(500);
    const up = await state();
    assert.equal(up.clip, down[i].clip, `liquid at mark ${i}`);
    assert.equal(up.scenes, down[i].scenes, `scenes at mark ${i}`);
    assert.equal(up.cloud, down[i].cloud, `cloud at mark ${i}`);
    assert.equal(up.flyer.endsWith('true'), down[i].flyer.endsWith('true'), `control at mark ${i}`);
  }
  assert.ok(down[1].cloud, 'the cloud is up between the hero and the story');

  step('a hard flick up and down leaves nothing stuck');
  for (let i = 0; i < 6; i++) await js(`scrollTo({ top: ${i % 2 ? 0 : g.top + g.travel * 0.6}, behavior: 'instant' })`);
  await scrollTo(0);
  await sleep(700);
  const rest = await state();
  assert.equal(rest.cloud, false);
  assert.ok(rest.flyer.endsWith('false'));
  assert.equal(await js(`document.getElementById('demo-steps').style.visibility`), '', 'the demo has its control back');

  step('the dock jumps to a move');
  await scrollTo(g.top + g.travel * 0.3);
  await click('.story-rail button:nth-child(3)');
  await until(`document.querySelectorAll('.story-rail button')[2].getAttribute('aria-current') === 'true'`, 'third move');
  await sleep(900);
  await shot('story-send');

  step('frame pacing on a processor slowed four times');
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await scrollTo(0);
  const pace = await js(`new Promise((done) => {
    const gaps = []; let last = performance.now(); let y = 0; const end = ${g.top + g.travel * 0.9};
    const tick = (now) => { gaps.push(now - last); last = now; y += end / 260; scrollTo({ top: y, behavior: 'instant' }); if (y < end) requestAnimationFrame(tick); else { gaps.sort((a, b) => a - b); done({ median: gaps[gaps.length >> 1], p95: gaps[Math.floor(gaps.length * 0.95)], frames: gaps.length }); } };
    requestAnimationFrame(tick);
  })`);
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(`    median ${pace.median.toFixed(1)} ms, 95th ${pace.p95.toFixed(1)} ms over ${pace.frames} frames (headless)`);
  assert.ok(pace.median < 34, 'at least 30 frames a second while scrolling');

  step('the pause switch stops the moving story');
  await scrollTo(0);
  await click('#motion');
  await sleep(400);
  assert.equal((await geometry()).live, false);
  assert.equal(await js(`document.querySelectorAll('.cloudbreak.on, .flyer.on').length`), 0);
  await scrollTo((await geometry()).top - 40);
  await shot('paused-story');
  await noOverflow('paused');
  await click('#motion');
  await sleep(400);
  assert.equal((await geometry()).live, true);

  step('roadmap filters, meter and tabs');
  await js(`document.getElementById('roadmap').scrollIntoView({ behavior: 'instant' })`);
  await sleep(900);
  await shot('roadmap');
  await click('#road-filter [data-value="hardware"]');
  await until(`document.querySelectorAll('#road details[open]').length > 0`, 'hardware items');
  await click('#road-filter [data-value="all"]');
  await click('#meter-track a:nth-child(2)');
  await until(`document.querySelector('#road details[open]') !== null`);
  for (const [tabs, value] of [['#shot-tabs', 'phone'], ['#pv-tabs', 'claude'], ['#setup-tabs', 'glasses']]) {
    await click(`${tabs} [data-value="${value}"]`);
    assert.equal(await js(`document.querySelector('${tabs} [data-value="${value}"]').getAttribute('aria-selected')`), 'true');
  }
  await until(`document.getElementById('shot-img').complete && document.getElementById('shot-img').naturalWidth > 0`, 'phone screenshot');

  step('milestones: rapid clicks, and scrolling either way while open');
  await js(`document.getElementById('roadmap').scrollIntoView({ behavior: 'instant' })`);
  await sleep(600);
  const row = `document.querySelector('#road > li:nth-child(3) details')`;
  const height = () => js(`Math.round(${row}.getBoundingClientRect().height)`);
  if (await js(`${row}.open`)) { await js(`${row}.open = false`); await sleep(400); }
  const closed = await height();
  for (let i = 0; i < 9; i++) { await js(`${row}.querySelector('summary').click()`); await sleep(25); }
  await sleep(450);
  assert.equal(await js(`${row}.open`), true, 'an odd number of clicks leaves it open');
  const opened = await height();
  assert.ok(opened > closed + 40, `open to its full height after rapid clicks (${closed} to ${opened})`);
  for (const [distance, speed] of [[300, 250], [-300, 250], [900, 4000], [-600, 4000], [500, 4000], [-800, 4000]]) {
    const from = await js('scrollY');
    await send('Input.synthesizeScrollGesture', { x: 700, y: 450, yDistance: -distance, speed, gestureSourceType: 'mouse', preventFling: true });
    await sleep(60);
    assert.ok(Math.sign((await js('scrollY')) - from) === Math.sign(distance), `the page follows a ${distance}px gesture`);
  }
  assert.equal(await height(), opened, 'scrolling does not disturb the open row');
  await js(`${row}.querySelector('summary').click()`);
  await sleep(450);
  assert.equal(await height(), closed, 'and it closes back to where it started');

  step('moving the pointer does not restyle the whole page');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 400 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 460, y: 430 });
  await sleep(100);
  assert.doesNotMatch(await js(`document.documentElement.getAttribute('style') ?? ''`), /cursor/, 'no per-move variable on the root');

  step('keyboard: skip link, then tab through the hero');
  await scrollTo(0);
  await ready();
  await press('Tab');
  assert.equal(await js('document.activeElement.textContent'), 'Skip to content');
  const reached = [];
  for (let i = 0; i < 16; i++) { await press('Tab'); reached.push(await js(`document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label') || document.activeElement.id`)); }
  assert.ok(reached.some((t) => t.startsWith('Open Curlew')) && reached.some((t) => t.startsWith('View on GitHub')), reached.join(' | '));

  step('phones: 320 to 430 wide');
  for (const width of [320, 375, 390, 430]) {
    await size(width, 780, true);
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await ready();
    await noOverflow(`hero at ${width}`);
    if (width === 320 || width === 390) await shot(`phone-${width}-hero`);
    const height = await js('document.documentElement.scrollHeight');
    for (let y = 0; y < height; y += 1400) { await js(`scrollTo({ top: ${y}, behavior: 'instant' })`); await sleep(60); await noOverflow(`${width} at ${y}`); }
    await scrollTo(0);
    const small = await js(`[...document.querySelectorAll('.nav .btn, .hero .btn, .progress-chip, .seg button, .road summary, .menu-item, .cta .btn')].filter((e) => e.checkVisibility()).map((e) => [e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label'), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 34)`);
    assert.deepEqual(small, [], `small touch targets at ${width}`);
  }
  await click('.nav-menu');
  await until(`document.getElementById('nav-pop').matches(':popover-open')`);
  await sleep(600);
  await shot('phone-menu');
  await press('Escape');
  await js(`document.getElementById('how').scrollIntoView({ behavior: 'instant' })`);
  const p = await geometry();
  await scrollTo(p.top + p.travel * 0.4);
  await shot('phone-story');
  await js(`document.getElementById('roadmap').scrollIntoView({ behavior: 'instant' })`);
  await sleep(900);
  await shot('phone-roadmap');

  step('reduced motion: everything is there, nothing moves');
  await size(1440, 900);
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await browser.media({ 'prefers-reduced-motion': 'reduce', 'prefers-color-scheme': 'dark' });
  await ready();
  assert.equal((await geometry()).live, false);
  assert.equal(await js(`document.querySelectorAll('.cloudbreak.on, .flyer.on').length`), 0);
  assert.equal(await js(`[...document.querySelectorAll('.scene')].every((s) => getComputedStyle(s).opacity === '1' && s.getBoundingClientRect().height > 100)`), true);
  assert.deepEqual(await js(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName || a.transitionProperty || 'script')`), []);
  await js(`document.getElementById('how').scrollIntoView({ behavior: 'instant' })`);
  await sleep(500);
  await shot('reduced-story-dark');

  step('when the roadmap cannot load, it says so and can retry');
  await browser.media({ 'prefers-reduced-motion': '', 'prefers-color-scheme': 'light' });
  assert.deepEqual(browser.errors, [], 'no errors in the console');
  broken = true;
  await goto(url);
  await until(`document.querySelector('#road .notice') !== null`, 'the error state');
  await js(`document.getElementById('roadmap').scrollIntoView({ behavior: 'instant' })`);
  await sleep(600);
  await shot('roadmap-error');
  broken = false;
  await click('#road .notice .btn');
  await until(`document.querySelectorAll('#road details').length > 0`, 'retry works');

  failed = false;
  console.log('Public site E2E passed.');
} finally {
  if (failed) {
    console.log('console:', browser.errors);
    await shot('failure').catch(() => {});
  }
  await browser.close();
  server.close();
}
