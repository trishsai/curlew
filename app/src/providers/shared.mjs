import { CurlewError } from '../errors.mjs';
import { INSTRUCTIONS } from '../../public/core/limits.js';

export { INSTRUCTIONS };

/** Turn an HTTP failure into a message that is safe to show: never the upstream body, never the key. */
export function httpError(status) {
  if (status === 401 || status === 403) return new CurlewError('auth', 'The provider rejected the API key. Check the key and its billing.');
  if (status === 429) return new CurlewError('rate_limit', 'The provider is rate limiting you or your credit is used up. Try again later.', 429);
  if (status === 404 || status === 400) return new CurlewError('bad_request', 'The provider rejected the request. Check the model name.');
  return new CurlewError('provider', `The provider had a problem (HTTP ${status}). Try again.`);
}

async function call(fetchImpl, url, init) {
  try {
    return await fetchImpl(url, { redirect: 'error', ...init });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new CurlewError('network', 'Could not reach the AI provider. Check your connection and try again.');
  }
}

async function json(response, signal) {
  try {
    return await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new CurlewError('provider', 'The provider sent an unreadable reply.');
  }
}

export async function postJson(fetchImpl, url, headers, body, signal) {
  const response = await call(fetchImpl, url, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!response.ok) throw httpError(response.status);
  return json(response, signal);
}

/** A free metadata request, used by "Test connection". No tokens are generated. */
export async function getJson(fetchImpl, url, headers, signal) {
  const response = await call(fetchImpl, url, { signal, headers });
  if (!response.ok) throw httpError(response.status);
  return json(response, signal);
}
