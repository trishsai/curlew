import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSpeech } from '../public/adapters/adapter.js';
import { corrections, createMemory } from '../public/core/memory.js';
import { paginate } from '../public/core/pages.js';
import { createPlayer } from '../public/core/speech.js';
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

test('follow-up sends earlier turns; dropping context or resetting clears them', async () => {
  const calls = [];
  const session = createSession({ ask: async (body) => { calls.push(body); return { answer: `a${calls.length}` }; } });
  for (let i = 1; i <= 5; i++) {
    session.receive(`q${i}`);
    await session.confirm('mock', 'simulator');
    session.followUp();
  }
  assert.deepEqual(calls.at(-1).thread.map((t) => t.q), ['q2', 'q3', 'q4']);
  assert.equal(calls.at(-1).model, 'simulator');
  session.dropContext();
  assert.equal(session.state.thread, undefined);
  session.receive('fresh');
  await session.confirm('mock');
  assert.equal('thread' in calls.at(-1), false);
  session.reset();
  assert.deepEqual(session.state, { name: 'idle' });
});

test('repeated confirmations send once; retry resends the same question', async () => {
  let count = 0;
  let fail = true;
  const session = createSession({ ask: async (body) => { count++; if (fail) throw Object.assign(new Error('No.'), { code: 'network' }); return { answer: body.text }; } });
  session.receive('once');
  const sends = [session.confirm('mock'), session.confirm('mock'), session.confirm('mock')];
  await Promise.all(sends);
  assert.equal(count, 1);
  assert.equal(session.state.code, 'network');
  fail = false;
  await session.retry();
  assert.equal(session.state.answer, 'once');
  session.rewrite();
  assert.equal(session.state.name, 'reply', 'rewrite only applies while reviewing');
});

test('read aloud: speaking, stop, replay, and late callbacks ignored', () => {
  const spoken = [];
  const speech = { available: true, speak: (text, on) => spoken.push({ text, ...on }), stop() {} };
  const states = [];
  const player = createPlayer(speech, (s) => states.push(s));
  player.play('hello');
  player.stop();
  player.play();
  spoken[0].onEnd(); // from the stopped utterance
  assert.equal(player.state, 'speaking');
  spoken[1].onEnd();
  assert.equal(player.state, 'done');
  assert.deepEqual(states, ['speaking', 'done', 'speaking', 'done']);
  player.clear();
  assert.equal(player.state, 'idle');
  const none = createPlayer({ available: false });
  none.play('x');
  assert.equal(none.state, 'error');
});

test('deleted history can be restored in place', () => {
  const memory = createMemory(storage());
  memory.setSetting('history', true);
  for (const i of [1, 2, 3]) memory.record({ question: `q${i}` }, i);
  const [, middle] = memory.history();
  memory.forget(middle.at);
  memory.restore(middle);
  assert.deepEqual(memory.history().map((e) => e.question), ['q3', 'q2', 'q1']);
});

test('the simulator does sums, conversions and a few facts, and says so when it does not know', async () => {
  const { reply } = await import('../public/providers/mock.js');
  for (const [q, a] of [['what is 18% of 64?', '11.52.'], ['12 x 12', '144.'], ['7 / 0', 'Nothing can be divided by zero.'], ['0.1 + 0.2', '0.3.'], ['1,200 + 34?', '1,234.'], ['72 f to c', '22.22 °C.'], ['convert 5 miles to km', '5 miles is about 8.05 kilometers.'], ['1 foot in meters', '1 foot is about 0.3 meters.'], ['capital of japan?', 'Tokyo.']]) assert.equal(reply(q), a, q);
  assert.match(reply('why orange moon?'), /orange/);
  assert.match(reply('5 miles to kg'), /doesn’t know/);
  assert.match(reply('who won the game last night?'), /real provider/);
  assert.match(reply('constructor to kg'), /doesn’t know/);
});
