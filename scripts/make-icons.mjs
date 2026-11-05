// Renders the PNG app icons from the SVG mark. Run after changing the mark: node scripts/make-icons.mjs
import { readFileSync } from 'node:fs';
import { launch } from './browser.mjs';

const mark = readFileSync('shared/brand/favicon.svg', 'utf8').replace(/rx="[\d.]+"/g, 'rx="0"'); // platforms round it themselves
const browser = await launch();
for (const size of [192, 512]) {
  await browser.size(size, size, false);
  await browser.goto(`data:text/html,<style>body{margin:0}img{display:block;width:100vw}</style><img src="data:image/svg+xml;base64,${Buffer.from(mark).toString('base64')}">`);
  await browser.until('document.images[0].complete');
  await browser.shot(`app/public/icons/icon-${size}.png`);
}
await browser.close();
console.log('wrote app/public/icons/icon-192.png and icon-512.png');
