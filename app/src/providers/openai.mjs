// OpenAI Responses API with a platform API key (billed separately from ChatGPT plans).
// "Sign in with ChatGPT" is a separate preview flow and is not implemented: see docs/capabilities.md.
import { CurlewError } from '../errors.mjs';
import { INSTRUCTIONS, postJson } from './shared.mjs';

export const openai = {
  id: 'openai',
  label: 'OpenAI (your API key)',
  needsKey: true,
  model: (env) => env.CURLEW_OPENAI_MODEL || 'gpt-6-luna',
  async ask({ text, key, model, signal, fetchImpl = fetch }) {
    const data = await postJson(fetchImpl, 'https://api.openai.com/v1/responses', { authorization: `Bearer ${key}` },
      { model, instructions: INSTRUCTIONS, input: text, store: false, max_output_tokens: 4000 }, signal);
    const parts = (data.output ?? []).filter((i) => i.type === 'message').flatMap((i) => i.content ?? []);
    if (parts.some((p) => p.type === 'refusal')) throw new CurlewError('refused', 'The model declined to answer this one.', 422);
    const answer = parts.filter((p) => p.type === 'output_text').map((p) => p.text).join('').trim();
    if (!answer) throw new CurlewError('empty', 'The model returned no text. Try again.');
    return { answer, model: data.model || model, truncated: data.status === 'incomplete' };
  },
};
