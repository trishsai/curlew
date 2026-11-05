// Hardware adapter contract. The app only talks to hardware through these members.
//   id, simulated
//   onText(fn)      committed text from a composer
//   onKey(fn)       'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter'
//   speech.available, speech.speak(text, {onEnd, onError}), speech.stop()
// Back is not an adapter event: the glasses shell calls history.back(), so the app uses history.
export const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'];

export function createSpeech(scope = globalThis) {
  const synth = scope.speechSynthesis;
  const Utterance = scope.SpeechSynthesisUtterance;
  return {
    available: Boolean(synth && Utterance),
    speak(text, { onEnd = () => {}, onError = () => {} } = {}) {
      if (!synth || !Utterance) return onError();
      synth.cancel();
      const utterance = new Utterance(text);
      utterance.lang = 'en-US';
      utterance.onend = onEnd;
      utterance.onerror = onError;
      synth.speak(utterance);
    },
    stop() { synth?.cancel(); },
  };
}
