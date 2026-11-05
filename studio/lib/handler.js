// Every API route, as a plain Request -> Response function so it runs the same locally and on Vercel.
import { checkPassword, createLimiter, createToken, readCookie, readToken, sessionCookie } from './auth.js';
import { Invalid, publicView, sanitize } from '../public/data.js';
import { Conflict } from './store.js';

const MAX_BODY = 1_000_000;
const DEFAULT_SITES = 'https://curlew-gray.vercel.app,https://curlew-trishy.vercel.app';
const PUBLIC_MS = 60_000;

class Refused extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
});

export function createHandler({ store, env = process.env, seed, now = () => Date.now() }) {
  const perAddress = createLimiter({ max: 5, windowMs: 60_000, now });
  const overall = createLimiter({ max: 30, windowMs: 60_000, now });
  let cached = null; // public projection, to spare storage reads

  const load = async (fresh) => {
    const found = await store.read({ fresh });
    return found ?? { data: sanitize(seed, null, seed.updatedAt), etag: null };
  };

  async function body(request) {
    if (!/^application\/json\b/.test(request.headers.get('content-type') ?? '')) throw new Refused(415, 'bad_request', 'Send JSON.');
    if (Number(request.headers.get('content-length')) > MAX_BODY) throw new Refused(413, 'too_large', 'That is too large to save.');
    const text = await request.text();
    if (text.length > MAX_BODY) throw new Refused(413, 'too_large', 'That is too large to save.');
    try {
      const value = JSON.parse(text);
      if (value && typeof value === 'object') return value;
    } catch { /* reported below */ }
    throw new Refused(400, 'bad_request', 'The request was not valid JSON.');
  }

  async function owner(request, secure) {
    const version = readToken(env.CURLEW_SESSION_SECRET, readCookie(request.headers.get('cookie'), secure), now());
    if (version === null) throw new Refused(401, 'signed_out', 'Sign in to continue.');
    const current = await load(true);
    if (current.data.sessionVersion !== version) throw new Refused(401, 'signed_out', 'Sign in to continue.');
    return current;
  }

  async function route(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const method = request.method;
    const secure = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

    if (path === '/api/public') {
      const sites = (env.CURLEW_SITE_ORIGINS || DEFAULT_SITES).split(',');
      const origin = request.headers.get('origin');
      const cors = { vary: 'origin', ...(sites.includes(origin) ? { 'access-control-allow-origin': origin } : {}) };
      if (method !== 'GET' && method !== 'HEAD') throw new Refused(405, 'bad_request', 'Read only.');
      if (!cached || now() - cached.at > PUBLIC_MS) cached = { at: now(), view: publicView((await load(false)).data) };
      return json(cached.view, 200, { ...cors, 'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600' });
    }

    // Everything else is for the owner's own page. Cross-site requests are refused outright.
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
    const origin = request.headers.get('origin');
    if (method !== 'GET' && origin !== `${secure ? 'https' : 'http'}://${host}`) throw new Refused(403, 'forbidden', 'This request did not come from the dashboard.');

    const configured = Boolean(env.CURLEW_OWNER_HASH && env.CURLEW_SESSION_SECRET?.length >= 32);

    if (path === '/api/session' && method === 'GET') {
      if (!configured) return json({ owner: false, configured: false });
      try {
        await owner(request, secure);
        return json({ owner: true, configured: true });
      } catch (error) {
        if (error.status !== 401) throw error;
        return json({ owner: false, configured: true });
      }
    }

    if (path === '/api/login' && method === 'POST') {
      if (!configured) throw new Refused(503, 'not_configured', 'No owner password is set up for this deployment.');
      const address = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local';
      if (!perAddress(address) || !overall('all')) throw new Refused(429, 'rate_limit', 'Too many attempts. Wait a minute and try again.');
      const { password } = await body(request);
      if (!(await checkPassword(password, env.CURLEW_OWNER_HASH))) throw new Refused(401, 'wrong_password', 'That password is not right.');
      const { data } = await load(true);
      return json({ owner: true }, 200, { 'set-cookie': sessionCookie(createToken(env.CURLEW_SESSION_SECRET, data.sessionVersion, now()), secure) });
    }

    if (path === '/api/logout' && method === 'POST') return json({ owner: false }, 200, { 'set-cookie': sessionCookie('', secure, 0) });

    if (!configured) throw new Refused(401, 'signed_out', 'Sign in to continue.');
    const current = await owner(request, secure);

    if (path === '/api/logout-all' && method === 'POST') {
      await store.write({ ...current.data, sessionVersion: current.data.sessionVersion + 1 }, current.etag);
      return json({ owner: false }, 200, { 'set-cookie': sessionCookie('', secure, 0) });
    }
    if (path === '/api/data' && method === 'GET') return json(current);
    if (path === '/api/data' && method === 'PUT') {
      const input = await body(request);
      // The etag the editor loaded. A stale one means someone saved in between.
      if (input.etag !== current.etag) return json({ error: { code: 'conflict', message: 'This changed somewhere else. Reloaded the latest.' }, ...current }, 409);
      const data = sanitize(input.data, current.data, new Date(now()).toISOString());
      const etag = await store.write(data, current.etag);
      cached = null;
      return json({ data, etag });
    }
    throw new Refused(404, 'not_found', 'No such endpoint.');
  }

  return async function handle(request) {
    try {
      return await route(request);
    } catch (error) {
      if (error instanceof Refused) return json({ error: { code: error.code, message: error.message } }, error.status);
      if (error instanceof Invalid) return json({ error: { code: 'invalid', message: error.message } }, 400);
      if (error instanceof Conflict) return json({ error: { code: 'conflict', message: 'This changed somewhere else. Reload and try again.' } }, 409);
      console.error('Dashboard error:', error?.name); // no data or secrets in logs
      return json({ error: { code: 'internal', message: 'Something went wrong. Try again.' } }, 500);
    }
  };
}
