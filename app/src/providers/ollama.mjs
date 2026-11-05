// Ollama on this computer (or CURLEW_OLLAMA_URL). Only the owner's environment can change the address.
import { DEFAULT_URL, chat, listModels } from '../../public/providers/ollama.js';

const baseUrl = (env = {}) => (env.CURLEW_OLLAMA_URL || DEFAULT_URL).replace(/\/+$/, '');

export const ollama = {
  id: 'ollama',
  needsKey: false,
  timeoutMs: 120_000, // the first answer loads the model into memory
  defaultModel: (env = {}) => env.CURLEW_OLLAMA_MODEL || 'auto',
  async models(env = {}, { fetchImpl = fetch } = {}) { return listModels({ baseUrl: baseUrl(env), fetchImpl }); },
  ask: ({ text, history, model, signal, env = {}, fetchImpl = fetch }) => chat({ text, history, model, signal, fetchImpl, baseUrl: baseUrl(env) }),
  async test({ env = {}, fetchImpl = fetch }) {
    const models = await listModels({ baseUrl: baseUrl(env), fetchImpl });
    return models.length ? `Ollama is running with ${models.length} local model${models.length === 1 ? '' : 's'}.` : 'Ollama is running, but no local model is installed yet.';
  },
};
