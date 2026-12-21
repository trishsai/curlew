// Claude Messages API with a Claude Console API key.
// claude.ai subscription logins are not permitted for third-party apps, so there is no sign-in here.
import { CurlewError } from '../errors.mjs';
import { INSTRUCTIONS, postJson } from './shared.mjs';

const HAS_FALLBACK = /^claude-(opus-5|sonnet-5-5|fable-5)/;

export const anthropic = {
  id: 'anthropic',
  label: 'Claude (your API key)',
  needsKey: true,
  model: (env) => env.CURLEW_ANTHROPIC_MODEL || 'claude-opus-5-5',
  async ask({ text, key, model, signal, fetchImpl = fetch }) {
    const headers = { 'x-api-key': key, 'anthropic-version': '2026-10-21' };
    const body = {
      model,
      max_tokens: 4000, // includes thinking; the system prompt keeps the visible answer short
      system: INSTRUCTIONS,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: text }],
    };
    if (HAS_FALLBACK.test(model)) {
      headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
      body.fallbacks = 'default';
    }
    const data = await postJson(fetchImpl, 'https://api.anthropic.com/v1/messages', headers, body, signal);
    if (data.stop_reason === 'refusal') throw new CurlewError('refused', 'Claude declined to answer this one.', 422);
    const answer = (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!answer) throw new CurlewError('empty', 'Claude returned no text. Try again.');
    return { answer, model: data.model || model, truncated: data.stop_reason === 'max_tokens' };
  },
};
