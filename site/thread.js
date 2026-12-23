// The thread through the four moves. One line joins them, and between one node and the next it does what
// the demonstration above it is doing: it writes, it straightens a misreading, it carries a pulse, it
// speaks. Everything is worked out from the position given, so it runs the same in both directions.
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ramp = (v, from, to) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const NODE = 20; // radius of a node, px

export function thread(dock) {
  const svg = dock.querySelector('.thread');
  const [ahead, done] = svg.querySelectorAll('path');
  const shade = svg.querySelector('linearGradient');
  const buttons = [...dock.querySelectorAll('button')];
  const pearl = dock.querySelector('.pearl');
  let width = 0;
  let middle = 0;

  return {
    resize() {
      width = svg.clientWidth;
      middle = svg.clientHeight / 2;
      shade.setAttribute('x2', String(width));
    },
    /** `at` counts moves (1.5 is halfway through the second); `drawn` extends the line; `done` completes it. */
    draw({ at, drawn, done: complete }) {
      if (!width) return;
      const column = width / 4;
      const small = column < 120;
      const step = Math.min(3, Math.max(0, Math.floor(at + 0.04)));
      const played = clamp((at - step) / 0.8); // how far the current demonstration has got
      const reached = at < 0 ? 0 : step + played; // in moves, from the first node
      const lit = complete >= 1 ? width : column * (0.5 + reached) + complete * width;

      // How strongly each move is acting, fading in and out around its turn.
      const acting = [0, 1, 2, 3].map((i) => ramp(at - i, i ? -0.04 : 0, 0.14) * (1 - ramp(at - i, 0.86, 1.04)) * (1 - complete));
      const tall = small ? 5 : 8;
      const points = [];
      const loops = small ? 2 : 8;
      for (let x = 0; x <= width; x += small ? 1 : 1.5) {
        const i = Math.floor(x / column - 0.5); // which gap between nodes this is
        const from = column * (i + 0.5) + NODE + 4;
        const room = column - (NODE + 4) * 2;
        const q = (x - from) / room;
        const inGap = q > 0 && q < 1;
        const taper = inGap ? Math.min(1, q * 6, (1 - q) * 6) : 0;
        const passed = clamp((lit - x) / 14);
        let dx = 0;
        let dy = 0;
        if (taper && i === 0) { // writing: joined loops, left behind the pen
          const turn = q * loops * Math.PI * 2;
          dx = Math.sin(turn) * tall * 1.15 * taper * passed * acting[0];
          dy = -(1 - Math.cos(turn)) * tall * 0.8 * taper * passed * acting[0];
        } else if (taper && i === 1) { // checking: ragged until it has been read, then true
          dy = (Math.sin(q * 47) + Math.sin(q * 29 + 1.3)) * tall * 0.42 * taper * (1 - passed) * acting[1];
        } else if (taper && i === 2) { // sending: one pulse, travelling
          const away = (x - lit) / (small ? 7 : 15);
          dy = -Math.exp(-away * away) * tall * 1.5 * taper * acting[2];
        }
        if (acting[3] && (taper || i < 0 || i > 2)) { // hearing: the whole line speaks
          const rest = taper || Math.min(1, Math.max(0, (i < 0 ? column * 0.5 - NODE - 4 - x : x - column * 3.5 - NODE - 4) / 12));
          const voice = Math.sin(x * 0.045 + at * 5) * Math.sin(x * 0.013 - at * 3);
          dy += Math.sin(x * (small ? 0.62 : 0.4)) * voice * tall * 1.25 * rest * acting[3];
        }
        points.push([x + dx, middle + dy, x]);
      }
      const reach = width * drawn;
      const path = (from, to) => {
        let d = '';
        for (const [x, y, rail] of points) if (rail >= from && rail <= to) d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        return d;
      };
      ahead.setAttribute('d', path(Math.min(lit, reach), reach));
      done.setAttribute('d', path(0, Math.min(lit, reach)));

      // The pearl waits on a node while its move plays, then rides the line to the next.
      const pos = [1, 2, 3].reduce((sum, i) => sum + ramp(at, i - 0.16, i + 0.1), 0);
      pearl.style.transform = `translateX(${(column * (pos + 0.5) - NODE - 2).toFixed(1)}px)`;
      pearl.style.opacity = String(1 - complete);
      buttons.forEach((button, i) => {
        const under = clamp(1.25 - (Math.abs(pos - i) * column) / (NODE * 1.4)); // the pearl is beneath this icon
        button.style.setProperty('--on', Math.max(under, complete).toFixed(2));
        button.style.setProperty('--full', complete.toFixed(2));
        button.style.setProperty('--passed', clamp(pos - i).toFixed(2));
      });
    },
  };
}
