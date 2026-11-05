// Walkthrough demo
const demo = document.querySelector('.demo');
const stepButtons = [...document.querySelectorAll('[data-go]')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let timers = [];

function show(step) {
  demo.dataset.step = step;
  stepButtons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.go) === step)));
}
function write() {
  demo.classList.remove('writing');
  if (reduce) return;
  void demo.offsetWidth; // restart the stroke animation
  demo.classList.add('writing');
}
stepButtons.forEach((button) => button.addEventListener('click', () => {
  timers.forEach(clearTimeout); // a person's choice always wins over the intro
  demo.querySelector('.lens').setAttribute('aria-live', 'polite'); // announce chosen steps, not the intro
  const step = Number(button.dataset.go);
  show(step);
  if (step === 0) write(); else demo.classList.remove('writing');
}));

// One intro pass, then it rests on the reply.
if (!reduce) {
  show(0);
  write();
  timers = [[1, 2100], [2, 3600], [3, 4700]].map(([step, at]) => setTimeout(show, at, step));
}

const speak = document.getElementById('speak');
if ('speechSynthesis' in window) {
  speak.hidden = false;
  speak.addEventListener('click', () => {
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(document.querySelector('.screen[data-for="3"] .big').textContent));
  });
}

// Roadmap progress, saved in this browser
const KEY = 'curlew-roadmap-v1';
const boxes = [...document.querySelectorAll('.mile input')];
const miles = [...document.querySelectorAll('.mile')];
const reset = document.getElementById('reset');
const undo = document.getElementById('undo');
let cleared = [];

const checkedIds = () => boxes.filter((b) => b.checked).map((b) => b.id);
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved : [];
  } catch { return []; }
}
function apply(ids) { boxes.forEach((b) => { b.checked = ids.includes(b.id); }); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(checkedIds())); } catch { /* storage blocked: progress lasts until reload */ }
}
function render() {
  const total = checkedIds().length;
  document.getElementById('count').textContent = `${total} of ${boxes.length} tasks checked`;
  document.getElementById('meter').value = total;
  reset.disabled = total === 0;
  const complete = (id) => [...document.getElementById(id).querySelectorAll('input')].every((b) => b.checked);
  miles.forEach((mile) => {
    const waiting = (mile.dataset.needs || '').split(' ').filter((id) => id && !complete(id));
    const state = mile.querySelector('.state');
    state.classList.toggle('blocked', waiting.length > 0);
    state.textContent = waiting.length
      ? `Waiting on ${waiting.map((id) => document.getElementById(id).dataset.name).join(' and ')}`
      : complete(mile.id) ? 'Complete' : 'Can start now';
  });
}
boxes.forEach((b) => b.addEventListener('change', () => { undo.hidden = true; save(); render(); }));
reset.addEventListener('click', () => {
  cleared = checkedIds();
  apply([]); save(); render();
  undo.hidden = false;
  undo.querySelector('button').focus();
});
undo.querySelector('button').addEventListener('click', () => {
  apply(cleared); save(); render();
  undo.hidden = true;
  reset.focus();
});
addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { apply(load()); render(); } });
apply(load());
render();
