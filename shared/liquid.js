// The liquid opening. One surface hangs from the top, another swells up from below; they reach for
// each other, join at a neck and flood the frame. The shape comes from one number, so scrolling back
// up plays it in reverse. Drawn after studying how two cards merge and pinch apart.
//
// The two surfaces are distance fields joined with a smooth minimum (which is what makes the neck
// look like liquid rather than two shapes overlapping), then traced with marching squares.
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const span = (p, from, to) => {
  const t = clamp((p - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return mix(b, a, h) - k * h * (1 - h);
};

function field(p, w, h) {
  const unit = Math.min(w, h);
  const cx = w / 2;
  const flood = span(p, 0.55, 1);

  // the hanging drop: a tongue with a round tip that widens into the whole ceiling
  const hang = span(p, 0.03, 0.44);
  const tip = mix(mix(-unit * 0.12, unit * 0.36, hang), h * 0.62, flood);
  const half = mix(mix(unit * 0.045, unit * 0.085, hang), w * 0.6, flood * flood);
  const round = Math.min(half, unit * 0.24);
  const ceiling = -unit * 0.055;

  // the rising sheet: a meniscus with a crest in the middle and a slow ripple
  const rise = mix(span(p, 0, 0.8) * 0.6, 1, span(p, 0.66, 1));
  const base = mix(h + unit * 0.18, -unit * 0.24, rise);
  const crest = Math.sin(clamp(p / 0.92) * Math.PI) * unit * 0.2;
  const reach = Math.min(w * 0.2, unit * 0.34);
  const ripple = unit * 0.02 * (1 - p);
  const surface = (x) => {
    const near = (x - cx) / reach;
    const side = (Math.abs(x - cx) - w * 0.36) / (reach * 0.8);
    return base - crest * Math.exp(-near * near) - crest * 0.22 * Math.exp(-side * side)
      + Math.sin((x / unit) * 6 + p * 13) * ripple;
  };

  // a single bead that leaves the crest just before the two surfaces touch
  const leap = clamp((p - 0.3) / 0.16);
  const beadR = Math.sin(leap * Math.PI) * unit * 0.024;
  const beadY = mix(surface(cx), tip, leap * 0.85);

  const k = unit * 0.13;
  return (x, y) => {
    const qx = Math.abs(x - cx) - (half - round);
    const qy = Math.max(y - (tip - round), ceiling - y - unit);
    const drop = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - round;
    let d = smin(smin(y - ceiling, drop, k), surface(x) - y, k);
    if (beadR > 1) d = smin(d, Math.hypot(x - cx, y - beadY) - beadR, k * 0.5);
    return d;
  };
}

// Which pairs of cell edges (0 top, 1 right, 2 bottom, 3 left) the outline crosses, per corner case.
const CASES = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], null, [[0, 2]], [[3, 2]],
  [[2, 3]], [[2, 0]], null, [[2, 1]], [[1, 3]], [[1, 0]], [[0, 3]], []];

function trace(f, w, h, cell) {
  const pad = cell * 3;
  const nx = Math.ceil((w + pad * 2) / cell);
  const ny = Math.ceil((h + pad * 2) / cell);
  const row = nx + 1;
  const v = new Float64Array(row * (ny + 1));
  for (let j = 0; j <= ny; j += 1) {
    for (let i = 0; i <= nx; i += 1) {
      // the outermost samples are always empty, so every outline closes outside the frame
      const edge = i === 0 || j === 0 || i === nx || j === ny;
      v[j * row + i] = edge ? 1 : f(i * cell - pad, j * cell - pad) || -1e-3;
    }
  }
  const points = new Map();
  const links = new Map();
  const cross = (i, j, down) => {
    const id = (j * row + i) * 2 + down;
    if (!points.has(id)) {
      const a = v[j * row + i];
      const b = down ? v[(j + 1) * row + i] : v[j * row + i + 1];
      const t = a / (a - b);
      points.set(id, down ? [i * cell - pad, (j + t) * cell - pad] : [(i + t) * cell - pad, j * cell - pad]);
    }
    return id;
  };
  const link = (a, b) => {
    (links.get(a) ?? links.set(a, []).get(a)).push(b);
    (links.get(b) ?? links.set(b, []).get(b)).push(a);
  };
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const tl = v[j * row + i];
      const tr = v[j * row + i + 1];
      const br = v[(j + 1) * row + i + 1];
      const bl = v[(j + 1) * row + i];
      const code = (tl < 0 ? 1 : 0) | (tr < 0 ? 2 : 0) | (br < 0 ? 4 : 0) | (bl < 0 ? 8 : 0);
      if (code === 0 || code === 15) continue;
      let pairs = CASES[code];
      if (!pairs) {
        const joined = tl + tr + br + bl < 0;
        pairs = (code === 5) === joined ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
      }
      const edge = (e) => (e === 0 ? cross(i, j, 0) : e === 1 ? cross(i + 1, j, 1) : e === 2 ? cross(i, j + 1, 0) : cross(i, j, 1));
      for (const [a, b] of pairs) link(edge(a), edge(b));
    }
  }
  const loops = [];
  const seen = new Set();
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let prev = -1;
    let at = start;
    while (!seen.has(at)) {
      seen.add(at);
      loop.push(points.get(at));
      const [a, b] = links.get(at);
      const next = a === prev ? b : a;
      prev = at;
      at = next;
    }
    loops.push(loop);
  }
  return loops;
}

const n = (value) => Math.round(value * 10) / 10;

/**
 * An SVG path for a w×h frame at progress p (0 = nothing, 1 = covered). Fill it with the
 * even-odd rule: `clip-path: path(evenodd, "…")`.
 */
export function liquid(p, w, h, { flip = false } = {}) {
  if (p <= 0) return '';
  const Y = flip ? (y) => n(h - y) : n;
  if (p >= 0.999) return `M-2 -2H${w + 2}V${h + 2}H-2Z`;
  const cell = Math.max(6, Math.min(16, Math.max(w, h) / 110));
  let d = '';
  for (const loop of trace(field(p, w, h), w, h, cell)) {
    const last = loop[loop.length - 1];
    d += `M${n((last[0] + loop[0][0]) / 2)} ${Y((last[1] + loop[0][1]) / 2)}`;
    for (let i = 0; i < loop.length; i += 1) {
      const [x, y] = loop[i];
      const [nextX, nextY] = loop[(i + 1) % loop.length];
      d += `Q${n(x)} ${Y(y)} ${n((x + nextX) / 2)} ${Y((y + nextY) / 2)}`;
    }
    d += 'Z';
  }
  return d;
}
