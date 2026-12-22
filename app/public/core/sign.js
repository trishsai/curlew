// Request signing between a paired device and your own relay. The secret is never sent after pairing.
const encoder = new TextEncoder();
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
const bytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function sign(secret, { method, path, time, nonce, body = '' }, subtle = globalThis.crypto.subtle) {
  const key = await subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = hex(await subtle.digest('SHA-256', encoder.encode(body)));
  return hex(await subtle.sign('HMAC', key, encoder.encode([method, path, time, nonce, digest].join('\n'))));
}
