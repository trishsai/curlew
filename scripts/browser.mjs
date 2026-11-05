// A very small headless Chrome driver over the DevTools protocol, so browser tests need no packages.
// Set CHROME to use another Chrome or Chromium binary.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const DEFAULT = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  const profile = mkdtempSync(`${tmpdir()}/curlew-`);
  const chrome = spawn(process.env.CHROME || DEFAULT,
    ['--headless=new', '--remote-debugging-port=0', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${profile}`, ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] });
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
  const listeners = new Set();
  ws.onmessage = (message) => {
    const d = JSON.parse(message.data);
    if (d.id) return waiting.get(d.id)?.(d);
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(`${d.params.entry.text} ${d.params.entry.url ?? ''}`);
    for (const fn of listeners) fn(d);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++id, (d) => { waiting.delete(d.id); if (d.error) reject(new Error(`${method}: ${d.error.message}`)); else resolve(d.result); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');

  const js = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (out.exceptionDetails) throw new Error(`${out.exceptionDetails.exception?.description ?? out.exceptionDetails.text} in: ${expression}`);
    return out.result.value;
  };
  const until = async (expression, label = expression, tries = 120) => {
    for (let i = 0; i < tries; i++) { if (await js(expression).catch(() => false)) return; await sleep(50); }
    throw new Error(`timed out waiting for ${label}`);
  };
  const q = (selector) => JSON.stringify(selector);
  const api = {
    send, js, until, errors, sleep,
    on: (fn) => listeners.add(fn),
    async goto(url) {
      await send('Page.navigate', { url });
      await until(`document.readyState === 'complete' && location.href !== 'about:blank'`, `load ${url}`);
    },
    /** A real pointer click at the element's centre, so overlap and hit-area problems show up. */
    async click(selector) {
      const probe = `(() => { const el = document.querySelector(${q(selector)}); if (!el) return { ok: false, by: 'nothing: no such element' }; el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, ok: r.width > 0 && (el === hit || el.contains(hit)), by: hit && (hit.id || String(hit.className)) }; })()`;
      let box;
      for (let i = 0; i < 40; i++) { // wait for it to appear and for transitions to finish
        box = await js(probe);
        if (box.ok) break;
        await sleep(50);
      }
      if (!box.ok) throw new Error(`${selector} is covered by ${box.by}`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
    },
    async press(key, { modifiers = 0 } = {}) {
      const codes = { Enter: 13, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, ' ': 32, End: 35, Home: 36 };
      const base = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: codes[key], modifiers };
      // With Ctrl or Meta held the key produces no text, as on a real keyboard.
      const text = modifiers & 6 ? null : key === 'Enter' ? '\r' : key === ' ' ? ' ' : null;
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    },
    type: (text) => send('Input.insertText', { text }),
    size: (width, height, mobile = width < 500) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }),
    media: (features) => send('Emulation.setEmulatedMedia', { features: Object.entries(features).map(([name, value]) => ({ name, value })) }),
    async shot(path, { full = false } = {}) {
      const params = full ? { captureBeyondViewport: true, clip: { x: 0, y: 0, scale: 1, ...(await js(`({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })`)) } } : {};
      writeFileSync(path, Buffer.from((await send('Page.captureScreenshot', params)).data, 'base64'));
    },
    async close() {
      chrome.kill();
      await new Promise((r) => chrome.once('exit', r));
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
  return api;
}
