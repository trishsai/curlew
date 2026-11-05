// Dependency-free checks. Run: node scripts/check.mjs
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const fail = [];
const html = readFileSync('dist/index.html', 'utf8');
const css = readFileSync('dist/styles.css', 'utf8');
execFileSync(process.execPath, ['--check', 'dist/app.js']);

const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => fail.push(`duplicate id ${id}`));
for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  if (ref.startsWith('#')) { if (!ids.includes(ref.slice(1))) fail.push(`missing anchor ${ref}`); }
  else if (!ref.startsWith('http') && !existsSync(`dist/${ref}`)) fail.push(`missing file ${ref}`);
}
for (const doc of ['README.md', 'CONTRIBUTING.md', ...readdirSync('docs').filter((f) => f.endsWith('.md') && !f.startsWith('.')).map((f) => `docs/${f}`)]) {
  const dir = doc.includes('/') ? 'docs/' : '';
  for (const [, ref] of readFileSync(doc, 'utf8').matchAll(/\]\((?!http|#|mailto)([^)#]+)/g))
    if (!existsSync(dir + ref)) fail.push(`${doc}: missing ${ref}`);
}
if (/\btrace\b(?!-)/i.test(html.replace(/https:\/\/trace-thought[^"]*/g, '').replace(/class="trail"/g, ''))) fail.push('old name still on the page');

// WCAG AA contrast for text color pairs, light and dark
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const tokens = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6}|#fff)\b/gi)].map(([, k, v]) => [k, v === '#fff' ? '#ffffff' : v]));
const light = tokens(css.slice(0, css.indexOf('@media')));
const dark = { ...light, ...tokens(css.slice(css.indexOf('@media'), css.indexOf('* {'))) };
for (const [mode, t] of Object.entries({ light, dark })) {
  for (const [fg, bg] of [['ink', 'bg'], ['ink', 'surface'], ['muted', 'bg'], ['muted', 'surface'], ['accent', 'surface'], ['on-accent', 'accent'], ['warn', 'warn-bg'], ['bad', 'bad-bg'], ['ink', 'ok-bg'], ['glow', 'lens']]) {
    const [hi, lo] = [lum(t[fg]), lum(t[bg])].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < 4.5) fail.push(`${mode}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
  }
}
if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
console.log('All checks passed: JS syntax, ids, anchors, local files, doc links, name, contrast.');
