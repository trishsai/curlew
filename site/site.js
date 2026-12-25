// The public site. Content is in the HTML; this adds the demo, the live roadmap and small interactions.
import { startBunny } from './shared/bunny.js';
import { mountClasp } from './shared/clasp.js';
import { motion, startFx } from './shared/fx.js';
import { handwriting } from './shared/ink.js';
import { bird, loading, notice } from './shared/loader.js';
import { copy, popovers, segmented } from './shared/ui.js';
import { cloudbreak } from './cloudbreak.js';
import { OPEN, story } from './story.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const meta = (name) => document.querySelector(`meta[name="${name}"]`)?.content.replace(/\/$/, '') ?? '';
const app = meta('curlew-app');
if (app) for (const a of document.querySelectorAll('[data-app]')) a.href = app;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) if (value !== undefined && value !== false) el.setAttribute(key, value === true ? '' : value);
  el.append(...children.flat().filter((c) => c !== undefined && c !== null && c !== false));
  return el;
}
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<use href="#i-${name}"/>`;
  return svg;
};

startFx();
startBunny();
popovers(document);
$('nav-pop').addEventListener('click', (e) => { if (e.target.closest('a')) $('nav-pop').hidePopover(); });
for (const button of document.querySelectorAll('[data-copy]')) button.addEventListener('click', () => copy(button, button.dataset.copy));
const clasp = $('clasp');
let turner;
requestAnimationFrame(() => {
  const sky = getComputedStyle(document.documentElement).getPropertyValue('--sky-img').includes('dusk') ? 'shared/sky/dusk-moon.webp' : 'shared/sky/blue-hour.webp';
  turner = mountClasp(clasp, { sky });
  if (!turner) clasp.hidden = true;
});
story($('how'));
cloudbreak({ hero: $('top'), story: $('how'), from: $('demo-steps'), open: OPEN });

// ---------- the pause switch for ambient motion ----------
function motionButton() {
  const name = motion.paused ? 'Play background motion' : 'Pause background motion';
  Object.assign($('motion'), { title: name });
  $('motion').setAttribute('aria-label', name);
  $('motion').setAttribute('aria-pressed', String(motion.paused));
  $('motion').querySelector('use').setAttribute('href', motion.paused ? '#i-play' : '#i-pause');
}
$('motion').addEventListener('click', () => { motion.paused = !motion.paused; motionButton(); });
motionButton();

// ---------- scrolling: the hero recedes, the navigation folds into an island ----------
const hero = $('top');
const nav = document.querySelector('.nav');
const ground = document.querySelector('.sky').appendChild(h('div', { class: 'calm' }));
const ring = nav.querySelector('.nav-now i');
const see = $('see');
let pending = false;
function scrolled() {
  pending = false;
  // every layout read first, then the writes
  const lift = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight * 0.85)));
  const seeTop = see.getBoundingClientRect().top;
  const read = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
  if (lift < 1 || hero.dataset.lift !== '1') {
    hero.dataset.lift = String(lift);
    hero.style.setProperty('--lift', motion.on ? lift.toFixed(3) : '0');
    turner?.turn(motion.on ? lift : 0);
  }
  nav.classList.toggle('compact', scrollY > 260);
  ground.style.opacity = Math.min(1, Math.max(0, (innerHeight - seeTop) / (innerHeight * 0.55))).toFixed(3);
  // set on the one element that draws it, so the rest of the navigation is not restyled
  ring.style.setProperty('--read', read.toFixed(3));
}
addEventListener('scroll', () => { if (!pending) { pending = true; requestAnimationFrame(scrolled); } }, { passive: true });
document.addEventListener('curlew:motion', () => { delete hero.dataset.lift; scrolled(); });
scrolled();

// Parts that come to life the first time they are reached.
const reached = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('reached');
    reached.unobserve(entry.target);
  }
}, { threshold: 0.35 });
for (const el of document.querySelectorAll('.meter, .hw, .flow')) reached.observe(el);

// ---------- the scripted demo ----------
function demo() {
  const root = $('demo');
  const ink = $('demo-ink');
  const steps = [...root.querySelectorAll('.demo-step')];
  const holds = [3600, 2600, 4200, 3200];
  let at = 0;
  let timer;
  let playing = !calm.matches;
  let finished = false;

  ink.append(handwriting(['why orange', 'moon?']));
  for (let i = 0; i < 28; i++) {
    const bar = document.createElement('i');
    bar.style.setProperty('--h', (0.25 + Math.abs(Math.sin(i * 1.7)) * 0.75).toFixed(2));
    bar.style.animationDelay = `${-((i * 97) % 700)}ms`;
    $('demo-wave').append(bar);
  }
  const tabs = segmented($('demo-steps'), (value) => { finished = false; show(Number(value)); });

  function button() {
    const [name, glyph] = finished ? ['Replay demo', 'replay'] : playing ? ['Pause demo', 'pause'] : ['Play demo', 'play'];
    $('demo-play').setAttribute('aria-label', name);
    $('demo-play').querySelector('use').setAttribute('href', `#i-${glyph}`);
    root.classList.toggle('paused', !playing && !finished);
  }
  function show(n) {
    at = n;
    for (const step of steps) step.hidden = Number(step.dataset.step) !== n;
    tabs.set(String(n));
    if (n === 0) { // restart the handwriting
      ink.classList.remove('writing');
      void ink.offsetWidth;
      if (playing) ink.classList.add('writing');
    }
    clearTimeout(timer);
    if (playing) timer = setTimeout(next, holds[n]);
    button();
  }
  function next() {
    if (at === steps.length - 1) { // one pass, then rest on the answer
      playing = false;
      show(2);
      finished = true;
      return button();
    }
    show(at + 1);
  }
  $('demo-play').addEventListener('click', () => {
    if (finished) { finished = false; playing = true; return show(0); }
    playing = !playing;
    if (!playing) clearTimeout(timer);
    else timer = setTimeout(next, holds[at]);
    button();
  });
  let seen = false;
  new IntersectionObserver(([entry], observer) => {
    if (entry.isIntersecting && !seen) { seen = true; observer.disconnect(); show(0); }
  }, { threshold: 0.4 }).observe(root);
  if (calm.matches) show(2);
}
demo();

// ---------- screenshots ----------
const SHOTS = {
  desktop: ['shots/desktop.webp', 1280, 800, 'On a computer.', 'Curlew on a computer showing an answer with read-aloud controls'],
  phone: ['shots/phone.webp', 390, 780, 'On a phone.', 'Curlew on a phone, checking a question before sending it'],
  glasses: ['shots/glasses.webp', 600, 600, 'The 600 × 600 view made for the glasses, shown in a browser. Not yet run on glasses.', 'The dark glasses view showing a short answer'],
};
let shot = 'desktop';
function showShot(name, animate = true) {
  shot = name;
  const [src, width, height, caption, alt] = SHOTS[name];
  const img = $('shot-img');
  $('shot').dataset.shot = name;
  Object.assign(img, { src, width, height, alt });
  $('shot-caption').textContent = caption;
  img.getAnimations().forEach((a) => a.cancel());
  if (animate && !calm.matches) img.animate([{ opacity: 0, filter: 'blur(10px)', scale: '1.02' }, { opacity: 1, filter: 'blur(0)', scale: '1' }], { duration: 360, easing: 'cubic-bezier(.23,1,.32,1)' });
}
const shotTabs = segmented($('shot-tabs'), (name) => showShot(name));
// A computer screen is unreadably small on a phone, so a phone starts on the phone picture.
if (matchMedia('(max-width: 640px)').matches) {
  shotTabs.set('phone');
  showShot('phone', false);
}
const viewer = $('shot-dialog');
// Tapping the picture is a shortcut; the Enlarge button is the control keyboards and screen readers use.
const enlarge = () => {
  const [src, width, height, caption, alt] = SHOTS[shot];
  viewer.dataset.shot = shot;
  Object.assign($('shot-full'), { src, width, height, alt });
  $('shot-full-caption').textContent = caption;
  viewer.showModal();
  viewer.querySelector('.lightbox-pan').scrollTo(0, 0);
};
$('shot-zoom').addEventListener('click', enlarge);
$('shot-img').addEventListener('click', () => { $('shot-zoom').focus({ preventScroll: true }); enlarge(); });
$('shot-close').addEventListener('click', () => viewer.close());

// ---------- providers ----------
const code = (text) => h('code', {}, text);
const PROVIDERS = {
  simulated: ['Simulated reply', 'Free', 'A canned reply, clearly labelled. No AI and no network, so you can try the whole flow.',
    [['Needs', 'Nothing'], ['Runs', 'In the page'], ['Setup', 'None. It is the default.']]],
  ollama: ['Ollama', 'Free, on your computer', 'A local model. Your question never leaves the machine. Cloud models are filtered out.',
    [['Needs', ['Ollama, about 8 GB of memory, a download of up to 7.5 GB']], ['Setup', ['Install Ollama, then ', code('ollama pull gemma4:e2b')]], ['Runs', 'Desktop app, or the web app with Ollama’s origin allowed']]],
  chatgpt: ['ChatGPT plan', 'Uses your Plus or Pro limits', 'OpenAI’s “Sign in with ChatGPT” preview for locally run apps. Built, not yet tested with a real account.',
    [['Needs', 'A ChatGPT Plus or Pro plan'], ['Setup', 'Providers › Continue with ChatGPT, in the app on your computer'], ['Runs', 'Only locally. Plan credentials are never sent to a hosted server.']]],
  openai: ['OpenAI API', 'Pay per use', 'Billed to your OpenAI API account. A ChatGPT plan does not cover it.',
    [['Default', ['gpt-6-luna, $0.10 in and $0.50 out per million tokens']], ['Setup', ['Providers, or ', code('OPENAI_API_KEY'), ' in your environment']], ['Runs', 'Your computer holds the key']]],
  claude: ['Claude API', 'Pay per use', 'Billed to your Claude Console account. A claude.ai plan does not cover it.',
    [['Default', 'claude-opus-5-5, $4 in and $20 out per million tokens. Haiku 5.5 from $0.10 and $0.50.'], ['Setup', ['Providers, or ', code('ANTHROPIC_API_KEY'), ' in your environment']], ['Runs', 'Your computer holds the key']]],
};
function provider(name) {
  const [title, price, about, rows] = PROVIDERS[name];
  $('pv').replaceChildren(
    h('div', {}, h('h3', {}, title), h('p', { class: 'price' }, price), h('p', { class: 'muted' }, about)),
    h('dl', {}, rows.flatMap(([term, value]) => [h('dt', {}, term), h('dd', {}, ...[value].flat())])));
}
segmented($('pv-tabs'), provider);
provider('simulated');

segmented($('setup-tabs'), (name) => {
  for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== name;
});

// ---------- roadmap and changelog ----------
const STATUS = { done: ['Done', 'ok'], progress: ['Working on it', ''], blocked: ['Blocked', 'bad'], backlog: ['Upcoming', ''] };
const nice = (date) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
let roadmap = null;
let filter = 'all';

const matches = (item) => ({
  all: true,
  done: item.status === 'done',
  now: item.status === 'progress' || item.status === 'blocked',
  next: item.status === 'backlog',
  hardware: item.type === 'hardware' && item.status !== 'done',
})[filter];

function drawRoad() {
  const rows = [];
  roadmap.milestones.forEach((m, index) => {
    const items = roadmap.items.filter((i) => i.milestoneId === m.id && matches(i));
    if (filter !== 'all' && !items.length) return;
    const state = m.done ? ['Complete', 'ok'] : [`${m.itemsDone} of ${m.itemsTotal}`, ''];
    const details = h('details', { open: filter !== 'all', id: `m-${m.id}` },
      h('summary', { 'data-lit': true, 'data-af': true },
        h('span', { class: 'num' }, m.done ? icon('check') : String(index + 1)),
        h('div', {}, h('h3', {}, m.title), h('p', {}, m.summary)),
        h('span', { class: `tag ${state[1]}` }, state[0]),
        icon('chevron')),
      h('ul', {}, items.map((i) => h('li', {}, h('span', {}, i.title), h('span', { class: `tag ${STATUS[i.status][1]}` }, i.type === 'hardware' && i.status !== 'done' ? 'Needs glasses' : STATUS[i.status][0]), i.summary && h('small', {}, i.summary)))));
    rows.push(h('li', { class: `rack${m.done ? ' done' : ''}` }, details));
  });
  const loose = roadmap.items.filter((i) => !i.milestoneId && matches(i));
  if (loose.length) rows.push(h('li', { class: 'rack' }, h('details', { open: filter !== 'all' },
    h('summary', { 'data-lit': true, 'data-af': true }, h('span', { class: 'num' }, '+'), h('div', {}, h('h3', {}, 'Outside the milestones'), h('p', {}, 'Extra work that does not move the bar.')), h('span', { class: 'tag' }, `${loose.length}`), icon('chevron')),
    h('ul', {}, loose.map((i) => h('li', {}, h('span', {}, i.title), h('span', { class: `tag ${STATUS[i.status][1]}` }, STATUS[i.status][0]), i.summary && h('small', {}, i.summary)))))));
  $('road').replaceChildren(...(rows.length ? rows : [h('li', { class: 'empty' }, filter === 'now' ? 'Nothing is marked as being worked on right now.' : 'Nothing here yet.')]));
}

function draw(data, live) {
  roadmap = data;
  const { completed, total } = data.progress;
  $('meter-done').textContent = `${completed} of ${total}`;
  $('meter-total').textContent = 'milestones complete';
  $('hero-progress-text').textContent = `${completed} of ${total} milestones done`;
  $('peek-list').replaceChildren(...data.milestones.map((m) => h('li', m.done ? { class: 'on' } : {},
    h('span', { class: 'dot' }, m.done && icon('check')), h('span', {}, m.title), h('small', {}, m.done ? 'Done' : `${m.itemsDone} of ${m.itemsTotal}`))));
  $('hero-track').replaceChildren(...data.milestones.map((m) => h('i', m.done ? { class: 'on' } : {})));
  const track = $('meter-track');
  track.setAttribute('aria-valuemax', String(total));
  track.setAttribute('aria-valuenow', String(completed));
  track.setAttribute('aria-valuetext', `${completed} of ${total} milestones complete`);
  track.replaceChildren(...data.milestones.map((m) => {
    const share = m.done ? 1 : m.itemsTotal ? Math.min(m.itemsDone / m.itemsTotal, 0.92) : 0;
    const link = h('a', { href: `#m-${m.id}`, title: `${m.title}: ${m.done ? 'complete' : `${m.itemsDone} of ${m.itemsTotal}`}`, 'aria-label': `${m.title}: ${m.done ? 'complete' : `${m.itemsDone} of ${m.itemsTotal} tasks done`}`, class: m.done ? 'done' : '' }, h('i'));
    link.style.setProperty('--p', share);
    link.style.setProperty('--i', data.milestones.indexOf(m));
    link.addEventListener('click', (e) => {
      e.preventDefault();
      if (filter !== 'all') { road.set('all'); filter = 'all'; drawRoad(); }
      const details = document.getElementById(`m-${m.id}`);
      details.open = true;
      // Move the page only if the row is out of sight; a needless glide reads as delay.
      const box = details.getBoundingClientRect();
      if (box.top < 80 || box.top > innerHeight * 0.7) details.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
      details.querySelector('summary').focus({ preventScroll: true });
    });
    return link;
  }));
  $('roadmap-stamp').textContent = data.updatedAt ? `${live ? 'Live' : 'Saved copy'} · updated ${nice(data.updatedAt)}` : '';
  drawRoad();
  $('log').replaceChildren(...data.updates.map((u) => h('li', {}, h('time', { datetime: u.date }, nice(u.date)), h('div', {}, h('h3', {}, u.title), u.body && h('p', {}, u.body)))));
}
const road = segmented($('road-filter'), (value) => { filter = value; if (roadmap) drawRoad(); });

// The copy shipped with the site paints first; the dashboard's public feed replaces it when reachable.
const valid = (d) => d && Array.isArray(d.milestones) && Array.isArray(d.items) && Array.isArray(d.updates) && d.progress;
const json = (url, options) => fetch(url, options).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((d) => (valid(d) ? d : Promise.reject(new Error('shape'))));

async function readRoadmap() {
  let live = false;
  $('road').replaceChildren(h('li', {}, loading('Reading the roadmap')));
  $('hero-track').replaceChildren(bird('loading', 22));
  const studio = meta('curlew-studio');
  const copy = json('data/roadmap.json').then((d) => { if (!live) draw(d, false); });
  const feed = studio ? json(`${studio}/api/public`, { signal: AbortSignal.timeout(8000) }).then((d) => { live = true; draw(d, true); }) : Promise.reject(new Error('no studio'));
  const [a, b] = await Promise.allSettled([copy, feed]);
  if (a.status === 'rejected' && b.status === 'rejected') {
    $('hero-track').replaceChildren(bird('lost', 22));
    $('hero-progress-text').textContent = 'Roadmap unavailable';
    $('road').replaceChildren(h('li', {}, notice('The roadmap could not be loaded. Check your connection.', { state: 'lost', action: 'Try again', onAction: readRoadmap })));
  }
}
readRoadmap();

$('road-peek').addEventListener('click', (e) => { if (e.target.closest('a')) $('road-peek').hidePopover(); });

// Show where you are in the navigation.
const links = [...document.querySelectorAll('.nav-links a')];
const NAMES = { top: 'Curlew', how: 'How it works', see: 'See it', roadmap: 'Roadmap', changelog: 'Changelog', hardware: 'Hardware', providers: 'AI providers', privacy: 'Privacy', setup: 'Setup', contribute: 'Contribute' };
const spy = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    for (const a of links) a.setAttribute('aria-current', String(a.hash === `#${entry.target.id}`));
    $('nav-now').textContent = NAMES[entry.target.id] ?? 'Curlew';
  }
}, { rootMargin: '-40% 0px -55% 0px' });
for (const section of document.querySelectorAll('main > section')) spy.observe(section);
