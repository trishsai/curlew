// Read-aloud state: idle -> speaking -> done, blocked or error. Works over any {available, speak, stop}.
// `blocked` means the browser wants a tap first. `moved` means the audio output changed mid-answer.
export function createPlayer(speech, onChange = () => {}) {
  let state = 'idle';
  let text = '';
  let turn = 0; // late callbacks from a cancelled utterance are ignored
  const set = (next) => { state = next; onChange(state); };

  function play(value = text) {
    if (!value) return;
    text = value;
    if (!speech.available) return set('error');
    const mine = ++turn;
    set('speaking');
    speech.speak(text, {
      onEnd: () => { if (mine === turn) set('done'); },
      onError: (reason) => { if (mine === turn) set(reason === 'blocked' ? 'blocked' : 'error'); },
    });
  }
  function stop() {
    if (state !== 'speaking') return;
    turn++;
    speech.stop();
    set('done');
  }
  return {
    get state() { return state; },
    get available() { return speech.available; },
    play,
    stop,
    /** Headphones came or went: stop rather than carry on out loud somewhere else. */
    interrupt() {
      if (state !== 'speaking') return;
      turn++;
      speech.stop();
      set('moved');
    },
    toggle(value) { if (state === 'speaking') stop(); else play(value); },
    clear() {
      turn++;
      if (state === 'speaking') speech.stop();
      text = '';
      set('idle');
    },
  };
}
