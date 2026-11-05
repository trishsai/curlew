// Local models through Ollama's API. Used by the bridge, and by the hosted app when you turn it on.
// Cloud models are filtered out: a local provider must never turn into a metered remote one.
import { CurlewError } from '../core/errors.js';
import { INSTRUCTIONS } from '../core/limits.js';

export const DEFAULT_URL = 'http://127.0.0.1:11434';

export const isLocalModel = (m) => !m.remote_host && !m.remote_model && !/[:-]cloud$/i.test(m.name ?? '');

async function call(fetchImpl, url, init, signal) {
  try {
    return await fetchImpl(url, { ...init, signal, redirect: 'error' });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new CurlewError('ollama_down', 'Ollama did not answer. Start the Ollama app, then test again.', 503);
  }
}

/** Installed local models. Throws ollama_down when Ollama isn't running. */
export async function listModels({ baseUrl = DEFAULT_URL, fetchImpl = fetch, signal = AbortSignal.timeout(3000) } = {}) {
  let response;
  try { response = await call(fetchImpl, `${baseUrl}/api/tags`, {}, signal); } catch {
    throw new CurlewError('ollama_down', 'Ollama did not answer. Start the Ollama app, then test again.', 503);
  }
  if (!response.ok) throw new CurlewError('ollama_down', `Ollama answered with HTTP ${response.status}.`, 503);
  const data = await response.json().catch(() => null);
  return (data?.models ?? []).filter(isLocalModel).map((m) => m.name);
}

export async function chat({ text, history = [], model, baseUrl = DEFAULT_URL, signal, fetchImpl = fetch }) {
  const installed = await listModels({ baseUrl, fetchImpl });
  if (!installed.length) throw new CurlewError('no_model', 'No local model is installed. Run “ollama pull <model>” first.', 409);
  const chosen = model && model !== 'auto' ? model : installed[0];
  if (!installed.includes(chosen)) throw new CurlewError('no_model', 'That model is not installed locally.', 409);
  const request = (think) => call(fetchImpl, `${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: chosen, stream: false, ...(think === undefined ? {} : { think }),
      options: { num_predict: 800 },
      messages: [{ role: 'system', content: INSTRUCTIONS }, ...history, { role: 'user', content: text }],
    }),
  }, signal);
  let response = await request(false);
  if (response.status === 400) response = await request(undefined); // some models don't take `think`
  if (!response.ok) throw new CurlewError('provider', `Ollama could not run that model (HTTP ${response.status}). It may need more memory.`);
  const data = await response.json().catch(() => null);
  const answer = String(data?.message?.content ?? '').trim();
  if (!answer) throw new CurlewError('empty', 'The model returned no text. Try again or pick another model.');
  return { answer, model: chosen, truncated: data.done_reason === 'length' };
}
