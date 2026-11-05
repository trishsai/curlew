// Single-owner sign-in: a scrypt password hash and a signed, short-lived, HttpOnly cookie.
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_SECONDS = 12 * 60 * 60;

export async function hashPassword(password, salt = randomBytes(16)) {
  const key = await derive(password, salt, 32, COST);
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`;
}

export async function checkPassword(password, stored) {
  const [kind, salt, key] = String(stored ?? '').split(':');
  if (kind !== 'scrypt' || !salt || !key || typeof password !== 'string' || password.length > 200) return false;
  const given = await derive(password, Buffer.from(salt, 'base64url'), 32, COST);
  const expected = Buffer.from(key, 'base64url');
  return expected.length === given.length && timingSafeEqual(given, expected);
}

const mac = (secret, value) => createHmac('sha256', secret).update(value).digest('base64url');

export function createToken(secret, version, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ v: version, exp: Math.floor(now / 1000) + SESSION_SECONDS })).toString('base64url');
  return `${payload}.${mac(secret, payload)}`;
}

/** The session version inside a valid, unexpired token, or null. */
export function readToken(secret, token, now = Date.now()) {
  const [payload, signature] = String(token ?? '').split('.');
  if (!secret || !signature) return null;
  const expected = Buffer.from(mac(secret, payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { v, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return exp > now / 1000 ? v : null;
  } catch {
    return null;
  }
}

// `__Host-` pins the cookie to this exact host over HTTPS.
export const cookieName = (secure) => (secure ? '__Host-curlew_owner' : 'curlew_owner');
export const sessionCookie = (token, secure, maxAge = SESSION_SECONDS) =>
  `${cookieName(secure)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
export const readCookie = (header, secure) => {
  const name = `${cookieName(secure)}=`;
  return String(header ?? '').split(/;\s*/).find((c) => c.startsWith(name))?.slice(name.length) ?? null;
};

/** Attempts per key in a sliding window. Per server instance: the strong password is the real defence. */
export function createLimiter({ max, windowMs, now = () => Date.now() }) {
  const hits = new Map();
  return (key) => {
    const at = now();
    const recent = (hits.get(key) ?? []).filter((t) => at - t < windowMs);
    recent.push(at);
    hits.set(key, recent.slice(-max - 1));
    if (hits.size > 5000) hits.clear();
    return recent.length <= max;
  };
}
