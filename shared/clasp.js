// A band clasp floating in the sky, raymarched in one fragment shader. Its polished metal reflects the
// same photograph that sits behind the page, with a thin-film shift from blue to pink. It turns toward
// the pointer and catches a highlight as the pointer nears, then settles back. Drag or use arrow keys.
// No WebGL, or reduced motion, degrades to nothing or to a single still frame.
import { motion, spring } from './fx.js';

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

const FRAG = `
precision highp float;
uniform vec2 size;
uniform float yaw, pitch, wake;
uniform vec2 look;
uniform sampler2D sky;

mat3 turn(float y, float x) {
  float cy = cos(y), sy = sin(y), cx = cos(x), sx = sin(x);
  return mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
}
float box(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
const float R = 1.12;
// x = distance, y = material: 0 band, 1 clasp metal, 2 pearl inlay
vec2 map(vec3 p) {
  vec2 ring = vec2(length(p.xz * vec2(1.0, 1.12)) - R, p.y);
  vec2 q = abs(ring) - vec2(0.055, 0.21) + 0.045;
  float band = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.045;

  vec3 c = p - vec3(0.0, 0.0, R / 1.12 + 0.045);
  c.z += c.x * c.x * 0.36; // the clasp follows the curve of the wrist
  float body = box(c, vec3(0.5, 0.285, 0.115), 0.11);
  float seam = abs(c.x - 0.2) - 0.008;
  body = max(body, -max(seam, -(c.z - 0.07)));
  float well = length(max(abs(c.xy - vec2(-0.12, 0.0)) - vec2(0.13, 0.0), 0.0)) - 0.085;
  body = max(body, -max(well, -(c.z - 0.085)));
  float pearl = max(well + 0.022, abs(c.z - 0.08) - 0.028) - 0.008;

  vec2 res = vec2(band, 0.0);
  if (body < res.x) res = vec2(body, 1.0);
  if (pearl < res.x) res = vec2(pearl, 2.0);
  return res;
}
vec3 normal(vec3 p) {
  const vec2 e = vec2(0.0015, -0.0015);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}
// The studio around the object: the sky photograph, a warm horizon and two soft boxes.
vec3 env(vec3 r) {
  vec2 uv = vec2(0.5 + atan(r.x, r.z) * 0.22, 0.52 - r.y * 0.46);
  vec3 col = pow(texture2D(sky, uv).rgb, vec3(1.15)) * 1.12;
  col = mix(col, vec3(0.09, 0.07, 0.2), smoothstep(-0.05, -0.75, r.y));
  col += vec3(0.95, 0.66, 0.86) * exp(-pow(r.y * 5.0 + 0.35, 2.0)) * 0.35;
  col += vec3(1.0, 0.96, 0.98) * smoothstep(0.93, 0.99, dot(r, normalize(vec3(-0.5, 0.75, 0.45)))) * 1.5;
  col += vec3(0.75, 0.85, 1.0) * smoothstep(0.95, 0.995, dot(r, normalize(vec3(0.8, 0.2, 0.55)))) * 1.1;
  // a soft lamp on the side the pointer is on; brighter the closer it comes
  col += vec3(0.82, 0.9, 1.0) * smoothstep(0.9, 0.998, dot(r, normalize(vec3(look.x * 0.9, -look.y * 0.9, 0.62)))) * wake * 1.35;
  return col;
}
vec3 film(float t) { // thin-film colors held to blue, violet, rose and ice
  vec3 a = vec3(0.52, 0.68, 1.0), b = vec3(0.76, 0.6, 1.0), c = vec3(1.0, 0.58, 0.78), d = vec3(0.66, 0.9, 1.0);
  t = fract(t) * 4.0;
  if (t < 1.0) return mix(a, b, t);
  if (t < 2.0) return mix(b, c, t - 1.0);
  if (t < 3.0) return mix(c, d, t - 2.0);
  return mix(d, a, t - 3.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - size) / min(size.x, size.y);
  mat3 m = turn(yaw, pitch);
  vec3 ro = m * vec3(0.0, 0.0, 4.6);
  vec3 rd = m * normalize(vec3(uv * 0.335, -1.0));
  float pixel = 0.67 / min(size.x, size.y);

  // only march where the ray meets the bounding sphere
  float b = dot(ro, rd), h = b * b - (dot(ro, ro) - 2.4);
  if (h < 0.0) { gl_FragColor = vec4(0.0); return; }
  float t = -b - sqrt(h), end = -b + sqrt(h);
  float near = 1e5, nearT = t;
  vec2 hit = vec2(-1.0);
  for (int i = 0; i < 90; i++) {
    vec2 d = map(ro + rd * t);
    float cover = d.x / (t * pixel);
    if (cover < near) { near = cover; nearT = t; }
    if (d.x < 0.0006) { hit = vec2(t, d.y); break; }
    t += d.x * 0.82;
    if (t > end) break;
  }
  // soft edges; the far side of the loop falls out of focus, like a shallow lens
  float far = max(0.0, nearT - 4.0);
  float soft = 1.3 + far * 5.5;
  float alpha = hit.x > 0.0 ? 1.0 : 1.0 - smoothstep(0.0, soft, near);
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }

  float th = hit.x > 0.0 ? hit.x : nearT;
  float mat = hit.x > 0.0 ? hit.y : map(ro + rd * nearT).y;
  vec3 p = ro + rd * th;
  vec3 n = normal(p);
  vec3 r = reflect(rd, n);
  float facing = clamp(dot(n, -rd), 0.0, 1.0);
  float fres = pow(1.0 - facing, 3.0);
  float ao = clamp(map(p + n * 0.12).x / 0.12, 0.25, 1.0);
  vec3 key = normalize(vec3(-0.5, 0.75, 0.45));
  vec3 col;
  if (mat < 0.5) { // woven band: deep indigo, with sky light catching the edges
    float around = atan(p.x, p.z);
    float weave = sin(around * 150.0 + p.y * 70.0) * sin(around * 150.0 - p.y * 70.0);
    col = vec3(0.075, 0.068, 0.17) * (0.7 + 0.6 * max(dot(n, key), 0.0)) * (1.0 + weave * 0.22);
    col += film(facing * 0.8 + p.y * 0.6 + 0.1) * fres * 0.62;
    col += env(r) * (0.05 + fres * 0.3);
  } else if (mat < 1.5) { // polished metal
    vec3 tint = film(facing * 0.95 + p.x * 0.34 + p.y * 0.2 + yaw * 0.35);
    col = env(r) * mix(vec3(0.9, 0.91, 1.0), tint * 1.36, 0.58 + wake * 0.2);
    col += tint * (fres * (0.75 + wake * 0.3) + 0.08);
    col += pow(max(dot(r, key), 0.0), 60.0) * 1.2;
    if (abs(n.x) > 0.6 && p.x > 0.1) col *= 0.55;
  } else { // pearl inlay
    vec3 tint = film(n.x * 0.9 + n.y * 0.7 + yaw * 0.6 + 0.35);
    col = mix(vec3(0.94, 0.92, 1.0), tint, 0.62) * (0.72 + 0.34 * max(dot(n, key), 0.0));
    col += env(r) * 0.22 + pow(max(dot(r, key), 0.0), 40.0) * 0.8;
  }
  col *= ao;
  col = mix(col, col * 0.7 + vec3(0.28, 0.26, 0.55) * 0.3, clamp(far * 0.6, 0.0, 0.7)); // haze with distance
  col = col / (1.0 + col * 0.16) * 1.1;
  gl_FragColor = vec4(col * alpha, alpha);
}`;

export function mountClasp(canvas, { sky = 'shared/sky/blue-hour.webp' } = {}) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = gl.createProgram();
  try {
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
  } catch (error) {
    console.warn('Clasp shader unavailable:', error.message);
    return null;
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const uniform = Object.fromEntries(['size', 'yaw', 'pitch', 'wake', 'look'].map((n) => [n, gl.getUniformLocation(program, n)]));

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([110, 130, 210]));
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

  let visible = false;
  let raf = 0;
  let drag = null;
  let turned = { yaw: 0.52, pitch: -0.42 }; // the resting three-quarter view
  const rest = { ...turned };
  const pose = { yaw: turned.yaw, pitch: turned.pitch, wake: 0, lookX: 0, lookY: 0 };
  const springs = Object.fromEntries(Object.keys(pose).map((k) => [k, spring((v) => { pose[k] = v; if (!motion.on || motion.resting) draw(); }, { stiffness: 60, damping: 13, value: pose[k] })]));

  let scrolled = 0; // extra turn from scrolling the page

  function draw() {
    const time = motion.time();
    const scale = Math.min(devicePixelRatio || 1, 1.6);
    const w = Math.round(canvas.clientWidth * scale);
    const h = Math.round(canvas.clientHeight * scale);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    const sway = motion.on ? Math.sin(time / 2600) * 0.16 : 0;
    gl.uniform2f(uniform.size, w, h);
    gl.uniform1f(uniform.yaw, pose.yaw + sway + scrolled * 1.7);
    gl.uniform1f(uniform.pitch, pose.pitch + (motion.on ? Math.sin(time / 3400) * 0.05 : 0) + scrolled * 0.45);
    gl.uniform1f(uniform.wake, pose.wake);
    gl.uniform2f(uniform.look, pose.lookX, pose.lookY);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.dataset.drawn = '1';
  }
  const loop = () => { raf = 0; draw(); play(); };
  const play = () => { if (!raf && visible && !document.hidden && motion.on && !motion.resting) raf = requestAnimationFrame(loop); };
  const refresh = () => { if (motion.on && !motion.resting) play(); else draw(); };
  const turnWithScroll = (value) => {
    if (value === scrolled || calm.matches) return;
    scrolled = value;
    if (!motion.on && visible) draw();
  };

  const image = new Image();
  image.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    refresh();
  };
  image.src = sky;

  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; refresh(); }).observe(canvas);
  new ResizeObserver(refresh).observe(canvas);
  document.addEventListener('visibilitychange', play);
  document.addEventListener('curlew:motion', refresh);
  document.addEventListener('curlew:rest', play);

  const aim = (values) => { for (const [k, v] of Object.entries(values)) springs[k][calm.matches ? 'jump' : 'set'](v); };
  const within = (v) => Math.max(-1, Math.min(1, v));
  let idle = 0;
  const settle = () => { clearTimeout(idle); if (!drag) aim({ yaw: turned.yaw, pitch: turned.pitch, wake: 0, lookX: 0, lookY: 0 }); };

  addEventListener('pointermove', (e) => {
    if (calm.matches || !visible) return;
    if (drag) {
      turned = { yaw: drag.yaw - (e.clientX - drag.x) * 0.011, pitch: Math.max(-1.2, Math.min(0.5, drag.pitch - (e.clientY - drag.y) * 0.008)) };
      drag.speed = -(e.movementX || 0) * 0.011;
      aim({ yaw: turned.yaw, pitch: turned.pitch });
    } else if (e.pointerType === 'mouse' && motion.on) { // it turns to face the pointer
      const box = canvas.getBoundingClientRect();
      const x = e.clientX - box.left - box.width / 2;
      const y = e.clientY - box.top - box.height / 2;
      const dx = within(x / (innerWidth * 0.45));
      const dy = within(y / (innerHeight * 0.6));
      const near = Math.max(0, 1 - Math.hypot(x, y) / (box.width * 0.85));
      aim({ yaw: turned.yaw - dx * 0.62, pitch: turned.pitch - dy * 0.34, wake: Math.min(1, 0.2 + near * 1.2), lookX: dx, lookY: dy });
      clearTimeout(idle);
      idle = setTimeout(settle, 3500); // a still pointer is not asking for anything
    }
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', settle);
  addEventListener('blur', settle);

  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: pose.yaw, pitch: pose.pitch, speed: 0 };
    canvas.setPointerCapture(e.pointerId);
    aim({ wake: 1 });
  });
  const release = () => {
    if (!drag) return;
    turned.yaw += drag.speed * 14; // a flick carries it on
    drag = null;
    aim({ yaw: turned.yaw, wake: 0 });
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', `${canvas.getAttribute('aria-label')?.replace(/ Drag to turn it\.$/, '') ?? 'A wristband clasp.'} Drag or use the arrow keys to turn it; Home resets.`);
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [0.35, 0], ArrowRight: [-0.35, 0], ArrowUp: [0, 0.2], ArrowDown: [0, -0.2] }[e.key];
    if (!step && e.key !== 'Home') return;
    e.preventDefault();
    turned = step ? { yaw: turned.yaw + step[0], pitch: Math.max(-1.2, Math.min(0.5, turned.pitch + step[1])) } : { ...rest };
    aim({ yaw: turned.yaw, pitch: turned.pitch, wake: 1 });
    clearTimeout(idle);
    idle = setTimeout(() => aim({ wake: 0 }), 1200);
  });
  return { refresh, turn: turnWithScroll };
}
