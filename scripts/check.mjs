// Dependency-free checks. Run: node scripts/check.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { publicView, sanitize } from '../studio/public/data.js';

const fail = [];
const read = (file) => readFileSync(file, 'utf8');

const scripts = ['app/public', 'app/src', 'shared', 'site', 'studio/public', 'studio/lib', 'studio/api', 'scripts']
  .flatMap((dir) => readdirSync(dir, { recursive: true }).map((f) => `${dir}/${f}`))
  .filter((f) => /\.(m?js)$/.test(f) && !/(^|\/)\._/.test(f));
for (const file of scripts) execFileSync(process.execPath, ['--check', file]);

const PAGES = { 'site/index.html': ['site', '.'], 'site/404.html': ['site', '.'], 'app/public/index.html': ['app/public', '.'], 'app/public/glasses.html': ['app/public', '.'], 'studio/public/index.html': ['studio/public', '.'] };
for (const [page, roots] of Object.entries(PAGES)) {
  const html = read(page);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => fail.push(`${page}: duplicate id ${id}`));
  for (const [, ref] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    if (ref.startsWith('#')) { if (ref.length > 1 && !ids.includes(ref.slice(1)) && !page.startsWith('studio') && !page.startsWith('app')) fail.push(`${page}: missing anchor ${ref}`); }
    else if (!/^(https?:|mailto:|data:)/.test(ref) && !roots.some((root) => existsSync(`${root}/${ref.split(/[?#]/)[0]}`))) fail.push(`${page}: missing file ${ref}`);
  }
}

for (const doc of ['README.md', 'CONTRIBUTING.md', ...readdirSync('docs').filter((f) => f.endsWith('.md') && !f.startsWith('.')).map((f) => `docs/${f}`)]) {
  const dir = doc.includes('/') ? 'docs/' : '';
  for (const [, ref] of read(doc).matchAll(/\]\((?!http|#|mailto)([^)#]+)/g))
    if (!existsSync(dir + ref)) fail.push(`${doc}: missing ${ref}`);
}

// The copy of the roadmap the public site carries must be exactly what the seed publishes.
const seed = JSON.parse(read('studio/seed.json'));
if (JSON.stringify(publicView(sanitize(seed, null, seed.updatedAt))) !== JSON.stringify(JSON.parse(read('site/data/roadmap.json'))))
  fail.push('site/data/roadmap.json does not match publicView(studio/seed.json)');

// WCAG AA contrast for the text colour pairs, in both themes
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const tokens = {};
for (const [, name, light, dark] of read('shared/tokens.css').matchAll(/--([\w-]+):\s*light-dark\((#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\)/gi)) tokens[name] = [light, dark];
for (const [fg, bg] of [['ink', 'bg'], ['ink', 'surface-solid'], ['muted', 'bg'], ['muted', 'surface-solid'], ['accent', 'surface-solid'], ['on-accent', 'accent']]) {
  for (const [i, mode] of ['light', 'dark'].entries()) {
    if (!tokens[fg] || !tokens[bg]) { fail.push(`token ${tokens[fg] ? bg : fg} is not a light-dark pair`); break; }
    const [hi, lo] = [lum(tokens[fg][i]), lum(tokens[bg][i])].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < 4.5) fail.push(`${mode}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
  }
}

if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
console.log(`All checks passed: ${scripts.length} scripts, ${Object.keys(PAGES).length} pages, doc links, roadmap copy, contrast.`);
