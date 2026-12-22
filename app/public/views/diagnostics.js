import { copy } from '../../shared/ui.js';
import { STATUS, h } from './dom.js';

export function mountDiagnostics(ctx, root) {
  async function facts() {
    let storage = 'Works';
    try { localStorage.setItem('curlew.probe', '1'); localStorage.removeItem('curlew.probe'); } catch { storage = 'Blocked'; }
    const synth = window.speechSynthesis;
    const registration = await navigator.serviceWorker?.getRegistration?.().catch(() => null);
    return [
      ['Mode', { bridge: 'Served by your computer', relay: 'Paired device', browser: 'Static website' }[ctx.client.mode]],
      ['Address', location.origin],
      ['Secure context', window.isSecureContext ? 'Yes' : 'No'],
      ['Viewport', `${innerWidth} × ${innerHeight} @${devicePixelRatio}x`],
      ['Speech', synth ? `${synth.getVoices().length} voices` : 'Not available'],
      ['Storage', storage],
      ['Network', navigator.onLine ? 'Online' : 'Offline'],
      ['Offline cache', registration ? 'Installed' : 'Not used'],
      ['Reduced motion', matchMedia('(prefers-reduced-motion: reduce)').matches ? 'On' : 'Off'],
      ...ctx.providers().map((p) => [`Provider: ${p.id}`, (STATUS[p.status] ?? STATUS.unavailable)[0]]),
    ];
  }

  async function draw() {
    await ctx.refresh();
    const rows = await facts();
    const requests = ctx.requests().map((r) => `${r.provider}: ${r.ok ? 'answered' : r.code ?? 'failed'} in ${r.ms} ms`);
    const report = [...rows.map(([k, v]) => `${k}: ${v}`), ...requests.map((r) => `Request ${r}`), `Browser: ${navigator.userAgent}`].join('\n');
    const table = (entries) => h('div', { class: 'box' }, h('table', { class: 'kv' }, h('tbody', {}, entries.map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v))))));
    root.replaceChildren(
      h('section', { class: 'group' }, h('h2', {}, 'This session'), table(rows)),
      h('section', { class: 'group' }, h('h2', {}, 'Requests'),
        requests.length ? table(ctx.requests().map((r) => [r.provider, `${r.ok ? 'Answered' : r.code ?? 'Failed'} in ${r.ms} ms`]))
          : h('p', { class: 'hint' }, 'None yet. Timings appear here; questions and answers never do.')),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn', onclick: (e) => copy(e.currentTarget, report) }, h('span', { 'data-label': true }, 'Copy report')),
        h('button', { type: 'button', class: 'btn ghost', onclick: draw }, 'Refresh')));
  }

  return { show: draw };
}
