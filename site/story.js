// The signature transition: scrolling opens a liquid pool of evening sky over the page, the four moves
// play inside it, and it drains away into the next section. Nothing here moves the scroll position;
// every frame is a pure function of where you are, so scrolling up runs it backwards.
import { liquid } from './shared/liquid.js';
import { motion } from './shared/fx.js';
import { handwriting } from './shared/ink.js';

const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ramp = (v, from, to) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

// Where each part of the story sits, as shares of its scroll length.
const OPEN = 0.19;
const CLOSE = 0.85;
const SCENE = (CLOSE - 0.19) / 4;

export function story(root, { onTurn } = {}) {
  if (!root) return;
  const stage = root.querySelector('.story-stage');
  const front = root.querySelector('.story-front');
  const lens = root.querySelector('.story-lens');
  const scenes = [...root.querySelectorAll('.scene')];
  const dock = root.querySelector('.story-rail');
  const rail = [...dock.querySelectorAll('button')];
  const rim = [...root.querySelectorAll('.story-rim path')];
  const finish = document.getElementById('finish');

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
  let aim = null; // the move a tap is scrolling to, so the control goes straight there
  const touch = matchMedia('(pointer: coarse)');

  const mark = (i) => {
    dock.style.setProperty('--at', String(i));
    rail.forEach((button, n) => button.setAttribute('aria-current', String(n === i)));
  };

  const measure = () => {
    const travel = root.offsetHeight - stage.offsetHeight;
    target = clamp(-root.getBoundingClientRect().top / Math.max(1, travel));
  };

  function shape(s) {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const out = s > CLOSE;
    const p = out ? 1 - ramp(s, CLOSE, 0.995) * 1 : clamp(s / OPEN);
    const path = liquid(p, w, h, { flip: out });
    if (path === drawn) return;
    drawn = path;
    lens.style.clipPath = path ? `path(evenodd, "${path}")` : 'inset(50%)';
    lens.style.visibility = path ? 'visible' : 'hidden';
    const edge = p > 0 && p < 0.999 ? path : '';
    for (const line of rim) line.setAttribute('d', edge);
  }

  function paint(s) {
    shape(s);
    const at = (s - OPEN) / SCENE;
    front.style.opacity = String(1 - ramp(s, 0.02, OPEN * 0.7));
    front.style.translate = `0 ${-ramp(s, 0, OPEN) * 46}px`;
    let current = 0;
    scenes.forEach((scene, i) => {
      const a = at - i;
      const enter = i === 0 ? ramp(s, OPEN * 0.62, OPEN * 1.04) : ramp(a, -0.12, 0.16);
      const leave = i === scenes.length - 1 ? ramp(s, CLOSE - 0.015, CLOSE + 0.05) : ramp(a, 0.84, 1.12);
      const seen = enter * (1 - leave);
      if (a >= -0.02) current = i;
      scene.style.opacity = seen.toFixed(3);
      scene.style.visibility = seen < 0.01 ? 'hidden' : 'visible';
      scene.style.setProperty('--shift', ((1 - enter) - leave).toFixed(3));
      scene.style.setProperty('--t', clamp(i === 0 ? (s - OPEN * 0.8) / (SCENE * 0.9) : a / 0.74).toFixed(3));
    });
    if (aim === current) aim = null;
    mark(aim ?? current);
    // The dock is there only while the moves are: never half cut by the pool, never beside the finish.
    const docked = ramp(s, OPEN * 0.6, OPEN * 0.88) * (1 - ramp(s, CLOSE - 0.02, CLOSE + 0.025));
    dock.style.setProperty('--dock', docked.toFixed(3));
    dock.style.pointerEvents = docked < 0.5 ? 'none' : '';
    lens.style.setProperty('--all', clamp(at / 4).toFixed(3));
    // the finish comes together as the pool drains off it
    finish?.style.setProperty('--arrive', ramp(s, 0.89, 0.935).toFixed(3));
    finish?.style.setProperty('--draw', ramp(s, 0.905, 0.975).toFixed(3));
    finish?.style.setProperty('--stem', ramp(s, 0.95, 1).toFixed(3));
    root.classList.toggle('inside', s > OPEN * 0.75 && s < CLOSE + 0.02);
  }

  let before = 0;
  function tick(now) {
    raf = 0;
    measure(); // read the layout once a frame, before anything is written
    const dt = before ? Math.min(64, now - before) : 16.7;
    const gap = target - shown;
    // A finger is already smooth, so draw exactly where it is. A wheel moves in steps, so ease over them.
    shown = touch.matches || Math.abs(gap) < 0.001 ? target : shown + gap * (1 - Math.exp(-dt / 30));
    if (shown !== painted) paint((painted = shown));
    before = shown === target ? 0 : now;
    if (before) raf = requestAnimationFrame(tick);
  }
  const wake = () => {
    if (live && !raf) raf = requestAnimationFrame(tick);
  };

  function go(i) {
    const behavior = motion.on ? 'smooth' : 'auto';
    if (!live) return scenes[i].scrollIntoView({ block: 'center', behavior });
    aim = i;
    mark(i);
    const travel = root.offsetHeight - stage.offsetHeight;
    scrollTo({ top: root.getBoundingClientRect().top + scrollY + travel * (OPEN + SCENE * (i + 0.62)), behavior });
  }
  rail.forEach((button, i) => button.addEventListener('click', () => go(i)));
  for (const button of finish?.querySelectorAll('[data-move]') ?? []) button.addEventListener('click', () => go(Number(button.dataset.move)));

  // The moving version needs motion and room; otherwise the four moves are ordinary cards.
  function mode() {
    const want = motion.on && innerHeight >= 540 && CSS.supports('clip-path', 'path(evenodd, "M0 0H1V1Z")');
    drawn = null;
    painted = null;
    if (want === live) return wake();
    live = want;
    root.classList.toggle('live', live);
    if (live) {
      measure();
      shown = target;
      paint((painted = shown));
    } else {
      cancelAnimationFrame(raf);
      raf = 0;
      root.classList.remove('inside');
      dock.removeAttribute('style');
      for (const el of [lens, front, ...scenes, finish].filter(Boolean)) el.removeAttribute('style');
    }
    onTurn?.(live);
  }
  addEventListener('scroll', wake, { passive: true });
  // a new gesture takes over from a tap that is still scrolling
  for (const type of ['wheel', 'touchstart']) addEventListener(type, () => { aim = null; }, { passive: true });
  addEventListener('resize', mode);
  document.addEventListener('curlew:motion', mode);
  mode();
}
