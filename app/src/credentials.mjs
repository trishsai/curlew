// API keys come from the environment or the macOS Keychain. They stay in this server process.
import { execFile } from 'node:child_process';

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

export async function getKey(provider, env = process.env) {
  const source = SOURCES[provider];
  if (!source) return null;
  if (env[source.env]) return env[source.env];
  if (process.platform !== 'darwin' || env.CURLEW_NO_KEYCHAIN) return null;
  return keychain(source.service);
}
