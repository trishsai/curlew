import { copy, toast } from '../../shared/ui.js';
import { h } from './dom.js';

const date = (at) => new Date(at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const row = (title, note, tag, tone = '') => h('div', { class: 'row' },
  h('span', { class: 'grow' }, title, h('small', {}, note)), h('span', { class: `tag ${tone}` }, tag));
const command = (text) => h('div', { class: 'code' }, h('pre', {}, text),
  h('button', { type: 'button', class: 'btn small', onclick: (e) => copy(e.currentTarget, text) }, h('span', { 'data-label': true }, 'Copy')));

export function mountDevice(ctx, root) {
  let timer;

  function pairingBox() {
    const box = h('div', { class: 'box' });
    const client = ctx.client;

    if (client.mode === 'bridge' && !client.relayInfo) {
      box.append(h('div', { class: 'provider' },
        h('p', {}, 'The relay is off, so only this computer can use your providers. To let your glasses or phone reach them, run your own HTTPS tunnel to port 8788 and start Curlew with its address:'),
        command('CURLEW_RELAY=1 CURLEW_PUBLIC_URL=https://your-tunnel.example npm start'),
        h('p', { class: 'hint' }, 'Read the deployment guide before exposing anything: docs/deployment.md.')));
    } else if (client.mode === 'bridge') {
      const out = h('div', { class: 'provider stack', 'aria-live': 'polite' });
      const devices = h('div');
      const create = h('button', { type: 'button', class: 'btn primary', onclick: async () => {
        try {
          const pairing = await client.startPairing();
          const left = h('p', { class: 'hint' });
          const tick = () => {
            const s = Math.max(0, Math.round((pairing.expiresAt - Date.now()) / 1000));
            left.textContent = s ? `Single use. Expires in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.` : 'Expired. Create a new code.';
            if (!s) clearInterval(timer);
          };
          clearInterval(timer);
          timer = setInterval(tick, 1000);
          tick();
          const local = /^http:\/\/(127\.0\.0\.1|localhost)/.test(pairing.url);
          out.replaceChildren(...[h('p', {}, 'On the other device, open ', h('strong', {}, `${pairing.url}/glasses.html`), ' and enter:'),
            h('p', { class: 'pairing-code' }, pairing.code.replace(/(\d{4})/, '$1 ')), left,
            local && h('p', { class: 'hint' }, 'That address only works on this computer. Set CURLEW_PUBLIC_URL to your tunnel address for other devices.'),
            create, devices].filter(Boolean));
          create.textContent = 'New code';
        } catch (error) { toast(error.message); }
      } }, 'Create pairing code');
      const load = async () => {
        const list = await client.devices().catch(() => []);
        devices.replaceChildren(h('h2', { class: 'hint' }, list.length ? 'Paired devices' : 'No paired devices.'),
          ...list.map((d) => h('div', { class: 'row' }, h('span', { class: 'grow' }, d.name, h('small', {}, `Paired ${date(d.createdAt)}, expires ${date(d.expiresAt)}`)),
            h('button', { type: 'button', class: 'btn small danger', 'aria-label': `Revoke ${d.name}`, onclick: async () => { await client.revoke(d.id); toast(`${d.name} can no longer connect.`); load(); } }, 'Revoke'))),
          h('button', { type: 'button', class: 'btn small ghost', onclick: load }, 'Refresh'));
      };
      out.append(h('p', {}, `The relay is on at ${client.relayInfo.url}.`), create, devices);
      load();
      box.append(out);
    } else if (client.paired) {
      box.append(row('Paired with your computer', `${client.paired.url}, until ${date(client.paired.expiresAt)}`, 'Paired', 'ok'),
        h('div', { class: 'row' }, h('span', { class: 'grow' }, h('small', {}, 'Unpairing forgets the secret here. Revoke it on your computer too.')),
          h('button', { type: 'button', class: 'btn small danger', onclick: async () => { client.unpair(); await ctx.refresh(); draw(); } }, 'Unpair')));
    } else {
      const url = h('input', { type: 'url', class: 'field', placeholder: 'https://your-tunnel.example', 'aria-label': 'Your relay address', required: true });
      const code = h('input', { type: 'text', class: 'field', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '8-digit code', 'aria-label': 'Pairing code', required: true });
      if (client.mode === 'relay') url.value = location.origin;
      box.append(h('form', { class: 'provider', onsubmit: async (e) => {
        e.preventDefault();
        try {
          await client.pair(url.value, code.value.replace(/\D/g, ''), /Mobi/.test(navigator.userAgent) ? 'Phone' : 'Browser');
          await ctx.refresh();
          toast('Paired.');
          draw();
        } catch (error) { toast(error.message); }
      } }, h('p', {}, 'Use your own computer’s providers from this device.'),
        h('div', { class: 'keyform' }, url), h('div', { class: 'keyform' }, code, h('button', { type: 'submit', class: 'btn small primary' }, 'Pair'))));
    }
    return box;
  }

  function draw() {
    clearInterval(timer);
    const speech = 'speechSynthesis' in window;
    const glassesUrl = new URL('glasses.html', location.href).href.split('#')[0];
    root.replaceChildren(
      h('p', { class: 'lead' }, 'Curlew works with what you have. It can’t detect or pair glasses by itself, and it says so.'),
      h('section', { class: 'group' }, h('h2', {}, 'Status'), h('div', { class: 'box' },
        row('This device', 'Keyboard and touch. Text you type is the input.', 'Active', 'ok'),
        row('Meta Ray-Ban Display', 'No connection from here. Open Curlew on the glasses as a web app.', 'Not connected'),
        row('Meta Neural Band', 'Its handwriting reaches Curlew as text through the glasses’ composer. Curlew never reads muscle signals.', 'Indirect'),
        row('Read aloud', 'The browser’s own voice, on this device.', speech ? 'Available' : 'Unavailable', speech ? 'ok' : 'warn'))),
      h('section', { class: 'group' }, h('h2', {}, 'Pairing'), pairingBox()),
      h('section', { class: 'group' }, h('h2', {}, 'Add to your glasses'), h('div', { class: 'box' }, h('div', { class: 'provider' },
        h('ol', {},
          h('li', {}, 'In the Meta AI app, open Settings, App Info, and tap the version five times to turn on Developer Mode.'),
          h('li', {}, 'Open App Settings, Apps, Web Apps, Connect Web App.'),
          h('li', {}, 'Enter this address and save. It must start with https://.')),
        command(glassesUrl),
        h('p', { class: 'hint' }, 'From Meta’s documentation. Not yet tested on real glasses by this project.')))));
  }

  return { show: draw, hide: () => clearInterval(timer) };
}
