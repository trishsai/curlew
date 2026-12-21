// Draws Curlew's original single-stroke lettering and writes the SVG assets.
// Run: node scripts/make-assets.mjs
import { readFileSync, writeFileSync } from 'node:fs';

// Each glyph: [width, ...strokes]. Baseline 100, x-height 60, ascender 30.
const G = {
  a: [26, 'M26 68C18 54 0 62 0 82C0 104 20 104 26 90', 'M26 60V100'],
  c: [25, 'M25 67C16 54 0 60 0 80C0 100 16 106 25 93'],
  e: [27, 'M1 80H27C28 54 0 54 0 80C0 103 18 108 27 93'],
  g: [26, 'M26 68C18 54 0 62 0 80C0 100 18 102 26 88', 'M26 60V114C26 132 10 134 2 126'],
  h: [26, 'M0 30V100', 'M0 74C6 57 26 56 26 76V100'],
  l: [6, 'M0 30V92C0 98 2 100 6 100'],
  m: [42, 'M0 60V100', 'M0 74C4 57 21 56 21 76V100', 'M21 74C25 57 42 56 42 76V100'],
  n: [26, 'M0 60V100', 'M0 74C6 57 26 56 26 76V100'],
  o: [30, 'M16 60C-5 60 -5 100 15 100C35 100 35 62 14 60'],
  r: [20, 'M0 60V100', 'M0 76C3 64 11 58 20 62'],
  u: [26, 'M0 60V84C0 104 22 104 26 88', 'M26 60V100'],
  w: [40, 'M0 60L10 100L20 70L30 100L40 60'],
  y: [28, 'M0 60L14 96', 'M28 60L12 116C9 128 4 130 0 127'],
  '?': [22, 'M0 46C3 27 23 29 22 45C21 60 10 61 10 79', 'M10 97L10.4 99'],
};

function word(text, x, y) {
  const out = [];
  for (const ch of text) {
    if (ch === ' ') { x += 18; continue; }
    const [w, ...strokes] = G[ch];
    for (const d of strokes) out.push({ d, x, y });
    x += w + 12;
  }
  return { strokes: out, end: x - 12 };
}
const paths = (strokes, extra = () => '') =>
  strokes.map((s, i) => `<path ${extra(i)}pathLength="1" transform="translate(${s.x} ${s.y})" d="${s.d}"/>`).join('');

const INK = '#10303a', ACCENT = '#0b6b68', GLOW = '#8be8d2', PAPER = '#f4f7f7';
const svg = (vb, body, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${label}">${body}</svg>\n`;
const stroke = (color, w) => `fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
// The mark: a curlew's head and long down-curved bill, drawn as one pen stroke.
const mark = (fg) => `<circle cx="21" cy="25" r="9" fill="${fg}"/><path d="M24 20C40 16 52 28 52 50" ${stroke(fg, 5)}/>`;

writeFileSync('dist/assets/favicon.svg', svg('0 0 64 64', `<rect width="64" height="64" rx="15" fill="${ACCENT}"/>${mark('#fff')}`, 'Curlew'));
const name = word('curlew', 76, -30);
writeFileSync('dist/assets/logo.svg', svg(`0 -4 ${name.end + 10} 80`,
  `<rect width="64" height="64" y="4" rx="15" fill="${ACCENT}"/><g transform="translate(0 4)">${mark('#fff')}</g><style>@media (prefers-color-scheme:dark){.w{stroke:#7ad9c4}}</style><g class="w" ${stroke(ACCENT, 6.5)}>${paths(name.strokes)}</g>`, 'Curlew'));

// Hero trail: two lines of finger writing.
const top = word('why orange', 0, 0);
const bottomWidth = word('moon?', 0, 0).end;
const trail = [...top.strokes, ...word('moon?', (top.end - bottomWidth) / 2, 116).strokes];
const trailSvg = `<svg class="trail" viewBox="-8 16 ${top.end + 16} 226" role="img" aria-label="Finger-written words: why orange moon?"><g>${paths(trail, (i) => `style="--i:${i}" `)}</g></svg>`;
const page = 'dist/index.html';
try {
  const html = readFileSync(page, 'utf8');
  writeFileSync(page, html.replace(/<!--trail-->[\s\S]*?<!--\/trail-->/, `<!--trail-->${trailSvg}<!--/trail-->`));
} catch {}

// The wristband: a thin strap behind, a row of sensor pods around the front.
const pods = [164, 136, 108, 80, 52, 24].map((deg) => {
  const t = (deg * Math.PI) / 180;
  const x = 100 * Math.cos(t), y = 34 * Math.sin(t);
  const turn = (Math.atan2(34 * Math.cos(t), -100 * Math.sin(t)) * 180) / Math.PI + 180;
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})"><rect x="-19" y="-13" width="38" height="26" rx="9" fill="${INK}" stroke="${PAPER}" stroke-width="2"/><circle r="3.5" fill="${GLOW}"/></g>`;
}).join('');
const band = `<ellipse rx="100" ry="34" ${stroke(INK, 11)}/>${pods}`;
writeFileSync('dist/assets/band.svg', svg('-124 -48 248 100', `<style>@media (prefers-color-scheme:dark){ellipse{stroke:#5d8894}rect{fill:#5d8894;stroke:#12232a}}</style>${band}`, 'Neural wristband, illustrated'));

// Standalone illustration for the README and social card.
writeFileSync('dist/assets/illustration.svg', svg('0 0 960 440',
  `<rect width="960" height="440" rx="28" fill="${PAPER}"/>
<g transform="translate(92 34) scale(${(360 / top.end).toFixed(3)})" ${stroke(INK, 5)}>${paths(trail)}</g>
<g transform="translate(272 364) scale(.92)">${band}</g>
<rect x="548" y="48" width="344" height="344" rx="92" fill="#08191f"/>
<g font-family="system-ui,-apple-system,sans-serif" fill="#eafff9"><text x="598" y="138" font-size="19" fill="${GLOW}">why orange moon?</text>
<g font-size="27" font-weight="600"><text x="598" y="190">A low moon’s light</text><text x="598" y="227">crosses more air.</text><text x="598" y="264">Blue scatters away,</text><text x="598" y="301">leaving orange.</text></g></g>`,
  'Illustration: words written with a fingertip become a short answer on a display lens'));
console.log(`wrote assets (${trail.length} trail strokes)`);
