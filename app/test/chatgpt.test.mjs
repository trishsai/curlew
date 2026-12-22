// Sign in with ChatGPT against a fake OpenAI: real RSA signatures, no network, no account.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';
import { PLAN_SCOPE, createChatGPT, verifyIdToken } from '../src/chatgpt/auth.mjs';
import { createChatGPTProvider, readStream } from '../src/providers/chatgpt.mjs';
import { createStore } from '../src/store.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test' }] };
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (claims, key = privateKey) => {
  const input = `${b64({ alg: 'RS256', kid: 'test' })}.${b64(claims)}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), key).toString('base64url')}`;
};
const ISSUER = 'https://auth.openai.com';
const CALLBACK = 'http://127.0.0.1:8787/auth/callback';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const claims = (extra) => ({ iss: ISSUER, aud: 'oaiapp_1', sub: 'user-1', email: 'person@example.com', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, ...extra });

function setup({ scope = `openid ${PLAN_SCOPE}`, expiresIn = 3600, refresh } = {}) {
  const dir = mkdtempSync(`${tmpdir()}/curlew-gpt-`);
  after(() => rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  const state = { nonce: null, refreshed: 0 };
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, body: init.body && Object.fromEntries(new URLSearchParams(init.body)) });
    if (url.endsWith('openid-configuration')) return json({ issuer: ISSUER, jwks_uri: `${ISSUER}/jwks`, revocation_endpoint: `${ISSUER}/revoke` });
    if (url.endsWith('/jwks')) return json(jwks);
    if (url.endsWith('/revoke')) return json({});
    const grant = new URLSearchParams(init.body).get('grant_type');
    if (grant === 'refresh_token') {
      state.refreshed++;
      return refresh ? refresh() : json({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600, scope });
    }
    return json({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: expiresIn, scope, id_token: jwt(claims({ nonce: state.nonce })) });
  };
  const store = createStore(dir);
  const auth = createChatGPT({ store, fetchImpl });
  async function signIn(params = {}) {
    const authorize = new URL(await auth.start(CALLBACK));
    state.nonce = authorize.searchParams.get('nonce');
    const query = new URLSearchParams({ state: authorize.searchParams.get('state'), code: 'the-code', client_id: 'oaiapp_1', ...params });
    return { authorize, query };
  }
  return { auth, store, calls, state, signIn, dir };
}

test('authorization uses PKCE, state, nonce and a loopback callback', async () => {
  const { auth, signIn, calls, dir } = setup();
  const { authorize, query } = await signIn();
  const p = authorize.searchParams;
  assert.equal(p.get('client_id'), 'dynamic_agent_client');
  assert.equal(p.get('code_challenge_method'), 'S256');
  assert.match(p.get('ext_agent_host_id'), /^urn:uuid:/);
  assert.ok(p.get('scope').includes(PLAN_SCOPE));
  assert.deepEqual(await auth.finish(query), { planEnabled: true });
  const exchange = calls.find((c) => c.body?.grant_type === 'authorization_code');
  assert.equal(createHash('sha256').update(exchange.body.code_verifier).digest('base64url'), p.get('code_challenge'));
  assert.equal(statSync(`${dir}/chatgpt.json`).mode & 0o077, 0);
  const status = await auth.status();
  assert.deepEqual(status, { connected: true, planEnabled: true, account: 'person@example.com' });
  assert.doesNotMatch(JSON.stringify(status), /access-1|refresh-1/);
  await assert.rejects(auth.finish(query), { code: 'auth' }, 'state is single use');
});

test('a forged state, a refusal, or a different registration connects nothing', async () => {
  const { auth, signIn } = setup();
  const { query } = await signIn();
  await assert.rejects(auth.finish(new URLSearchParams({ state: 'forged', code: 'x' })), { code: 'auth' });
  query.set('error', 'access_denied');
  await assert.rejects(auth.finish(query), /declined/);
  assert.equal((await auth.status()).connected, false);
  await assert.rejects(createChatGPT({ store: createStore(null) }).start('https://curlew.example/auth/callback'), /127\.0\.0\.1/);
});

test('ID tokens are checked: signature, issuer, audience, expiry, nonce', () => {
  const check = (token, extra = {}) => verifyIdToken(token, { jwks, clientId: 'oaiapp_1', nonce: 'n', ...extra });
  assert.equal(check(jwt(claims({ nonce: 'n' }))).sub, 'user-1');
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  for (const [token, why] of [
    [jwt(claims({ nonce: 'n' }), other), /signature/],
    [jwt(claims({ nonce: 'n', iss: 'https://evil.example' })), /issuer/],
    [jwt(claims({ nonce: 'n', aud: 'someone-else' })), /audience/],
    [jwt(claims({ nonce: 'n', exp: 10 })), /expired/],
    [jwt(claims({ nonce: 'wrong' })), /nonce/],
    [`${b64({ alg: 'none' })}.${b64(claims())}.x`, /algorithm/],
    ['nonsense', /malformed/],
  ]) assert.throws(() => check(token), why);
});

test('expired access tokens refresh once, even with parallel requests', async () => {
  const { auth, signIn, state } = setup({ expiresIn: 1 });
  await auth.finish((await signIn()).query);
  const [a, b] = await Promise.all([auth.accessToken(), auth.accessToken()]);
  assert.deepEqual([a, b, state.refreshed], ['access-2', 'access-2', 1]);
});

test('a dead refresh token signs you out and says so', async () => {
  const { auth, signIn } = setup({ expiresIn: 1, refresh: () => json({ error: 'invalid_grant' }, 400) });
  await auth.finish((await signIn()).query);
  await assert.rejects(auth.accessToken(), { code: 'auth_expired' });
  assert.equal((await auth.status()).connected, false);
});

test('without the plan permission, nothing is sent', async () => {
  const { auth, signIn } = setup({ scope: 'openid email' });
  assert.deepEqual(await auth.finish((await signIn()).query), { planEnabled: false });
  await assert.rejects(auth.accessToken(), { code: 'auth' });
});

test('disconnect revokes and removes the tokens, keeping the registration', async () => {
  const { auth, signIn, store, calls } = setup();
  await auth.finish((await signIn()).query);
  assert.deepEqual(await auth.disconnect(), { revoked: true });
  assert.ok(calls.some((c) => c.url.endsWith('/revoke') && c.body.token === 'refresh-1'));
  const saved = await store.read('chatgpt', {});
  assert.equal(saved.client_id, 'oaiapp_1');
  assert.doesNotMatch(JSON.stringify(saved), /access-1|refresh-1/);
});

const sse = (...events) => [Buffer.from(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''))];

test('an answer only counts when the stream completes', async () => {
  const delta = { type: 'response.output_text.delta', delta: 'Hi.' };
  assert.deepEqual(await readStream(sse(delta, { type: 'response.completed', response: { model: 'm' } })), { answer: 'Hi.', model: 'm' });
  await assert.rejects(readStream(sse(delta)), /ended before/);
  await assert.rejects(readStream(sse(delta, { type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } } })), { code: 'rate_limit' });
});

test('plan requests stream, are not stored, and never fall back to other billing', async () => {
  const sent = [];
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('/models')) return json({ models: [{ slug: 'plan-model', visibility: 'list' }, { slug: 'hidden', visibility: 'hide' }] });
    sent.push({ url, body: JSON.parse(init.body) });
    return json({ error: { code: 'subscription_sharing_usage_limit_exceeded' } }, 429);
  };
  const provider = createChatGPTProvider({ accessToken: async () => 'token' }, { fetchImpl });
  await assert.rejects(provider.ask({ text: 'q', fetchImpl }), (e) => e.code === 'rate_limit' && e.message.includes('chatgpt.com/settings/usage'));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.store, false);
  assert.equal(sent[0].body.stream, true);
  assert.equal(sent[0].body.model, 'plan-model');
  await assert.rejects(provider.ask({ text: 'q', model: 'hidden', fetchImpl }), { code: 'bad_request' });
  assert.equal(provider.localOnly, true);
});
