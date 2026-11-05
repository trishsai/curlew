// Assembles what each deployment serves, with no dependencies:
//   node scripts/build.mjs [site] [app] [studio]   (all three when none is named)
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SITE = 'https://curlew-gray.vercel.app';
const keep = (path) => !/^(\._.*|\.DS_Store|\.data|node_modules)$/.test(basename(path));
const copy = (from, to) => cp(join(root, from), join(root, to), { recursive: true, filter: keep });

async function fresh(dir) {
  // A linked dist folder keeps its link to the Vercel project.
  await mkdir(join(root, dir), { recursive: true });
  const { readdir } = await import('node:fs/promises');
  for (const name of await readdir(join(root, dir))) if (name !== '.vercel') await rm(join(root, dir, name), { recursive: true, force: true });
}

const builds = {
  async site() {
    await fresh('dist/site');
    await copy('site', 'dist/site');
    await rm(join(root, 'dist/site/test'), { recursive: true, force: true });
    await copy('shared', 'dist/site/shared');
  },

  async app() {
    await fresh('dist/app');
    await copy('app/public', 'dist/app');
    await copy('shared', 'dist/app/shared');
    await copy('app/vercel.json', 'dist/app/vercel.json');
    // The hosted link: one function, plus the code it imports laid out the way the repository is.
    await copy('app/hosted/index.js', 'dist/app/api/index.js');
    await copy('app/hosted/package.json', 'dist/app/package.json');
    await copy('app/hosted/package-lock.json', 'dist/app/package-lock.json');
    for (const part of ['app/src/link', 'app/src/providers', 'app/src/http.mjs', 'app/src/errors.mjs', 'app/public/core', 'app/public/providers', 'studio/lib/auth.js', 'studio/lib/store.js']) {
      await copy(part, `dist/app/api/_server/${part}`);
    }
    // The hosted copy has no local bridge behind it, and says so to the page.
    for (const page of ['index.html', 'glasses.html']) {
      const file = join(root, 'dist/app', page);
      const html = await readFile(file, 'utf8');
      const out = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta name="curlew-mode" content="hosted">\n  <meta name="curlew-site" content="${SITE}">`);
      if (out === html) throw new Error(`${page}: nowhere to add the hosted settings`);
      await writeFile(file, out);
    }
  },

  async studio() {
    await fresh('dist/studio');
    for (const part of ['api', 'lib', 'public', 'seed.json', 'package.json', 'package-lock.json', 'vercel.json']) await copy(`studio/${part}`, `dist/studio/${part}`);
    await copy('shared', 'dist/studio/public/shared');
  },
};

// External drives leave "._" metadata files beside everything; none of them belongs on a server.
const IGNORE = '._*\n**/._*\n.env*\n.DS_Store\n';

const wanted = process.argv.slice(2);
for (const name of wanted.length ? wanted : Object.keys(builds)) {
  if (!builds[name]) throw new Error(`unknown target ${name}`);
  await builds[name]();
  if (name !== 'site') await writeFile(join(root, `dist/${name}/.vercelignore`), IGNORE);
  console.log(`built dist/${name}`);
}
