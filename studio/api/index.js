import { readFileSync } from 'node:fs';
import { createHandler } from '../lib/handler.js';
import { blobStore } from '../lib/store.js';

const seed = JSON.parse(readFileSync(new URL('../seed.json', import.meta.url), 'utf8'));
const handle = createHandler({ store: blobStore(), seed });

export default { fetch: handle };
