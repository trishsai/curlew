// The hosted link: a plain Request -> Response function for one owner. Off until the owner sets a
// password hash and a session secret. Paid providers appear only when the owner adds their own key.
import { checkPassword, createLimiter, createToken, readCookie, readToken, sessionCookie } from '../../../studio/lib/auth.js';
import { CurlewError } from '../errors.mjs';
import { anthropic } from '../providers/anthropic.mjs';
import { mock } from '../providers/mock.mjs';
import { openai } from '../providers/openai.mjs';
import { createLink, durablePairing } from './core.mjs';

const KEYS = { openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' };
const MAX_BODY = 24_576;

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
});
const number = (value, fallback) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback);

export function createHosted({ store, env = process.env, providers = { mock, openai, anthropic }, now = () => Date.now() }) {
  const secret = env.CURLEW_SESSION_SECRET;
  const configured = Boolean(env.CURLEW_OWNER_HASH && secret?.length >= 32);
  const perAddress = createLimiter({ max: 8, windowMs: 60_000, now });
  const overall = createLimiter({ max: 30, windowMs: 60_000, now });
  const link = configured ? createLink({
    store, providers, env, now, secret,
    keyFor: async (id) => env[KEYS[id]]?.trim() || null,
    pairing: durablePairing({ store, secret, now }),
    // Each question is one or two storage writes, and free storage allows 2,000 writes a month.
    limits: { minute: number(env.CURLEW_MINUTE_LIMIT, 6), day: number(env.CURLEW_DAILY_LIMIT, 40), month: number(env.CURLEW_MONTHLY_LIMIT, 600) },
  }) : null;

  const throttle = (request) => {
    const address = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local';
    if (!perAddress(address) || !overall('all')) throw new CurlewError('rate_limit', 'Too many attempts. Wait a minute and try again.', 429);
  };

  async function body(request) {
    if (request.method === 'GET') return '';
    if (!/^application\/json\b/.test(request.headers.get('content-type') ?? '')) throw new CurlewError('bad_request', 'Send JSON.', 415);
    if (Number(request.headers.get('content-length')) > MAX_BODY) throw new CurlewError('too_large', 'That is too long.', 413);
    const text = await request.text();
    if (text.length > MAX_BODY) throw new CurlewError('too_large', 'That is too long.', 413);
    return text;
  }

  async function owner(request, secure) {
    const version = readToken(secret, readCookie(request.headers.get('cookie'), secure), now());
    const current = version === null ? null : ((await store.read({ fresh: true })).sessionVersion ?? 1);
    if (version === null || current !== version) throw new CurlewError('signed_out', 'Sign in to continue.', 401);
  }

  async function ownerRoute(request, url, secure) {
    const path = url.pathname;
    const method = request.method;
    // Only this app's own page may manage devices.
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
    if (method !== 'GET' && request.headers.get('origin') !== `${secure ? 'https' : 'http'}://${host}`) {
      throw new CurlewError('forbidden', 'This request did not come from Curlew.', 403);
    }
    const signedOut = () => json({ owner: false }, 200, { 'set-cookie': sessionCookie('', secure, 0) });

    if (path === '/api/owner/session' && method === 'GET') {
      try { await owner(request, secure); return json({ owner: true }); } catch (error) {
        if (error.status !== 401) throw error;
        return json({ owner: false });
      }
    }
    if (path === '/api/owner/login' && method === 'POST') {
      throttle(request);
      let password;
      try { ({ password } = JSON.parse(await body(request))); } catch (error) {
        if (error instanceof CurlewError) throw error;
      }
      if (!(await checkPassword(password, env.CURLEW_OWNER_HASH))) throw new CurlewError('wrong_password', 'That password is not right.', 401);
      const { sessionVersion = 1 } = await store.read({ fresh: true });
      return json({ owner: true }, 200, { 'set-cookie': sessionCookie(createToken(secret, sessionVersion, now()), secure) });
    }
    if (path === '/api/owner/logout' && method === 'POST') return signedOut();

    await owner(request, secure);
    if (path === '/api/owner/pairing' && method === 'POST') return json({ ...(await link.startPairing()), url: `${secure ? 'https' : 'http'}://${host}` });
    if (path === '/api/owner/devices' && method === 'GET') return json(await link.devices());
    const device = path.match(/^\/api\/owner\/devices\/([\w.-]{1,80})$/);
    if (device && method === 'DELETE') return json({ revoked: await link.revoke(device[1]) });
    if (path === '/api/owner/logout-all' && method === 'POST') {
      await store.update((state) => { state.sessionVersion = (state.sessionVersion ?? 1) + 1; });
      return signedOut();
    }
    throw new CurlewError('not_found', 'No such endpoint.', 404);
  }

  async function route(request) {
    const url = new URL(request.url);
    const secure = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
    // `link`, not `relay`: an unpaired visitor keeps the ordinary browser app.
    if (url.pathname === '/api/status' && request.method === 'GET') return json({ link: configured });
    if (!configured) throw new CurlewError('not_found', 'The hosted link is not set up.', 404);
    if (url.pathname.startsWith('/api/owner/')) return ownerRoute(request, url, secure);
    if (url.pathname === '/api/pair') throttle(request);
    const result = link.route({
      method: request.method, path: url.pathname + url.search,
      headers: Object.fromEntries(request.headers), body: await body(request),
    }, request.signal);
    if (!result) throw new CurlewError('not_found', 'No such endpoint.', 404);
    const data = await result;
    return data ? json(data) : new Response(null, { status: 499 });
  }

  return async function handle(request) {
    try {
      return await route(request);
    } catch (error) {
      const known = error instanceof CurlewError;
      if (!known) console.error('Link error:', error?.name); // no prompts, keys or codes in logs
      return json({ error: { code: known ? error.code : 'internal', message: known ? error.message : 'Something went wrong. Try again.' } }, known ? error.status : 500);
    }
  };
}
