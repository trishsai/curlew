// Small private JSON files for this computer: keys, paired devices, ChatGPT sign-in.
// Written atomically, readable by you only (0600). Never inside the repository.
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

export function configDir(env = process.env) {
  if (env.CURLEW_CONFIG_DIR) return env.CURLEW_CONFIG_DIR;
  if (env.APPDATA) return join(env.APPDATA, 'curlew');
  return env.HOME ? join(env.HOME, '.config', 'curlew') : null;
}

export function createStore(dir) {
  const path = (name) => join(dir, `${name}.json`);
  return {
    async read(name, fallback) {
      if (!dir) return fallback;
      try { return JSON.parse(await readFile(path(name), 'utf8')); } catch { return fallback; }
    },
    async write(name, value) {
      if (!dir) throw new Error('No folder to store settings in.');
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const temp = `${path(name)}.${randomUUID()}.tmp`;
      await writeFile(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
      await chmod(temp, 0o600);
      await rename(temp, path(name));
    },
    async remove(name) { if (dir) await rm(path(name), { force: true }); },
  };
}
