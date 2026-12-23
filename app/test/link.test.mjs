// The hosted link and the phone's listening loop, with an in-memory document in place of Blob storage.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Conflict } from '../../studio/lib/store.js';
import { hashPassword } from '../../studio/lib/auth.js';
import { createListener, IDLE_MS } from '../public/core/listener.js';
import { sign } from '../public/core/sign.js';
import { createPlayer } from '../public/core/speech.js';
import { createPagedDisplay } from '../public/outputs/lens.js';
import { ANSWER_MS, DEVICE_MS, LISTEN_MS } from '../src/link/core.mjs';
import { createHosted } from '../src/link/hosted.mjs';
import { cachedLinkStore } from '../src/link/store.mjs';
import { mock } from '../src/providers/mock.mjs';

const PASSWORD = 'correct horse battery staple';
const HASH = await hashPassword(PASSWORD);
const ORIGIN = 'https://link.example';
const fast = { ...mock, ask: (o) => mock.ask({ ...o, delayMs: 1 }) };

function documents() {
  let doc = null;
  let tag = 0;
  const ops = { reads: 0, writes: 0 };
  return {
    ops,
    saved: () => doc,
    async read() { ops.reads += 1; return doc && { data: structuredClone(doc), etag: String(tag) }; },
    async write(data, etag) {
      if ((doc ? String(tag) : null) !== etag) throw new Conflict();
      ops.writes += 1;
      doc = structuredClone(data);
      return String(++tag);
    },
  };
}

function start({ env = {}, providers = { mock: fast }, store = documents() } = {}) {
  const clock = { at: Date.UTC(2026, 11, 22, 12) };
  const handle = createHosted({
    store: cachedLinkStore(store, { now: () => clock.at }), providers, now: () => clock.at,
    env: { CURLEW_OWNER_HASH: HASH, CURLEW_SESSION_SECRET: 's'.repeat(40), ...env },
  });
  const call = async (path, { method = 'GET', body, headers = {} } = {}) => {
    const response = await handle(new Request(ORIGIN + path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body }));
    return { status: response.status, data: await response.json().catch(() => null), headers: response.headers };
  };
  const post = (path, value, headers = {}) => call(path, { method: 'POST', body: JSON.stringify(value), headers: { origin: ORIGIN, ...headers } });

  async function signIn() {
    const response = await post('/api/owner/login', { password: PASSWORD });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  async function pair(cookie, name = 'Glasses') {
    const { data } = await post('/api/owner/pairing', {}, { cookie });
    const response = await post('/api/pair', { code: data.code, name });
    assert.equal(response.status, 200);
    return response.data;
  }
  async function send(device, path, value, { nonce = crypto.randomUUID() } = {}) {
    const method = value === undefined ? 'GET' : 'POST';
    const body = value === undefined ? '' : JSON.stringify(value);
    const time = String(clock.at);
    return call(path, {
      method, ...(value === undefined ? {} : { body }),
      headers: { 'x-curlew-device': device.deviceId, 'x-curlew-time': time, 'x-curlew-nonce': nonce, 'x-curlew-signature': await sign(device.secret, { method, path, time, nonce, body }) },
    });
  }
  const ask = (device, text = 'why orange moon?', extra = {}) => send(device, '/api/ask', { provider: 'mock', text, consent: true, ...extra });
  return { call, post, signIn, pair, send, ask, clock, store };
}

test('the link is off until the owner sets a password hash and a secret', async () => {
  const { call, store } = start({ env: { CURLEW_SESSION_SECRET: 'short' } });
  assert.deepEqual((await call('/api/status')).data, { link: false });
  assert.equal((await call('/api/providers')).status, 404);
  assert.equal(store.ops.reads + store.ops.writes, 0);
});

test('only the signed-in owner, from this site, can create codes or manage devices', async () => {
  const { call, post, signIn } = start();
  assert.equal((await post('/api/owner/pairing', {})).status, 401);
  assert.equal((await call('/api/owner/devices')).status, 401);
  assert.equal((await post('/api/owner/login', { password: 'wrong' })).status, 401);
  const cookie = await signIn();
  assert.match(cookie, /^__Host-curlew_owner=/);
  assert.equal((await post('/api/owner/pairing', {}, { cookie, origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('/api/owner/pairing', {}, { cookie })).status, 200);
  assert.deepEqual((await call('/api/owner/session', { headers: { cookie } })).data, { owner: true });
});

test('strangers are refused without touching storage', async () => {
  const { call, post, store } = start();
  const stranger = { 'x-curlew-device': 'guessed-device.id', 'x-curlew-time': '1', 'x-curlew-nonce': 'aaaaaaaaaaaaaaaa', 'x-curlew-signature': 'ff' };
  assert.equal((await call('/api/providers', { headers: stranger })).status, 401);
  assert.equal((await call('/api/inbox?after=0', { headers: stranger })).status, 401);
  assert.equal((await post('/api/ask', { text: 'q' }, stranger)).status, 401);
  assert.equal((await post('/api/listen', { on: true }, stranger)).status, 401);
  assert.equal((await post('/api/pair', { code: '00000000', name: 'x' })).status, 401);
  assert.deepEqual(store.ops, { reads: 0, writes: 0 });
});

test('a listening phone gets the answer to a question asked on the glasses, and nothing older', async () => {
  const { signIn, pair, send, ask, store, clock } = start();
  const cookie = await signIn();
  const glasses = await pair(cookie, 'Glasses');
  const phone = await pair(cookie, 'Phone');

  assert.equal((await ask(glasses)).data.delivered, undefined, 'nobody listening, nothing stored');
  assert.equal(store.saved().answer, undefined);

  const { data: listening } = await send(phone, '/api/listen', { on: true });
  assert.equal(listening.until, clock.at + LISTEN_MS);
  assert.equal((await send(phone, `/api/inbox?after=${listening.seq}`)).data.answer, null);

  const { data: asked } = await ask(glasses, 'what is a curlew?');
  assert.equal(asked.delivered, true);
  const { data: inbox } = await send(phone, `/api/inbox?after=${listening.seq}`);
  assert.equal(inbox.answer.from, 'Glasses');
  assert.equal(inbox.answer.question, 'what is a curlew?');
  assert.equal(inbox.answer.answer, asked.answer);
  assert.equal((await send(phone, `/api/inbox?after=${inbox.seq}`)).data.answer, null, 'delivered once');
  assert.equal((await send(glasses, '/api/inbox?after=0')).data.answer, null, 'only listeners can read it');

  clock.at += ANSWER_MS + 1;
  assert.equal((await send(phone, '/api/inbox?after=0')).data.answer, null, 'expired');
});

test('stopping or revoking removes the stored answer', async () => {
  const { call, signIn, pair, send, ask, store } = start();
  const cookie = await signIn();
  const glasses = await pair(cookie, 'Glasses');
  const phone = await pair(cookie, 'Phone');
  await send(phone, '/api/listen', { on: true });
  await ask(glasses);
  assert.ok(store.saved().answer);
  await send(phone, '/api/listen', { on: false });
  assert.equal(store.saved().answer, undefined);

  await send(phone, '/api/listen', { on: true });
  await ask(glasses);
  const removed = await call(`/api/owner/devices/${phone.deviceId}`, { method: 'DELETE', headers: { cookie, origin: ORIGIN } });
  assert.deepEqual(removed.data, { revoked: true });
  assert.equal(store.saved().answer, undefined);
  assert.equal((await send(phone, '/api/providers')).status, 401);
});

test('replays, expiry and limits are enforced', async () => {
  const { signIn, pair, send, ask, clock } = start({ env: { CURLEW_MINUTE_LIMIT: '2', CURLEW_DAILY_LIMIT: '3', CURLEW_MONTHLY_LIMIT: '4' } });
  const cookie = await signIn();
  const one = await pair(cookie, 'One');
  const two = await pair(cookie, 'Two');
  const body = { provider: 'mock', text: 'q', consent: true };
  assert.equal((await send(one, '/api/ask', body, { nonce: 'the-same-nonce-01' })).status, 200);
  assert.equal((await send(one, '/api/ask', body, { nonce: 'the-same-nonce-01' })).data.error.code, 'replay');
  assert.equal((await ask(one)).status, 200);
  assert.equal((await ask(one)).status, 429, 'per minute');
  clock.at += 61_000;
  assert.equal((await ask(one)).status, 200);
  assert.equal((await ask(one)).status, 429, 'per day');
  assert.equal((await ask(two)).status, 200);
  assert.equal((await ask(two)).status, 429, 'per month, across devices');
  assert.equal((await send(two, '/api/listen', { on: true })).status, 200);
  assert.equal((await send(two, '/api/listen', { on: true })).status, 200);
  assert.equal((await send(two, '/api/listen', { on: true })).status, 429, 'listening cannot drain storage');
  clock.at += DEVICE_MS;
  assert.equal((await send(two, '/api/providers')).status, 401);
});

test('a device paired a moment ago is not turned away by a cached copy', async () => {
  const store = documents();
  const first = start({ store });
  const second = start({ store });
  const cookie = await first.signIn();
  const early = await first.pair(cookie, 'Early');
  assert.equal((await second.send(early, '/api/providers')).status, 200);
  const late = await first.pair(cookie, 'Late');
  assert.equal((await second.send(late, '/api/providers')).status, 200);
});

test('without your own key, only the simulated reply is offered as ready', async () => {
  const { signIn, pair, send } = start({ providers: { mock: fast, openai: { ...fast, id: 'openai', needsKey: true } } });
  const device = await pair(await signIn());
  const { data } = await send(device, '/api/providers');
  assert.deepEqual(data.map((p) => [p.id, p.ready]), [['mock', true], ['openai', false]]);
});

/** A listener with a hand-wound clock: `run()` fires the one pending timer. */
function listening(client) {
  const clock = { at: 0 };
  let timer = null;
  const heard = [];
  const listener = createListener({
    client, onAnswer: (a) => heard.push(a.answer), now: () => clock.at,
    schedule: (fn, ms) => (timer = { fn, ms }), cancel: () => { timer = null; },
  });
  const run = async () => { const due = timer; timer = null; clock.at += due.ms; await due.fn(); };
  return { listener, heard, clock, run, waiting: () => timer?.ms ?? null };
}

test('the listener backs off on network trouble, recovers, and stops when idle', async () => {
  let down = false;
  let next = null;
  const calls = [];
  const { listener, heard, run, waiting, clock } = listening({
    listen: async (on) => { calls.push(on); return { until: clock.at + LISTEN_MS, seq: 4 }; },
    inbox: async (after) => {
      if (down) throw Object.assign(new Error('Cannot reach Curlew.'), { code: 'offline' });
      const answer = next && next.seq > after ? next : null;
      return { answer };
    },
  });
  await listener.start();
  assert.equal(listener.state, 'on');
  down = true;
  await run();
  assert.equal(listener.state, 'retrying');
  assert.equal(waiting(), 6000);
  await run();
  assert.equal(waiting(), 12_000);
  down = false;
  next = { seq: 5, answer: 'Because of the air.' };
  await run();
  assert.equal(listener.state, 'on');
  assert.deepEqual(heard, ['Because of the air.']);
  assert.equal(waiting(), 3000);
  await run();
  assert.equal(heard.length, 1, 'not repeated');
  clock.at += IDLE_MS;
  await run();
  assert.equal(listener.state, 'off');
  assert.equal(calls.at(-1), false);
});

test('the listener pauses while hidden, gives up eventually, and stops if unpaired', async () => {
  let failure = null;
  const client = {
    listen: async () => ({ until: LISTEN_MS, seq: 0 }),
    inbox: async () => { if (failure) throw failure; return { answer: null }; },
  };
  const one = listening(client);
  await one.listener.start();
  one.listener.pause();
  assert.equal(one.waiting(), null);
  await one.listener.resume();
  assert.equal(one.waiting(), 3000);
  failure = Object.assign(new Error('Down.'), { code: 'offline' });
  for (let i = 0; i < 8; i++) await one.run();
  assert.equal(one.listener.state, 'off');
  assert.match(one.listener.note, /Listening stopped/);

  failure = null;
  const two = listening(client);
  await two.listener.start();
  failure = Object.assign(new Error('This device is not paired.'), { code: 'unpaired' });
  await two.run();
  assert.equal(two.listener.state, 'off');
});

test('speech that a browser holds back asks for a tap; changing headphones stops it', () => {
  let handlers;
  let stopped = 0;
  const player = createPlayer({ available: true, speak: (_, h) => { handlers = h; }, stop: () => { stopped += 1; } });
  player.play('Hello');
  handlers.onError('blocked');
  assert.equal(player.state, 'blocked');
  player.toggle('Hello');
  assert.equal(player.state, 'speaking');
  player.interrupt();
  assert.equal(player.state, 'moved');
  assert.ok(stopped > 0);
  handlers.onEnd(); // the cancelled utterance reports late
  assert.equal(player.state, 'moved');
});

test('a display draws the answer a page at a time', () => {
  const drawn = [];
  const display = createPagedDisplay({ pageSize: 12, draw: (view) => drawn.push(view) });
  display.show('one two three four five');
  assert.deepEqual(drawn.at(-1), { text: 'one two', page: 1, pages: 3 });
  display.next();
  display.next();
  assert.equal(display.next().page, 1, 'wraps round');
});
