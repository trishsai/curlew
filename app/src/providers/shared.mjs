import { CurlewError } from '../errors.mjs';

export const INSTRUCTIONS =
  'You answer questions shown on a small smart-glasses display and sometimes read aloud. ' +
  'Reply in plain text, no markdown, at most three short sentences. ' +
  'The question was handwritten and may contain small recognition mistakes. If it is unclear, ask what was meant.';

export async function postJson(fetchImpl, url, headers, body, signal) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST', signal, redirect: 'error',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new CurlewError('network', 'Could not reach the AI provider. Check your connection and try again.');
  }
  if (!response.ok) {
    const s = response.status;
    if (s === 401 || s === 403) throw new CurlewError('auth', 'The provider rejected the API key. Check the key and its billing.');
    if (s === 429) throw new CurlewError('rate_limit', 'The provider is rate limiting you or your credit is used up. Try again later.', 429);
    if (s === 404 || s === 400) throw new CurlewError('bad_request', 'The provider rejected the request. Check the model name.');
    throw new CurlewError('provider', `The provider had a problem (HTTP ${s}). Try again.`);
  }
  try {
    return await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new CurlewError('provider', 'The provider sent an unreadable reply.');
  }
}
