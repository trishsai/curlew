// API keys come from the environment, the macOS Keychain, or a private file you wrote through the local app.
// They stay in this server process. The page never receives them back.
import { execFile } from 'node:child_process';
import { configDir, createStore } from './store.mjs';

const SOURCES = {
  anthropic: { env: 'ANTHROPIC_API_KEY', service: 'curlew-anthropic' },
  openai: { env: 'OPENAI_API_KEY', service: 'curlew-openai' },
};

function keychain(service) {
  return new Promise((resolve) => {
    execFile('/usr/bin/security', ['find-generic-password', '-s', service, '-w'], { timeout: 10_000 },
      (error, stdout) => resolve(error ? null : stdout.trim() || null));
  });
}

export async function findKey(provider, env = process.env) {
  const source = Object.hasOwn(SOURCES, provider) ? SOURCES[provider] : null;
  if (!source) return null;
  if (env[source.env]) return { key: env[source.env], source: 'environment' };
  if (process.platform === 'darwin' && !env.CURLEW_NO_KEYCHAIN) {
    const key = await keychain(source.service);
    if (key) return { key, source: 'keychain' };
  }
  const saved = await createStore(configDir(env)).read('keys', {});
  return saved[provider] ? { key: saved[provider], source: 'curlew' } : null;
}

export const getKey = async (provider, env = process.env) => (await findKey(provider, env))?.key ?? null;

/** Save or (with null) delete a key in Curlew's own private file. */
export async function saveKey(provider, key, env = process.env) {
  if (!Object.hasOwn(SOURCES, provider)) throw new Error('This provider has no API key.');
  const store = createStore(configDir(env));
  const saved = await store.read('keys', {});
  if (key) saved[provider] = key;
  else delete saved[provider];
  await store.write('keys', saved);
}
