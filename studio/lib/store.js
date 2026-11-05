// Where the document lives: a private Vercel Blob in production, a local file for development and tests.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export class Conflict extends Error {}
const PATH = 'studio/data.json';

export function fileStore(file) {
  const tag = (body) => createHash('sha256').update(body).digest('hex').slice(0, 32);
  let queue = Promise.resolve();
  const read = async () => {
    try {
      const body = await readFile(file, 'utf8');
      return { data: JSON.parse(body), etag: tag(body) };
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  };
  return {
    read,
    write(data, etag) {
      const run = queue.then(async () => {
        const current = await read();
        if ((current?.etag ?? null) !== (etag ?? null)) throw new Conflict();
        const body = JSON.stringify(data);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(`${file}.tmp`, body, { mode: 0o600 });
        await rename(`${file}.tmp`, file);
        return tag(body);
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}

export function blobStore(sdk = import('@vercel/blob'), path = PATH) {
  return {
    /** `fresh` skips the CDN cache: the owner must see their latest write. */
    async read({ fresh = false } = {}) {
      const { get } = await sdk;
      const result = await get(path, { access: 'private', useCache: !fresh });
      if (!result?.stream) return null;
      // A compressed download is labelled with a weak ETag (W/"…"), which a conditional write refuses.
      return { data: JSON.parse(await new Response(result.stream).text()), etag: result.blob.etag.replace(/^W\//, '') };
    },
    async write(data, etag) {
      const { put, BlobPreconditionFailedError } = await sdk;
      try {
        const result = await put(path, JSON.stringify(data), {
          access: 'private', contentType: 'application/json', cacheControlMaxAge: 60,
          ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}), // without an etag it may only create
        });
        return result.etag;
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError || /already exists/i.test(error.message)) throw new Conflict();
        throw error;
      }
    },
  };
}
