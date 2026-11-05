// Local-only server: serves the app and forwards confirmed questions to a provider.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getKey } from './credentials.mjs';
import { CurlewError } from './errors.mjs';
import { providers as defaultProviders } from './providers/index.mjs';
import { MAX_PROMPT } from '../public/core/session.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const SITE = fileURLToPath(new URL('../../dist/', import.meta.url)); // shared brand tokens and assets
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const HEADERS = {
  'content-security-policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};

const send = (res, status, body, type = 'application/json') => {
  res.writeHead(status, { ...HEADERS, 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8_192) throw new CurlewError('too_large', 'That question is too long.', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new CurlewError('bad_request', 'The request was not valid JSON.', 400);
  }
}

export function createApp({ providers = defaultProviders, env = process.env, keyFor = (id) => getKey(id, env), timeoutMs = 30_000 } = {}) {
  async function listProviders() {
    return Promise.all(Object.values(providers).map(async (p) => ({
      id: p.id, label: p.label, model: p.model(env), ready: !p.needsKey || Boolean(await keyFor(p.id)),
    })));
  }

  async function ask(req, res) {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new CurlewError('bad_request', 'Send JSON.', 415);
    const body = await readJson(req);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const provider = Object.hasOwn(providers, body?.provider) ? providers[body.provider] : null;
    if (!provider) throw new CurlewError('bad_request', 'Unknown provider.', 400);
    if (!text) throw new CurlewError('bad_request', 'Write a question first.', 400);
    if (text.length > MAX_PROMPT) throw new CurlewError('too_large', 'That question is too long.', 413);
    if (body.consent !== true) throw new CurlewError('consent', 'Review and confirm the question before it is sent.', 400);
    const key = provider.needsKey ? await keyFor(provider.id) : null;
    if (provider.needsKey && !key) throw new CurlewError('no_key', 'No API key is set up for this provider.', 409);

    const cancel = new AbortController();
    res.on('close', () => { if (!res.writableFinished) cancel.abort(); }); // the person cancelled
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const result = await provider.ask({ text, key, model: provider.model(env), signal: AbortSignal.any([cancel.signal, timeout]) });
      send(res, 200, { ...result, provider: provider.id });
    } catch (error) {
      if (cancel.signal.aborted) return;
      if (timeout.aborted) throw new CurlewError('timeout', 'The provider took too long. Try again.', 504);
      throw error;
    }
  }

  async function file(res, pathname) {
    const fromSite = pathname.startsWith('/site/');
    const root = fromSite ? SITE : PUBLIC;
    let rel = fromSite ? pathname.slice(6) : pathname.slice(1) || 'index.html';
    if (fromSite && !(rel === 'styles.css' || rel.startsWith('assets/'))) rel = '';
    const path = normalize(join(root, rel));
    const type = TYPES[extname(path)];
    if (!rel || !type || !path.startsWith(root.endsWith(sep) ? root : root + sep)) return send(res, 404, 'Not found', 'text/plain');
    try {
      send(res, 200, await readFile(path), type);
    } catch {
      send(res, 404, 'Not found', 'text/plain');
    }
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
      const { pathname } = new URL(req.url, 'http://localhost');
      if (req.method === 'POST' && pathname === '/api/ask') return await ask(req, res);
      if (req.method !== 'GET') return send(res, 405, 'Method not allowed', 'text/plain');
      if (pathname === '/api/providers') return send(res, 200, await listProviders());
      return await file(res, pathname);
    } catch (error) {
      const known = error instanceof CurlewError;
      if (!known) console.error('Unexpected server error:', error?.name); // no prompts or keys in logs
      if (!res.headersSent && !res.destroyed) {
        send(res, known ? error.status : 500, { error: { code: known ? error.code : 'internal', message: known ? error.message : 'Something went wrong. Try again.' } });
      }
    }
  });
}
