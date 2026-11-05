import { MODEL_NOTES, PROVIDERS } from '../providers/info.js';
import { busy } from '../../shared/loader.js';
import { copy, popovers, toast } from '../../shared/ui.js';
import { STATUS, h, icon, toggle } from './dom.js';

const USAGE_URL = 'https://chatgpt.com/settings/usage';
const external = (href, text) => h('a', { href, target: '_blank', rel: 'noreferrer' }, text);

function command(text) {
  return h('div', { class: 'code' }, h('pre', {}, text),
    h('button', { type: 'button', class: 'btn small', onclick: (e) => copy(e.currentTarget, text) }, h('span', { 'data-label': true }, 'Copy')));
}
const details = (summary, ...body) => h('details', {}, h('summary', {}, summary), ...body);
const START = 'git clone https://github.com/trishsai/curlew\ncd curlew/app\nnpm start';

export function mountProviders(ctx, root) {
  const results = new Map(); // test results survive re-renders

  async function run(button, id, work) {
    busy(button, true);
    button.disabled = true;
    try {
      results.set(id, { ok: true, text: (await work()) ?? '' });
    } catch (error) {
      results.set(id, { ok: false, text: error.message });
    }
    await ctx.refresh();
    draw();
    root.querySelector(`[data-result="${id}"]`)?.focus();
  }

  function modelPicker(p) {
    if (p.models.length < 2) return p.models[0] && p.id !== 'mock' ? h('span', { class: 'tag' }, p.models[0]) : null;
    const chosen = ctx.model(p.id) ?? (p.model === 'auto' ? p.models.at(p.id === 'chatgpt' ? -1 : 0) : p.model);
    const pop = h('div', { class: 'pop', id: `model-pop-${p.id}`, popover: 'auto', role: 'menu', 'aria-label': `Model for ${PROVIDERS[p.id].label}` },
      p.models.map((m) => h('button', { type: 'button', class: 'menu-item', role: 'menuitemradio', 'aria-checked': String(m === chosen), onclick: () => {
        ctx.setModel(p.id, m);
        pop.hidePopover();
        draw();
        root.querySelector(`[data-pop="model-pop-${p.id}"]`)?.focus();
      } }, h('span', {}, m, MODEL_NOTES[m] && h('small', {}, MODEL_NOTES[m])), h('span', { class: 'tick' }, icon('check')))));
    const trigger = h('button', { type: 'button', class: 'btn small', 'data-pop': pop.id, 'aria-label': `Model: ${chosen}` }, chosen, icon('chevron'));
    return [trigger, pop];
  }

  function keyForm(p) {
    const input = h('input', { type: 'password', class: 'field', autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste API key', 'aria-label': `${PROVIDERS[p.id].label}` });
    const save = h('button', { type: 'submit', class: 'btn small' }, 'Save key');
    return h('form', { class: 'keyform', onsubmit: (e) => {
      e.preventDefault();
      const key = input.value;
      input.value = '';
      run(save, p.id, async () => { await ctx.client.saveKey(p.id, key); return 'Saved on your computer. Test it to check it works.'; });
    } }, input, save);
  }

  function extras(id, p) {
    const bridge = ctx.client.mode === 'bridge';
    if (id === 'mock') return [];
    if (id === 'ollama') {
      const steps = details('Set up Ollama',
        h('ol', {},
          h('li', {}, 'Install it from ', external('https://ollama.com/download', 'ollama.com'), ' and open it.'),
          h('li', {}, 'Download a model once. The quickstart model is about 7.2 GB and wants 8 GB of memory:'),
        ),
        command('ollama pull gemma4:e2b'),
        ctx.client.mode === 'browser' && h('div', {},
          h('p', {}, 'For this website to reach it, allow this address, then restart Ollama (macOS):'),
          command(`launchctl setenv OLLAMA_ORIGINS "${location.origin}"`),
          h('p', {}, 'Your browser may ask to let this site reach apps on your computer. Safari blocks it; run Curlew locally instead.')),
        h('p', {}, 'Curlew only lists models stored on your computer. Cloud models are hidden.'));
      return ctx.client.mode === 'browser'
        ? [toggle('Let this page use Ollama on this computer', 'Requests go from this browser to 127.0.0.1.', ctx.prefs.get('ollama', false), async (on) => {
            ctx.prefs.set('ollama', on);
            results.delete(id);
            await ctx.refresh();
            draw();
          }), steps]
        : [steps];
    }
    if (!bridge || p.status === 'unavailable') {
      const link = ctx.client.hostedLink && (ctx.client.paired ? ctx.client.paired.url === location.origin : true);
      const apiKey = id === 'openai' || id === 'anthropic';
      return [details('How to use it',
        h('p', {}, link && apiKey
          ? 'On your Curlew link, this works once you add your own API key to the link’s settings on Vercel and pair this device. Keys are never typed into this page.'
          : ctx.client.mode === 'relay' && !link
            ? 'Your computer decides which providers paired devices may use (CURLEW_RELAY_PROVIDERS).'
            : 'Keys and sign-ins never go to a web page. Run Curlew on your computer:'),
        ctx.client.mode === 'browser' && !(link && apiKey) && command(START))];
    }
    if (id === 'chatgpt') {
      const connected = p.status === 'ready' || p.status === 'plan_off';
      return [
        connected && h('p', { class: 'result' }, `Connected as ${p.account ?? 'your ChatGPT account'}.`),
        h('div', { class: 'controls' },
          p.status !== 'ready' && h('button', { type: 'button', class: 'btn small primary', onclick: async (e) => {
            const button = e.currentTarget;
            busy(button, true);
            try { location.assign((await ctx.client.connectChatGPT()).url); } catch (error) { toast(error.message); busy(button, false); }
          } }, 'Continue with ChatGPT'),
          connected && h('button', { type: 'button', class: 'btn small danger', onclick: (e) => run(e.currentTarget, id, async () => {
            const { revoked } = await ctx.client.disconnectChatGPT();
            return revoked ? 'Disconnected and revoked.' : 'Removed from this computer. Also remove Curlew in ChatGPT’s settings.';
          }) }, 'Disconnect'),
          external(USAGE_URL, 'Manage usage')),
        details('About this sign-in',
          h('p', {}, 'OpenAI’s preview for open-source apps that run on your own computer. It needs ChatGPT Plus or Pro and uses your plan’s limits. Tokens stay in a private file on your computer.')),
      ];
    }
    const site = id === 'openai' ? ['https://platform.openai.com/api-keys', 'OpenAI dashboard'] : ['https://platform.claude.com/', 'Claude Console'];
    return [
      keyForm(p),
      p.keySource && h('p', { class: 'result' }, p.keySource === 'curlew' ? 'Using the key saved in Curlew’s private file.' : `Using the key from your ${p.keySource === 'keychain' ? 'macOS Keychain' : 'environment'}.`),
      h('div', { class: 'controls' },
        p.keySource === 'curlew' && h('button', { type: 'button', class: 'btn small danger', onclick: (e) => run(e.currentTarget, id, async () => { await ctx.client.removeKey(id); return 'Saved key removed.'; }) }, 'Remove saved key'),
        external(site[0], `Create a key in the ${site[1]}`)),
    ];
  }

  function card(id) {
    const info = PROVIDERS[id];
    const p = ctx.providers().find((x) => x.id === id) ?? { id, ready: false, status: 'unavailable', models: [] };
    const [status, tone] = STATUS[p.status] ?? STATUS.unavailable;
    const selected = ctx.provider() === id;
    const result = results.get(id);
    return h('article', { class: 'provider', 'data-provider': id },
      h('div', { class: 'provider-head' }, h('h2', {}, info.label), selected && h('span', { class: 'tag ok' }, 'In use'), h('span', { class: `tag ${tone}` }, status)),
      h('dl', {}, h('dt', {}, 'Cost'), h('dd', {}, info.billing), h('dt', {}, 'Your question goes'), h('dd', {}, info.goes)),
      h('div', { class: 'controls' },
        !selected && h('button', { type: 'button', class: 'btn small primary', disabled: !p.ready, onclick: () => { ctx.setProvider(id); draw(); root.querySelector(`[data-provider="${id}"] [data-test]`)?.focus(); } }, 'Use'),
        p.status !== 'unavailable' && (ctx.client.mode !== 'relay' || id === 'mock') && h('button', { type: 'button', class: 'btn small', 'data-test': true, onclick: (e) => run(e.currentTarget, id, () => ctx.client.test(id)) }, 'Test connection'),
        p.ready && modelPicker(p)),
      result && h('p', { class: `result ${result.ok ? 'ok' : 'bad'}`, role: 'status', tabindex: '-1', 'data-result': id }, result.text),
      ...extras(id, p));
  }

  function draw() {
    const open = new Set([...root.querySelectorAll('details[open]')].map((d) => d.closest('[data-provider]')?.dataset.provider));
    root.replaceChildren(
      h('p', { class: 'lead' }, 'You pick who answers. Curlew never switches to another provider on its own.'),
      h('div', { class: 'box' }, Object.keys(PROVIDERS).map(card)));
    for (const id of open) root.querySelector(`[data-provider="${id}"] details`)?.setAttribute('open', '');
    popovers(root);
  }

  return {
    async show(query) {
      const outcome = query?.get('chatgpt');
      if (outcome) {
        toast({ connected: 'ChatGPT connected.', noplan: 'Signed in, but plan use was not allowed. Connect again to allow it.', failed: 'ChatGPT sign-in did not finish.' }[outcome] ?? '');
        history.replaceState(null, '', '#/providers');
      }
      draw();
      await ctx.refresh();
      draw();
    },
  };
}
