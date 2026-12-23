// The hosted link on Vercel. scripts/build.mjs copies this to api/ beside the code it imports.
import { createHosted } from './_server/app/src/link/hosted.mjs';
import { cachedLinkStore } from './_server/app/src/link/store.mjs';
import { blobStore } from './_server/studio/lib/store.js';

const handle = createHosted({ store: cachedLinkStore(blobStore(undefined, 'link/state.json')) });

export default { fetch: handle };
