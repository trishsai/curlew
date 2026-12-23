// Hardware adapter contract. The app only talks to hardware through these members.
//   id, simulated
//   onText(fn)      committed text from a composer
//   onKey(fn)       'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter'
//   speech.available, speech.speak(text, {onEnd, onError}), speech.stop()
// Back is not an adapter event: the glasses shell calls history.back(), so the app uses history.
export const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'];

export const START_MS = 4000;

export function createSpeech(scope = globalThis) {
  const synth = scope.speechSynthesis;
  const Utterance = scope.SpeechSynthesisUtterance;
  let waiting = null;
  const settle = () => { clearTimeout(waiting); waiting = null; };
  return {
    available: Boolean(synth && Utterance),
    speak(text, { onEnd = () => {}, onError = () => {} } = {}) {
      if (!synth || !Utterance) return onError('unavailable');
      settle();
      synth.cancel();
      const utterance = new Utterance(text);
      utterance.lang = 'en-US';
      utterance.onstart = settle;
      utterance.onend = () => { settle(); onEnd(); };
      // Stopping or replacing speech reports an error event in some browsers. That isn't a failure.
      utterance.onerror = (event) => {
        settle();
        if (event?.error === 'canceled' || event?.error === 'interrupted') onEnd();
        else onError(event?.error === 'not-allowed' ? 'blocked' : 'failed');
      };
      synth.speak(utterance);
      // A browser that refuses to play without a tap can stay silent and report nothing at all.
      waiting = setTimeout(() => {
        waiting = null;
        if (synth.speaking) return;
        synth.cancel();
        onError('blocked');
      }, START_MS);
    },
    stop() { settle(); synth?.cancel(); },
  };
}

/** Where the browser reports it, run `onChange` when headphones or speakers come or go. */
export function watchOutput(onChange, scope = globalThis) {
  scope.navigator?.mediaDevices?.addEventListener?.('devicechange', onChange);
}
