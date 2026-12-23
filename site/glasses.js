// A pair of smart glasses, modelled in millimetres and drawn with one small WebGL program each for the
// night, the frame and the lenses. We stand on the wearer's side, because that is where an answer is
// read. The lens writes alpha, so at the end it becomes a real opening onto the page behind the canvas.
//
// x is right, y is up, z points from the glasses toward the wearer. Nothing here knows about scrolling:
// it draws the view it is given.
const LENS_W = 51; // the lens opening
const EYE = 34.6; // from the middle of the bridge to the middle of a lens
export const WIDTH = 148; // across the whole front

// ---------- shapes ----------
/** A closed curve through the neighbourhood of a few control points (a uniform cubic B-spline). */
function curve(points, count) {
  const n = points.length;
  return Array.from({ length: count }, (_, k) => {
    const u = (k / count) * n;
    const i = Math.floor(u);
    const t = u - i;
    const w = [(1 - t) ** 3, 3 * t ** 3 - 6 * t ** 2 + 4, -3 * t ** 3 + 3 * t ** 2 + 3 * t + 1, t ** 3];
    return [0, 1].map((axis) => w.reduce((sum, v, j) => sum + v * points[(i + j + n - 1) % n][axis], 0) / 6);
  });
}
// The right eye, from the middle of its lens: outer side +x, nose side -x. Both lists run clockwise from
// the top of the nose side and pair up, so the rim can be skinned between them.
const INNER = [[-25, 15.6], [-17, 18.9], [-5, 19.6], [8, 20], [19, 20.2], [26, 18.6], [27.8, 12], [27, 4], [25, -5], [21.4, -13.6], [13, -19.8], [1, -21], [-11, -20], [-20, -13.8], [-24.4, -4.5], [-26, 2.5], [-26.6, 5.6], [-26.7, 8], [-26.6, 10.4], [-26.2, 13]];
const OUTER = [[-34, 14.7], [-26, 19.2], [-9, 25.4], [8, 26], [21, 26.6], [33.6, 26.6], [43, 21.6], [35.6, 8.5], [31, -5], [26.6, -15.4], [15.8, -24.4], [1, -25.8], [-13, -24.6], [-24.4, -16], [-28.8, -5.6], [-32.4, 2.8], [-36.6, 4.6], [-42, 4.6], [-42, 14.6], [-37.4, 14.6]];
const AROUND = 160;

const inner = curve(INNER, AROUND);
const outer = curve(OUTER, AROUND);
export const lensOutline = inner;
const wrap = (x) => x * x * 0.00135; // the front follows the face a little
const smooth = (t) => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v); };

/** Collects triangles as [x y z, nx ny nz, material, shade]. */
function solid() {
  const at = [];
  const index = [];
  return {
    at, index,
    /** Skins rows of points into a surface with smooth normals. */
    skin(rows, material, { closeRows = false, closeCols = false, shade = () => 1, flat = null } = {}) {
      const R = rows.length;
      const C = rows[0].length;
      const base = at.length;
      const normals = rows.map((row) => row.map(() => [0, 0, 0]));
      const faces = [];
      for (let r = 0; r < (closeRows ? R : R - 1); r += 1) {
        for (let c = 0; c < (closeCols ? C : C - 1); c += 1) {
          const quad = [[r, c], [(r + 1) % R, c], [(r + 1) % R, (c + 1) % C], [r, (c + 1) % C]];
          const [a, b, d, e] = quad.map(([i, j]) => rows[i][j]);
          const u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
          const v = [e[0] - b[0], e[1] - b[1], e[2] - b[2]];
          const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          for (const [i, j] of quad) for (let k = 0; k < 3; k += 1) normals[i][j][k] += n[k];
          const id = quad.map(([i, j]) => base + i * C + j);
          faces.push(id[0], id[1], id[2], id[0], id[2], id[3]);
        }
      }
      rows.forEach((row, r) => row.forEach((p, c) => {
        const n = flat?.(p, normals[r][c]) ?? normals[r][c];
        const len = Math.hypot(...n) || 1;
        at.push([...p, n[0] / len, n[1] / len, n[2] / len, material, shade(p, r, c)]);
      }));
      index.push(...faces);
    },
    /** A rounded block, from pebble (power 2) to box (power 6). */
    block([x, y, z], [a, b, c], power, material, { tilt = 0, lean = 0, shade = 1 } = {}) {
      const e = 2 / power;
      const bend = (v) => Math.sign(v) * Math.abs(v) ** e;
      const rows = [];
      for (let i = 0; i <= 14; i += 1) {
        const p = (i / 14 - 0.5) * Math.PI;
        const row = [];
        for (let j = 0; j < 24; j += 1) {
          const q = (j / 24) * Math.PI * 2;
          const v = [a * bend(Math.cos(p)) * bend(Math.cos(q)), b * bend(Math.cos(p)) * bend(Math.sin(q)), c * bend(Math.sin(p))];
          const s = [v[0] * Math.cos(lean) + v[2] * Math.sin(lean), v[1], v[2] * Math.cos(lean) - v[0] * Math.sin(lean)];
          row.push([x + s[0] * Math.cos(tilt) - s[1] * Math.sin(tilt), y + s[0] * Math.sin(tilt) + s[1] * Math.cos(tilt), z + s[2]]);
        }
        rows.push(row);
      }
      this.skin(rows, material, { closeCols: true, shade: () => shade });
    },
  };
}

/** The frame: rims and bridge, temples, nose pads and hinges. */
function frame() {
  const mesh = solid();
  for (const side of [1, -1]) {
    // rim: a rounded section swept round the lens; at the bridge it runs flat into its mirror image
    const rows = inner.map((p, i) => {
      const mid = outer[i][1] > 9 ? 15 : 4.4; // the bridge runs level through the middle, above and below
      const q = [Math.max(outer[i][0], -EYE), mid + (outer[i][1] - mid) * smooth((outer[i][0] + EYE + 1) / 8)];
      const free = smooth((outer[i][0] + EYE) / 6); // 0 where the two halves meet
      const d = [q[0] - p[0], q[1] - p[1]];
      const w = Math.hypot(...d);
      const corner = smooth((p[0] - 8) / 18) * smooth((p[1] + 2) / 16); // the end piece is deeper
      const back = 2.5 + corner * 2.4;
      const front = -2.9;
      const section = [];
      const round = (cx, cz, rx, rz, from) => {
        for (let k = 0; k <= 6; k += 1) {
          const t = from + (k / 6) * (Math.PI / 2);
          section.push([cx + Math.cos(t) * rx, cz + Math.sin(t) * rz]);
        }
      };
      const ri = 1.15;
      const ro = 2.1 * free;
      round(ri, front + ri, ri, ri, Math.PI); // lens side, front
      round(w - ro, front + ro, ro, ro, Math.PI * 1.5); // outside, front
      round(w - ro, back - ro, ro, ro, 0); // outside, back
      for (const t of [0.8, 0.6, 0.4, 0.2]) section.push([ri + (w - ro - ri) * t, back + Math.sin(t * Math.PI) * 0.55 * free]); // a slight crown, to carry light
      round(ri, back - ri, ri, ri, Math.PI / 2); // lens side, back
      return section.map(([u, z]) => {
        const x = p[0] + (d[0] * u) / w + EYE;
        return [side * x, p[1] + (d[1] * u) / w, z + wrap(x)];
      });
    });
    if (side < 0) for (const row of rows) row.reverse();
    mesh.skin(rows, 0, { closeRows: true, closeCols: true, flat: (p, n) => (Math.abs(p[0]) < 0.02 ? [0, n[1], n[2]] : null) });

    // temple: a deep bar with the electronics in it, slimming toward a tip that drops behind the ear
    const bar = [];
    const L = 142;
    for (let i = 0; i <= 56; i += 1) {
      const t = i / 56;
      const z = 6 + t * L;
      const fall = Math.max(0, (t - 0.66) / 0.34);
      const tall = 7.4 - 2.9 * smooth((t - 0.32) / 0.34) - 0.5 * smooth((t - 0.8) / 0.2);
      const cap = i > 51 ? Math.sqrt(Math.max(0.0004, 1 - ((i - 51) / 5) ** 2)) : 1;
      const thick = 2.7 - 0.7 * smooth((t - 0.45) / 0.3);
      const cx = 70.6 - 5 * t * t;
      const cy = 15 - 1.4 * t - fall ** 1.7 * 24;
      // the section stays square to the bar as it bends down, so the tip is round and not sheared
      const turn = Math.atan2(-1.4 - (fall ** 0.7 * 24 * 1.7) / 0.34, L);
      const row = [];
      for (let j = 0; j < 28; j += 1) {
        const a = (j / 28) * Math.PI * 2;
        const bend = (v) => Math.sign(v) * Math.abs(v) ** 0.6;
        const high = tall * cap * bend(Math.sin(a));
        row.push([side * (cx + thick * cap * bend(Math.cos(a))), cy + high * Math.cos(turn), z - high * Math.sin(turn) + wrap(cx) - 2]);
      }
      bar.push(side > 0 ? row : row.reverse());
    }
    mesh.skin(bar, 0, { closeCols: true, shade: (p) => 0.62 + 0.38 * smooth((p[2] - 8) / 16) });
    // the join between front and temple, its pin, and the speaker slot over the ear
    mesh.block([side * 67.4, 15, 12.2], [1.1, 4.6, 2.6], 5, 1, { shade: 0.85 });
    mesh.block([side * 66.7, 15, 12.6], [0.9, 5.2, 0.9], 2.6, 1);
    mesh.block([side * 67, 11.4, 66], [0.5, 0.6, 7], 3.4, 2);
    // nose pad: part of the frame, softened
    mesh.block([side * (EYE - 26.9), -6.4, 3.4], [1.9, 6.2, 3], 2.2, 0, { tilt: side * 0.26, lean: side * -0.45 });
  }
  return mesh;
}

/** Both lenses, slightly domed. The last two numbers are the distance from the middle and the eye. */
function glass() {
  const mesh = solid();
  for (const side of [1, -1]) {
    const rows = [];
    for (let i = 0; i <= 14; i += 1) {
      const r = 1.012 * (i / 14) ** 0.8;
      rows.push(inner.map((p) => {
        const x = p[0] * r + EYE;
        return [side * x, p[1] * r, wrap(x) - 0.4 - 1.7 * (1 - r * r)];
      }));
      if (side < 0) rows[i].reverse();
    }
    mesh.skin(rows, side, { closeCols: true, shade: (p, r) => 1.012 * (r / 14) ** 0.8 });
  }
  return mesh;
}

// ---------- light ----------
const COMMON = `
precision highp float;
uniform vec2 res;
uniform float clear, glint;
uniform vec3 eye;

float hash(vec2 q) { q = fract(q * vec2(123.34, 456.21)); q += dot(q, q + 45.32); return fract(q.x * q.y); }
vec3 glow(vec3 under, vec2 px, vec2 at, vec2 size, vec3 tint) {
  float t = length((px - at) / size) / 0.7;
  return mix(under, tint, 0.34 * max(0.0, 1.0 - t));
}
// The night the story plays in. It must match .story-night in story.css, so one can hand over to the other.
vec3 night(vec2 frag) {
  vec2 px = vec2(frag.x, res.y - frag.y);
  vec2 dir = vec2(0.17365, 0.98481);
  float len = abs(res.x * dir.x) + abs(res.y * dir.y);
  float t = dot(px - res * 0.5, dir) / len + 0.5;
  vec3 a = vec3(0.0353, 0.0588, 0.1647), b = vec3(0.0824, 0.1255, 0.3137), c = vec3(0.1882, 0.1608, 0.3686);
  vec3 col = t < 0.52 ? mix(a, b, clamp((t - 0.06) / 0.46, 0.0, 1.0)) : mix(b, c, clamp((t - 0.52) / 0.48, 0.0, 1.0));
  float big = max(res.x, res.y);
  col = glow(col, px, res * vec2(0.84, 1.08), big * vec2(0.7, 0.46), vec3(1.0, 0.561, 0.745));
  col = glow(col, px, res * vec2(0.22, 0.24), big * vec2(0.7, 0.5), vec3(0.471, 0.549, 1.0));
  return col;
}
float panel(vec3 r, vec3 toward, vec3 across, vec2 half_, float soft) { // a soft box, seen in a reflection
  float d = dot(r, toward);
  if (d <= 0.0) return 0.0;
  vec3 up = cross(toward, across);
  vec2 q = abs(vec2(dot(r, across), dot(r, up)) / d) - half_;
  return smoothstep(soft, -soft, max(q.x, q.y));
}
vec3 studio(vec3 r) { // blue hour above, rose along the horizon, and three soft boxes
  vec3 col = mix(vec3(0.045, 0.05, 0.14), vec3(0.24, 0.31, 0.62), smoothstep(-0.35, 0.95, r.y));
  col += vec3(0.9, 0.42, 0.62) * exp(-pow(r.y * 3.2 + 0.25, 2.0)) * 0.26;
  col += vec3(0.86, 0.92, 1.0) * panel(r, normalize(vec3(-0.25, 0.86, 0.5)), vec3(1.0, 0.0, 0.0), vec2(0.95, 0.24), 0.1) * 1.5;
  col += vec3(1.0, 0.66, 0.8) * panel(r, normalize(vec3(0.92, 0.1, 0.4)), normalize(vec3(-0.4, 0.0, 0.92)), vec2(0.16, 0.9), 0.1) * 1.0;
  col += vec3(0.6, 0.76, 1.0) * panel(r, normalize(vec3(-0.94, 0.06, 0.32)), normalize(vec3(0.32, 0.0, 0.94)), vec2(0.18, 0.9), 0.1) * 1.05;
  return col;
}
vec3 dither(vec3 c) { return c + (hash(gl_FragCoord.xy * 0.37) - 0.5) / 180.0; } // no banding in the dark
`;
const PLACE = `
attribute vec3 p, n;
attribute vec2 m;
uniform vec3 eye, right, up, ahead;
uniform vec4 view; // focal length over half the frame (x, y), then where the target sits
varying vec3 vp, vn;
varying vec2 vm;
void main() {
  vec3 d = p - eye;
  float z = dot(ahead, d);
  vp = p; vn = n; vm = m;
  gl_Position = vec4(dot(right, d) * view.x + z * view.z, dot(up, d) * view.y + z * view.w, z * 1.0016 - 3.2, z);
}`;
const NIGHT = `${COMMON}
void main() { gl_FragColor = vec4(dither(night(gl_FragCoord.xy)), 1.0); }`;
const FRAME = `${COMMON}
varying vec3 vp, vn;
varying vec2 vm;
void main() {
  vec3 n = normalize(vn);
  vec3 v = normalize(eye - vp);
  if (dot(n, v) < 0.0) n = -n;
  vec3 r = reflect(-v, n);
  float facing = clamp(dot(n, v), 0.0, 1.0);
  float edge = pow(1.0 - facing, 4.0);
  vec3 sky = studio(r);
  vec3 col;
  if (vm.x < 0.5) { // polished acetate: ink blue, a little light held inside it
    float top = 0.5 + 0.5 * n.y;
    vec3 body = mix(vec3(0.05, 0.055, 0.15), vec3(0.125, 0.16, 0.37), top);
    body += vec3(0.32, 0.14, 0.3) * pow(1.0 - facing, 2.0) * (1.0 - top) * 0.7;
    col = body * (0.55 + 0.45 * clamp(n.z, 0.0, 1.0)) + sky * (0.1 + 0.9 * edge) + max(sky - 0.75, 0.0) * 0.42;
    // the wide window behind us, sliding over the crowned faces
    col += vec3(0.42, 0.52, 0.92) * smoothstep(0.93, 1.0, dot(r, normalize(vec3(-0.2, 0.3, 0.92)))) * 0.15;
  } else if (vm.x < 1.5) { // brushed metal
    col = sky * vec3(0.8, 0.84, 1.0) * 0.95 + 0.05;
  } else col = vec3(0.012, 0.014, 0.04) + sky * 0.05; // an opening
  col *= vm.y;
  gl_FragColor = vec4(dither(col), 1.0);
}`;
const GLASS = `${COMMON}
varying vec3 vp, vn;
varying vec2 vm; // which eye, distance from the middle
void main() {
  vec3 n = normalize(vn);
  vec3 v = normalize(eye - vp);
  if (dot(n, v) < 0.0) n = -n;
  float facing = clamp(dot(n, v), 0.0, 1.0);
  vec3 sky = studio(reflect(-v, n));
  float edge = smoothstep(0.86, 1.0, vm.y);
  float rim = smoothstep(0.955, 1.0, vm.y);

  // the night seen through a light tint, deeper toward the brow
  vec3 behind = night(gl_FragCoord.xy);
  float brow = smoothstep(-22.0, 24.0, vp.y);
  vec3 tint = mix(vec3(0.8, 0.8, 0.92), vec3(0.42, 0.46, 0.68), brow);
  vec3 through = mix(behind, behind * tint, glint);

  // where the display sits: a faint, soft-edged field of light in the right lens only
  vec2 q = abs((vp.xy - vec2(${EYE.toFixed(1)}, 0.0)) / vec2(19.5, 15.0));
  float field = vm.x > 0.0 ? smoothstep(1.15, 0.0, length(pow(q, vec2(2.4)))) : 0.0;
  through += vec3(0.2, 0.26, 0.6) * field * 0.2 * glint;

  // the coating: a broad sweep of sky, blue into rose, and a bright line where the glass meets the rim
  float sweep = dot(vp.xy - vec2(vm.x * ${EYE.toFixed(1)}, 0.0), vec2(0.62, 0.78)) + (eye.x - vm.x * ${EYE.toFixed(1)}) * 0.05;
  float band = smoothstep(3.0, 9.0, sweep) * smoothstep(24.0, 15.0, sweep) + smoothstep(-6.0, -4.0, sweep) * smoothstep(1.0, -1.0, sweep) * 0.55;
  vec3 coat = mix(vec3(0.42, 0.56, 1.0), vec3(1.0, 0.56, 0.76), smoothstep(-14.0, 20.0, vp.x - vm.x * ${EYE.toFixed(1)}));
  vec3 shine = coat * band * 0.085 + sky * (0.03 + 0.5 * pow(1.0 - facing, 3.0));
  shine += mix(vec3(0.5, 0.66, 1.0), vec3(1.0, 0.62, 0.78), smoothstep(-16.0, 16.0, vp.x - vm.x * ${EYE.toFixed(1)} - vp.y)) * (edge * 0.12 + rim * 0.5);
  shine *= glint;

  float open = clear * (1.0 - edge * 0.25 * (1.0 - clear));
  float a = 1.0 - open;
  gl_FragColor = vec4(dither(through) * a + shine * (1.0 - 0.75 * clear), clamp(a + (edge * 0.1 + rim * 0.3) * glint * clear, 0.0, 1.0));
}`;

// ---------- drawing ----------
/** Prepares the glasses on a canvas. Returns null where WebGL is missing. */
export function glasses(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  let kit = null;

  function build() {
    const program = (vertex, fragment) => {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      ['p', 'n', 'm'].forEach((name, i) => gl.bindAttribLocation(p, i, name));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      const u = {};
      for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i -= 1) {
        const { name } = gl.getActiveUniform(p, i);
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    const upload = (mesh) => {
      const vertices = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.at.flat()), gl.STATIC_DRAW);
      const faces = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.index), gl.STATIC_DRAW);
      return { vertices, faces, count: mesh.index.length };
    };
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0.999, 3, -1, 0.999, -1, 3, 0.999]), gl.STATIC_DRAW);
    kit = {
      night: program('attribute vec3 p; void main() { gl_Position = vec4(p, 1.0); }', NIGHT),
      frame: program(PLACE, FRAME), glass: program(PLACE, GLASS),
      quad, body: upload(frame()), lenses: upload(glass()),
    };
    gl.enable(gl.DEPTH_TEST);
  }
  try { build(); } catch (error) {
    console.warn('Glasses unavailable:', error.message);
    return null;
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); kit = null; });
  canvas.addEventListener('webglcontextrestored', () => { try { build(); api.onready?.(); } catch { kit = null; } });

  let cam = null;
  const api = {
    get ready() { return Boolean(kit); },
    onready: null,

    /**
     * Points the camera. `lens` is how wide one lens would be on screen, in CSS pixels, seen straight on.
     * `at` is what we look at (mm), and `x`, `y` where that lands in the frame (0 to 1).
     */
    look({ w, h, lens, at, yaw, pitch, x = 0.5, y = 0.5 }) {
      const focal = 2.4 * Math.max(w, h);
      const far = (LENS_W * focal) / lens;
      const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
      const eye = at.map((v, i) => v + back[i] * far);
      const ahead = back.map((v) => -v);
      const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const up = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
      cam = { w, h, focal, eye, ahead, right, up, x, y };
      return cam;
    },
    /** Where a point on the glasses lands, in CSS pixels. */
    project(p) {
      const d = p.map((v, i) => v - cam.eye[i]);
      const dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
      const z = dot(cam.ahead);
      return [cam.w * cam.x + (dot(cam.right) / z) * cam.focal, cam.h * cam.y - (dot(cam.up) / z) * cam.focal];
    },
    /** `clear` opens the lens onto the page; `glint` fades the tint and reflections. */
    draw({ clear = 0, glint = 1 } = {}) {
      if (!kit || !cam) return;
      const { w, h } = cam;
      const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.4e6 / (w * h)));
      const W = Math.round(w * scale);
      const H = Math.round(h * scale);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      gl.viewport(0, 0, W, H);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const use = ({ p, u }) => {
        gl.useProgram(p);
        gl.uniform2f(u.res, W, H);
        if (u.clear) gl.uniform1f(u.clear, clear);
        if (u.glint) gl.uniform1f(u.glint, glint);
        for (const name of ['eye', 'right', 'up', 'ahead']) if (u[name]) gl.uniform3fv(u[name], cam[name]);
        if (u.view) gl.uniform4f(u.view, (cam.focal * 2) / w, (cam.focal * 2) / h, cam.x * 2 - 1, 1 - cam.y * 2);
      };
      const mesh = (part) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, part.vertices);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.faces);
        [3, 3, 2].forEach((size, i) => {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, [0, 12, 24][i]);
        });
        gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
      };
      use(kit.night);
      gl.disableVertexAttribArray(1);
      gl.disableVertexAttribArray(2);
      gl.enableVertexAttribArray(0);
      gl.bindBuffer(gl.ARRAY_BUFFER, kit.quad);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      use(kit.frame);
      mesh(kit.body);
      use(kit.glass);
      mesh(kit.lenses);
    },
  };
  return api;
}
export { EYE, LENS_W };
