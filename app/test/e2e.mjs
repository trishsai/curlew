// Drives the whole app in headless Chrome: full page, simulator, glasses view and a paired relay.
// Run: npm run e2e [screenshot-folder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { launch } from '../../scripts/browser.mjs';
import { hashPassword } from '../../studio/lib/auth.js';
import { Conflict } from '../../studio/lib/store.js';
import { createChatGPT } from '../src/chatgpt/auth.mjs';
import { sign } from '../public/core/sign.js';
import { serveStatic } from '../src/http.mjs';
import { createHosted } from '../src/link/hosted.mjs';
import { cachedLinkStore } from '../src/link/store.mjs';
import { createChatGPTProvider } from '../src/providers/chatgpt.mjs';
import { providers as base } from '../src/providers/index.mjs';
import { createRelay } from '../src/relay/relay.mjs';
import { createApp } from '../src/server.mjs';
import { createStore } from '../src/store.mjs';

const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

// A throwaway config folder and no keys: nothing here can spend money or touch your settings.
const dir = mkdtempSync(`${tmpdir()}/curlew-e2e-`);
const env = { CURLEW_CONFIG_DIR: dir, CURLEW_NO_KEYCHAIN: '1', CURLEW_OLLAMA_URL: 'http://127.0.0.1:9', CURLEW_RELAY_PROVIDERS: 'mock' };
const store = createStore(dir);
const chatgpt = createChatGPT({ store });
const providers = { mock: base.mock, ollama: base.ollama, chatgpt: createChatGPTProvider(chatgpt), openai: base.openai, anthropic: base.anthropic };
const relay = createRelay({ store, providers, env });
const app = createApp({ providers, env, chatgpt, relay });

// The hosted link as Vercel would run it, with the document held in memory instead of Blob storage.
const PASSWORD = 'e2e only, not a real password';
let saved = null;
let tag = 0;
const link = createHosted({
  store: cachedLinkStore({
    read: async () => saved && { data: structuredClone(saved), etag: String(tag) },
    write: async (data, etag) => {
      if ((saved ? String(tag) : null) !== etag) throw new Conflict();
      saved = structuredClone(data);
      tag += 1;
    },
  }),
  env: { CURLEW_OWNER_HASH: await hashPassword(PASSWORD), CURLEW_SESSION_SECRET: 'e2e'.repeat(12) },
  providers: { mock: base.mock },
});
const hostedServer = createServer(async (req, res) => {
  if (!req.url.startsWith('/api/')) return serveStatic(res, new URL(req.url, 'http://localhost').pathname);
  const response = await link(new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method, headers: req.headers, ...(req.method === 'GET' ? {} : { body: Readable.toWeb(req), duplex: 'half' }),
  }));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(await response.text());
});

for (const server of [relay.server, app, hostedServer]) await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${app.address().port}/`;

const browser = await launch();
const { js, until, click, press, type, size, goto, sleep } = browser;
const shot = async (name, options) => { if (shots) await browser.shot(`${shots}/${name}.png`, options); };
const state = () => js(`[...document.querySelectorAll('[data-view="ask"] [data-state]')].find((e) => !e.hidden).dataset.state`);
const onState = (name) => until(`(() => { const e = document.querySelector('[data-view="ask"] [data-state="${name}"]'); return e && !e.hidden; })()`, `ask state ${name}`);
const view = (name) => until(`!document.querySelector('[data-view="${name}"]').hidden && document.querySelector('[data-view="${name}"]').childElementCount > 0`, `view ${name}`);
const text = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`);
const focused = () => js(`document.activeElement.id || document.activeElement.textContent.trim()`);
const noOverflow = async (label) => assert.equal(await js(`document.documentElement.scrollWidth - document.documentElement.clientWidth`), 0, `horizontal overflow: ${label}`);
const step = (name) => process.stdout.write(`  ${name}\n`);

let failed = true;
try {
  await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__spoken = []; speechSynthesis.speak = (u) => { __spoken.push(u.text); window.__utterance = u; }; speechSynthesis.cancel = () => {};` });
  await size(1280, 860);
  await goto(url);
  await until(`document.querySelector('#provider-name').textContent === 'Simulated'`);
  await sleep(400);
  await shot('ask-desktop');

  step('typing, review and explicit send');
  assert.equal(await js(`document.getElementById('review-btn').disabled`), true);
  await click('#composer');
  await type('why orangr moon?');
  await press('Enter');
  await onState('review');
  assert.equal(await focused(), 'draft');
  assert.match(await text('#destination'), /simulated reply/i);
  await js(`{ const d = document.getElementById('draft'); d.value = 'why orange moon?'; d.dispatchEvent(new Event('input')); }`);
  await shot('ask-review');
  await click('#send');
  await onState('sending');
  await shot('ask-sending');
  await onState('reply');
  assert.match(await text('#answer'), /orange/);
  assert.match(await text('#meta'), /Simulated/);
  assert.equal(await focused(), 'answer');

  step('read aloud, stop, replay');
  await click('#speak');
  assert.match(await js(`__spoken[0]`), /orange/);
  assert.equal(await js(`document.getElementById('speak').getAttribute('aria-label')`), 'Stop');
  await sleep(300);
  await shot('ask-speaking');
  await click('#speak');
  assert.equal(await js(`document.getElementById('speak').getAttribute('aria-label')`), 'Replay');
  await click('#speak');
  await js(`__utterance.onend()`);
  assert.equal(await js(`document.getElementById('speak').getAttribute('aria-label')`), 'Replay');

  step('follow-up keeps context until told otherwise');
  await click('#follow');
  await onState('idle');
  assert.match(await text('#context-text'), /orange moon/);
  await type('what is a curlew?');
  await press('Enter');
  await onState('review');
  await press('Enter', { modifiers: 2 }); // Ctrl Enter sends
  await onState('reply');
  assert.match(await text('#answer'), /^Following up: A curlew/);
  await click('[data-state="reply"] [data-discard]');
  await onState('idle');
  assert.equal(await js(`document.getElementById('context').hidden`), true);

  step('failure, retry, edit, and cancel');
  await click('[data-sample="why orange moon?"]');
  await onState('review');
  await js(`{ const d = document.getElementById('draft'); d.value = 'simulate an error'; d.dispatchEvent(new Event('input')); }`);
  await click('#send');
  await onState('error');
  assert.match(await text('#problem'), /simulated failure/);
  assert.equal(await focused(), 'retry');
  await shot('ask-error');
  await click('#retry');
  await onState('sending');
  await onState('error');
  await click('#revise');
  await onState('review');
  await js(`{ const d = document.getElementById('draft'); d.value = 'why orange moon?'; d.dispatchEvent(new Event('input')); }`);
  await js(`const b = document.getElementById('send'); b.click(); b.click(); b.click()`); // repeated presses send once
  await onState('sending');
  await click('#cancel');
  await onState('review');
  await sleep(1100);
  assert.equal(await state(), 'review', 'a cancelled reply never appears');
  await click('[data-state="review"] [data-discard]');
  await onState('idle');

  browser.errors.splice(0, browser.errors.length, ...browser.errors.filter((e) => !/502/.test(e))); // the simulated failures

  step('provider popover: anchored, keyboard, Escape, rapid clicks');
  await click('#provider-chip');
  await until(`document.getElementById('provider-pop').matches(':popover-open')`);
  await sleep(260);
  const anchor = await js(`(() => { const p = document.getElementById('provider-pop').getBoundingClientRect(), t = document.getElementById('provider-chip').getBoundingClientRect(); return { below: p.top - t.bottom, inside: p.left >= 0 && p.right <= innerWidth }; })()`);
  assert.ok(anchor.below >= 4 && anchor.below <= 14 && anchor.inside, `popover placement ${JSON.stringify(anchor)}`);
  assert.equal(await js(`document.getElementById('provider-chip').getAttribute('aria-expanded')`), 'true');
  await shot('provider-popover');
  await press('Escape');
  await until(`!document.getElementById('provider-pop').matches(':popover-open')`);
  await until(`document.getElementById('provider-chip').getAttribute('aria-expanded') === 'false'`); // toggle events are asynchronous
  assert.equal(await focused(), 'provider-chip');
  await press('ArrowDown');
  await until(`document.activeElement.getAttribute('data-choose') === 'mock'`, 'focus on the current choice');
  await press('ArrowDown');
  assert.equal(await js(`document.activeElement.getAttribute('data-choose')`), 'ollama');
  await press('Escape');
  for (let i = 0; i < 6; i++) await click('#provider-chip');
  await sleep(300);
  assert.equal(await js(`document.getElementById('provider-pop').matches(':popover-open')`), false);
  assert.equal(await js(`document.getElementById('provider-chip').getAttribute('aria-expanded')`), 'false');
  await click('#composer'); // the closed popover does not swallow input
  assert.equal(await focused(), 'composer');

  step('providers page: honest status, test connection');
  await click('.rail [data-route="providers"]');
  await view('providers');
  await until(`document.querySelectorAll('[data-provider]').length === 5`);
  await until(`document.querySelector('[data-provider="ollama"]').textContent.includes('Not running')`);
  assert.match(await text('[data-provider="openai"]'), /Needs a key/);
  assert.match(await text('[data-provider="chatgpt"]'), /Not connected/);
  assert.equal(await js(`document.title`), 'Providers · Curlew');
  await click('[data-provider="ollama"] [data-test]');
  await until(`/did not answer/i.test(document.querySelector('[data-result="ollama"]')?.textContent ?? '')`);
  await shot('providers-desktop', { full: true });
  browser.errors.splice(0, browser.errors.length, ...browser.errors.filter((e) => !/503/.test(e)));

  step('history is opt-in; delete can be undone');
  await click('.rail [data-route="history"]');
  await view('history');
  assert.match(await text('[data-view="history"]'), /History is off/);
  await click('[data-view="history"] .switch input');
  await click('.rail [data-route="ask"]');
  await click('[data-sample="why orange moon?"]');
  await click('#send');
  await onState('reply');
  await click('.rail [data-route="history"]');
  await until(`document.querySelectorAll('.entry').length === 1`);
  await shot('history');
  await click('.entry [aria-label^="Delete"]');
  await until(`document.querySelectorAll('.entry').length === 0`);
  await until(`document.querySelector('.toast button')`);
  await click('.toast button');
  await until(`document.querySelectorAll('.entry').length === 1`);

  step('device page creates a pairing code');
  await click('.rail [data-route="device"]');
  await view('device');
  await click('[data-view="device"] .btn.primary');
  await until(`document.querySelector('.pairing-code')`);
  const code = (await text('.pairing-code')).replace(/\D/g, '');
  assert.equal(code.length, 8);
  await shot('device', { full: true });

  step('privacy and diagnostics');
  await click('.rail [data-route="privacy"]');
  await view('privacy');
  await shot('privacy', { full: true });
  await click('.rail [data-route="diagnostics"]');
  await view('diagnostics');
  await until(`document.querySelectorAll('[data-view="diagnostics"] tr').length > 8`);
  assert.doesNotMatch(await text('[data-view="diagnostics"]'), /orange/, 'diagnostics never include questions');

  step('simulator drives the glasses view by composer, D-pad and Back');
  await click('.rail [data-route="simulator"]');
  await view('simulator');
  const inner = `document.querySelector('.sim-stage iframe').contentDocument`;
  const simScreen = (name) => until(`${inner}?.querySelector('[data-screen="${name}"]')?.hidden === false`, `simulator ${name}`);
  await simScreen('idle');
  await sleep(300);
  await click('[data-sample-text="why orange moon?"]');
  await simScreen('review');
  await until(`${inner}.activeElement.id === 'send'`);
  await click('[data-key="ArrowRight"]');
  await until(`${inner}.activeElement.id === 'rewrite'`);
  await click('[data-key="ArrowLeft"]');
  await until(`${inner}.activeElement.id === 'send'`);
  await click('[data-key="Enter"]');
  await simScreen('reply');
  await shot('simulator');
  await click('[data-view="simulator"] .actions .btn'); // Back
  await simScreen('idle');
  assert.equal(await js(`location.hash`), '#/simulator', 'Back in the simulator stays on this page');

  step('dark theme and layouts from 320px to desktop');
  await click('[data-pop="theme-pop"]');
  await sleep(260);
  await click('[data-theme-value="dark"]');
  assert.equal(await js(`document.documentElement.dataset.theme`), 'dark');
  await click('.rail [data-route="ask"]');
  await click('[data-state="reply"] [data-discard]');
  await click('[data-sample="why orange moon?"]');
  await click('#send');
  await onState('reply');
  await sleep(300);
  await shot('ask-reply-dark');
  await js(`localStorage.removeItem('curlew.theme'); delete document.documentElement.dataset.theme`);
  for (const [w, h] of [[320, 640], [390, 844], [768, 1000], [1024, 760]]) {
    await size(w, h);
    for (const route of ['ask', 'history', 'providers', 'device', 'privacy', 'simulator', 'diagnostics']) {
      await js(`location.hash = '#/${route}'`);
      await until(`!document.querySelector('[data-view="${route}"]').hidden`);
      await sleep(120);
      await noOverflow(`${route} at ${w}px`);
    }
    await js(`location.hash = '#/ask'`);
  }

  step('phone navigation: tabs and the More sheet');
  await size(390, 844);
  await goto(`${url}#/ask`);
  await until(`document.querySelector('#provider-name').textContent === 'Simulated'`);
  await sleep(300);
  await shot('ask-mobile');
  assert.equal(await js(`getComputedStyle(document.querySelector('.rail')).display`), 'none');
  await click('#more-btn');
  await until(`document.getElementById('more-sheet').open`);
  await sleep(400);
  await shot('more-sheet');
  await press('Escape');
  await until(`!document.getElementById('more-sheet').open`);
  assert.equal(await focused(), 'more-btn');
  await click('#more-btn');
  await sleep(400);
  await click('#more-sheet [data-route="privacy"]');
  await view('privacy');
  assert.equal(await js(`document.getElementById('more-sheet').open`), false);
  assert.deepEqual(await js(`[...document.querySelectorAll('.tabbar > :not(.glide), .topbar .btn')].filter((el) => el.getBoundingClientRect().height + (el.classList.contains('small') ? 8 : 0) < 44).map((el) => el.id || el.textContent.trim() || el.ariaLabel)`), [], 'touch targets of at least 44px');

  step('reduced motion');
  await browser.media({ 'prefers-reduced-motion': 'reduce' });
  await js(`location.hash = '#/ask'`);
  await view('ask');
  assert.equal(await js(`getComputedStyle(document.querySelector('[data-view="ask"]')).animationName`), 'none');
  await browser.media({ 'prefers-reduced-motion': 'no-preference' });

  step('glasses view at 600 by 600: keys only');
  await size(600, 600, false);
  await goto(`${url}?glasses`);
  await until(`location.pathname === '/glasses.html' && document.querySelector('[data-screen="idle"]')?.hidden === false && document.getElementById('provider').textContent`);
  const screen = (name) => until(`document.querySelector('[data-screen="${name}"]').hidden === false`, `glasses ${name}`);
  const fits = async (label) => {
    assert.equal(await js(`document.documentElement.scrollHeight <= 600 && document.documentElement.scrollWidth <= 600`), true, `${label} fits`);
    assert.equal(await js(`[...document.querySelectorAll('[data-screen]:not([hidden]) :is(button, input)')].filter((el) => !el.hidden).every((el) => { const r = el.getBoundingClientRect(); return r.bottom <= 600 && r.right <= 600 && r.height >= 60; })`), true, `${label} controls on screen`);
  };
  await sleep(300);
  await fits('idle');
  assert.equal(await text('#ready-text'), 'Ready. Replies are simulated.');
  assert.equal(await js(`__spoken.length`), 0, 'nothing is spoken on open');
  await shot('glasses-idle');
  await js(`{ const f = document.getElementById('composer'); f.focus(); f.value = 'what is a curlew?'; f.dispatchEvent(new Event('change')); }`); // what the system composer does
  await screen('review');
  await fits('review');
  await shot('glasses-review');
  await press('Enter');
  await screen('reply');
  await sleep(300);
  await fits('reply');
  assert.match(await js(`__spoken.at(-1)`), /curlew/i, 'the answer is read aloud');
  assert.equal(await text('#speak'), 'Stop');
  await js(`__utterance.onstart(); __utterance.onend()`);
  assert.equal(await text('#speak'), 'Replay');
  await shot('glasses-reply');
  await press('ArrowRight');
  await until(`document.activeElement.id === 'follow'`);
  await press('Enter');
  await screen('idle');
  assert.match(await text('#context'), /curlew/);
  await js(`history.back()`);
  await until(`document.getElementById('context').hidden && document.querySelector('[data-screen="idle"]').hidden === false`, 'Back clears the thread');

  step('voice can be turned off, and a browser that holds speech back asks for a press');
  await click('#voice');
  assert.equal(await text('#voice'), 'Voice off');
  await js(`__spoken.length = 0; { const f = document.getElementById('composer'); f.focus(); f.value = 'why orange moon?'; f.dispatchEvent(new Event('change')); }`);
  await screen('review');
  await press('Enter');
  await screen('reply');
  assert.equal(await js(`__spoken.length`), 0);
  await click('#speak');
  await until(`document.getElementById('speak').textContent === 'Play'`, 'held-back speech is noticed');
  assert.match(await text('#meta'), /Select Play/);
  await click('[data-screen="reply"] [data-new]');
  await screen('idle');
  await click('#voice');

  step('simulated question to speech: glasses ask, the paired phone hears the answer');
  const relayUrl = `http://127.0.0.1:${relay.server.address().port}`;
  const askAs = async (device, base, question) => {
    const [time, nonce] = [String(Date.now()), crypto.randomUUID()];
    const body = JSON.stringify({ provider: 'mock', text: question, consent: true });
    const signature = await sign(device.secret, { method: 'POST', path: '/api/ask', time, nonce, body });
    const response = await fetch(`${base}/api/ask`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-curlew-device': device.deviceId, 'x-curlew-time': time, 'x-curlew-nonce': nonce, 'x-curlew-signature': signature } });
    return response.json();
  };
  await size(390, 844);
  await goto(`${relayUrl}/#/listen`);
  await until(`/Pair this device/.test(document.querySelector('[data-view="listen"]').textContent)`, 'listening needs pairing');
  await shot('listen-unpaired');
  await js(`location.hash = '#/device'`);
  await view('device');
  await until(`document.querySelector('[data-view="device"] input[inputmode="numeric"]')`);
  await js(`document.querySelector('[data-view="device"] input[inputmode="numeric"]').value = '${relay.startPairing().code}'`);
  await click('[data-view="device"] form button[type="submit"]');
  await until(`/Hear answers here/.test(document.querySelector('[data-view="device"]').textContent)`, 'phone paired');
  await js(`location.hash = '#/listen'`);
  await view('listen');
  await click('[data-view="listen"] .actions .btn');
  await until(`document.querySelector('.listen-state').dataset.state === 'on'`, 'listening');
  await js(`__utterance?.onend?.()`);
  const glassesDevice = await (await fetch(`${relayUrl}/api/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: relay.startPairing().code, name: 'Glasses' }) })).json();
  const asked = await askAs(glassesDevice, relayUrl, 'why orange moon?');
  assert.equal(asked.delivered, true);
  await until(`/orange/.test(document.querySelector('.listen-lens .answer').textContent)`, 'the answer arrives');
  await until(`__spoken.at(-1) === ${JSON.stringify(asked.answer)}`, 'and is read aloud');
  assert.match(await text('.listen-lens .lens-meta'), /From Glasses/);
  await js(`__utterance.onstart()`);
  await sleep(200);
  await noOverflow('listen at 390px');
  await shot('listen-answer', { full: true });
  await click('[data-view="listen"] .actions .btn'); // stop
  await until(`document.querySelector('.listen-state').dataset.state === 'off'`);
  for (const d of await relay.devices()) await relay.revoke(d.id);
  await js(`localStorage.removeItem('curlew.relay')`);

  step('hosted link: owner signs in, pairs this phone, and makes a code for the glasses');
  const hostedUrl = `http://127.0.0.1:${hostedServer.address().port}`;
  await goto(`${hostedUrl}/glasses.html`);
  await screen('idle');
  assert.equal(await js(`document.getElementById('connect').hidden`), false, 'unpaired visitors are offered pairing');
  await goto(`${hostedUrl}/#/device`);
  await view('device');
  await until(`document.querySelector('[data-view="device"] input[type="password"]')`);
  await click('[data-view="device"] input[type="password"]');
  await type(PASSWORD);
  await press('Enter');
  await until(`/Pair this device/.test(document.querySelector('[data-view="device"]').textContent)`, 'signed in');
  await js(`[...document.querySelectorAll('[data-view="device"] button')].find((b) => b.textContent === 'Pair this device').click()`);
  await until(`/Paired with your Curlew link/.test(document.querySelector('[data-view="device"]').textContent)`);
  await until(`/Create pairing code/.test(document.querySelector('[data-view="device"]').textContent)`);
  await js(`[...document.querySelectorAll('[data-view="device"] button')].find((b) => b.textContent === 'Create pairing code').click()`);
  await until(`document.querySelector('.pairing-code')`);
  const hostedCode = (await text('.pairing-code')).replace(/\D/g, '');
  await until(`/this one/.test(document.querySelector('[data-view="device"]').textContent)`, 'this device is listed');
  await noOverflow('hosted device page at 390px');
  await shot('device-hosted', { full: true });

  step('relay glasses pairing');
  await size(600, 600, false);
  await goto(`${relayUrl}/glasses.html`);
  await screen('pair');
  await fits('pair');
  await shot('glasses-pair');
  await js(`document.getElementById('code').value = '00000000'`);
  await click('#pair');
  await until(`/not right|No pairing/.test(document.getElementById('pair-problem').textContent)`);
  browser.errors.length = 0; // the wrong code above is meant to be refused
  await js(`document.getElementById('code').value = '${relay.startPairing().code}'`);
  await click('#pair');
  await screen('idle');
  await js(`{ const f = document.getElementById('composer'); f.value = 'why orange moon?'; f.dispatchEvent(new Event('change')); }`);
  await screen('review');
  await click('#send');
  await screen('reply');
  assert.match(await text('#answer'), /orange/);
  await js(`__utterance?.onend?.()`);
  assert.equal((await relay.devices()).length, 1);
  const [device] = await relay.devices();
  await relay.revoke(device.id);
  await goto(`${relayUrl}/glasses.html`);
  await screen('pair');
  browser.errors.splice(0, browser.errors.length, ...browser.errors.filter((e) => !/401/.test(e))); // the refusal is the point

  step('hosted glasses pair with the owner’s code');
  await goto(`${hostedUrl}/glasses.html`);
  await screen('idle');
  await js(`localStorage.removeItem('curlew.relay')`);
  await goto(`${hostedUrl}/glasses.html`);
  await screen('idle');
  await click('#connect');
  await screen('pair');
  await fits('hosted pair');
  await shot('glasses-connect');
  await js(`document.getElementById('code').value = '${hostedCode}'`);
  await click('#pair');
  await screen('idle');
  await until(`document.getElementById('connect').hidden && !document.getElementById('provider').hidden`);
  await fits('hosted idle');

  assert.deepEqual(browser.errors, [], 'no console errors');
  failed = false;
  console.log('E2E passed.');
} catch (error) {
  console.error(error.stack ?? error);
  console.error(browser.errors);
  await shot('failure').catch(() => {});
} finally {
  await browser.close();
  for (const server of [app, relay.server, hostedServer]) { server.closeAllConnections(); server.close(); }
  rmSync(dir, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}
