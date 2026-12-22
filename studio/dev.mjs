// Local dashboard with a file instead of Blob storage.
//   CURLEW_OWNER_HASH and CURLEW_SESSION_SECRET come from the environment, or a throwaway pair is printed.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hashPassword } from './lib/auth.js';
import { createHandler } from './lib/handler.js';
import { fileStore } from './lib/store.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };

export function createDevServer({ env, store, seed = JSON.parse(readFileSync(join(here, 'seed.json'), 'utf8')), now }) {
  const handle = createHandler({ store, env, seed, now });
  return createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1_100_000) { res.writeHead(413); return res.end(); }
        chunks.push(chunk);
      }
      const response = await handle(new Request(url, { method: req.method, headers: req.headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      return res.end(Buffer.from(await response.arrayBuffer()));
    }
    const shared = url.pathname.startsWith('/shared/');
    const root = join(here, shared ? '../shared' : 'public') + sep;
    const path = normalize(join(root, shared ? url.pathname.slice(8) : url.pathname.slice(1) || 'index.html'));
    try {
      if (!path.startsWith(root) || !TYPES[extname(path)]) throw new Error('no');
      const file = readFileSync(path);
      res.writeHead(200, { 'content-type': TYPES[extname(path)], 'content-security-policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
      res.end(file);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const env = { ...process.env };
  if (!env.CURLEW_OWNER_HASH) {
    const password = randomBytes(9).toString('base64url');
    env.CURLEW_OWNER_HASH = await hashPassword(password);
    env.CURLEW_SESSION_SECRET = randomBytes(32).toString('base64url');
    console.log(`Temporary password for this run: ${password}`);
  }
  const port = Number(process.env.PORT) || 8790;
  createDevServer({ env, store: fileStore(join(here, '.data/studio.json')) })
    .listen(port, '127.0.0.1', () => console.log(`Dashboard: http://127.0.0.1:${port}`));
}
