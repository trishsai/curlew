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
// The timeline in story.js, in hundredths of a screen: the pool, four moves of 76, then the glasses.
const [POOL, SCENE, GLASS, TRAVEL] = [87, 76, 391, 575];
const place = (g, v) => g.top + (g.travel * v) / TRAVEL;
const state = () => js(`(() => ({ clip: document.querySelector('.story-lens').style.clipPath, flyer: document.querySelector('.flyer').style.transform + document.querySelector('.flyer').classList.contains('on'), cloud: document.querySelector('.cloudbreak')?.classList.contains('on') ?? false, scenes: [...document.querySelectorAll('.scene')].map((e) => e.style.opacity).join(), lens: [document.querySelector('.scene:last-child .scene-art').style.transform, document.getElementById('story-glass').style.visibility, document.getElementById('see').style.scale, document.querySelector('.story-rail').style.opacity, document.querySelector('.thread-done').getAttribute('d')].join('|') }))()`);
const ready = async () => {
  await goto(url);
  await until(`document.getElementById('meter-done').textContent.includes('of')`, 'roadmap');
  await sleep(900);
};

// The screenshots keep their own proportions, start on the phone picture, and open full size.
async function preview(width) {
  await js(`document.getElementById('see').scrollIntoView({ behavior: 'instant' })`);
  await sleep(500);
  assert.equal(await js(`document.querySelector('#shot-tabs [aria-selected="true"]').dataset.value`), 'phone', `phone picture first at ${width}`);
  for (const name of ['phone', 'glasses', 'desktop']) {
    await click(`#shot-tabs [data-value="${name}"]`);
    await until(`(() => { const i = document.getElementById('shot-img'); return i.complete && i.naturalWidth > 0 && i.src.includes('${name}'); })()`, name);
    await sleep(450);
    const fit = await js(`(() => { const i = document.getElementById('shot-img'); const box = i.getBoundingClientRect(); const cap = document.querySelector('#shot figcaption').getBoundingClientRect(); return { stretch: (i.offsetWidth / i.offsetHeight) / (i.naturalWidth / i.naturalHeight), off: Math.abs((box.left + box.right) / 2 - (cap.left + cap.right) / 2), gap: cap.top - box.bottom }; })()`);
    assert.ok(Math.abs(fit.stretch - 1) < 0.01, `${name} keeps its proportions at ${width}: ${fit.stretch}`);
    assert.ok(fit.off <= 1 && fit.gap >= 0 && fit.gap <= 24, `${name} caption is centred and close at ${width}: ${fit.off}, ${fit.gap}`);
    if (width === 390) await shot(`phone-390-shot-${name}`);
  }
  await click('#shot-img');
  await until(`document.getElementById('shot-dialog').open`, 'tapping the picture opens it');
  await press('Escape');
  await until(`!document.getElementById('shot-dialog').open`);
  await click('#shot-zoom');
  await until(`document.getElementById('shot-dialog').open`, 'the full-size view');
  await sleep(300);
  assert.equal(await js('document.activeElement.id'), 'shot-close', 'focus moves into the view');
  assert.ok(await js(`document.getElementById('shot-full').getBoundingClientRect().width >= 900`), 'large enough to read, and pannable');
  if (width === 390) await shot('phone-390-shot-full');
  await press('Escape');
  await until(`!document.getElementById('shot-dialog').open`);
  assert.equal(await js('document.activeElement.id'), 'shot-zoom', 'and returns');
}

// The thread: four equal places on one baseline, centred, clear of the scene, and never doubled.
const read = () => js(`(() => {
  const rail = document.querySelector('.story-rail'); const r = rail.getBoundingClientRect();
  const buttons = [...rail.querySelectorAll('button')].map((b) => b.getBoundingClientRect());
  const labels = [...rail.querySelectorAll('span')].map((e) => e.getBoundingClientRect());
  const icons = [...rail.querySelectorAll('.node')].map((e) => e.getBoundingClientRect());
  const pearl = rail.querySelector('.pearl').getBoundingClientRect();
  const current = [...rail.querySelectorAll('button')].findIndex((b) => b.getAttribute('aria-current') === 'true');
  const scene = document.querySelectorAll('.scene')[current];
  const low = Math.max(...[...scene.querySelectorAll('.scene-copy, .scene-art')].map((e) => e.getBoundingClientRect().bottom));
  const mid = (b) => (b.left + b.right) / 2;
  return { current, left: r.left, right: document.documentElement.clientWidth - r.right, top: r.top, bottom: innerHeight - r.bottom, shown: Number(getComputedStyle(rail).opacity), widths: buttons.map((b) => Math.round(b.width)), heights: buttons.map((b) => Math.round(b.height)), lines: labels.map((l) => Math.round(l.top)), rows: icons.map((l) => Math.round(l.top)), aligned: labels.map((l, i) => Math.abs(mid(l) - mid(icons[i]))), text: labels.map((l) => Math.round(l.width)), low, pearl: mid(pearl), nodes: icons.map(mid) };
})()`);
async function dock(width, height) {
  const g = await geometry();
  assert.ok(g.live, `the story moves at ${width}x${height}`);
  for (let i = 0; i < 4; i++) {
    await scrollTo(place(g, POOL + SCENE * (i + 0.66)));
    const d = await read();
    assert.equal(d.current, i, `move ${i + 1} at ${width}`);
    assert.ok(d.shown > 0.99 && Math.abs(d.left - d.right) <= 1, `thread centred at ${width}: ${d.left} / ${d.right}`);
    assert.ok(Math.max(...d.widths) - Math.min(...d.widths) <= 1, `equal places: ${d.widths}`);
    assert.ok(d.heights.every((h) => h >= 44) && d.bottom >= 8, `touch targets: ${d.heights}, ${d.bottom} from the edge`);
    assert.ok(new Set(d.lines).size === 1 && new Set(d.rows).size === 1 && d.aligned.every((x) => x <= 1), `one baseline, label under icon: ${d.lines} ${d.rows} ${d.aligned}`);
    assert.ok(d.text.every((w) => w > 16), `every label readable: ${d.text}`);
    assert.ok(d.low <= d.top, `scene ${i + 1} clears the thread at ${width}x${height}: ${d.low} > ${d.top}`);
    assert.ok(Math.abs(d.pearl - d.nodes[i]) <= 1, `the pearl rests on move ${i + 1}`);
    if (width === 390 || height === 568) await shot(`phone-${width}x${height}-move-${i + 1}`);
  }
  // between moves the pearl is on the line and the labels have not moved
  const still = (await read()).lines[0];
  let before = -1;
  for (let v = POOL + SCENE * 0.7; v < POOL + SCENE * 1.3; v += 4) {
    await js(`scrollTo({ top: ${place(g, v)}, behavior: 'instant' })`);
    await sleep(60);
    const d = await read();
    assert.ok(d.pearl >= before && d.lines.every((y) => y === still), `the pearl only moves forward, labels stay put at ${v}`);
    before = d.pearl;
  }
  // rapid taps: the last one asked for wins
  await scrollTo(place(g, 170));
  for (const n of [4, 1, 3, 2, 4, 2]) { await js(`document.querySelector('.story-rail button:nth-of-type(${n})').click()`); await sleep(40); }
  await sleep(90);
  if (width === 390) await shot('phone-390-dock-midway');
  await sleep(1300);
  assert.equal((await read()).current, 1, 'rapid taps end on the last choice');
  await noOverflow(`story at ${width}`);
}

// The glasses: out of the lens and back through it, in small steps both ways.
const view = () => js(`(() => {
  const a = document.querySelector('.scene:last-child .scene-art'); const r = a.getBoundingClientRect();
  const glass = document.getElementById('story-glass'); const night = document.querySelector('.story-night');
  const t = document.getElementById('see-title').getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, w: document.documentElement.clientWidth, h: innerHeight, seen: a.style.opacity === '' ? 1 : Number(a.style.opacity),
    glass: glass.style.visibility === 'visible' ? Number(glass.style.opacity || 1) : 0, night: night.style.visibility !== 'hidden',
    note: Number(document.querySelector('.story-end figcaption').style.opacity), noteTop: document.querySelector('.story-end figcaption').getBoundingClientRect().top, rail: Number(document.querySelector('.story-rail').style.opacity), railTop: document.querySelector('.story-rail').getBoundingClientRect().top,
    noteBottom: document.querySelector('.story-end figcaption').getBoundingClientRect().bottom, title: t.top };
})()`);
async function lens(width, height) {
  const g = await geometry();
  const down = {};
  const stops = [];
  for (let v = 0; v <= 184; v += 4) stops.push(v);
  let last = null;
  for (const v of stops) {
    await js(`scrollTo({ top: ${place(g, GLASS + v)}, behavior: 'instant' })`);
    await sleep(v ? 170 : 700);
    const f = await view();
    const where = `${v} at ${width}x${height}`;
    if (v < 160) assert.ok(f.glass === 1 || f.night, `never an empty frame: ${where}`);
    if (f.seen > 0.3) assert.ok(f.left >= -1 && f.right <= f.w + 1 && f.top >= 0 && f.bottom <= f.h, `the answer is whole: ${where} ${JSON.stringify(f)}`);
    if (last && f.seen > 0.05 && last.seen > 0.05) {
      const ratio = f.width / last.width;
      assert.ok(ratio > 0.68 && ratio < 1.42, `no sudden scaling: ${ratio.toFixed(2)} ${where}`);
      assert.ok(Math.abs(f.left - last.left) < f.w * 0.2, `no jump: ${where}`);
    }
    if (f.note > 0.5 && f.rail > 0.5) assert.ok(f.noteBottom <= f.railTop && f.bottom < f.noteTop, `answer, note and thread are apart: ${where}`);
    if (v % 16 === 0) { down[v] = (await state()).lens; if (width === 390 || width === 1440) await shot(`lens-${width}-${String(v).padStart(3, '0')}`); }
    last = f;
  }
  // out the other side: the next section is in front and can be used
  await js(`document.getElementById('see').scrollIntoView({ behavior: 'instant' })`);
  await sleep(500);
  const end = await js(`(() => { const t = document.querySelector('#shot-tabs button').getBoundingClientRect(); const h = document.getElementById('see-title').getBoundingClientRect(); return { usable: Boolean(document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2)?.closest('#shot-tabs')), scale: document.getElementById('see').style.scale, glass: document.getElementById('story-glass').style.visibility, clear: h.top - document.querySelector('.nav-pill').getBoundingClientRect().bottom }; })()`);
  assert.deepEqual([end.usable, end.scale, end.glass], [true, '', 'hidden'], `the next section has arrived at ${width}`);
  assert.ok(end.clear >= 0, `its heading clears the navigation at ${width}: ${end.clear}`);
  for (const v of Object.keys(down).reverse()) {
    await scrollTo(place(g, GLASS + Number(v)));
    assert.equal((await state()).lens, down[v], `the same frame on the way back: ${v} at ${width}`);
  }
}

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
  const marks = [g.top - 450, g.top - 200, place(g, 46), place(g, 184)];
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

  step('the control on its way to the thread never covers the title');
  for (let v = -40; v <= 76; v += 4) {
    await js(`scrollTo({ top: ${place(g, v)}, behavior: 'instant' })`);
    await sleep(170);
    const f = await js(`(() => { const a = document.querySelector('.flyer'); const b = document.querySelector('.story-front h2'); const [r, t] = [a.getBoundingClientRect(), b.getBoundingClientRect()]; return { on: a.classList.contains('on'), apart: r.bottom <= t.top || r.top >= t.bottom, title: Number(document.querySelector('.story-front').style.opacity) }; })()`);
    assert.ok(!f.on || f.apart || f.title < 0.05, `clear of the title at ${v}: ${JSON.stringify(f)}`);
  }

  step('a hard flick up and down leaves nothing stuck');
  for (let i = 0; i < 6; i++) await js(`scrollTo({ top: ${i % 2 ? 0 : g.top + g.travel * 0.6}, behavior: 'instant' })`);
  await scrollTo(0);
  await sleep(700);
  const rest = await state();
  assert.equal(rest.cloud, false);
  assert.ok(rest.flyer.endsWith('false'));
  assert.equal(await js(`document.getElementById('demo-steps').style.visibility`), '', 'the demo has its control back');

  step('the thread jumps to a move, by pointer and by keyboard');
  await scrollTo(place(g, 138));
  await click('.story-rail button:nth-of-type(3)');
  await until(`document.querySelectorAll('.story-rail button')[2].getAttribute('aria-current') === 'true'`, 'third move');
  await sleep(900);
  await shot('story-send');
  await scrollTo(0);
  await js(`document.querySelector('.story-rail button:nth-of-type(2)').focus({ focusVisible: true })`);
  await until(`document.querySelectorAll('.story-rail button')[1].getAttribute('aria-current') === 'true' && Number(document.querySelector('.story-rail').style.opacity) === 1`, 'focus brings a hidden step into view');
  // let the smooth scroll finish, or the next jump lands on top of it
  await js(`new Promise((done) => { let y = -1; const wait = setInterval(() => { if (y === scrollY) { clearInterval(wait); done(); } y = scrollY; }, 120); })`);

  step('out of the lens and through it: whole, continuous and reversible');
  await lens(1440, 900);

  step('losing the graphics context falls back, and recovers');
  await scrollTo(place(g, GLASS + 60));
  await js(`window.__lose = document.getElementById('story-glass').getContext('webgl').getExtension('WEBGL_lose_context'); __lose.loseContext()`);
  await sleep(200);
  await scrollTo(place(g, GLASS + 110));
  assert.ok((await view()).night, 'the styled night is back');
  assert.match(await js(`document.querySelector('.story-lens').style.clipPath`), /path/);
  await js('__lose.restoreContext()');
  await sleep(300);
  await scrollTo(place(g, GLASS + 60));
  assert.equal((await view()).glass, 1, 'and so are the glasses');

  step('frame pacing on a processor slowed four times');
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await scrollTo(0);
  const pace = await js(`new Promise((done) => {
    const gaps = []; let last = performance.now(); let y = 0; const end = ${g.top + g.travel};
    const tick = (now) => { gaps.push(now - last); last = now; y += end / 320; scrollTo({ top: y, behavior: 'instant' }); if (y < end) requestAnimationFrame(tick); else { gaps.sort((a, b) => a - b); done({ median: gaps[gaps.length >> 1], p95: gaps[Math.floor(gaps.length * 0.95)], frames: gaps.length }); } };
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
    // settle first: a smooth scroll still in flight moves the target out from under the pointer
    await js(`document.querySelector('${tabs}').scrollIntoView({ block: 'center', behavior: 'instant' })`);
    await sleep(400);
    await click(`${tabs} [data-value="${value}"]`);
    assert.equal(await js(`document.querySelector('${tabs} [data-value="${value}"]').getAttribute('aria-selected')`), 'true', `${tabs} ${value}`);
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
    await preview(width);
    await dock(width, 780);
    if (width !== 375) await lens(width, 780);
  }
  step('a short phone: the story still clears its thread');
  await size(320, 568, true);
  await ready();
  await dock(320, 568);
  await lens(320, 568);
  step('a phone on its side gets the plain cards');
  await size(844, 390, true);
  await ready();
  assert.equal((await geometry()).live, false);
  await noOverflow('landscape');
  await js(`document.getElementById('how').scrollIntoView({ behavior: 'instant' })`);
  await sleep(400);
  await shot('landscape-story');
  await size(430, 780, true);
  await ready();
  await click('.nav-menu');
  await until(`document.getElementById('nav-pop').matches(':popover-open')`);
  await sleep(600);
  await shot('phone-menu');
  await press('Escape');
  await js(`document.getElementById('how').scrollIntoView({ behavior: 'instant' })`);
  const p = await geometry();
  await scrollTo(place(p, 184));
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
  await js(`document.querySelector('.story-end').scrollIntoView({ block: 'center', behavior: 'instant' })`);
  await until(`document.querySelector('.lens-answer').style.transform.startsWith('matrix3d')`, 'the still picture of the glasses');
  await shot('reduced-glasses-dark');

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
