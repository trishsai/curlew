// One way to reach providers, whichever way this page is running:
//   bridge  - your own computer is serving the page (npm start); keys and sign-ins live there
//   relay   - a paired device sending signed requests to your computer or to the hosted link
//   browser - a static copy or an unpaired visitor: the simulated reply, plus Ollama if you turn it on
import { CurlewError } from './core/errors.js';
import { toMessages } from './core/limits.js';
import { mock } from './providers/mock.js';

export const LABELS = { mock: 'Simulated', ollama: 'Ollama', chatgpt: 'ChatGPT', openai: 'OpenAI', anthropic: 'Claude' };

export function createPrefs(storage) {
  const get = (key, fallback) => {
    try { return JSON.parse(storage.getItem(`curlew.${key}`)) ?? fallback; } catch { return fallback; }
  };
  const set = (key, value) => {
    try {
      if (value === null) storage.removeItem(`curlew.${key}`);
      else storage.setItem(`curlew.${key}`, JSON.stringify(value));
    } catch { /* storage blocked: lasts until reload */ }
  };
  return { get, set };
}

export function safeStorage(scope = globalThis) {
  try {
    scope.localStorage.getItem('curlew');
    return scope.localStorage;
  } catch {
    const memory = new Map();
    return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) };
  }
}

async function read(response) {
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new CurlewError(data?.error?.code ?? 'internal', data?.error?.message ?? 'Something went wrong. Try again.', response.status);
  return data;
}

const ASK_TIMEOUT_MS = 45_000;

async function request(fetchImpl, url, { timeout = 15_000, ...init } = {}, offline = 'Cannot reach your computer. Is Curlew still running there?') {
  const limit = AbortSignal.timeout(timeout);
  try {
    return await fetchImpl(url, { ...init, signal: init.signal ? AbortSignal.any([init.signal, limit]) : limit });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    if (limit.aborted) throw new CurlewError('timeout', 'That took too long. Check your connection and try again.', 504);
    throw new CurlewError('offline', offline, 503);
  }
}

export async function createClient({ prefs, hosted = false, fetchImpl = (...args) => fetch(...args) } = {}) {
  let paired = prefs.get('relay', null);
  if (paired && paired.expiresAt < Date.now()) { paired = null; prefs.set('relay', null); }

  // A local server answers bridge or relay; the hosted copy answers link; a static copy answers nothing.
  const status = await request(fetchImpl, '/api/status', { timeout: 6000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const mode = () => (status?.bridge ? 'bridge' : status?.relay || paired ? 'relay' : 'browser');
  const hostedLink = () => Boolean(status?.link);

  const bridge = async (path, method = 'GET', body, signal) => read(await request(fetchImpl, path, {
    method, signal, timeout: path === '/api/ask' ? 150_000 : 15_000, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  }));
  // Device management: your own computer's page, or the signed-in owner of the hosted link.
  const manage = (name) => (mode() === 'bridge' ? `/api/relay/${name}` : `/api/owner/${name}`);

  async function signed(path, method, body, signal) {
    if (!paired) throw new CurlewError('unpaired', 'Pair this device with your computer first.', 401);
    const { sign } = await import('./core/sign.js');
    const text = body === undefined ? '' : JSON.stringify(body);
    const time = String(Date.now());
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const headers = {
      'x-curlew-device': paired.deviceId, 'x-curlew-time': time, 'x-curlew-nonce': nonce,
      'x-curlew-signature': await sign(paired.secret, { method, path, time, nonce, body: text }),
    };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const own = paired.url === globalThis.location?.origin;
    try {
      return await read(await request(fetchImpl, `${paired.url}${path}`, {
        method, headers, signal, timeout: path === '/api/ask' ? ASK_TIMEOUT_MS : 15_000, ...(body === undefined ? {} : { body: text }),
      }, own ? 'Cannot reach Curlew. Check your connection and try again.' : undefined));
    } catch (error) {
      if (error.code === 'unpaired') { paired = null; prefs.set('relay', null); }
      throw error;
    }
  }

  async function local() {
    const list = [{ id: 'mock', ready: true, status: 'ready', model: 'simulator', models: ['simulator'] }];
    const ollama = { id: 'ollama', ready: false, status: 'off', model: 'auto', models: [] };
    if (prefs.get('ollama', false)) {
      const { listModels } = await import('./providers/ollama.js');
      try {
        ollama.models = await listModels();
        ollama.ready = ollama.models.length > 0;
        ollama.status = ollama.ready ? 'ready' : 'no_model';
      } catch { ollama.status = 'not_running'; }
    }
    return [...list, ollama];
  }

  return {
    get mode() { return mode(); },
    get relayInfo() { return status?.bridge ? status.relay : null; },
    get paired() { return paired && { id: paired.deviceId, url: paired.url, expiresAt: paired.expiresAt }; },
    get needsPairing() { return mode() === 'relay' && !paired; },
    get hostedLink() { return hostedLink(); },

    async providers() {
      if (mode() === 'bridge') return bridge('/api/providers');
      if (mode() === 'relay') return signed('/api/providers', 'GET');
      return local();
    },

    async ask(body, signal) {
      if (mode() === 'bridge') return bridge('/api/ask', 'POST', body, signal);
      if (mode() === 'relay') return signed('/api/ask', 'POST', body, signal);
      const history = toMessages(body.thread);
      if (body.provider === 'mock') return { ...(await mock.ask({ text: body.text, history, signal })), provider: 'mock' };
      if (body.provider === 'ollama' && prefs.get('ollama', false)) {
        const { chat } = await import('./providers/ollama.js');
        const signals = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
        return { ...(await chat({ text: body.text, history, model: body.model, signal: signals })), provider: 'ollama' };
      }
      throw new CurlewError('unavailable', 'That provider needs Curlew running on your computer. See Providers.', 409);
    },

    // Bridge-only actions. Keys go to your computer and are never read back.
    test: async (id) => {
      if (mode() === 'bridge') return (await bridge(`/api/providers/${id}/test`, 'POST', {})).message;
      if (id === 'mock') return 'Ready. Replies are simulated.';
      const { listModels } = await import('./providers/ollama.js');
      const models = await listModels();
      return models.length ? `Ollama is running with ${models.length} local model${models.length === 1 ? '' : 's'}.` : 'Ollama is running, but no local model is installed yet.';
    },
    saveKey: (id, key) => bridge(`/api/providers/${id}/key`, 'POST', { key }),
    removeKey: (id) => bridge(`/api/providers/${id}/key`, 'DELETE', {}),
    connectChatGPT: () => bridge('/api/chatgpt/connect', 'POST', {}),
    disconnectChatGPT: () => bridge('/api/chatgpt/disconnect', 'POST', {}),
    startPairing: () => bridge(manage('pairing'), 'POST', {}),
    devices: () => bridge(manage('devices')),
    revoke: (id) => bridge(`${manage('devices')}/${id}`, 'DELETE', {}),
    ownerSession: async () => (await bridge('/api/owner/session')).owner,
    ownerLogin: (password) => bridge('/api/owner/login', 'POST', { password }),
    ownerLogout: () => bridge('/api/owner/logout', 'POST', {}),

    /** Ask for answers to questions asked on your other devices, or stop asking. */
    listen: (on) => signed('/api/listen', 'POST', { on }),
    inbox: (after = 0) => signed(`/api/inbox?after=${Number(after) || 0}`, 'GET'),

    /** Exchange a one-time code for this device's own secret. */
    async pair(url, code, name) {
      const base = new URL(url || location.origin);
      const local = ['127.0.0.1', 'localhost'].includes(base.hostname);
      if (base.protocol !== 'https:' && !local) throw new CurlewError('pairing', 'The relay address must start with https://', 400);
      const data = await read(await request(fetchImpl, `${base.origin}/api/pair`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name }),
      }));
      paired = { url: base.origin, ...data };
      prefs.set('relay', paired);
    },
    unpair() { paired = null; prefs.set('relay', null); },
  };
}
