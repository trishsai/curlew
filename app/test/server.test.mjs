import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';
import { mock } from '../src/providers/mock.mjs';
import { createApp } from '../src/server.mjs';

const dir = mkdtempSync(`${tmpdir()}/curlew-server-`);
after(() => rmSync(dir, { recursive: true, force: true }));
const env = { CURLEW_CONFIG_DIR: dir, CURLEW_NO_KEYCHAIN: '1' };

let aborted;
const hang = ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => { aborted?.(); reject(signal.reason); }));
const slow = { ...mock, id: 'slow', ask: hang };
const keyed = { ...mock, id: 'openai', needsKey: true, models: () => ['cheap'], defaultModel: () => 'cheap', ask: async ({ key, model }) => ({ answer: `${model}:${key.length}`, model }) };
const providers = { mock: { ...mock, ask: (o) => mock.ask({ ...o, delayMs: 1 }) }, slow, openai: keyed };

async function start(options = {}) {
  const server = createApp({ providers, env, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
const base = await start();
const post = (body, headers = {}, url = base, signal) => fetch(`${url}/api/ask`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const good = { provider: 'mock', text: 'why orange moon?', consent: true };
const code = async (response) => (await response.json()).error.code;

test('end to end: a confirmed question gets the simulated reply', async () => {
  const response = await post(good);
  assert.equal(response.status, 200);
  assert.match((await response.json()).answer, /orange/);
});

test('consent, text, provider, key, model, context and size are enforced', async () => {
  const cases = [
    [{ ...good, consent: false }, 400, 'consent'],
    [{ ...good, consent: 'true' }, 400, 'consent'],
    [{ ...good, text: '  ' }, 400, 'bad_request'],
    [{ ...good, provider: '__proto__' }, 400, 'bad_request'],
    [{ ...good, provider: 'openai' }, 409, 'no_key'],
    [{ ...good, model: 'a model' }, 400, 'bad_request'],
    [{ ...good, thread: 'x' }, 400, 'bad_request'],
    [{ ...good, thread: [{ q: 1, a: 'x' }] }, 400, 'bad_request'],
    [{ ...good, thread: Array(4).fill({ q: 'q', a: 'a' }) }, 400, 'bad_request'],
    [{ ...good, text: 'x'.repeat(501) }, 413, 'too_large'],
    [{ ...good, text: 'x'.repeat(30_000) }, 413, 'too_large'],
    ['{nope', 400, 'bad_request'],
  ];
  for (const [body, status, expected] of cases) {
    const response = await post(body);
    assert.equal(response.status, status, JSON.stringify(body).slice(0, 80));
    assert.equal(await code(response), expected);
  }
});

test('a paid provider only runs models on its list, and never leaks the key', async () => {
  const url = await start({ keyFor: async () => 'sk-test-secret-key-000000' });
  const unknown = await post({ ...good, provider: 'openai', model: 'expensive' }, {}, url);
  assert.equal(unknown.status, 400);
  const answered = await (await post({ ...good, provider: 'openai', model: 'cheap' }, {}, url)).text();
  const listed = await (await fetch(`${url}/api/providers`)).text();
  assert.match(answered, /cheap:25/);
  for (const text of [answered, listed]) assert.doesNotMatch(text, /sk-test/);
});

test('other origins, other hosts and non-JSON posts are refused', async () => {
  assert.equal((await post(good, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(good, { 'content-type': 'text/plain' })).status, 415);
  const status = await new Promise((resolve) => request(`${base}/api/providers`, { headers: { host: 'evil.example' } }, (r) => { r.resume(); resolve(r.statusCode); }).end());
  assert.equal(status, 403);
  // A cross-site page cannot save or remove a key either.
  const cross = await fetch(`${base}/api/providers/openai/key`, { method: 'DELETE', headers: { origin: 'https://evil.example' } });
  assert.equal(cross.status, 403);
});

test('keys are saved to a private file, checked, and removed', async () => {
  const save = (key) => fetch(`${base}/api/providers/openai/key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) });
  assert.equal((await save('short')).status, 400);
  assert.equal((await save('has spaces in it, not a key')).status, 400);
  const saved = await (await save('sk-test-0123456789abcdefghij')).json();
  assert.deepEqual(saved, { source: 'curlew' });
  assert.equal(statSync(`${dir}/keys.json`).mode & 0o077, 0);
  const listed = await (await fetch(`${base}/api/providers`)).json();
  assert.equal(listed.find((p) => p.id === 'openai').keySource, 'curlew');
  assert.doesNotMatch(JSON.stringify(listed), /sk-test/);
  const removed = await (await fetch(`${base}/api/providers/openai/key`, { method: 'DELETE' })).json();
  assert.deepEqual(removed, { source: null });
});

test('relay and sign-in routes say when they are off', async () => {
  assert.equal((await fetch(`${base}/api/relay/pairing`, { method: 'POST' })).status, 404);
  assert.equal((await fetch(`${base}/api/chatgpt/connect`, { method: 'POST' })).status, 404);
  const callback = await fetch(`${base}/auth/callback?code=x&state=y`, { redirect: 'manual' });
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get('location'), '/#/providers?chatgpt=failed');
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

test('only public files are served', async () => {
  for (const path of ['/', '/app.js', '/glasses.html', '/shared/tokens.css', '/shared/brand/favicon.svg', '/.well-known/meta-wearables-manifest.json', '/manifest.webmanifest']) {
    assert.equal((await fetch(base + path)).status, 200, path);
  }
  for (const path of ['/shared/..%2f..%2fREADME.md', '/%2e%2e/server.mjs', '/..%2fsrc%2fcredentials.mjs', '/.env.example', '/shared/brand/._favicon.svg', '/..%2f..%2f.env']) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
  const page = await fetch(base);
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'.*frame-ancestors 'none'/);
  assert.match((await fetch(`${base}/glasses.html`)).headers.get('content-security-policy'), /frame-ancestors 'self'/);
});
