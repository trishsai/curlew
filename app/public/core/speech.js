// Read-aloud state: idle -> speaking -> done, or error. Works over any {available, speak, stop}.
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
      onError: () => { if (mine === turn) set('error'); },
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
    toggle(value) { if (state === 'speaking') stop(); else play(value); },
    clear() {
      turn++;
      if (state === 'speaking') speech.stop();
      text = '';
      set('idle');
    },
  };
}
