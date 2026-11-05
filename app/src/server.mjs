// Local bridge: serves the app to this computer only and forwards confirmed questions to a provider.
import { createServer } from 'node:http';
import { findKey, getKey, saveKey } from './credentials.mjs';
import { CurlewError } from './errors.mjs';
import { cancelOnClose, describeProviders, handleAsk, parseJson, readBody, securityHeaders, sendError, sendJson, serveStatic } from './http.mjs';
import { providers as defaultProviders } from './providers/index.mjs';

export function createApp({
  providers = defaultProviders, env = process.env, keyFor = (id) => getKey(id, env),
  timeoutMs, chatgpt = null, relay = null,
} = {}) {
  const keySource = async (id) => (await findKey(id, env))?.source;
  const describe = () => describeProviders({ providers, env, keyFor, keySource, chatgpt });
  const find = (id) => {
    if (!Object.hasOwn(providers, id)) throw new CurlewError('bad_request', 'Unknown provider.', 404);
    return providers[id];
  };
  const need = (thing, message) => {
    if (!thing) throw new CurlewError('unavailable', message, 404);
    return thing;
  };
  const relayOff = 'The glasses relay is off. Start Curlew with CURLEW_RELAY=1.';

  async function api(req, res, pathname) {
    const method = req.method;
    const provider = pathname.match(/^\/api\/providers\/([a-z]+)\/(test|key)$/);
    const device = pathname.match(/^\/api\/relay\/devices\/([\w-]{1,64})$/);

    if (method === 'GET' && pathname === '/api/status') return sendJson(res, 200, { bridge: true, relay: relay ? { url: relay.url } : null });
    if (method === 'GET' && pathname === '/api/providers') return sendJson(res, 200, await describe());

    if (method === 'POST' && pathname === '/api/ask') {
      const body = parseJson(await readBody(req));
      const result = await handleAsk({ body, providers, env, keyFor, timeoutMs, signal: cancelOnClose(res) });
      return result && sendJson(res, 200, result);
    }

    if (provider && provider[2] === 'test' && method === 'POST') {
      const p = find(provider[1]);
      const key = p.needsKey ? await keyFor(p.id) : null;
      if (p.needsKey && !key) throw new CurlewError('no_key', 'No API key is set up for this provider.', 409);
      const message = p.test
        ? await p.test({ key, model: p.defaultModel(env), env, signal: AbortSignal.timeout(10_000) })
        : 'Ready. Replies are simulated.';
      return sendJson(res, 200, { message });
    }

    if (provider && provider[2] === 'key' && (method === 'POST' || method === 'DELETE')) {
      const p = find(provider[1]);
      if (!p.needsKey) throw new CurlewError('bad_request', 'This provider has no API key.', 400);
      let key = null;
      if (method === 'POST') {
        key = parseJson(await readBody(req, 2048)).key;
        key = typeof key === 'string' ? key.trim() : '';
        if (!/^[\x21-\x7e]{20,300}$/.test(key)) throw new CurlewError('bad_request', 'That does not look like an API key.', 400);
      }
      await saveKey(p.id, key, env);
      // A key from the environment or Keychain still applies after the saved one is removed.
      return sendJson(res, 200, { source: (await keySource(p.id)) ?? null });
    }

    if (method === 'POST' && pathname === '/api/chatgpt/connect') {
      const redirect = `http://127.0.0.1:${req.socket.localPort}/auth/callback`;
      return sendJson(res, 200, { url: await need(chatgpt, 'ChatGPT sign-in is not available.').start(redirect) });
    }
    if (method === 'POST' && pathname === '/api/chatgpt/disconnect') {
      const result = await need(chatgpt, 'ChatGPT sign-in is not available.').disconnect();
      providers.chatgpt?.forget?.();
      return sendJson(res, 200, result);
    }

    if (method === 'POST' && pathname === '/api/relay/pairing') return sendJson(res, 200, need(relay, relayOff).startPairing());
    if (method === 'GET' && pathname === '/api/relay/devices') return sendJson(res, 200, await need(relay, relayOff).devices());
    if (method === 'DELETE' && device) return sendJson(res, 200, { revoked: await need(relay, relayOff).revoke(device[1]) });

    throw new CurlewError('not_found', 'No such endpoint.', 404);
  }

  async function callback(res, url) {
    let outcome = 'failed';
    try {
      const { planEnabled } = await need(chatgpt, 'ChatGPT sign-in is not available.').finish(url.searchParams);
      providers.chatgpt?.forget?.();
      outcome = planEnabled ? 'connected' : 'noplan';
    } catch (error) {
      if (!(error instanceof CurlewError)) console.error('Sign-in failed:', error?.name);
    }
    // Drop the code and state from the address bar.
    res.writeHead(303, { ...securityHeaders(), location: `/#/providers?chatgpt=${outcome}` });
    res.end();
  }

  return createServer(async (req, res) => {
    try {
      // Refuse other hosts and origins so a website cannot spend your API credit (DNS rebinding, CSRF).
      const port = req.socket.localPort;
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      const origin = req.headers.origin;
      if (!hosts.includes(req.headers.host) || (origin && !hosts.map((h) => `http://${h}`).includes(origin))) {
        throw new CurlewError('forbidden', 'This server only answers its own page on this computer.', 403);
      }
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url.pathname);
      if (req.method !== 'GET') throw new CurlewError('bad_request', 'Method not allowed.', 405);
      if (url.pathname === '/auth/callback') return await callback(res, url);
      return await serveStatic(res, url.pathname);
    } catch (error) {
      sendError(res, error);
    }
  });
}
