// "Sign in with ChatGPT" for open-source, locally run apps (preview). Written from OpenAI's documentation:
// https://developers.openai.com/siwc/token-sharing-open-source
// Public client with PKCE, loopback callback, ID token verified against OpenAI's keys.
// Tokens stay in a private file on this computer and are never sent to the page or to any hosted service.
import { createHash, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto';
import { CurlewError } from '../errors.mjs';

const ISSUER = 'https://auth.openai.com';
const AUTHORIZE = `${ISSUER}/api/accounts/authorize`;
const TOKEN = `${ISSUER}/api/accounts/oauth/token`;
const DISCOVERY = `${ISSUER}/.well-known/openid-configuration`;
export const RESOURCE = 'https://api.openai.com/v1';
export const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
const DEAD_REFRESH = ['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'];
const PENDING_MS = 10 * 60_000;

const b64 = (buffer) => Buffer.from(buffer).toString('base64url');
const part = (text) => JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
const signInAgain = () => new CurlewError('auth_expired', 'Your ChatGPT sign-in has ended. Connect again in Providers.', 401);

export function verifyIdToken(token, { jwks, clientId, nonce, now = Date.now() }) {
  const bad = (why) => new CurlewError('auth', `ChatGPT sign-in could not be verified (${why}).`, 401);
  const [head, body, signature] = String(token).split('.');
  if (!signature) throw bad('malformed');
  let header;
  let claims;
  try { header = part(head); claims = part(body); } catch { throw bad('malformed'); }
  if (header.alg !== 'RS256') throw bad('algorithm');
  const jwk = jwks.keys?.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) throw bad('unknown key');
  if (!verify('RSA-SHA256', Buffer.from(`${head}.${body}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(signature, 'base64url'))) throw bad('signature');
  const audience = [].concat(claims.aud);
  const seconds = now / 1000;
  if (claims.iss !== ISSUER) throw bad('issuer');
  if (!audience.includes(clientId) || (claims.azp && claims.azp !== clientId)) throw bad('audience');
  if (!(claims.exp > seconds - 5) || !claims.iat) throw bad('expired');
  if (!claims.sub) throw bad('subject');
  if (nonce !== undefined && claims.nonce !== nonce) throw bad('nonce');
  return claims;
}

export function createChatGPT({ store, fetchImpl = fetch, now = () => Date.now() }) {
  const pending = new Map();
  let refreshing = null;
  let discovery = null;

  const read = () => store.read('chatgpt', {});

  async function hostId() {
    const saved = await store.read('chatgpt-host', null);
    if (saved?.id) return saved.id;
    const id = `urn:uuid:${randomUUID()}`;
    await store.write('chatgpt-host', { id });
    return id;
  }

  async function discover() {
    if (!discovery) {
      const response = await fetchImpl(DISCOVERY, { redirect: 'error' });
      const data = await response.json();
      if (data.issuer !== ISSUER) throw new CurlewError('auth', 'Unexpected sign-in issuer.', 401);
      discovery = data;
    }
    return discovery;
  }

  async function form(url, fields) {
    return fetchImpl(url, {
      method: 'POST', redirect: 'error',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(fields).toString(),
    });
  }

  const tokens = (data) => ({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    id_token: data.id_token,
    expires_at: now() + Number(data.expires_in ?? 3600) * 1000,
  });

  return {
    /** Build the authorization URL. The caller opens it in the system browser. */
    async start(redirectUri) {
      const { hostname, pathname, protocol } = new URL(redirectUri);
      if (protocol !== 'http:' || hostname !== '127.0.0.1' || pathname !== '/auth/callback') throw new Error('The callback must be http://127.0.0.1:<port>/auth/callback');
      const saved = await read();
      const state = b64(randomBytes(24));
      const nonce = b64(randomBytes(24));
      const verifier = b64(randomBytes(48));
      pending.clear(); // one attempt at a time
      pending.set(state, { nonce, verifier, redirectUri, clientId: saved.client_id, expires: now() + PENDING_MS });
      const params = new URLSearchParams({
        client_id: saved.client_id ?? 'dynamic_agent_client',
        ext_agent_host_id: await hostId(),
        response_type: 'code',
        redirect_uri: redirectUri,
        scope: SCOPES,
        resource: RESOURCE,
        state,
        nonce,
        code_challenge_method: 'S256',
        code_challenge: b64(createHash('sha256').update(verifier).digest()),
      });
      if (!saved.client_id) params.set('agent_name_hint', 'Curlew');
      if (saved.id_token) params.set('id_token_hint', saved.id_token);
      return `${AUTHORIZE}?${params}`;
    },

    /** Handle the loopback callback. */
    async finish(query) {
      const attempt = pending.get(query.get('state'));
      if (!attempt || attempt.expires < now()) throw new CurlewError('auth', 'This sign-in attempt has expired. Start again from Providers.', 401);
      pending.delete(query.get('state')); // single use
      if (query.get('error')) throw new CurlewError('auth', query.get('error') === 'access_denied' ? 'You declined the request. Nothing was connected.' : 'ChatGPT sign-in failed.', 401);
      const returned = query.get('client_id');
      if (attempt.clientId && returned && returned !== attempt.clientId) throw new CurlewError('auth', 'ChatGPT returned a different registration. Nothing was changed.', 401);
      const clientId = attempt.clientId ?? returned;
      if (!clientId || clientId === 'dynamic_agent_client' || !query.get('code')) throw new CurlewError('auth', 'Registration did not finish. Start again.', 401);

      const response = await form(TOKEN, {
        grant_type: 'authorization_code', client_id: clientId, code: query.get('code'),
        code_verifier: attempt.verifier, redirect_uri: attempt.redirectUri, resource: RESOURCE,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.access_token || !data.id_token) throw new CurlewError('auth', 'ChatGPT did not accept the sign-in. Start again.', 401);

      const { jwks_uri: jwksUri } = await discover();
      const jwks = await (await fetchImpl(jwksUri, { redirect: 'error' })).json();
      const claims = verifyIdToken(data.id_token, { jwks, clientId, nonce: attempt.nonce, now: now() });
      const saved = await read();
      if (saved.client_id === clientId && saved.subject && saved.subject !== claims.sub) throw new CurlewError('auth', 'That is a different ChatGPT account. Nothing was changed.', 401);

      const scopes = String(data.scope ?? '').split(/\s+/).filter(Boolean);
      await store.write('chatgpt', { client_id: clientId, subject: claims.sub, email: claims.email ?? null, scopes, ...tokens(data) });
      return { planEnabled: scopes.includes(PLAN_SCOPE) };
    },

    async status() {
      const saved = await read();
      return {
        connected: Boolean(saved.refresh_token || saved.access_token),
        planEnabled: Boolean(saved.scopes?.includes(PLAN_SCOPE)),
        account: saved.access_token ? saved.email ?? 'ChatGPT account' : null,
      };
    },

    /** A valid access token, refreshing if needed. Refreshes are serialized: the refresh token rotates. */
    async accessToken() {
      const saved = await read();
      if (!saved.access_token) throw new CurlewError('auth_expired', 'Connect ChatGPT in Providers first.', 401);
      if (!saved.scopes?.includes(PLAN_SCOPE)) throw new CurlewError('auth', 'Plan use isn’t enabled for this sign-in. Connect again and allow it.', 403);
      if (saved.expires_at - now() > 60_000) return saved.access_token;
      refreshing ??= (async () => {
        const current = await read();
        if (!current.refresh_token) throw signInAgain();
        const response = await form(TOKEN, { grant_type: 'refresh_token', client_id: current.client_id, refresh_token: current.refresh_token, resource: RESOURCE });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.access_token) {
          const code = typeof data.error === 'string' ? data.error : data.error?.code;
          if (DEAD_REFRESH.includes(code)) {
            const { access_token: a, refresh_token: r, id_token: i, ...keep } = current;
            await store.write('chatgpt', keep);
            throw signInAgain();
          }
          throw new CurlewError('provider', 'Could not renew the ChatGPT sign-in. Try again shortly.', 503);
        }
        await store.write('chatgpt', { ...current, ...tokens(data), id_token: data.id_token ?? current.id_token, scopes: data.scope ? data.scope.split(/\s+/) : current.scopes });
        return data.access_token;
      })().finally(() => { refreshing = null; });
      return refreshing;
    },

    /** Revoke the renewable session, then forget the tokens. The registration and host id are kept. */
    async disconnect() {
      const saved = await read();
      let revoked = false;
      if (saved.refresh_token) {
        try {
          const { revocation_endpoint: url } = await discover();
          revoked = (await form(url, { token: saved.refresh_token, token_type_hint: 'refresh_token', client_id: saved.client_id })).ok;
        } catch { revoked = false; }
      }
      pending.clear();
      if (saved.client_id) await store.write('chatgpt', { client_id: saved.client_id, subject: saved.subject, email: saved.email });
      return { revoked };
    },
  };
}
