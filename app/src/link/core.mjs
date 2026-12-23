// What a paired device may do, shared by the relay on your computer and the hosted service.
// A device pairs with a one-time code, then signs every request. It can ask a confirmed question,
// and it can listen for the answer to a question asked on another of your devices. Nothing else.
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { CurlewError } from '../errors.mjs';
import { describeProviders, handleAsk, parseJson } from '../http.mjs';

export const PAIRING_MS = 5 * 60_000;
export const DEVICE_MS = 30 * 24 * 60 * 60_000;
export const SKEW_MS = 120_000;
export const LISTEN_MS = 10 * 60_000;
export const ANSWER_MS = 10 * 60_000;
const MAX_WRONG_CODES = 5;
const MAX_DEVICES = 8;

const signature = (secret, parts) => createHmac('sha256', Buffer.from(secret, 'base64url')).update(parts.join('\n')).digest('hex');
export const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const hash = (text) => createHash('sha256').update(text).digest('hex');
const denied = (message = 'This device is not paired. Pair it again.') => new CurlewError('unpaired', message, 401);
const noCode = () => new CurlewError('pairing', 'No pairing code is active. Create a new one.', 401);
const badCode = () => new CurlewError('pairing', 'That code is not right.', 401);

export const emptyState = () => ({ devices: [] });

/** Wrong guesses lock pairing until a new code is made (or the window passes). */
function guard(now) {
  let wrong = 0;
  let since = 0;
  return {
    reset() { wrong = 0; },
    check() {
      if (wrong && now() - since > PAIRING_MS) wrong = 0;
      if (wrong >= MAX_WRONG_CODES) throw noCode();
    },
    miss() {
      if (!wrong) since = now();
      wrong += 1;
    },
  };
}

/** Pairing for one long-running process: the code lives in memory. */
export function memoryPairing(now) {
  const wrong = guard(now);
  let active = null;
  return {
    start() {
      wrong.reset();
      active = { code: String(randomInt(0, 100_000_000)).padStart(8, '0'), expiresAt: now() + PAIRING_MS };
      return { ...active };
    },
    async claim(code) {
      wrong.check();
      if (!active || active.expiresAt < now()) throw noCode();
      if (!same(code, active.code)) {
        wrong.miss();
        throw badCode();
      }
      active = null; // single use
    },
  };
}

/**
 * Pairing for serverless functions. The code is derived from a server secret, so a wrong guess is
 * refused without touching storage. Storage only records which code the owner asked for.
 */
export function durablePairing({ store, secret, now }) {
  const wrong = guard(now);
  const derive = (window, serial) => String(createHmac('sha256', secret).update(`pair:${window}:${serial}`).digest().readUInt32BE(0) % 100_000_000).padStart(8, '0');
  const windowAt = (at) => Math.floor(at / PAIRING_MS);
  return {
    async start() {
      wrong.reset();
      return store.update((state) => {
        const window = windowAt(now());
        const serial = ((state.pairing?.serial ?? 0) + 1) % 10;
        const expiresAt = now() + PAIRING_MS;
        state.pairing = { window, serial, expiresAt, used: false };
        return { code: derive(window, serial), expiresAt };
      });
    },
    async claim(code) {
      wrong.check();
      const window = windowAt(now());
      const possible = [window, window - 1].some((w) => Array.from({ length: 10 }, (_, serial) => derive(w, serial)).some((c) => same(c, code)));
      if (!possible) {
        wrong.miss();
        throw badCode();
      }
      await store.update((state) => {
        const open = state.pairing;
        if (!open || open.used || open.expiresAt < now() || !same(derive(open.window, open.serial), code)) throw noCode();
        open.used = true;
      });
    },
  };
}

/**
 * `store` has read() and update(fn). `secret`, when given, is signed into device ids so that requests
 * from strangers are refused before storage is read.
 */
export function createLink({
  store, providers, env = process.env, keyFor, timeoutMs, pairing, secret = null,
  now = () => Date.now(), limits = { minute: 10, day: 200, month: Infinity },
}) {
  const reads = new Map(); // nonces of read-only requests; asking and listening are recorded in storage
  const lists = new Map();
  const tag = (id) => createHmac('sha256', secret).update(`device:${id}`).digest('base64url').slice(0, 22);
  const newId = () => {
    const id = randomUUID();
    return secret ? `${id}.${tag(id)}` : id;
  };
  const plausible = (id) => {
    if (!secret) return true;
    const [uuid, given] = id.split('.');
    return Boolean(uuid && given) && same(tag(uuid), given);
  };
  const live = (state) => state.devices.filter((d) => d.expiresAt > now());

  function headersOf(headers) {
    const id = headers['x-curlew-device'];
    const time = headers['x-curlew-time'];
    const nonce = headers['x-curlew-nonce'];
    const given = headers['x-curlew-signature'];
    if (![id, time, nonce, given].every((v) => typeof v === 'string') || !/^[\w-]{12,64}$/.test(nonce) || id.length > 80 || !plausible(id)) throw denied();
    return { id, time, nonce, given };
  }

  /** Check a signed request against the devices in `state`. */
  function verify(state, { method, path, body }, { id, time, nonce, given }) {
    const device = live(state).find((d) => d.id === id);
    if (!device) throw denied();
    if (!same(signature(device.secret, [method, path, time, nonce, hash(body)]), given)) throw denied();
    if (!(Math.abs(now() - Number(time)) <= SKEW_MS)) throw new CurlewError('clock', 'The request was too old. Check the device clock and try again.', 401);
    return device;
  }

  /** Verify, refuse replays and record the nonce, inside one storage write. */
  function spend(request, signed, work) {
    return store.update((state) => {
      const device = verify(state, request, signed);
      const at = now();
      state.nonces = Object.fromEntries(Object.entries(state.nonces ?? {}).filter(([, expires]) => expires >= at));
      const seen = `${signed.id}:${signed.nonce}`;
      if (state.nonces[seen]) throw new CurlewError('replay', 'That request was already used.', 401);
      state.nonces[seen] = at + SKEW_MS * 2;
      if (state.answer && state.answer.expiresAt <= at) delete state.answer; // never keep an old answer around
      return work(state, device);
    });
  }

  /** Verify a read without writing anything. */
  async function peek(request) {
    const signed = headersOf(request.headers);
    let state = await store.read();
    // A cached copy can be a few seconds behind. Look again before turning a new device away.
    if (!live(state).some((d) => d.id === signed.id)) state = await store.read({ fresh: true });
    const device = verify(state, request, signed);
    const at = now();
    for (const [key, expires] of reads) if (expires < at) reads.delete(key);
    const seen = `${signed.id}:${signed.nonce}`;
    if (reads.has(seen)) throw new CurlewError('replay', 'That request was already used.', 401);
    reads.set(seen, at + SKEW_MS * 2);
    return { state, device };
  }

  function count(state, id) {
    const at = now();
    const date = new Date(at).toISOString();
    const usage = state.usage ?? {};
    if (usage.day !== date.slice(0, 10)) Object.assign(usage, { day: date.slice(0, 10), devices: {} });
    if (usage.month !== date.slice(0, 7)) Object.assign(usage, { month: date.slice(0, 7), total: 0 });
    const recent = (usage.recent?.[id] ?? []).filter((t) => at - t < 60_000);
    const today = usage.devices[id] ?? 0;
    if (recent.length >= limits.minute || today >= limits.day) {
      throw new CurlewError('rate_limit', 'This device has sent too many questions. Wait a little and try again.', 429);
    }
    if (usage.total >= limits.month) throw new CurlewError('rate_limit', 'This month’s question limit is used up.', 429);
    usage.devices[id] = today + 1;
    usage.total += 1;
    usage.recent = { ...usage.recent, [id]: [...recent, at] };
    state.usage = usage;
  }

  const listeners = (state, except) => Object.entries(state.listening ?? {}).filter(([id, until]) => id !== except && until > now());

  async function pair(request) {
    if (request.body.length > 1024) throw new CurlewError('too_large', 'That is too long.', 413);
    const body = parseJson(request.body);
    await pairing.claim(typeof body.code === 'string' ? body.code.replace(/\D/g, '') : '');
    const name = typeof body.name === 'string' ? body.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40) : '';
    const device = { id: newId(), name: name || 'Unnamed device', secret: randomBytes(32).toString('base64url'), createdAt: now(), expiresAt: now() + DEVICE_MS };
    await store.update((state) => {
      state.devices = live(state);
      if (state.devices.length >= MAX_DEVICES) throw new CurlewError('pairing', 'Too many devices are paired. Revoke one first.', 409);
      state.devices.push(device);
    });
    return { deviceId: device.id, secret: device.secret, expiresAt: device.expiresAt };
  }

  /** A small per-device brake, held in memory, on requests that cost storage or work. */
  function brake(kind, id) {
    const at = now();
    const key = `${kind}:${id}`;
    const recent = (lists.get(key) ?? []).filter((t) => at - t < 60_000);
    if (recent.length >= limits.minute) throw new CurlewError('rate_limit', 'Too many requests. Wait a little and try again.', 429);
    lists.set(key, [...recent, at]);
  }

  async function providerList(request) {
    const { device } = await peek(request);
    brake('list', device.id);
    return describeProviders({ providers, env, keyFor });
  }

  async function ask(request, signal) {
    const body = parseJson(request.body);
    const { device, listening } = await spend(request, headersOf(request.headers), (state, device) => {
      count(state, device.id);
      return { device, listening: listeners(state, device.id).length > 0 };
    });
    const result = await handleAsk({ body, providers, env, keyFor, timeoutMs, signal });
    if (!result || !listening) return result;
    // A second write, only when another of your devices asked to listen. It expires by itself.
    try {
      await store.update((state) => {
        state.seq = (state.seq ?? 0) + 1;
        state.answer = {
          seq: state.seq, at: now(), expiresAt: now() + ANSWER_MS, from: device.name,
          question: String(body.text).trim(), answer: result.answer, provider: result.provider, model: result.model,
        };
      });
      return { ...result, delivered: true };
    } catch (error) {
      console.error('Could not pass the answer on:', error?.name);
      return { ...result, delivered: false };
    }
  }

  async function listen(request) {
    const { on } = parseJson(request.body);
    const signed = headersOf(request.headers);
    brake('listen', (await peek(request)).device.id); // checked before anything is written
    reads.delete(`${signed.id}:${signed.nonce}`);
    return spend(request, signed, (state, device) => {
      state.listening = Object.fromEntries(listeners(state, device.id));
      if (on === true) state.listening[device.id] = now() + LISTEN_MS;
      else if (!Object.keys(state.listening).length) delete state.answer;
      if (state.answer && state.answer.expiresAt <= now()) delete state.answer;
      return { listening: on === true, until: state.listening[device.id] ?? null, seq: state.seq ?? 0 };
    });
  }

  async function inbox(request) {
    const { state, device } = await peek(request);
    const after = Number(new URL(request.path, 'http://localhost').searchParams.get('after')) || 0;
    const answer = state.answer && state.answer.expiresAt > now() && state.answer.seq > after && (state.listening?.[device.id] ?? 0) > now() ? state.answer : null;
    return { answer, seq: answer?.seq ?? after };
  }

  return {
    /** A device route, or null when this isn't one. `request` = { method, path, headers, body }. */
    route(request, signal) {
      const pathname = request.path.split('?')[0];
      const key = `${request.method} ${pathname}`;
      if (key === 'POST /api/pair') return pair(request);
      if (key === 'GET /api/providers') return providerList(request);
      if (key === 'POST /api/ask') return ask(request, signal);
      if (key === 'POST /api/listen') return listen(request);
      if (key === 'GET /api/inbox') return inbox(request);
      return null;
    },
    startPairing: () => pairing.start(),
    async devices() {
      return live(await store.read({ fresh: true })).map(({ id, name, createdAt, expiresAt }) => ({ id, name, createdAt, expiresAt }));
    },
    revoke: (id) => store.update((state) => {
      const before = state.devices.length;
      state.devices = state.devices.filter((d) => d.id !== id);
      if (state.listening) delete state.listening[id];
      if (!listeners(state).length) delete state.answer;
      return state.devices.length < before;
    }),
  };
}
