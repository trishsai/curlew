// Where paired devices live. Both stores offer read() and update(fn): fn edits the state in place,
// and whatever it returns comes back. If fn throws, nothing is written.
import { emptyState } from './core.mjs';
import { Conflict } from '../../../studio/lib/store.js';

/** On your computer: one private JSON file, one writer at a time. */
export function fileLinkStore(files, name = 'devices') {
  let queue = Promise.resolve();
  const read = async () => ({ ...emptyState(), ...(await files.read(name, {})) });
  return {
    read,
    update(fn) {
      const run = queue.then(async () => {
        const state = await read();
        const result = fn(state);
        await files.write(name, state);
        return result;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}

/**
 * Hosted: one JSON document in private Blob storage, written only if it hasn't changed since it was
 * read. Reads are cached briefly, because free storage allows few operations a month and a listening
 * phone asks every few seconds.
 */
export function cachedLinkStore(documents, { cacheMs = 15_000, now = () => Date.now() } = {}) {
  let cached = null;
  let queue = Promise.resolve();
  const load = async () => {
    const found = await documents.read({ fresh: true });
    return { data: { ...emptyState(), ...found?.data }, etag: found?.etag ?? null };
  };
  const keep = (data) => { cached = { at: now(), data }; };
  return {
    async read({ fresh = false } = {}) {
      if (fresh || !cached || now() - cached.at >= cacheMs) keep((await load()).data);
      return cached.data;
    },
    update(fn) {
      const run = queue.then(async () => {
        for (let attempt = 0; ; attempt += 1) {
          const { data, etag } = await load();
          const result = fn(data);
          try {
            await documents.write(data, etag);
            keep(data);
            return result;
          } catch (error) {
            if (!(error instanceof Conflict) || attempt >= 4) throw error;
          }
        }
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}
