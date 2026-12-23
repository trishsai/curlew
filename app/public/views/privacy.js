import { PROVIDERS } from '../providers/info.js';
import { toast } from '../../shared/ui.js';
import { h } from './dom.js';

export function mountPrivacy(ctx, root) {
  const dialog = document.getElementById('erase-dialog');
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'erase') return;
    ctx.memory.clearAll();
    for (const key of ['provider', 'models', 'ollama', 'relay']) ctx.prefs.set(key, null);
    ctx.client.unpair();
    ctx.setProvider('mock');
    draw();
    toast('Everything saved in this browser was erased.');
  });

  function servers() {
    const { mode, paired, hostedLink } = ctx.client;
    if (mode === 'bridge') return 'This page is served by Curlew on your own computer. Questions and keys stay on it, apart from what goes to your provider.';
    if (paired && hostedLink && paired.url === location.origin) {
      return 'This device sends signed requests to your Curlew link on Vercel, which passes a confirmed question to your provider. The link stores paired devices and usage counts. While another device is listening it also stores the latest question and answer, so that device can fetch them: stopping removes them, they can’t be fetched after ten minutes, and the next save clears them.';
    }
    if (mode === 'relay') return 'This device talks to Curlew on your own computer through your tunnel. The tunnel provider can see that traffic exists, and who handles its TLS may be able to read it.';
    return hostedLink
      ? 'Until you pair this device, a question you ask here is not sent to a Curlew server. The web host logs file requests as any website does.'
      : 'This page is static files. Curlew runs no server that receives your questions; the web host logs file requests as any website does.';
  }

  function draw() {
    const n = (list, one, many) => `${list.length} ${list.length === 1 ? one : many}`;
    root.replaceChildren(
      h('p', { class: 'lead' }, 'Only a question you confirm is sent, and only to the provider you chose.'),
      h('section', { class: 'group' }, h('h2', {}, 'Where a question goes'), h('div', { class: 'box' },
        h('table', { class: 'kv' }, h('tbody', {}, Object.values(PROVIDERS).map((p) => h('tr', {}, h('th', { scope: 'row' }, p.label), h('td', {}, p.goes))))))),
      h('section', { class: 'group' }, h('h2', {}, 'Saved in this browser'), h('div', { class: 'box' },
        h('table', { class: 'kv' }, h('tbody', {},
          [['History', n(ctx.memory.history(), 'answer', 'answers')], ['Corrections', n(ctx.memory.rules(), 'rule', 'rules')], ['Pairing secret', ctx.client.paired ? 'Stored' : 'None'], ['API keys and sign-ins', 'Never stored in the browser']]
            .map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v))))),
        h('div', { class: 'row' }, h('span', { class: 'grow' }, h('small', {}, 'Removes everything above from this browser.')),
          h('button', { type: 'button', class: 'btn small danger', onclick: () => { dialog.returnValue = ''; dialog.showModal(); } }, 'Erase everything')))),
      h('section', { class: 'group' }, h('h2', {}, 'Servers'), h('div', { class: 'box' }, h('div', { class: 'provider' },
        h('p', {}, servers())))));
  }

  return { show: draw };
}
