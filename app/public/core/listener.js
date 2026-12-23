// Waiting on one device for the answer to a question asked on another, usually a phone waiting for the
// glasses. No DOM here. The server forgets a listener after ten minutes unless it asks again.
export const POLL_MS = 3000;
export const SLOWEST_MS = 30_000;
export const IDLE_MS = 10 * 60_000;
const RENEW_WITHIN_MS = 5 * 60_000;
const GIVE_UP_AFTER = 8;

/**
 * States: off, starting, on, retrying. `note` says why it is off or retrying.
 * @param {{ client: {listen: Function, inbox: Function}, onAnswer: Function, onChange?: Function }} options
 */
export function createListener({ client, onAnswer, onChange = () => {}, now = () => Date.now(), schedule = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id) }) {
  let state = 'off';
  let note = '';
  let run = 0; // a newer start or stop makes older replies irrelevant
  let timer = null;
  let seq = 0;
  let until = 0;
  let active = 0;
  let failures = 0;
  let paused = false;
  let busy = false;

  const set = (next, why = '') => {
    state = next;
    note = why;
    onChange(state, note);
  };
  const plan = (ms) => {
    cancel(timer);
    timer = paused || state === 'off' ? null : schedule(tick, ms);
  };

  function stop(why = '') {
    const wasOn = state !== 'off';
    run += 1;
    cancel(timer);
    timer = null;
    set('off', why);
    // Best effort: if this never arrives, the server forgets the listener by itself.
    if (wasOn) Promise.resolve(client.listen(false)).catch(() => {});
  }

  async function tick() {
    if (busy || paused || state === 'off') return;
    if (now() - active >= IDLE_MS) return stop('Stopped after ten quiet minutes.');
    const mine = run;
    busy = true;
    try {
      if (until - now() < RENEW_WITHIN_MS) ({ until } = await client.listen(true));
      const { answer } = await client.inbox(seq);
      if (mine !== run) return;
      failures = 0;
      if (state !== 'on') set('on');
      if (answer) {
        seq = answer.seq;
        active = now();
        onAnswer(answer);
      }
    } catch (error) {
      if (mine !== run) return;
      if (error.code === 'unpaired') return stop(error.message);
      failures += 1;
      if (failures >= GIVE_UP_AFTER) return stop(`${error.message} Listening stopped.`);
      set('retrying', error.message);
    } finally {
      busy = false;
      if (mine === run) plan(Math.min(SLOWEST_MS, POLL_MS * 2 ** failures));
    }
  }

  return {
    get state() { return state; },
    get note() { return note; },
    async start() {
      if (state !== 'off') return;
      const mine = ++run;
      set('starting');
      try {
        const started = await client.listen(true);
        if (mine !== run) return;
        ({ until, seq } = started); // only answers from now on
        active = now();
        failures = 0;
        set('on');
        plan(POLL_MS);
      } catch (error) {
        if (mine === run) set('off', error.message);
      }
    },
    stop,
    /** The page was hidden: stop asking until it comes back. */
    pause() {
      paused = true;
      cancel(timer);
      timer = null;
    },
    /** Back in view, or back online: look straight away. */
    resume() {
      paused = false;
      if (state !== 'on' && state !== 'retrying') return;
      failures = 0;
      cancel(timer);
      return tick();
    },
  };
}
