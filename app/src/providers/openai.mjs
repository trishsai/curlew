// OpenAI Responses API with a platform API key (billed separately from ChatGPT plans).
// The ChatGPT-plan route is a different flow: see chatgpt.mjs.
import { CurlewError } from '../errors.mjs';
import { INSTRUCTIONS, getJson, postJson } from './shared.mjs';

const API = 'https://api.openai.com/v1';
const MODELS = ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol'];

export const openai = {
  id: 'openai',
  needsKey: true,
  models: (env = {}) => [...new Set([...MODELS, openai.defaultModel(env)])],
  defaultModel: (env = {}) => env.CURLEW_OPENAI_MODEL || 'gpt-6-luna',
  async ask({ text, history = [], key, model, signal, fetchImpl = fetch }) {
    const data = await postJson(fetchImpl, `${API}/responses`, { authorization: `Bearer ${key}` },
      { model, instructions: INSTRUCTIONS, input: [...history, { role: 'user', content: text }], store: false, max_output_tokens: 4000 }, signal);
    const parts = (data.output ?? []).filter((i) => i.type === 'message').flatMap((i) => i.content ?? []);
    if (parts.some((p) => p.type === 'refusal')) throw new CurlewError('refused', 'The model declined to answer this one.', 422);
    const answer = parts.filter((p) => p.type === 'output_text').map((p) => p.text).join('').trim();
    if (!answer) throw new CurlewError('empty', 'The model returned no text. Try again.');
    return { answer, model: data.model || model, truncated: data.status === 'incomplete' };
  },
  async test({ key, model, signal, fetchImpl = fetch }) {
    await getJson(fetchImpl, `${API}/models/${encodeURIComponent(model)}`, { authorization: `Bearer ${key}` }, signal);
    return `Key accepted. ${model} is available.`;
  },
};
