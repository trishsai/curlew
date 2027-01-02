// Leaving the hero, you rise through a bank of evening cloud into the next section. The cloud is
// drawn from noise in a shader (no video, no image). With a mouse on a wide screen, the demo's step
// control also rides above it to become the story's thread. On touch screens it does not: a finger
// outruns a travelling control, and two copies of the same labels collide. Everything is a function
// of scroll position, so it runs backwards too.
import { motion } from './shared/fx.js';
import { BIRD } from './shared/loader.js';

const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ramp = (v, from, to) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

const VERTEX = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
// Cumulus is built from heaps of soft spheres at three sizes. Lighting each sphere by its surface
// direction is what gives the bank its volume: bright crowns, periwinkle undersides, a rose rim.
const FRAGMENT = (lite) => `
precision highp float;
uniform vec2 res;
uniform float p, time, night;

float hash(vec2 q) { q = fract(q * vec2(123.34, 456.21)); q += dot(q, q + 45.32); return fract(q.x * q.y); }
vec2 hash2(vec2 q) { float a = hash(q); return vec2(a, hash(q + a + 19.19)); }
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// One size of puff: a jittered grid of spheres, blended where they meet. xyz = surface direction, w = height.
vec4 puffs(vec2 x) {
  vec2 cell = floor(x), f = fract(x);
  vec3 normal = vec3(0.0);
  float total = 1e-4, height = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 seed = hash2(cell + g);
    vec2 d = f - g - seed;
    float r = 0.62 + 0.42 * hash(cell + g + 7.7);
    float z = sqrt(max(r * r - dot(d, d), 0.0));
    float weight = exp(z * 9.0) - 1.0;
    normal += weight * vec3(d, z) / r;
    height += weight * z;
    total += weight;
  }
  return vec4(normal / total, height / total);
}

// The bank at one depth. Returns how far inside it we are, and the surface direction there.
vec4 bank(vec2 uv, vec2 q, float size, float lag, float detail) {
  vec2 drift = vec2(time * 0.012 + lag * 9.0, -p * 0.42);
  vec2 wobble = vec2(noise(q * 7.0 + drift * 3.0), noise(q * 7.0 - drift * 3.0 + 5.0)) - 0.5;
  vec2 w = q + drift + wobble * 0.075;
  vec4 big = puffs(w * size);
  vec4 mid = puffs(w * size * 2.3 + 4.2);
  vec3 normal = big.xyz + mid.xyz * 0.62;
  float heap = big.w * 0.62 + mid.w * 0.3;
  if (detail > 0.5) {
    vec4 small = puffs(w * size * 5.1 + 9.4);
    normal += small.xyz * 0.3;
    heap += small.w * 0.12;
  }
  float top = mix(-0.55, 1.62, smoothstep(0.0, 0.56, p - lag));
  float under = mix(-0.95, 1.62, smoothstep(0.46, 1.0, p + lag * 0.5));
  float wisps = (noise(w * 19.0) - 0.5) * 0.09 + (noise(w * 47.0) - 0.5) * 0.04;
  float inside = min(top - uv.y, uv.y - under) + (heap - 0.56) * 0.95 + wisps;
  return vec4(normalize(normal + vec3(0.0, 0.0, 0.35)), inside);
}

void main() {
  vec2 uv = gl_FragCoord.xy / res;
  float aspect = res.x / res.y;
  vec2 q = vec2(uv.x * aspect, uv.y);
  if (aspect < 1.0) q *= 1.35;
  vec3 sun = normalize(vec3(-0.5, 0.72, 0.48));

  // cool white to periwinkle by day; blue-gray by night, dim enough for light text to sit on
  vec3 lit = mix(vec3(0.95, 0.97, 1.0), vec3(0.29, 0.36, 0.55), night);
  vec3 mid = mix(vec3(0.8, 0.85, 0.98), vec3(0.17, 0.22, 0.38), night);
  vec3 shade = mix(vec3(0.51, 0.6, 0.87), vec3(0.06, 0.09, 0.18), night);
  vec3 ember = mix(vec3(0.97, 0.76, 0.86), vec3(0.5, 0.32, 0.5), night);

  // far bank: smaller puffs, hazed toward the sky's blue
  vec4 far = bank(uv, q + vec2(3.1, 0.7), 2.9, 0.06, 0.0);
  float farCover = smoothstep(-0.03, 0.2, far.w);
  float farLight = clamp(dot(far.xyz, sun) * 0.75 + 0.3, 0.0, 1.0);
  vec3 haze = mix(shade, mid, farLight);
  haze = mix(haze, lit, smoothstep(0.55, 1.0, farLight) * 0.55);
  vec3 sum = haze * farCover;
  float alpha = farCover;

  // near bank
  vec4 near = bank(uv, q, 2.1, 0.0, ${lite ? '0.0' : '1.0'});
  float cover = smoothstep(-0.01, 0.13, near.w);
  if (cover > 0.001) {
    float light = clamp(dot(near.xyz, sun) * 1.08 + 0.12 + (noise(q * 2.2) - 0.5) * 0.42, 0.0, 1.0);
    vec3 body = mix(shade, mid, smoothstep(0.04, 0.5, light));
    body = mix(body, lit, smoothstep(0.42, 0.98, light));
    // thin edges catch the low sun; the heart of the bank settles into shadow
    float rim = (1.0 - smoothstep(0.0, 0.26, near.w)) * smoothstep(0.3, 0.8, light);
    body = mix(body, ember, rim * 0.75);
    body = mix(body, mid, smoothstep(0.35, 1.2, near.w) * 0.2);
    body += (noise(q * 38.0) - 0.5) * 0.022;
    sum = body * cover + sum * (1.0 - cover);
    alpha = cover + alpha * (1.0 - cover);
  }
  gl_FragColor = vec4(sum, alpha);
}`;

function sky(canvas, lite) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
  };
  const program = gl.createProgram();
  const vertex = compile(gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT(lite));
  if (!vertex || !fragment) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['res', 'p', 'time', 'night'].map((name) => [name, gl.getUniformLocation(program, name)]));
  return (p, time, night, quality) => {
    // Clouds are soft, so far fewer pixels look the same and cost much less.
    const scale = Math.min(lite ? 0.4 : 0.7, 900 / innerWidth) * quality;
    const w = Math.max(1, Math.round(canvas.clientWidth * scale));
    const h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(u.res, w, h);
    gl.uniform1f(u.p, p);
    gl.uniform1f(u.time, time);
    gl.uniform1f(u.night, night);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

export function cloudbreak({ hero, story, from, open }) {
  if (!hero || !story) return;
  const lite = (navigator.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4 || Boolean(navigator.connection?.saveData);
  const canvas = document.createElement('canvas');
  canvas.className = 'cloudbreak';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const draw = sky(canvas, lite);
  if (!draw) canvas.remove();

  // at the thickest point the mark writes itself into the cloud
  const mark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  mark.setAttribute('class', 'cloud-mark');
  mark.setAttribute('viewBox', '8 10 54 46');
  mark.setAttribute('aria-hidden', 'true');
  mark.innerHTML = BIRD; // a constant, not page or user text
  document.body.append(mark);

  // the control that travels: the demo's steps becoming the story's thread
  const flies = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 761px)');
  const touch = matchMedia('(pointer: coarse)');
  const rail = story.querySelector('.story-rail');
  const flyer = document.createElement('div');
  flyer.className = 'flyer';
  flyer.setAttribute('aria-hidden', 'true');
  flyer.append(...[...rail.querySelectorAll('button')].map((button) => {
    const chip = document.createElement('span');
    const label = document.createElement('b');
    label.textContent = button.querySelector('span').textContent;
    chip.append(button.querySelector('.node').cloneNode(true), label);
    return chip;
  }));
  document.body.append(flyer);

  const dusk = matchMedia('(prefers-color-scheme: dark)');
  const night = () => ((document.documentElement.dataset.theme ?? (dusk.matches ? 'dark' : 'light')) === 'dark' ? 1 : 0);
  const chips = [...flyer.children];
  let raf = 0;
  let began = 0;
  let before = 0;
  let pace = 16; // running average frame time while the cloud is up
  let quality = 1; // drops, once and for good, on a device that cannot keep up
  let eased = 0;
  let shown = 0; // the cloud eases toward the scroll position, so a hard flick still rolls through
  // compile and upload now, so the first scroll does not hitch
  if (draw) (window.requestIdleCallback ?? setTimeout)(() => draw(0.3, 0, night(), 1));

  function frame(now) {
    raf = 0;
    const clock = motion.time(now);
    began ||= clock;
    const live = motion.on && story.classList.contains('live') && !document.hidden;
    const vh = innerHeight;
    const storyTop = story.getBoundingClientRect().top + scrollY;
    const travel = story.offsetHeight - story.querySelector('.story-stage').offsetHeight;

    // the cloud: rising as the story nears, gone by the time its title should be read
    const start = Math.max(vh * 0.1, storyTop - vh * 0.82);
    const target = live ? clamp((scrollY - start) / Math.max(1, storyTop + vh * 0.055 - start)) : 0;
    const dt = eased ? Math.min(64, now - eased) : 16.7;
    shown = !live || touch.matches || Math.abs(target - shown) < 0.002 ? target : shown + (target - shown) * (1 - Math.exp(-dt / 36));
    eased = shown === target ? 0 : now;
    const p = shown;
    const covering = draw && p > 0.002 && p < 0.998;
    canvas.classList.toggle('on', covering);
    if (covering) {
      if (before) pace = pace * 0.9 + Math.min(now - before, 100) * 0.1;
      before = now;
      if (pace > 30 && quality > 0.5) { quality *= 0.7; pace = 16; }
      draw(p, (clock - began) / 1000, night(), quality);
    } else before = 0;
    const held = covering ? ramp(p, 0.27, 0.42) * (1 - ramp(p, 0.62, 0.74)) : 0;
    mark.style.opacity = held.toFixed(3);
    mark.style.visibility = held > 0.01 ? 'visible' : 'hidden';
    if (held > 0.01) {
      mark.style.setProperty('--write', (1 - ramp(p, 0.3, 0.56)).toFixed(3));
      mark.style.setProperty('--rise', `${((0.5 - p) * 120).toFixed(1)}px`);
    }

    // the control: leaves the demo as the demo leaves the screen, waits above the title while it is read,
    // then goes down with the falling drop and lands where the thread will be
    const source = from.getBoundingClientRect();
    const leave = source.top + scrollY - 96;
    const land = storyTop + travel * open * 0.9;
    const k = live && flies.matches && land > leave ? clamp((scrollY - leave) / (land - leave)) : 0;
    const arriving = k > 0.001 && k < 0.999;
    flyer.classList.toggle('on', arriving);
    from.style.visibility = k > 0.001 ? 'hidden' : '';
    story.classList.toggle('landing', arriving);
    if (arriving) {
      const w = rail.offsetWidth;
      const h = rail.offsetHeight;
      const bottom = parseFloat(getComputedStyle(rail).bottom) || 22;
      const dock = { left: (document.documentElement.clientWidth - w) / 2, top: vh - bottom - h, width: w, height: h };
      const above = ramp(scrollY, leave, storyTop - vh * 0.04);
      const opened = (scrollY - storyTop) / (travel * open); // how far the night has opened
      const fall = ramp(opened, 0.32, 0.88);
      const turn = ramp(opened, 0.3, 0.8);
      const width = lerp(source.width, dock.width, fall);
      const centre = lerp(source.left + source.width / 2, dock.left + dock.width / 2, above);
      flyer.style.width = `${width}px`;
      flyer.style.height = `${lerp(source.height, dock.height, fall)}px`;
      flyer.style.transform = `translate3d(${centre - width / 2}px, ${lerp(Math.max(78, source.top), dock.top, fall)}px, 0)`;
      flyer.style.setProperty('--k', turn.toFixed(3));
      flyer.style.setProperty('--land', ramp(opened, 0.6, 0.84).toFixed(3));
      const chosen = turn < 0.21 // the pill is dark by then, so the change of step is not seen
        ? [...from.querySelectorAll('button')].findIndex((x) => x.getAttribute('aria-checked') === 'true')
        : [...rail.querySelectorAll('button')].findIndex((x) => x.getAttribute('aria-current') === 'true');
      chips.forEach((chip, i) => chip.classList.toggle('on', i === chosen));
    }
    // With a mouse the cloud keeps breathing while it is on screen and someone is there. On touch it is drawn only as you
    // scroll, which leaves the frame budget to the scrolling itself.
    if (shown !== target || (covering && !touch.matches && !motion.resting)) raf = requestAnimationFrame(frame);
    else before = 0;
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);
  document.addEventListener('curlew:motion', wake);
  document.addEventListener('curlew:rest', wake);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', () => canvas.classList.remove('on'));
  wake();
}
