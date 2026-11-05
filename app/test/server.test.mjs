import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, test } from 'node:test';
import { mock } from '../src/providers/mock.mjs';
import { createApp } from '../src/server.mjs';

let aborted;
const slow = { id: 'slow', label: 'slow', needsKey: false, model: () => 'x', ask: ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => { aborted?.(); reject(signal.reason); })) };
const keyed = { ...mock, id: 'keyed', needsKey: true };
const providers = { mock: { ...mock, ask: (o) => mock.ask({ ...o, delayMs: 1 }) }, slow, keyed };

async function start(options) {
  const server = createApp({ providers, keyFor: async () => null, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
const base = await start();
const post = (body, headers = {}, url = base, signal) => fetch(`${url}/api/ask`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const good = { provider: 'mock', text: 'why orange moon?', consent: true };

test('end to end: a confirmed question gets the simulated reply', async () => {
  const response = await post(good);
  assert.equal(response.status, 200);
  assert.match((await response.json()).answer, /orange/);
});

test('consent, text, provider, key and size are enforced', async () => {
  const cases = [
    [{ ...good, consent: false }, 400, 'consent'],
    [{ ...good, consent: 'true' }, 400, 'consent'],
    [{ ...good, text: '  ' }, 400, 'bad_request'],
    [{ ...good, provider: '__proto__' }, 400, 'bad_request'],
    [{ ...good, provider: 'keyed' }, 409, 'no_key'],
    [{ ...good, text: 'x'.repeat(501) }, 413, 'too_large'],
    [{ ...good, text: 'x'.repeat(10_000) }, 413, 'too_large'],
    ['{nope', 400, 'bad_request'],
  ];
  for (const [body, status, code] of cases) {
    const response = await post(body);
    assert.equal(response.status, status, code);
    assert.equal((await response.json()).error.code, code);
  }
});

test('other origins, other hosts and non-JSON posts are refused', async () => {
  assert.equal((await post(good, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(good, { 'content-type': 'text/plain' })).status, 415);
  const status = await new Promise((resolve) => request(`${base}/api/providers`, { headers: { host: 'evil.example' } }, (r) => { r.resume(); resolve(r.statusCode); }).end());
  assert.equal(status, 403);
});

test('cancelling in the browser cancels the provider request', async () => {
  const seen = new Promise((resolve) => { aborted = resolve; });
  const controller = new AbortController();
  const pending = post({ ...good, provider: 'slow' }, {}, base, controller.signal).catch((e) => e.name);
  setTimeout(() => controller.abort(), 50);
  await seen;
  assert.equal(await pending, 'AbortError');
});

test('a slow provider times out', async () => {
  const url = await start({ timeoutMs: 30 });
  const response = await post({ ...good, provider: 'slow' }, {}, url);
  assert.equal(response.status, 504);
});

test('only public files and brand assets are served', async () => {
  for (const path of ['/', '/app.js', '/site/styles.css', '/site/assets/logo.svg']) assert.equal((await fetch(base + path)).status, 200, path);
  for (const path of ['/site/index.html', '/site/assets/..%2f..%2fREADME.md', '/%2e%2e/server.mjs', '/..%2fsrc%2fcredentials.mjs', '/.env.example']) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
  assert.match((await fetch(base)).headers.get('content-security-policy'), /default-src 'self'/);
});
