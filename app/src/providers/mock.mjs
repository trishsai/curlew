// Offline stand-in. No AI, no network, no cost.
export const mock = {
  id: 'mock',
  label: 'Simulated reply (offline, no AI)',
  needsKey: false,
  model: () => 'simulator',
  async ask({ text, signal, delayMs = 900 }) {
    await new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const timer = setTimeout(resolve, delayMs);
      signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
    });
    const answer = /orange.*moon|moon.*orange/i.test(text)
      ? 'A low moon’s light crosses more air. Blue scatters away, leaving orange.'
      : `This is a simulated reply. Your question was "${text}". Pick a real provider to get an answer.`;
    return { answer, model: 'simulator', truncated: false };
  },
};
