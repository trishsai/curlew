import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';
import { sign } from '../public/core/sign.js';
import { mock } from '../src/providers/mock.mjs';
import { DEVICE_MS, PAIRING_MS, createRelay } from '../src/relay/relay.mjs';
import { createStore } from '../src/store.mjs';

const fast = { ...mock, ask: (o) => mock.ask({ ...o, delayMs: 1 }) };
const providers = {
  mock: fast,
  openai: { ...fast, id: 'openai', needsKey: true },
  chatgpt: { ...fast, id: 'chatgpt', localOnly: true },
};

async function start({ env = {}, limits } = {}) {
  const dir = mkdtempSync(`${tmpdir()}/curlew-relay-`);
  const clock = { at: Date.now() };
  const relay = createRelay({
    store: createStore(dir), providers, keyFor: async () => 'k', now: () => clock.at, limits,
    env: { CURLEW_RELAY_PROVIDERS: 'mock,chatgpt', CURLEW_PUBLIC_URL: 'https://tunnel.example', ...env },
  });
  await new Promise((r) => relay.server.listen(0, '127.0.0.1', r));
  after(() => { relay.server.closeAllConnections(); relay.server.close(); rmSync(dir, { recursive: true, force: true }); });
  const url = `http://127.0.0.1:${relay.server.address().port}`;

  const pair = (code) => fetch(`${url}/api/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name: 'Test <b>glasses</b>' }) });
  const device = async () => (await pair(relay.startPairing().code)).json();
  async function send(d, { method = 'POST', path = '/api/ask', body = method === 'POST' ? JSON.stringify({ provider: 'mock', text: 'why orange moon?', consent: true }) : '', time = clock.at, nonce = crypto.randomUUID(), signedBody = body, headers = {} } = {}) {
    const signature = await sign(d.secret, { method, path, time: String(time), nonce, body: signedBody });
    return fetch(url + path, {
      method, ...(method === 'POST' ? { body } : {}),
      headers: { 'content-type': 'application/json', 'x-curlew-device': d.deviceId, 'x-curlew-time': String(time), 'x-curlew-nonce': nonce, 'x-curlew-signature': signature, ...headers },
    });
  }
  return { relay, url, pair, device, send, clock, dir };
}
const code = async (response) => (await response.json()).error.code;

test('a paired device can ask; an unpaired one cannot', async () => {
  const { url, device, send, dir } = await start();
  const paired = await device();
  const response = await send(paired);
  assert.equal(response.status, 200);
  assert.match((await response.json()).answer, /orange/);
  assert.equal(statSync(`${dir}/devices.json`).mode & 0o077, 0);
  for (const path of ['/api/ask', '/api/providers']) {
    const anonymous = await fetch(url + path, { method: path === '/api/ask' ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, ...(path === '/api/ask' ? { body: '{}' } : {}) });
    assert.equal(anonymous.status, 401, path);
  }
});

test('pairing codes are single use, expire, and lock after wrong guesses', async () => {
  const { relay, pair, clock } = await start();
  const first = relay.startPairing();
  assert.match(first.code, /^\d{8}$/);
  assert.equal((await pair(first.code)).status, 200);
  assert.equal((await pair(first.code)).status, 401, 'used');
  const second = relay.startPairing();
  clock.at += PAIRING_MS + 1;
  assert.equal((await pair(second.code)).status, 401, 'expired');
  const third = relay.startPairing();
  const wrong = third.code === '00000000' ? '11111111' : '00000000';
  for (let i = 0; i < 5; i++) assert.equal((await pair(wrong)).status, 401);
  assert.equal((await pair(third.code)).status, 401, 'locked');
  const [{ name }] = await relay.devices();
  assert.equal(name, 'Test bglassesb', 'device names are reduced to plain text');
});

test('tampering, replay, old requests and another device’s secret are refused', async () => {
  const { device, send, clock } = await start();
  const one = await device();
  const two = await device();
  assert.equal(await code(await send(one, { signedBody: '{"provider":"mock"}' })), 'unpaired', 'body changed after signing');
  assert.equal(await code(await send({ deviceId: one.deviceId, secret: two.secret })), 'unpaired', 'cross-device');
  const request = { nonce: 'fixed-nonce-0000001' };
  assert.equal((await send(one, request)).status, 200);
  assert.equal(await code(await send(one, request)), 'replay');
  assert.equal(await code(await send(one, { time: clock.at - 121_000 })), 'clock');
  assert.equal(await code(await send(one, { time: clock.at + 121_000 })), 'clock');
});

test('revoking and expiry end access, one device at a time', async () => {
  const { relay, device, send, clock } = await start();
  const one = await device();
  const two = await device();
  assert.equal(await relay.revoke(one.deviceId), true);
  assert.equal((await send(one)).status, 401);
  assert.equal((await send(two)).status, 200);
  clock.at += DEVICE_MS + 1;
  assert.equal((await send(two)).status, 401);
  assert.deepEqual(await relay.devices(), []);
});

test('each device is rate limited separately', async () => {
  const { device, send } = await start({ limits: { minute: 2, day: 10 } });
  const one = await device();
  const two = await device();
  assert.equal((await send(one)).status, 200);
  assert.equal((await send(one)).status, 200);
  assert.equal((await send(one)).status, 429);
  assert.equal((await send(two)).status, 200);
});

test('only allowed providers, never a plan sign-in, never administration', async () => {
  const { url, relay, device, send } = await start();
  assert.deepEqual(relay.providers, ['mock']);
  const paired = await device();
  for (const provider of ['openai', 'chatgpt']) {
    const response = await send(paired, { body: JSON.stringify({ provider, text: 'q', consent: true }) });
    assert.equal(await code(response), 'bad_request', provider);
  }
  const listed = await (await send(paired, { method: 'GET', path: '/api/providers' })).json();
  assert.deepEqual(listed.map((p) => p.id), ['mock']);
  for (const [method, path] of [['POST', '/api/relay/pairing'], ['GET', '/api/relay/devices'], ['POST', '/api/providers/openai/key'], ['POST', '/api/chatgpt/connect'], ['GET', '/auth/callback?state=x']]) {
    const response = await fetch(url + path, { method, headers: { 'content-type': 'application/json' } });
    assert.equal(response.status, 404, `${method} ${path}`);
  }
});

test('only the app’s own origin and the configured host are answered', async () => {
  const { url } = await start();
  const status = (headers) => new Promise((resolve) => request(`${url}/api/status`, { headers }, (r) => { r.resume(); resolve(r); }).end());
  assert.equal((await status({ host: 'evil.example' })).statusCode, 403);
  assert.equal((await status({ host: 'tunnel.example' })).statusCode, 200);
  assert.equal((await status({ origin: 'https://evil.example' })).statusCode, 403);
  const allowed = await status({ origin: 'https://curlew-ask.vercel.app' });
  assert.equal(allowed.headers['access-control-allow-origin'], 'https://curlew-ask.vercel.app');
  const preflight = await fetch(`${url}/api/ask`, { method: 'OPTIONS', headers: { origin: 'https://curlew-ask.vercel.app' } });
  assert.equal(preflight.status, 204);
});
