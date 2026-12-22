// Glasses relay: a second, narrow listener you expose through your own HTTPS tunnel.
// It can pair a device with a one-time code, then answer signed questions from it. Nothing else:
// no key management, no sign-in and no device administration are reachable from here.
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { getKey } from '../credentials.mjs';
import { CurlewError } from '../errors.mjs';
import { describeProviders, handleAsk, parseJson, readBody, sendError, sendJson, serveStatic } from '../http.mjs';

export const PAIRING_MS = 5 * 60_000;
export const DEVICE_MS = 30 * 24 * 60 * 60_000;
export const SKEW_MS = 120_000;
const MAX_WRONG_CODES = 5;
const DEFAULT_APP_ORIGIN = 'https://curlew-ask.vercel.app';

const signature = (secret, parts) => createHmac('sha256', Buffer.from(secret, 'base64url')).update(parts.join('\n')).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const denied = (message = 'This device is not paired. Pair it again from your computer.') => new CurlewError('unpaired', message, 401);

export function createRelay({
  store, providers, env = process.env, keyFor = (id) => getKey(id, env), timeoutMs,
  now = () => Date.now(), limits = { minute: 10, day: 200 },
}) {
  const appOrigin = env.CURLEW_APP_ORIGIN || DEFAULT_APP_ORIGIN;
  const publicUrl = env.CURLEW_PUBLIC_URL ? new URL(env.CURLEW_PUBLIC_URL) : null;
  const wanted = (env.CURLEW_RELAY_PROVIDERS || 'mock,ollama').split(',').map((s) => s.trim());
  // Plan sign-ins are scoped to this computer and are never offered to another device.
  const offered = Object.fromEntries(Object.entries(providers).filter(([id, p]) => wanted.includes(id) && !p.localOnly));
  const startedAt = now();
  const nonces = new Map();
  const usage = new Map();
  let pairing = null;
  let queue = Promise.resolve(); // one writer at a time for devices.json

  const load = async () => (await store.read('devices', { devices: [] })).devices.filter((d) => d.expiresAt > now());
  const change = (fn) => {
    const run = queue.then(async () => {
      const devices = await load();
      const result = await fn(devices);
      await store.write('devices', { devices });
      return result;
    });
    queue = run.catch(() => {});
    return run;
  };

  function count(id) {
    const at = now();
    const day = 24 * 60 * 60_000;
    const hits = (usage.get(id) ?? []).filter((t) => at - t < day);
    if (hits.length >= limits.day || hits.filter((t) => at - t < 60_000).length >= limits.minute) {
      throw new CurlewError('rate_limit', 'This device has sent too many questions. Wait a little and try again.', 429);
    }
    usage.set(id, [...hits, at]);
  }

  async function authenticate(req, path, body) {
    const id = req.headers['x-curlew-device'];
    const time = req.headers['x-curlew-time'];
    const nonce = req.headers['x-curlew-nonce'];
    const given = req.headers['x-curlew-signature'];
    if (![id, time, nonce, given].every((v) => typeof v === 'string') || !/^[\w-]{12,64}$/.test(nonce)) throw denied();
    const device = (await load()).find((d) => d.id === id);
    if (!device) throw denied();
    const digest = createHash('sha256').update(body).digest('hex');
    if (!same(signature(device.secret, [req.method, path, time, nonce, digest]), given)) throw denied();
    const at = now();
    // Old timestamps include anything signed before this process started, so a restart cannot be used to replay.
    if (!(Math.abs(at - Number(time)) <= SKEW_MS) || Number(time) < startedAt - 1000) {
      throw new CurlewError('clock', 'The request was too old. Check the device clock and try again.', 401);
    }
    for (const [key, expires] of nonces) if (expires < at) nonces.delete(key);
    const seen = `${id}:${nonce}`;
    if (nonces.has(seen)) throw new CurlewError('replay', 'That request was already used.', 401);
    nonces.set(seen, at + SKEW_MS * 2);
    return device;
  }

  async function pair(req) {
    const body = parseJson(await readBody(req, 1024));
    if (!pairing || pairing.expiresAt < now()) throw new CurlewError('pairing', 'No pairing code is active. Start pairing on your computer.', 401);
    if (typeof body.code !== 'string' || !same(body.code.replace(/\D/g, ''), pairing.code)) {
      if (++pairing.wrong >= MAX_WRONG_CODES) pairing = null;
      throw new CurlewError('pairing', 'That code is not right.', 401);
    }
    pairing = null; // single use
    const name = typeof body.name === 'string' ? body.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40) : '';
    const device = { id: randomUUID(), name: name || 'Unnamed device', secret: randomBytes(32).toString('base64url'), createdAt: now(), expiresAt: now() + DEVICE_MS };
    await change((devices) => devices.push(device));
    return { deviceId: device.id, secret: device.secret, expiresAt: device.expiresAt };
  }

  const server = createServer(async (req, res) => {
    let cors = {};
    try {
      const port = req.socket.localPort;
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`, ...(publicUrl ? [publicUrl.host] : [])];
      if (!hosts.includes(req.headers.host)) throw new CurlewError('forbidden', 'Unknown address. Set CURLEW_PUBLIC_URL to your tunnel address.', 403);
      const origin = req.headers.origin;
      if (origin) {
        const allowed = [appOrigin, publicUrl?.origin, `http://127.0.0.1:${port}`, `http://localhost:${port}`];
        if (!allowed.includes(origin)) throw new CurlewError('forbidden', 'This website may not use your relay.', 403);
        cors = { 'access-control-allow-origin': origin, vary: 'origin' };
      }
      const { pathname } = new URL(req.url, 'http://localhost');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          ...cors,
          'access-control-allow-methods': 'GET, POST',
          'access-control-allow-headers': 'content-type, x-curlew-device, x-curlew-time, x-curlew-nonce, x-curlew-signature',
          'access-control-max-age': '600',
        });
        return res.end();
      }
      if (req.method === 'GET' && pathname === '/api/status') return sendJson(res, 200, { relay: true }, cors);
      if (req.method === 'POST' && pathname === '/api/pair') return sendJson(res, 200, await pair(req), cors);
      if (req.method === 'GET' && pathname === '/api/providers') {
        const device = await authenticate(req, pathname, '');
        count(`list:${device.id}`);
        const list = await describeProviders({ providers: offered, env, keyFor });
        return sendJson(res, 200, list, cors);
      }
      if (req.method === 'POST' && pathname === '/api/ask') {
        const text = await readBody(req);
        const device = await authenticate(req, pathname, text);
        count(device.id);
        const result = await handleAsk({ res, body: parseJson(text), providers: offered, env, keyFor, timeoutMs });
        return result && sendJson(res, 200, result, cors);
      }
      if (req.method === 'GET' && !pathname.startsWith('/api/') && !pathname.startsWith('/auth/')) return await serveStatic(res, pathname);
      throw new CurlewError('not_found', 'No such endpoint.', 404);
    } catch (error) {
      sendError(res, error, cors);
    }
  });

  return {
    server,
    get url() { return publicUrl ? publicUrl.origin : `http://127.0.0.1:${server.address()?.port}`; },
    providers: Object.keys(offered),
    startPairing() {
      pairing = { code: String(randomInt(0, 100_000_000)).padStart(8, '0'), expiresAt: now() + PAIRING_MS, wrong: 0 };
      return { code: pairing.code, expiresAt: pairing.expiresAt, url: this.url };
    },
    async devices() {
      return (await load()).map(({ id, name, createdAt, expiresAt }) => ({ id, name, createdAt, expiresAt }));
    },
    revoke: (id) => change((devices) => {
      const index = devices.findIndex((d) => d.id === id);
      if (index >= 0) devices.splice(index, 1);
      usage.delete(id);
      return index >= 0;
    }),
  };
}
