// Curlew's own single-stroke lettering, drawn the way a finger writes it.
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

const NS = 'http://www.w3.org/2000/svg';

/** An SVG of the lines written by hand. Animate it by setting --ink from 0 to 1 per stroke (see CSS). */
export function handwriting(lines, label) {
  const rows = lines.map((text) => {
    let x = 0;
    const strokes = [];
    for (const ch of text) {
      if (ch === ' ') { x += 18; continue; }
      const [w, ...paths] = G[ch] ?? [18];
      for (const d of paths) strokes.push({ d, x });
      x += w + 12;
    }
    return { strokes, width: x - 12 };
  });
  const width = Math.max(...rows.map((r) => r.width));
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `-10 16 ${width + 20} ${110 + (rows.length - 1) * 116}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label ?? `Handwritten: ${lines.join(' ')}`);
  let i = 0;
  rows.forEach((row, n) => {
    for (const s of row.strokes) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', s.d);
      path.setAttribute('pathLength', '1');
      path.setAttribute('transform', `translate(${s.x + (width - row.width) / 2} ${n * 116})`);
      path.style.setProperty('--i', i++);
      svg.append(path);
    }
  });
  svg.style.setProperty('--strokes', i);
  return svg;
}
