import { copy, toast } from '../../shared/ui.js';
import { h } from './dom.js';

const date = (at) => new Date(at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const row = (title, note, tag, tone = '') => h('div', { class: 'row' },
  h('span', { class: 'grow' }, title, h('small', {}, note)), h('span', { class: `tag ${tone}` }, tag));
const command = (text) => h('div', { class: 'code' }, h('pre', {}, text),
  h('button', { type: 'button', class: 'btn small', onclick: (e) => copy(e.currentTarget, text) }, h('span', { 'data-label': true }, 'Copy')));
const thisDevice = () => (/Mobi/.test(navigator.userAgent) ? 'Phone' : 'Computer');

export function mountDevice(ctx, root) {
  let timer;

  const onOwnLink = () => ctx.client.hostedLink && ctx.client.paired?.url === location.origin;

  /** One-time codes and the list of paired devices: on your computer, or signed in to your hosted link. */
  function deviceManager({ extra = [] } = {}) {
    const client = ctx.client;
    const code = h('div', { class: 'stack', 'aria-live': 'polite' });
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
        code.replaceChildren(...[
          h('p', {}, 'On the glasses, open ', h('strong', {}, `${pairing.url}/glasses.html`), ', choose to pair, and enter this code. On a phone, open Curlew, then Device.'),
          h('p', { class: 'pairing-code' }, pairing.code.replace(/(\d{4})/, '$1 ')), left,
          local && h('p', { class: 'hint' }, 'That address only works on this computer. Set CURLEW_PUBLIC_URL to your tunnel address for other devices.'),
        ].filter(Boolean));
        create.textContent = 'New code';
      } catch (error) { toast(error.message); }
    } }, 'Create pairing code');

    const load = async () => {
      let list;
      try { list = await client.devices(); } catch (error) {
        devices.replaceChildren(h('p', { class: 'hint' }, error.message));
        return;
      }
      devices.replaceChildren(h('h3', { class: 'hint' }, list.length ? 'Paired devices' : 'No paired devices yet.'),
        ...list.map((d) => h('div', { class: 'row' },
          h('span', { class: 'grow' }, d.id === client.paired?.id ? `${d.name} (this one)` : d.name, h('small', {}, `Paired ${date(d.createdAt)}, expires ${date(d.expiresAt)}`)),
          h('button', { type: 'button', class: 'btn small danger', 'aria-label': `Revoke ${d.name}`, onclick: async () => {
            try {
              await client.revoke(d.id);
              toast(`${d.name} can no longer connect.`);
              if (d.id === client.paired?.id) { client.unpair(); await ctx.refresh(); return draw(); }
              load();
            } catch (error) { toast(error.message); }
          } }, 'Revoke'))),
        h('button', { type: 'button', class: 'btn small ghost', onclick: load }, 'Refresh list'));
    };
    load();
    return [h('div', { class: 'actions' }, create, ...extra), code, devices];
  }

  /** Sign in to the hosted link to add your glasses or phone, and to remove them. */
  function ownerBox() {
    const client = ctx.client;
    const inner = h('div', { class: 'provider stack' }, h('p', { class: 'hint' }, 'Checking'));

    async function fill() {
      let owner;
      try { owner = await client.ownerSession(); } catch (error) {
        inner.replaceChildren(h('p', {}, error.message), h('button', { type: 'button', class: 'btn small', onclick: fill }, 'Try again'));
        return;
      }
      if (!owner) {
        const password = h('input', { type: 'password', class: 'field', autocomplete: 'current-password', 'aria-label': 'Owner password', placeholder: 'Owner password', required: true });
        const submit = h('button', { type: 'submit', class: 'btn small primary' }, 'Sign in');
        inner.replaceChildren(
          h('p', {}, 'Sign in to add your glasses or phone, or to remove them. Only the owner of this link can.'),
          h('form', { class: 'keyform', onsubmit: async (e) => {
            e.preventDefault();
            submit.disabled = true;
            try {
              await client.ownerLogin(password.value);
              await fill();
              inner.querySelector('button')?.focus();
            } catch (error) {
              toast(error.message);
              password.select();
            } finally {
              submit.disabled = false;
            }
          } }, password, submit));
        return;
      }
      const pairSelf = !client.paired && h('button', { type: 'button', class: 'btn', onclick: async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try {
          const { code, url } = await client.startPairing();
          await client.pair(url, code, thisDevice());
          await ctx.refresh();
          toast('This device is paired.');
          draw();
        } catch (error) {
          toast(error.message);
          button.disabled = false;
        }
      } }, 'Pair this device');
      inner.replaceChildren(
        ...deviceManager({ extra: [pairSelf].filter(Boolean) }),
        h('button', { type: 'button', class: 'btn small ghost', onclick: async () => {
          clearInterval(timer);
          await client.ownerLogout().catch((error) => toast(error.message));
          fill();
        } }, 'Sign out'));
    }
    fill();
    return h('div', { class: 'box' }, inner);
  }

  function computerBox() {
    const client = ctx.client;
    if (!client.relayInfo) {
      return h('div', { class: 'box' }, h('div', { class: 'provider' },
        h('p', {}, 'The relay is off, so only this computer can use your providers. To let your glasses or phone reach them, run your own HTTPS tunnel to port 8788 and start Curlew with its address:'),
        command('CURLEW_RELAY=1 CURLEW_PUBLIC_URL=https://your-tunnel.example npm start'),
        h('p', { class: 'hint' }, 'Read the deployment guide before exposing anything: docs/deployment.md.')));
    }
    return h('div', { class: 'box' }, h('div', { class: 'provider stack' },
      h('p', {}, `The relay is on at ${client.relayInfo.url}.`), ...deviceManager()));
  }

  /** This browser's own pairing. */
  function thisDeviceBox() {
    const client = ctx.client;
    const box = h('div', { class: 'box' });
    if (client.paired) {
      box.append(
        row(onOwnLink() ? 'Paired with your Curlew link' : 'Paired with your computer', `${client.paired.url}, until ${date(client.paired.expiresAt)}`, 'Paired', 'ok'),
        h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Hear answers here', h('small', {}, 'Ask on your glasses and listen on this device.')),
          h('a', { class: 'btn small primary', href: '#/listen' }, 'Listen')),
        h('div', { class: 'row' }, h('span', { class: 'grow' }, h('small', {}, `Unpairing forgets the secret here. Revoke it ${onOwnLink() ? 'below' : 'on your computer'} too.`)),
          h('button', { type: 'button', class: 'btn small danger', onclick: async () => { client.unpair(); await ctx.refresh(); draw(); } }, 'Unpair')));
      return box;
    }
    const url = h('input', { type: 'url', class: 'field', placeholder: 'https://your-tunnel.example', 'aria-label': 'Relay address', required: true });
    const code = h('input', { type: 'text', class: 'field', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '8-digit code', 'aria-label': 'Pairing code', required: true });
    if (client.hostedLink || client.mode === 'relay') url.value = location.origin;
    const form = h('form', { class: 'provider', onsubmit: async (e) => {
      e.preventDefault();
      try {
        await client.pair(url.value, code.value.replace(/\D/g, ''), thisDevice());
        await ctx.refresh();
        toast('Paired.');
        draw();
      } catch (error) { toast(error.message); }
    } });
    const submit = h('div', { class: 'keyform' }, code, h('button', { type: 'submit', class: 'btn small primary' }, 'Pair'));
    form.append(h('p', {}, client.hostedLink ? 'Have a code from another device? Enter it here.' : 'Use your own computer’s providers from this device.'));
    // On the hosted copy the address is this page, unless you would rather pair with your computer.
    const address = h('div', { class: 'keyform' }, url);
    if (client.hostedLink) form.append(submit, h('details', {}, h('summary', {}, 'Pair with your computer instead'), address));
    else form.append(address, submit);
    box.append(form);
    return box;
  }

  function glassesBox() {
    const glassesUrl = new URL('glasses.html', location.href).href.split('#')[0];
    const secure = glassesUrl.startsWith('https:');
    return h('div', { class: 'box' }, h('div', { class: 'provider stack' },
      h('ol', {},
        h('li', {}, 'Get your Meta developer account verified and make a test account. Meta requires both before Developer Mode can be used.'),
        h('li', {}, 'In the Meta AI app, open Settings, App Info, and tap the version five times to turn on Developer Mode.'),
        h('li', {}, 'Open App Settings, Apps, Web Apps, Connect Web App, then enter this address and save. It must start with https://.')),
      command(glassesUrl),
      secure && h('a', { class: 'btn', href: `fb-viewapp://web_app_deep_link?appName=Curlew&appUrl=${encodeURIComponent(glassesUrl)}` }, 'Open in the Meta AI app'),
      h('p', { class: 'hint' }, 'Curlew appears at the bottom of the app grid on the glasses. From Meta’s documentation; not yet tested on real glasses by this project.')));
  }

  function draw() {
    clearInterval(timer);
    const speech = 'speechSynthesis' in window;
    const bridge = ctx.client.mode === 'bridge';
    root.replaceChildren(...[
      h('p', { class: 'lead' }, 'Curlew works with what you have. It can’t detect or pair glasses by itself, and it says so.'),
      h('section', { class: 'group' }, h('h2', {}, 'Status'), h('div', { class: 'box' },
        row('This device', 'Keyboard and touch. Text you type is the input.', 'Active', 'ok'),
        row('Meta Ray-Ban Display', 'No connection from here. Open Curlew on the glasses as a web app.', 'Not connected'),
        row('Meta Neural Band', 'Its handwriting reaches Curlew as text through the glasses’ composer. Curlew never reads muscle signals.', 'Indirect'),
        row('Read aloud', 'The browser’s own voice, through this device’s current sound output.', speech ? 'Available' : 'Unavailable', speech ? 'ok' : 'warn'))),
      h('section', { class: 'group' }, h('h2', {}, bridge ? 'Pairing' : 'This device'), bridge ? computerBox() : thisDeviceBox()),
      !bridge && ctx.client.hostedLink && h('section', { class: 'group' }, h('h2', {}, 'Your glasses and other devices'), ownerBox()),
      h('section', { class: 'group' }, h('h2', {}, 'Add to your glasses'), glassesBox()),
    ].filter(Boolean));
  }

  return { show: draw, hide: () => clearInterval(timer) };
}
