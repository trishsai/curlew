import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSpeech } from '../public/adapters/adapter.js';
import { corrections, createMemory } from '../public/core/memory.js';
import { paginate } from '../public/core/pages.js';
import { createSession, MAX_PROMPT } from '../public/core/session.js';

const storage = (data = new Map()) => ({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k), data });

test('nothing is sent until the question is confirmed', async () => {
  const calls = [];
  const session = createSession({ ask: async (body) => { calls.push(body); return { answer: 'hi' }; } });
  session.receive('  why orange moon?  ');
  assert.equal(session.state.name, 'review');
  assert.equal(calls.length, 0);
  session.edit('why is the moon orange?');
  await session.confirm('mock');
  assert.deepEqual(calls, [{ text: 'why is the moon orange?', provider: 'mock', consent: true }]);
  assert.equal(session.state.name, 'reply');
});

test('cancelling aborts the request and ignores a late answer', async () => {
  let signal;
  let finish;
  const session = createSession({ ask: (_, s) => { signal = s; return new Promise((resolve) => { finish = resolve; }); } });
  session.receive('question');
  const sending = session.confirm('mock');
  session.revise();
  finish({ answer: 'too late' });
  await sending;
  assert.equal(signal.aborted, true);
  assert.equal(session.state.name, 'review');
});

test('errors keep the question so it can be retried', async () => {
  const session = createSession({ ask: async () => { throw new Error('No network.'); } });
  session.receive('question');
  await session.confirm('mock');
  assert.equal(session.state.message, 'No network.');
  session.revise();
  assert.equal(session.state.text, 'question');
});

test('empty and oversized text', () => {
  const session = createSession({ ask: async () => ({}) });
  session.receive('   ');
  assert.equal(session.state.name, 'idle');
  session.receive('a'.repeat(MAX_PROMPT + 50));
  assert.equal(session.state.text.length, MAX_PROMPT);
});

test('history and learning are off by default', () => {
  const store = storage();
  const memory = createMemory(store);
  assert.equal(memory.record({ question: 'q' }), false);
  memory.learn('orangr', 'orange');
  assert.equal(store.data.size, 0);
});

test('a confirmed word fix is suggested next time, and can be removed', () => {
  const memory = createMemory(storage());
  memory.setSetting('learning', true);
  memory.learn('why orangr moon?', 'why orange moon?');
  assert.deepEqual(memory.suggest('Orangr sky'), { text: 'orange sky', changes: [{ from: 'Orangr', to: 'orange' }] });
  memory.removeRule('orangr');
  assert.equal(memory.suggest('orangr').text, 'orangr');
});

test('rephrasing is not learned', () => {
  assert.deepEqual(corrections('why moon red', 'why sun red'), []);
  assert.deepEqual(corrections('why moon', 'why is the moon'), []);
});

test('history is capped, deletable and survives damaged data', () => {
  const store = storage(new Map([['curlew.history', '{broken']]));
  const memory = createMemory(store);
  assert.deepEqual(memory.history(), []);
  memory.setSetting('history', true);
  for (let i = 0; i < 60; i++) memory.record({ question: `q${i}` }, i);
  assert.equal(memory.history().length, 50);
  memory.forget(59);
  assert.equal(memory.history()[0].question, 'q58');
  memory.clearAll();
  assert.equal(store.data.size, 0);
});

test('pages break on words and lose nothing', () => {
  const text = 'one two three four five six seven';
  const pages = paginate(text, 10);
  assert.ok(pages.every((p) => p.length <= 10));
  assert.equal(pages.join(' '), text);
  assert.equal(paginate('x'.repeat(25), 10).join(''), 'x'.repeat(25));
});

test('speech reports when the device has none', () => {
  let failed = false;
  const speech = createSpeech({});
  speech.speak('hi', { onError: () => { failed = true; } });
  assert.equal(speech.available, false);
  assert.equal(failed, true);
});
