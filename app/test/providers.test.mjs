// Request and response shapes only. These tests never call a real provider.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getKey } from '../src/credentials.mjs';
import { anthropic } from '../src/providers/anthropic.mjs';
import { openai } from '../src/providers/openai.mjs';

function fake(payload, status = 200) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(payload), { status });
  };
  return { calls, fetchImpl };
}

test('Claude request and reply', async () => {
  const { calls, fetchImpl } = fake({ model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Hi.' }] });
  const result = await anthropic.ask({ text: 'q', key: 'test-key', model: 'claude-opus-5-5', fetchImpl });
  assert.equal(result.answer, 'Hi.');
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(calls[0].headers['x-api-key'], 'test-key');
  assert.equal(calls[0].headers['anthropic-version'], '2026-10-21');
  assert.equal(calls[0].body.fallbacks, 'default');
  assert.equal('temperature' in calls[0].body, false);
});

test('Claude fallback is only requested for models that support it', async () => {
  const { calls, fetchImpl } = fake({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'Half' }] });
  const result = await anthropic.ask({ text: 'q', key: 'k', model: 'claude-haiku-5-5', fetchImpl });
  assert.equal(result.truncated, true);
  assert.equal(calls[0].body.fallbacks, undefined);
  assert.equal(calls[0].headers['anthropic-beta'], undefined);
});

test('Claude refusal is reported as a refusal', async () => {
  const { fetchImpl } = fake({ stop_reason: 'refusal', content: [] });
  await assert.rejects(anthropic.ask({ text: 'q', key: 'k', model: 'claude-opus-5-5', fetchImpl }), { code: 'refused' });
});

test('OpenAI request does not ask for storage and reads output text', async () => {
  const { calls, fetchImpl } = fake({ status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: 'Hello.' }] }] });
  const result = await openai.ask({ text: 'q', key: 'test-key', model: 'gpt-6-luna', fetchImpl });
  assert.equal(result.answer, 'Hello.');
  assert.equal(calls[0].headers.authorization, 'Bearer test-key');
  assert.equal(calls[0].body.store, false);
});

test('provider errors never echo the upstream body or the key', async () => {
  for (const [status, code] of [[401, 'auth'], [429, 'rate_limit'], [500, 'provider']]) {
    const { fetchImpl } = fake({ error: 'secret detail test-key' }, status);
    await assert.rejects(openai.ask({ text: 'q', key: 'test-key', model: 'm', fetchImpl }),
      (e) => e.code === code && !/secret|test-key/.test(e.message));
  }
});

test('keys come from the environment; Keychain can be turned off', async () => {
  assert.equal(await getKey('openai', { OPENAI_API_KEY: 'from-env' }), 'from-env');
  assert.equal(await getKey('openai', { CURLEW_NO_KEYCHAIN: '1' }), null);
  assert.equal(await getKey('unknown', {}), null);
});
