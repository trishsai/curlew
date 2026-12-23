// The signature sequence. Scrolling opens a liquid pool of evening sky over the page; the four moves play
// inside it along one thread; then the camera draws back to show that you were reading in the lens of a
// pair of glasses, and goes in again, through the lens, to the next section. Nothing here moves the
// scroll position; every frame is a pure function of where you are, so scrolling up runs it backwards.
import { liquid } from './shared/liquid.js';
import { motion } from './shared/fx.js';
import { handwriting } from './shared/ink.js';
import { EYE, LENS_W, WIDTH, glasses, lensOutline } from './glasses.js';
import { thread } from './thread.js';

const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ramp = (v, from, to) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

// The timeline, in hundredths of the screen height scrolled. story.css sets the height to match.
const POOL = 87; // the pool opens
const SCENE = 76; // each move
const GLASS = POOL + SCENE * 4; // the camera starts back
const TRAVEL = GLASS + 184;
export const OPEN = POOL / TRAVEL;

/** The CSS transform that lays a w×h box, whose corner sits at (x, y), over four points on screen. */
function pin(w, h, x, y, [a, b, c, d]) {
  const [x0, y0] = [a[0] - x, a[1] - y];
  const [x1, y1] = [b[0] - x, b[1] - y];
  const [x2, y2] = [c[0] - x, c[1] - y];
  const [x3, y3] = [d[0] - x, d[1] - y];
  const [ux, uy, vx, vy] = [x1 - x2, y1 - y2, x3 - x2, y3 - y2];
  const [sx, sy] = [x0 - x1 + x2 - x3, y0 - y1 + y2 - y3];
  const det = ux * vy - vx * uy;
  const g = (sx * vy - vx * sy) / det;
  const k = (ux * sy - sx * uy) / det;
  const m = [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  return `matrix3d(${m.map((v) => Number(v.toFixed(7))).join()})`;
}

/** How wide the lens must be on screen before its rim leaves the frame. */
function cover(w, h) {
  const inside = (x, y) => lensOutline.every(([ax, ay], i) => {
    const [bx, by] = lensOutline[(i + 1) % lensOutline.length];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax) <= 0;
  });
  let lens = Math.max(w, h);
  while (lens < 1e4 && ![-1, 1].every((i) => [-1, 1].every((j) => inside((i * w * LENS_W) / lens / 2, (j * h * LENS_W) / lens / 2)))) lens *= 1.02;
  return lens;
}

export function story(root, { onTurn } = {}) {
  if (!root) return;
  const stage = root.querySelector('.story-stage');
  const front = root.querySelector('.story-front');
  const pool = root.querySelector('.story-lens');
  const nightfall = root.querySelector('.story-night');
  const scenes = [...root.querySelectorAll('.scene')];
  const dock = root.querySelector('.story-rail');
  const rail = [...dock.querySelectorAll('button')];
  const rim = [...root.querySelectorAll('.story-rim path')];
  const canvas = root.querySelector('#story-glass');
  const closing = root.querySelector('.story-end figcaption');
  const still = root.querySelector('.lens-answer');
  const last = scenes[scenes.length - 1];
  const answer = last.querySelector('.scene-art');
  const next = document.getElementById('see');
  const line = thread(dock);

  const ink = root.querySelector('#story-ink');
  ink.append(handwriting(['why orange', 'moon?'], 'Handwritten: why orange moon?'));
  ink.style.setProperty('--n', String(ink.querySelectorAll('path').length));

  const words = root.querySelector('#story-answer');
  words.replaceChildren(...words.textContent.trim().split(/\s+/).flatMap((word, i, all) => {
    const span = document.createElement('span');
    span.textContent = word;
    span.style.setProperty('--at', (i / all.length).toFixed(3));
    return [span, ' '];
  }));
  const bars = root.querySelector('#story-bars');
  for (let i = 0; i < 36; i += 1) {
    const bar = document.createElement('i');
    bar.style.setProperty('--h', (0.22 + Math.abs(Math.sin(i * 2.3) * Math.cos(i * 0.6)) * 0.78).toFixed(2));
    bar.style.setProperty('--at', (i / 36).toFixed(3));
    bars.append(bar);
  }

  let live = false;
  let target = 0; // where the scroll is
  let shown = 0; // what is drawn, easing toward it so a fast flick still reads as liquid
  let raf = 0;
  let drawn = null;
  let painted = null; // the last position drawn, so scrolling elsewhere on the page costs nothing
  let size = null; // the frame, and where the answer rests in it; read on resize, never while scrolling
  const touch = matchMedia('(pointer: coarse)');

  // Built when the page is idle, so the first arrival does not hitch.
  let specs = null;
  const prepare = () => {
    specs ??= glasses(canvas);
    if (!specs) return;
    specs.onready = () => { painted = null; if (live) wake(); else portrait(); };
    if (live) wake(); else portrait();
  };

  const measure = () => {
    const travel = root.offsetHeight - stage.offsetHeight;
    target = clamp(-root.getBoundingClientRect().top / Math.max(1, travel));
  };
  function survey() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    size = {
      w, h, full: cover(w, h), answer: [
        last.offsetLeft - last.offsetWidth / 2 + answer.offsetLeft, last.offsetTop - last.offsetHeight / 2 + answer.offsetTop,
        answer.offsetWidth, answer.offsetHeight],
    };
    line.resize();
  }

  function shape(p, out) {
    const { w, h } = size;
    const path = liquid(p, w, h, { flip: out });
    if (path === drawn) return;
    drawn = path;
    pool.style.clipPath = path ? `path(evenodd, "${path}")` : 'inset(50%)';
    pool.style.visibility = path ? 'visible' : 'hidden';
    const edge = p > 0 && p < 0.999 ? path : '';
    for (const part of rim) part.setAttribute('d', edge);
  }

  /** The four corners, on screen, of the patch of lens the answer is shown on; `most` caps its width in mm. */
  function patch(w, h, most = 33) {
    const wide = Math.min(33, (25 * w) / h, most) / 2;
    const tall = (wide * h) / w;
    return [[-wide, tall], [wide, tall], [wide, -tall], [-wide, -tall]].map(([x, y]) => specs.project([EYE + x, y + 0.4, 0]));
  }

  /** The camera: back out of the lens, a held three-quarter view, then in again and through. */
  function camera(g) {
    const { w, h, full } = size;
    const narrow = w < 700;
    const back = ramp(g, 0, 50);
    const into = ramp(g, 82, 164);
    const wide = (w * (narrow ? 0.94 : Math.min(0.7, 0.62 * (h / w) * 1.7)) * LENS_W) / WIDTH;
    // equal scrolling, equal zoom: the size changes by ratio, so nothing lurches as the lens gets close
    const lens = Math.exp(lerp(lerp(Math.log(full * 1.05), Math.log(wide), back), Math.log(full * 1.2), into));
    const away = back * (1 - ramp(g, 78, 146));
    const drift = (clamp(g / 160) - 0.4) * 0.22; // never quite still while you scroll
    // Move toward the middle of the glasses only as far as keeps the whole lens, and its answer, in frame.
    const spare = (w - lens * 1.12) / 2;
    const room = ((spare + Math.hypot(spare, w * 0.05)) / 2) * (LENS_W / lens);
    const across = EYE * away;
    const shift = (across + room - Math.hypot(across - room, 2)) / 2;
    specs.look({
      w, h, lens, at: [EYE - Math.max(0, shift), -0.5 * away, 14 * away],
      yaw: away * (-0.25 + drift), pitch: away * (0.135 - drift * 0.4),
      y: 0.5 - away * (narrow ? 0.1 : 0.095),
    });
    return lens;
  }

  function lookThrough(g) {
    const on = g > 0 && g < 166;
    canvas.style.visibility = on ? 'visible' : 'hidden';
    nightfall.style.visibility = g > 6 ? 'hidden' : 'visible';
    root.classList.toggle('through', on);
    if (!on) {
      answer.style.transform = '';
      answer.style.opacity = g > 0 ? '0' : '';
      return;
    }
    canvas.style.opacity = String(ramp(g, 0, 6)); // the drawn night takes over from the styled one
    const lens = camera(g);
    const { w: across, full } = size;
    const into = g > 60;
    const clear = into ? ramp(Math.log(lens / full), Math.log(0.37), Math.log(0.86)) : 0;
    specs.draw({ clear, glint: ramp(g, 4, 40) * (1 - ramp(g, 146, 165)) });
    // The answer you were reading is the one in the lens: the same element, carried there.
    const [x, y, w, h] = size.answer;
    const held = ramp(g, 2, 34); // settled in the lens before the rim has closed around it
    const flat = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    answer.style.transform = pin(w, h, x, y, patch(w, h, (w * 1.02 * LENS_W) / lens).map((p, i) => [lerp(flat[i][0], p[0], held), lerp(flat[i][1], p[1], held)]));
    answer.style.opacity = into ? (1 - ramp(lens, Math.min(full * 0.28, across * 0.9), Math.min(full * 0.44, across * 1.18))).toFixed(3) : '1';
  }

  function paint(s) {
    const v = s * TRAVEL;
    const g = v - GLASS; // past the four moves
    const real = specs?.ready;
    // Without WebGL the pool drains away as it came.
    shape(!real && g > 60 ? 1 - ramp(g, 60, 170) : clamp(v / POOL), !real && g > 60);
    const at = (v - POOL) / SCENE;
    front.style.opacity = String(1 - ramp(v, 9, POOL * 0.52)); // gone before the control comes down past it
    front.style.translate = `0 ${-ramp(v, 0, POOL) * 46}px`;

    let current = 0;
    scenes.forEach((scene, i) => {
      const a = at - i;
      const enter = i === 0 ? ramp(v, POOL * 0.62, POOL * 1.04) : ramp(a, -0.03, 0.11);
      const leave = scene === last ? 0 : ramp(a, 0.84, 0.985);
      const seen = scene === last && g > 0 && !real ? 1 - ramp(g, 40, 70) : enter * (1 - leave);
      if (a >= -0.04) current = i;
      scene.style.opacity = seen.toFixed(3);
      scene.style.visibility = seen < 0.01 ? 'hidden' : 'visible';
      scene.style.setProperty('--shift', (1 - enter - leave).toFixed(3));
      scene.style.setProperty('--t', clamp(i === 0 ? (v - POOL * 0.8) / (SCENE * 0.9) : a / 0.74).toFixed(3));
    });
    last.firstElementChild.style.opacity = String(1 - ramp(g, 0, 13));
    rail.forEach((button, i) => button.setAttribute('aria-current', String(i === current)));
    nightfall.style.setProperty('--all', clamp(at / 4).toFixed(3));

    if (real) lookThrough(g);
    else {
      canvas.style.visibility = 'hidden';
      nightfall.style.visibility = 'visible';
      root.classList.remove('through');
    }

    // The thread is there with the moves, steps aside while the frame sweeps past, returns complete
    // under the glasses, and drops behind as the camera goes in.
    const gone = ramp(g, 78, 98);
    const aside = real ? ramp(g, 2, 9) * (1 - ramp(g, 32, 44)) : 0;
    const docked = ramp(v, POOL * 0.6, POOL * 0.88) * (1 - gone) * (1 - aside);
    dock.style.opacity = docked.toFixed(3);
    dock.style.translate = `-50% ${(gone * 70).toFixed(1)}px`;
    dock.style.pointerEvents = docked < 0.5 ? 'none' : '';
    if (docked > 0) line.draw({ at, drawn: ramp(v, POOL * 0.84, POOL * 1.16), done: ramp(g, 10, 30) });
    const said = ramp(g, 34, 52) * (1 - ramp(g, 78, 94));
    closing.style.opacity = said.toFixed(3);
    closing.style.translate = `-50% ${((1 - ramp(g, 34, 52)) * 14 + gone * 50).toFixed(1)}px`;
    closing.style.visibility = said < 0.01 ? 'hidden' : 'visible';

    // What is behind the lens comes forward to meet you.
    if (next) {
      const depth = real && g > 80 ? 1 - 0.14 * (1 - ramp(g, 110, 170)) : 1;
      next.style.scale = depth === 1 ? '' : depth.toFixed(4);
      next.style.transformOrigin = depth === 1 ? '' : `50% ${(size.h / 2 - ((1 - s) * TRAVEL * size.h) / 100).toFixed(0)}px`;
    }
    pool.style.pointerEvents = g > 100 ? 'none' : '';
  }

  /** The same picture standing still, for reduced motion and short screens. */
  function portrait() {
    if (live || !specs?.ready || !canvas.clientWidth) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    specs.look({ w, h, lens: (Math.min(w * 0.88, h * 1.45) * LENS_W) / WIDTH, at: [0, -2, 14], yaw: -0.25, pitch: 0.12, y: 0.37 });
    specs.draw();
    still.style.transform = pin(still.offsetWidth, still.offsetHeight, 0, 0, patch(still.offsetWidth, still.offsetHeight));
  }

  let before = 0;
  function tick(now) {
    raf = 0;
    measure(); // read the layout once a frame, before anything is written
    const dt = before ? Math.min(64, now - before) : 16.7;
    const gap = target - shown;
    // A finger is already smooth, so draw exactly where it is. A wheel moves in steps, so ease over them.
    shown = touch.matches || Math.abs(gap) < 0.0004 ? target : shown + gap * (1 - Math.exp(-dt / 30));
    if (shown !== painted) paint((painted = shown));
    before = shown === target ? 0 : now;
    if (before) raf = requestAnimationFrame(tick);
  }
  const wake = () => {
    if (live && !raf) raf = requestAnimationFrame(tick);
  };

  function go(i) {
    const behavior = motion.on ? 'smooth' : 'auto';
    const travel = root.offsetHeight - stage.offsetHeight;
    scrollTo({ top: root.getBoundingClientRect().top + scrollY + (travel * (POOL + SCENE * (i + 0.66))) / TRAVEL, behavior });
  }
  rail.forEach((button, i) => {
    button.addEventListener('click', () => go(i));
    // Reached with the keyboard while it is out of sight: bring its move into view. A frame later, so
    // this lands after the browser's own scroll to the focused button.
    button.addEventListener('focus', () => requestAnimationFrame(() => {
      if (live && button.matches(':focus-visible') && Number(dock.style.opacity) < 0.5) go(i);
    }));
  });

  // The moving version needs motion and room; otherwise the four moves are ordinary cards.
  function mode() {
    const want = motion.on && innerHeight >= 540 && CSS.supports('clip-path', 'path(evenodd, "M0 0H1V1Z")');
    drawn = null;
    painted = null;
    if (want !== live) {
      live = want;
      root.classList.toggle('live', live);
      if (live) still.removeAttribute('style');
      else {
        cancelAnimationFrame(raf);
        raf = 0;
        root.classList.remove('through');
        for (const el of [pool, nightfall, front, canvas, closing, dock, answer, last.firstElementChild, ...scenes]) el.removeAttribute('style');
        for (const property of ['scale', 'transform-origin']) next?.style.removeProperty(property);
      }
      onTurn?.(live);
    }
    if (!live) return portrait();
    survey();
    measure();
    shown = target;
    paint((painted = shown));
  }
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', mode);
  document.addEventListener('curlew:motion', mode);
  mode();
  (window.requestIdleCallback ?? setTimeout)(prepare, { timeout: 1500 });
}
