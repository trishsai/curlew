import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';
import { createToken, hashPassword, readToken, SESSION_SECONDS } from '../lib/auth.js';
import { publicView, sanitize } from '../public/data.js';
import { createHandler } from '../lib/handler.js';
import { blobStore, Conflict, fileStore } from '../lib/store.js';

const dir = mkdtempSync(`${tmpdir()}/curlew-studio-`);
after(() => rmSync(dir, { recursive: true, force: true }));
const seed = JSON.parse(readFileSync(new URL('../seed.json', import.meta.url), 'utf8'));
const env = { CURLEW_OWNER_HASH: await hashPassword('correct horse battery'), CURLEW_SESSION_SECRET: 's'.repeat(40) };
const ORIGIN = 'https://studio.example';
const SECRET = 'PRIVATE-NOTE-91d3';

let n = 0;
function setup({ clock = { at: Date.now() } } = {}) {
  const handle = createHandler({ store: fileStore(`${dir}/${n++}.json`), env, seed, now: () => clock.at });
  const call = async (path, { method = 'GET', body, cookie, origin = ORIGIN, headers = {} } = {}) => {
    const response = await handle(new Request(`${ORIGIN}${path}`, {
      method,
      headers: { ...(origin && method !== 'GET' ? { origin } : {}), ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }));
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
  const login = async () => (await call('/api/login', { method: 'POST', body: { password: 'correct horse battery' } })).headers.get('set-cookie');
  return { call, login: async () => (await login()).split(';')[0], rawCookie: login, clock };
}

const withPrivate = (data) => ({
  ...data,
  items: [...data.items,
    { id: 'hidden', title: `Hidden ${SECRET}`, notes: SECRET, status: 'backlog', milestoneId: 'software', public: false, publicSummary: SECRET },
    { id: 'shown', title: 'Shown item', notes: SECRET, nextStep: SECRET, checklist: [{ text: SECRET }], priority: 'urgent', due: '2027-01-02', status: 'done', public: true, publicSummary: 'ok', secretField: SECRET }],
  updates: [...data.updates, { id: 'draft', date: '2026-12-22', title: SECRET, public: false }],
});

test('nothing is readable or writable without signing in', async () => {
  const { call } = setup();
  for (const [path, method] of [['/api/data', 'GET'], ['/api/data', 'PUT'], ['/api/logout-all', 'POST']]) {
    const response = await call(path, { method, ...(method === 'PUT' ? { body: { data: {}, etag: null } } : {}) });
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(response.body.items, undefined);
  }
  assert.equal((await call('/api/session')).body.owner, false);
});

test('sign-in: wrong password refused, cookie is locked down, guessing is limited', async () => {
  const { call, rawCookie } = setup();
  const cookie = await rawCookie();
  for (const flag of ['__Host-curlew_owner=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(cookie.includes(flag), flag);
  const attempts = [];
  for (let i = 0; i < 6; i++) attempts.push((await call('/api/login', { method: 'POST', body: { password: 'nope' } })).status);
  assert.deepEqual(attempts, [401, 401, 401, 401, 429, 429]);
});

test('sessions expire, cannot be forged, and can all be ended', async () => {
  const { call, login, clock } = setup();
  const cookie = await login();
  assert.equal((await call('/api/data', { cookie })).status, 200);
  const forged = `__Host-curlew_owner=${createToken('x'.repeat(40), 1)}`;
  assert.equal((await call('/api/data', { cookie: forged })).status, 401);
  assert.equal(readToken(env.CURLEW_SESSION_SECRET, createToken(env.CURLEW_SESSION_SECRET, 1, 0)), null);
  clock.at += (SESSION_SECONDS + 1) * 1000;
  assert.equal((await call('/api/data', { cookie })).status, 401);
  clock.at = Date.now();
  const fresh = await login();
  assert.equal((await call('/api/logout-all', { method: 'POST', cookie: fresh })).status, 200);
  assert.equal((await call('/api/data', { cookie: fresh })).status, 401);
});

test('writes from another site are refused even with the cookie', async () => {
  const { call, login } = setup();
  const cookie = await login();
  const current = (await call('/api/data', { cookie })).body;
  for (const origin of ['https://evil.example', null]) {
    const response = await call('/api/data', { method: 'PUT', cookie, origin, body: { data: current.data, etag: current.etag } });
    assert.equal(response.status, 403);
  }
  const plain = await call('/api/data', { method: 'PUT', cookie, body: 'x', headers: { 'content-type': 'text/plain' } });
  assert.equal(plain.status, 415);
});

test('saving: validated, conflicts detected, completion dated by the server', async () => {
  const { call, login } = setup();
  const cookie = await login();
  const first = (await call('/api/data', { cookie })).body;
  assert.equal(first.etag, null);
  const saved = await call('/api/data', { method: 'PUT', cookie, body: { data: withPrivate(first.data), etag: null } });
  assert.equal(saved.status, 200);
  assert.ok(saved.body.data.items.find((i) => i.id === 'shown').completedAt);
  assert.equal(saved.body.data.items.find((i) => i.id === 'hidden').completedAt, null);
  assert.equal(JSON.stringify(saved.body.data).includes('secretField'), false);
  const stale = await call('/api/data', { method: 'PUT', cookie, body: { data: first.data, etag: null } });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.etag, saved.body.etag);
  for (const data of [{ items: [{ id: '../x', title: 't' }] }, { items: [{ id: 'a', title: '' }] }, { items: 'no' }, { items: [{ id: 'a', title: 't' }, { id: 'a', title: 't' }] }, { items: [{ id: 'a', title: 'x'.repeat(161) }] }]) {
    const response = await call('/api/data', { method: 'PUT', cookie, body: { data, etag: saved.body.etag } });
    assert.equal(response.status, 400, JSON.stringify(data).slice(0, 60));
  }
});

test('the public view contains only what was published, field by field', async () => {
  const { call, login } = setup();
  const cookie = await login();
  const first = (await call('/api/data', { cookie })).body;
  await call('/api/data', { method: 'PUT', cookie, body: { data: withPrivate(first.data), etag: first.etag } });
  const response = await call('/api/public', { headers: { origin: 'https://curlew-gray.vercel.app' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://curlew-gray.vercel.app');
  assert.match(response.headers.get('cache-control'), /s-maxage=300/);
  const text = JSON.stringify(response.body);
  assert.equal(text.includes(SECRET), false, 'no private notes, titles, checklists or drafts');
  const item = response.body.items.find((i) => i.title === 'Shown item');
  assert.deepEqual(Object.keys(item).sort(), ['completedAt', 'milestoneId', 'status', 'summary', 'title', 'type']);
  const other = await call('/api/public', { headers: { origin: 'https://evil.example' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('progress is counted, never typed in, and private work still blocks completion', () => {
  const data = sanitize({
    milestones: [{ id: 'm', title: 'M', public: true }, { id: 'p', title: 'Private', public: false }, { id: 'e', title: 'Empty', public: true }],
    items: [{ id: 'a', title: 'a', status: 'done', public: true, milestoneId: 'm' }, { id: 'b', title: 'b', status: 'backlog', public: false, milestoneId: 'm' }, { id: 'c', title: 'c', status: 'done', public: true, milestoneId: 'p' }],
  });
  const view = publicView(data);
  assert.deepEqual(view.progress, { completed: 0, total: 2 });
  assert.deepEqual(view.milestones[0], { id: 'm', title: 'M', summary: '', done: false, itemsDone: 1, itemsTotal: 1 });
  assert.equal(view.items.find((i) => i.title === 'c').milestoneId, '', 'a private milestone is not referenced');
  data.items[1].status = 'done';
  assert.deepEqual(publicView(data).progress, { completed: 1, total: 2 });
});

test('the published starting roadmap is honest', () => {
  const view = publicView(sanitize(seed, null, seed.updatedAt));
  assert.deepEqual(view.progress, { completed: 1, total: 7 });
  assert.ok(view.items.filter((i) => i.type === 'hardware').every((i) => i.status !== 'done'), 'no hardware claim is marked done');
  assert.equal(view.items.some((i) => /Set up/.test(i.title)), false);
});

test('two writers cannot overwrite each other in storage', async () => {
  const store = fileStore(`${dir}/race.json`);
  const tag = await store.write({ a: 1 }, null);
  const results = await Promise.allSettled([store.write({ a: 2 }, tag), store.write({ a: 3 }, tag)]);
  assert.deepEqual(results.map((r) => r.status), ['fulfilled', 'rejected']);
  assert.ok(results[1].reason instanceof Conflict);
});

test('without a configured password nobody can sign in', async () => {
  const handle = createHandler({ store: fileStore(`${dir}/none.json`), env: {}, seed });
  const response = await handle(new Request(`${ORIGIN}/api/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{"password":""}' }));
  assert.equal(response.status, 503);
});

test('Blob storage: a weak ETag from a compressed read still allows the next write', async () => {
  let current = '"one"';
  const sdk = {
    BlobPreconditionFailedError: class extends Error {},
    get: async () => ({ stream: new Response('{"n":1}').body, blob: { etag: `W/${current}` } }),
    put: async (path, body, { ifMatch }) => {
      if (ifMatch !== current) throw new sdk.BlobPreconditionFailedError('stale');
      current = '"two"';
      return { etag: current };
    },
  };
  const store = blobStore(sdk);
  const { etag } = await store.read({ fresh: true });
  assert.equal(etag, '"one"');
  assert.equal(await store.write({ n: 2 }, etag), '"two"');
  await assert.rejects(store.write({ n: 3 }, etag), Conflict);
});
