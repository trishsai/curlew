// Glasses relay: a second, narrow listener you expose through your own HTTPS tunnel.
// It can pair a device with a one-time code, then answer signed requests from it. Nothing else:
// no key management, no sign-in and no device administration are reachable from here.
import { createServer } from 'node:http';
import { getKey } from '../credentials.mjs';
import { CurlewError } from '../errors.mjs';
import { cancelOnClose, readBody, sendError, sendJson, serveStatic } from '../http.mjs';
import { createLink, memoryPairing } from '../link/core.mjs';
import { fileLinkStore } from '../link/store.mjs';

export { DEVICE_MS, PAIRING_MS, SKEW_MS } from '../link/core.mjs';

const DEFAULT_APP_ORIGIN = 'https://curlew-ask.vercel.app';

export function createRelay({
  store, providers, env = process.env, keyFor = (id) => getKey(id, env), timeoutMs,
  now = () => Date.now(), limits = { minute: 10, day: 200 },
}) {
  const appOrigin = env.CURLEW_APP_ORIGIN || DEFAULT_APP_ORIGIN;
  const publicUrl = env.CURLEW_PUBLIC_URL ? new URL(env.CURLEW_PUBLIC_URL) : null;
  const wanted = (env.CURLEW_RELAY_PROVIDERS || 'mock,ollama').split(',').map((s) => s.trim());
  // Plan sign-ins are scoped to this computer and are never offered to another device.
  const offered = Object.fromEntries(Object.entries(providers).filter(([id, p]) => wanted.includes(id) && !p.localOnly));
  const link = createLink({
    store: fileLinkStore(store), providers: offered, env, keyFor, timeoutMs, now,
    pairing: memoryPairing(now), limits: { month: Infinity, ...limits },
  });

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
      const { pathname, search } = new URL(req.url, 'http://localhost');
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
      if (pathname.startsWith('/api/')) {
        const signal = cancelOnClose(res);
        const body = req.method === 'POST' ? await readBody(req) : '';
        const result = link.route({ method: req.method, path: pathname + search, headers: req.headers, body }, signal);
        if (result) {
          const data = await result;
          return data && sendJson(res, 200, data, cors);
        }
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
      return { ...link.startPairing(), url: this.url };
    },
    devices: () => link.devices(),
    revoke: (id) => link.revoke(id),
  };
}
