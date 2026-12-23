// HTTP plumbing shared by the local bridge and the glasses relay.
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CurlewError } from './errors.mjs';
import { MAX_PROMPT, MAX_TURNS, toMessages } from '../public/core/limits.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const SHARED = fileURLToPath(new URL('../../shared/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

export function securityHeaders(pathname = '/') {
  // Only the glasses view may be framed, and only by this app's own simulator.
  const ancestors = /^\/glasses(\.html)?$/.test(pathname) ? "'self'" : "'none'";
  return {
    'content-security-policy': `default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${ancestors}`,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
  };
}

export function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { ...securityHeaders(), ...headers, 'content-type': TYPES['.json'] });
  res.end(JSON.stringify(body));
}

export function sendError(res, error, headers = {}) {
  const known = error instanceof CurlewError;
  if (!known) console.error('Unexpected server error:', error?.name); // no prompts or keys in logs
  if (res.headersSent || res.destroyed) return;
  sendJson(res, known ? error.status : 500, {
    error: { code: known ? error.code : 'internal', message: known ? error.message : 'Something went wrong. Try again.' },
  }, headers);
}

export async function readBody(req, limit = 24_576) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new CurlewError('bad_request', 'Send JSON.', 415);
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new CurlewError('too_large', 'That question is too long.', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function parseJson(text) {
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* reported below */ }
  throw new CurlewError('bad_request', 'The request was not valid JSON.', 400);
}

export async function serveStatic(res, pathname) {
  const shared = pathname.startsWith('/shared/');
  const root = shared ? SHARED : PUBLIC;
  let rel = shared ? pathname.slice('/shared/'.length) : pathname.slice(1) || 'index.html';
  if (rel === 'glasses') rel = 'glasses.html';
  const hidden = rel.split('/').some((part) => part.startsWith('.') && part !== '.well-known');
  const path = normalize(join(root, rel));
  const type = TYPES[extname(path)];
  const inside = path.startsWith(root.endsWith(sep) ? root : root + sep);
  if (rel && !hidden && type && inside) {
    try {
      const body = await readFile(path);
      res.writeHead(200, { ...securityHeaders(pathname), 'content-type': type });
      return res.end(body);
    } catch { /* falls through to 404 */ }
  }
  res.writeHead(404, { ...securityHeaders(), 'content-type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

/** What each provider can do right now. Never returns a key or token. */
export async function describeProviders({ providers, env, keyFor, keySource, chatgpt }) {
  return Promise.all(Object.values(providers).map(async (p) => {
    const info = { id: p.id, model: p.defaultModel(env), models: [], ready: true, status: 'ready' };
    if (p.needsKey) {
      info.ready = Boolean(await keyFor(p.id));
      info.status = info.ready ? 'ready' : 'needs_key';
      if (info.ready && keySource) info.keySource = await keySource(p.id);
    }
    if (p.id === 'chatgpt' && chatgpt) {
      const status = await chatgpt.status();
      info.account = status.account;
      info.ready = status.connected && status.planEnabled;
      info.status = !status.connected ? 'disconnected' : status.planEnabled ? 'ready' : 'plan_off';
      if (!info.ready) return info;
    }
    try {
      info.models = await p.models(env);
      if (p.id === 'ollama' && !info.models.length) Object.assign(info, { ready: false, status: 'no_model' });
    } catch (error) {
      if (p.id === 'ollama') Object.assign(info, { ready: false, status: 'not_running' });
      else info.note = error instanceof CurlewError ? error.message : 'Could not list models.';
    }
    return info;
  }));
}

function cleanThread(thread) {
  if (thread === undefined) return [];
  if (!Array.isArray(thread) || thread.length > MAX_TURNS || !thread.every((t) => typeof t?.q === 'string' && typeof t?.a === 'string')) {
    throw new CurlewError('bad_request', 'The follow-up context was not valid.', 400);
  }
  return toMessages(thread);
}

/** A signal that fires if the person goes away before the reply is written. */
export function cancelOnClose(res) {
  const cancel = new AbortController();
  res.on('close', () => { if (!res.writableFinished) cancel.abort(); });
  return cancel.signal;
}

/** Validate a confirmed question, call one provider, and return its answer (null if cancelled). */
export async function handleAsk({ body, providers, env, keyFor, timeoutMs, signal }) {
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const provider = Object.hasOwn(providers, body.provider) ? providers[body.provider] : null;
  if (!provider) throw new CurlewError('bad_request', 'Unknown provider.', 400);
  if (!text) throw new CurlewError('bad_request', 'Write a question first.', 400);
  if (text.length > MAX_PROMPT) throw new CurlewError('too_large', 'That question is too long.', 413);
  if (body.consent !== true) throw new CurlewError('consent', 'Review and confirm the question before it is sent.', 400);
  const history = cleanThread(body.thread);

  let model = provider.defaultModel(env);
  if (body.model !== undefined) {
    if (typeof body.model !== 'string' || !/^[\w.:/-]{1,100}$/.test(body.model)) throw new CurlewError('bad_request', 'Unknown model.', 400);
    // Paid providers only run models on the list. Local and plan providers check against what you have.
    if (provider.needsKey && !(await provider.models(env)).includes(body.model)) throw new CurlewError('bad_request', 'Unknown model.', 400);
    model = body.model;
  }
  const key = provider.needsKey ? await keyFor(provider.id) : null;
  if (provider.needsKey && !key) throw new CurlewError('no_key', 'No API key is set up for this provider.', 409);

  const cancel = signal ?? new AbortController().signal;
  const timeout = AbortSignal.timeout(timeoutMs ?? provider.timeoutMs ?? 30_000);
  try {
    const result = await provider.ask({ text, history, key, model, env, signal: AbortSignal.any([cancel, timeout]) });
    return { ...result, provider: provider.id };
  } catch (error) {
    if (cancel.aborted) return null;
    if (timeout.aborted) throw new CurlewError('timeout', 'The provider took too long. Try again.', 504);
    throw error;
  }
}
