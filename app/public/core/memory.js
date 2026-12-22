// Opt-in, on-device storage: history and corrections. It is not handwriting training:
// Meta's recognizer is untouched; we only suggest fixes for words you corrected before.
const HISTORY_LIMIT = 50;
const RULE_LIMIT = 100;

export function createMemory(storage) {
  const read = (key, fallback) => {
    try {
      const value = JSON.parse(storage.getItem(key));
      return value === null || typeof value !== typeof fallback || Array.isArray(value) !== Array.isArray(fallback) ? fallback : value;
    } catch { return fallback; }
  };
  const write = (key, value) => {
    try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  };
  const drop = (key) => { try { storage.removeItem(key); } catch { /* storage blocked */ } };
  const settings = () => ({ history: false, learning: false, ...read('curlew.settings', {}) });

  return {
    settings,
    setSetting(name, on) { write('curlew.settings', { ...settings(), [name]: Boolean(on) }); },

    history: () => read('curlew.history', []),
    record(entry, now = Date.now()) {
      if (!settings().history) return false;
      return write('curlew.history', [{ ...entry, at: now }, ...read('curlew.history', [])].slice(0, HISTORY_LIMIT));
    },
    restore(entry) { write('curlew.history', [...read('curlew.history', []), entry].sort((a, b) => b.at - a.at).slice(0, HISTORY_LIMIT)); },
    forget(at) { write('curlew.history', read('curlew.history', []).filter((e) => e.at !== at)); },
    clearHistory() { drop('curlew.history'); },

    rules: () => read('curlew.rules', []),
    learn(recognized, confirmed) {
      if (!settings().learning) return;
      const rules = read('curlew.rules', []);
      for (const [from, to] of corrections(recognized, confirmed)) {
        const at = rules.findIndex((r) => r.from === from);
        if (at >= 0) rules.splice(at, 1);
        rules.unshift({ from, to });
      }
      write('curlew.rules', rules.slice(0, RULE_LIMIT));
    },
    removeRule(from) { write('curlew.rules', read('curlew.rules', []).filter((r) => r.from !== from)); },
    clearRules() { drop('curlew.rules'); },

    suggest(recognized) {
      const changes = [];
      if (!settings().learning) return { text: recognized, changes };
      const rules = new Map(read('curlew.rules', []).map((r) => [r.from, r.to]));
      const text = recognized.replace(WORD, (word) => {
        const to = rules.get(word.toLowerCase());
        if (to === undefined) return word;
        changes.push({ from: word, to });
        return to;
      });
      return { text, changes };
    },
    clearAll() { ['curlew.history', 'curlew.rules', 'curlew.settings'].forEach(drop); },
  };
}

const WORD = /[\p{L}\p{N}’']+/gu;

// Word-for-word fixes only. A rewritten sentence teaches nothing.
export function corrections(before, after) {
  const a = before.match(WORD) ?? [];
  const b = after.match(WORD) ?? [];
  if (a.length !== b.length) return [];
  return a.map((word, i) => [word.toLowerCase(), b[i]])
    .filter(([from, to]) => from !== to.toLowerCase() && distance(from, to.toLowerCase()) <= Math.ceil(Math.max(from.length, to.length) / 3));
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
