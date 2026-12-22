// Responses API paid for by the signed-in user's ChatGPT plan. The preview requires streaming and store:false.
import { CurlewError } from '../errors.mjs';
import { INSTRUCTIONS, getJson, httpError } from './shared.mjs';

const API = 'https://api.openai.com/v1';
export const USAGE_URL = 'https://chatgpt.com/settings/usage';

const ERRORS = {
  subscription_sharing_usage_limit_exceeded: ['rate_limit', `Your ChatGPT plan limit for this app is reached. See ${USAGE_URL}`, 429],
  subscription_sharing_usage_unavailable: ['provider', 'ChatGPT could not check your usage. Try again shortly.', 503],
  subscription_sharing_user_not_eligible: ['auth', 'ChatGPT plan use is not available for this account or workspace.', 403],
  subscription_sharing_unsupported_capability: ['bad_request', 'ChatGPT does not allow that request for this model.', 400],
};
const known = (code) => (ERRORS[code] ? new CurlewError(...ERRORS[code]) : null);

/** Read server-sent events. Success only counts when response.completed arrives. */
export async function readStream(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  let answer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
    let end;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const data = buffer.slice(0, end).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      buffer = buffer.slice(end + 2);
      if (!data || data === '[DONE]') continue;
      let event;
      try { event = JSON.parse(data); } catch { continue; }
      if (event.type === 'response.output_text.delta') answer += event.delta ?? '';
      else if (event.type === 'response.completed') return { answer: answer.trim(), model: event.response?.model };
      else if (event.type === 'response.failed' || event.type === 'error') {
        throw known(event.response?.error?.code ?? event.code ?? event.error?.code) ?? new CurlewError('provider', 'ChatGPT could not finish the answer. Try again.');
      } else if (event.type === 'response.incomplete') throw new CurlewError('provider', 'The answer was cut off before it finished. Try again.');
    }
    if (answer.length > 8000) break;
  }
  throw new CurlewError('provider', 'The connection ended before the answer was complete. Try again.');
}

export function createChatGPTProvider(auth, { fetchImpl: defaultFetch = fetch } = {}) {
  let cache = { at: 0, models: [] };
  async function models(fetchImpl = defaultFetch, signal = AbortSignal.timeout(8000)) {
    if (Date.now() - cache.at < 600_000 && cache.models.length) return cache.models;
    const data = await getJson(fetchImpl, `${API}/models`, { authorization: `Bearer ${await auth.accessToken()}` }, signal);
    const list = (data.models ?? []).filter((m) => m.visibility === 'list').map((m) => m.slug);
    cache = { at: Date.now(), models: list };
    return list;
  }
  return {
    id: 'chatgpt',
    needsKey: false,
    localOnly: true, // never offered through the glasses relay
    timeoutMs: 60_000,
    defaultModel: () => 'auto',
    models: (_env, { fetchImpl } = {}) => models(fetchImpl),
    async ask({ text, history = [], model, signal, fetchImpl = defaultFetch }) {
      const list = await models(fetchImpl, signal);
      const chosen = model && model !== 'auto' ? model : list.at(-1);
      if (!list.includes(chosen)) throw new CurlewError('bad_request', 'That model is not available to your ChatGPT account.', 400);
      let response;
      try {
        response = await fetchImpl(`${API}/responses`, {
          method: 'POST', signal, redirect: 'error',
          headers: { authorization: `Bearer ${await auth.accessToken()}`, 'content-type': 'application/json', accept: 'text/event-stream' },
          body: JSON.stringify({ model: chosen, instructions: INSTRUCTIONS, input: [...history, { role: 'user', content: text }], store: false, stream: true }),
        });
      } catch (error) {
        if (signal?.aborted || error instanceof CurlewError) throw error;
        throw new CurlewError('network', 'Could not reach OpenAI. Check your connection and try again.');
      }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        // No silent switch to any other billing path: the error is shown and nothing else happens.
        throw known(data.error?.code) ?? httpError(response.status);
      }
      const result = await readStream(response.body);
      if (!result.answer) throw new CurlewError('empty', 'ChatGPT returned no text. Try again.');
      return { answer: result.answer, model: result.model || chosen, truncated: false };
    },
    async test({ fetchImpl = defaultFetch, signal } = {}) {
      cache.at = 0;
      const list = await models(fetchImpl, signal);
      return `Connected. ${list.length} model${list.length === 1 ? '' : 's'} available on your plan.`;
    },
    forget() { cache = { at: 0, models: [] }; },
  };
}
