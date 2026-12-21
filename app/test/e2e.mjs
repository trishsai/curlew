// Drives the simulator in headless Chrome: handwritten text -> review -> reply -> speech.
// Run: npm run e2e [screenshot-folder]   (set CHROME to use another Chrome binary)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.mjs';

const shots = process.argv[2];
const app = createApp({ keyFor: async () => null });
await new Promise((r) => app.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${app.address().port}/`;
const profile = mkdtempSync(`${tmpdir()}/curlew-`);
const chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let failed = true;
try {
  const port = await new Promise((resolve, reject) => {
    chrome.on('error', reject);
    chrome.stderr.on('data', (d) => { const m = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(d); if (m) resolve(m[1]); });
    setTimeout(() => reject(new Error('Chrome did not start')), 20_000).unref();
  });
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) waiting.get(d.id)(d);
    else if (d.method === 'Runtime.exceptionThrown' || (d.method === 'Log.entryAdded' && d.params.entry.level === 'error')) errors.push(JSON.stringify(d.params));
  };
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, (d) => r(d.result)); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const until = async (expression, label) => {
    for (let i = 0; i < 100; i++) { if (await js(expression)) return; await new Promise((r) => setTimeout(r, 50)); }
    throw new Error(`timed out waiting for ${label}`);
  };
  const screen = `document.querySelector('[data-screen]:not([hidden])').dataset.screen`;
  const on = (name) => until(`${screen} === '${name}'`, name);
  const click = (selector) => js(`document.querySelector('${selector}').click()`);
  const shot = async (name) => { if (shots) writeFileSync(`${shots}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); };
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__spoken = []; speechSynthesis.speak = (u) => { __spoken.push(u.text); }; speechSynthesis.cancel = () => {};` });
  await size(1200, 900);
  await send('Page.navigate', { url });
  await until(`document.querySelectorAll('#provider option').length === 3`, 'providers');

  // From the empty question field, the band's Down key must reach Review.
  await js(`document.getElementById('composer').focus()`);
  await click('[data-key="ArrowDown"]');
  assert.equal(await js(`document.activeElement.id`), 'review-btn');

  await click('#opt-history'); await click('#opt-learning');
  await click('[data-sample="1"]'); await on('review');
  assert.equal(await js(`document.getElementById('draft').value`), 'why orangr moon?');
  await js(`const d = document.getElementById('draft'); d.value = 'why orange moon?'; d.dispatchEvent(new Event('input'))`);
  await shot('review');
  await click('#send'); await on('sending');
  await on('reply');
  assert.match(await js(`document.getElementById('answer').textContent`), /orange/);
  assert.match(await js(`document.getElementById('meta').textContent`), /Simulated/);
  await shot('reply');
  await click('#speak');
  assert.match(await js(`__spoken[0]`), /orange/);
  assert.equal(await js(`document.getElementById('speak').textContent`), 'Stop');
  await click('#speak');
  assert.equal(await js(`document.querySelectorAll('#history li').length`), 1);

  await click('[data-back]'); await on('idle');
  await click('[data-sample="1"]'); await on('review');
  assert.equal(await js(`document.getElementById('draft').value`), 'why orange moon?', 'correction suggested');
  await click('#keep');
  assert.equal(await js(`document.getElementById('draft').value`), 'why orangr moon?');

  // Keys only: move to Discard with the band's arrows and select it.
  await click('[data-key="ArrowRight"]');
  await until(`document.activeElement.textContent === 'Send' || document.activeElement.textContent === 'Discard'`, 'focus');
  for (let i = 0; i < 6 && await js(`document.activeElement.textContent !== 'Discard'`); i++) await click('[data-key="ArrowDown"]');
  await click('[data-key="Enter"]'); await on('idle');

  await click('[data-sample="0"]'); await on('review'); await click('#send'); await on('sending');
  await click('#cancel'); await on('review');
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(await js(screen), 'review', 'a cancelled reply never appears');
  await click('[data-back]'); await on('idle');

  await click('#erase');
  assert.equal(await js(`Object.keys(localStorage).length`), 0);
  await click('[data-sample="0"]'); await on('review'); await click('#send'); await on('reply');
  assert.equal(await js(`Object.keys(localStorage).length`), 0, 'nothing saved after erase');

  for (const [w, h] of [[320, 700], [390, 844], [768, 900], [1200, 900]]) {
    await size(w, h);
    assert.equal(await js(`document.documentElement.scrollWidth - innerWidth`), 0, `overflow at ${w}`);
  }
  await size(390, 844); await shot('mobile');
  await size(600, 600);
  await send('Page.navigate', { url: `${url}?glasses` });
  await until(`document.body.classList.contains('glasses') && document.querySelectorAll('#provider option').length === 3`, 'glasses mode');
  await js(`const f = document.getElementById('composer'); f.value = 'what is a curlew?'; f.dispatchEvent(new Event('change'))`);
  await on('review'); await click('#send'); await on('reply');
  assert.equal(await js(`document.documentElement.scrollHeight <= 600 && document.documentElement.scrollWidth <= 600`), true);
  assert.equal(await js(`[...document.querySelectorAll('[data-screen="reply"] button')].every((b) => b.getBoundingClientRect().bottom <= 600)`), true, 'controls on screen');
  await shot('glasses');
  assert.deepEqual(errors, []);
  failed = false;
  console.log('E2E passed: review, correction, reply, speech call, history, keys, Back, cancel, erase, layouts.');
} catch (error) {
  console.error(error.stack ?? error);
} finally {
  chrome.kill();
  app.closeAllConnections();
  app.close();
  await new Promise((r) => chrome.once('exit', r));
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  process.exit(failed ? 1 : 0);
}
