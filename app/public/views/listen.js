// Hear on this device the answers to questions asked on another of your paired devices. The browser
// plays speech wherever this device is currently sending sound; a web page cannot choose the output.
import { createSpeech, watchOutput } from '../adapters/adapter.js';
import { createListener } from '../core/listener.js';
import { createPlayer } from '../core/speech.js';
import { LABELS } from '../client.js';
import { PLAYER, h, icon, toggle } from './dom.js';

const TEST = 'This is Curlew. If you can hear this, answers will play here.';

export function mountListen(ctx, root) {
  let answer = null;
  let lock = null;
  let testing = false;

  const player = createPlayer(createSpeech(), () => drawPlayer());
  const listener = createListener({
    client: ctx.client,
    onChange(state) {
      if (state === 'off') release();
      draw();
    },
    onAnswer(next) {
      answer = next;
      testing = false;
      player.clear();
      draw();
      said.textContent = `New answer from ${next.from}.`;
      if (ctx.prefs.get('listenAloud', true)) player.play(next.answer);
    },
  });

  // One set of elements for the life of the page, so listening carries on while other screens are open.
  const status = h('p', { class: 'listen-state' }, h('span', { class: 'lamp', 'aria-hidden': 'true' }), h('span'));
  const empty = h('p', { class: 'listen-empty' });
  const question = h('h2', { class: 'echo listen-question' });
  const reply = h('p', { class: 'answer' });
  const from = h('p', { class: 'lens-meta' });
  const speak = h('button', { type: 'button', class: 'play', onclick: () => { testing = false; player.toggle(answer.answer); } }, icon('play'));
  const speakLabel = h('span', { class: 'player-label' });
  const bars = h('span', { class: 'wave', 'aria-hidden': 'true' }, Array.from({ length: 18 }, () => h('i')));
  const island = h('div', { class: 'player' }, speak, bars, speakLabel);
  const said = h('p', { class: 'sr', role: 'status' });
  const main = h('button', { type: 'button', class: 'btn primary large', onclick: toggleListening });
  const test = h('button', { type: 'button', class: 'btn large', onclick: () => {
    player.clear();
    testing = true;
    player.play(TEST);
  } }, 'Play test sound');
  const note = h('p', { class: 'hint', role: 'status' });

  const live = h('div', {},
    h('article', { class: 'lens listen-lens', 'aria-label': 'Latest answer' }, h('span', { class: 'pool', 'aria-hidden': 'true' }), status, empty, question, reply, from, island),
    h('div', { class: 'actions' }, main, test),
    note,
    h('div', { class: 'group box' }, toggle('Read new answers aloud', 'Turn off to read them silently and press play when you want.', ctx.prefs.get('listenAloud', true), (on) => {
      ctx.prefs.set('listenAloud', on);
      if (!on) player.stop();
    })));

  // The page your computer serves to itself has no pairing of its own to listen with.
  function unpaired() {
    const local = ctx.client.mode === 'bridge';
    return h('div', { class: 'box' }, h('div', { class: 'provider stack' },
      h('p', {}, !local ? 'Pair this device first, so only your own devices can send answers to it.'
        : ctx.client.relayInfo ? `To hear answers from your glasses on this computer, open ${ctx.client.relayInfo.url} in this browser and pair it there.`
          : 'Listening needs the relay or your hosted link. Answers to questions you ask on this page can be read aloud on the Ask screen.'),
      h('a', { class: 'btn primary', href: '#/device' }, local ? 'Device settings' : 'Pair this device')));
  }

  const tips = h('section', { class: 'group' }, h('h2', {}, 'Where the sound goes'), h('div', { class: 'box' }, h('div', { class: 'provider' },
    h('ul', { class: 'tips' },
      h('li', {}, 'Speech plays through whatever this device is using now: its speaker, AirPods or another headset. Choose that first, then press Play test sound.'),
      h('li', {}, 'A web page cannot choose the output or see which one is in use. If headphones disconnect, sound may move to the speaker.'),
      h('li', {}, 'Keep Curlew open with the screen on. A locked or hidden phone stops checking and catches up when you return.'),
      h('li', {}, 'This is separate from the glasses’ own speaker. To hear answers only here, turn Voice off on the glasses.'),
      h('li', {}, 'Nothing is heard? Check the volume and the silent switch.')))));

  async function keepAwake() {
    try {
      lock = await navigator.wakeLock?.request('screen') ?? null;
    } catch {
      lock = null; // refused, for example on low battery
    }
  }
  function release() {
    lock?.release().catch(() => {});
    lock = null;
  }

  function toggleListening() {
    if (listener.state !== 'off') return listener.stop();
    // Speaking during this press is what lets a phone speak later without another one.
    testing = true;
    player.clear();
    player.play('Listening.');
    keepAwake();
    listener.start();
  }

  function drawPlayer() {
    const state = testing ? 'idle' : player.state;
    const view = PLAYER[state];
    island.classList.toggle('speaking', player.state === 'speaking');
    speak.setAttribute('aria-label', view.name);
    speak.querySelector('use').setAttribute('href', `#i-${view.icon}`);
    speakLabel.textContent = view.label;
    speak.disabled = !player.available;
    test.textContent = testing && player.state === 'speaking' ? 'Playing' : 'Play test sound';
    if (testing && (player.state === 'blocked' || player.state === 'error')) note.textContent = 'This browser did not play the sound. Check the volume, then press Play test sound.';
  }

  function draw() {
    const { state } = listener;
    status.dataset.state = state;
    status.lastChild.textContent = { off: 'Not listening', starting: 'Connecting', on: 'Listening', retrying: 'Trying again' }[state];
    main.textContent = state === 'off' ? 'Start listening' : 'Stop listening';
    main.classList.toggle('primary', state === 'off');
    note.textContent = listener.note || (player.available ? '' : 'This browser cannot read aloud. Answers will appear here as text.');
    empty.hidden = Boolean(answer);
    empty.textContent = state === 'off' ? 'Start listening, then ask on your glasses or another paired device.' : 'Waiting for your next question.';
    for (const el of [question, reply, from, island]) el.hidden = !answer;
    if (answer) {
      question.textContent = answer.question;
      reply.textContent = answer.answer;
      from.textContent = `From ${answer.from} · ${answer.provider === 'mock' ? 'Simulated reply, not AI' : `${LABELS[answer.provider] ?? answer.provider} · ${answer.model}`}`;
    }
    drawPlayer();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return listener.pause();
    listener.resume();
    if (listener.state !== 'off') keepAwake(); // the lock is dropped whenever the page is hidden
  });
  addEventListener('online', () => listener.resume());
  addEventListener('pagehide', () => player.stop());
  watchOutput(() => player.interrupt());

  return {
    show() {
      // A paired device that was unpaired elsewhere stops at its next check.
      if (!ctx.client.paired && listener.state !== 'off') listener.stop('This device is no longer paired.');
      root.replaceChildren(
        h('p', { class: 'lead' }, 'Ask on your glasses. Hear the answer here.'),
        ctx.client.paired ? live : unpaired(),
        tips,
        said);
      draw();
    },
  };
}
