// The dashboard's one document: validation, progress, and the public projection.
// Anything that leaves through publicView() is copied field by field. Nothing is passed through.
export const STATUSES = ['backlog', 'progress', 'blocked', 'done'];
export const TYPES = ['task', 'bug', 'idea', 'research', 'hardware', 'feature'];
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const LIMITS = { items: 1000, milestones: 50, updates: 300, checklist: 50 };

export class Invalid extends Error {}

const text = (value, max, { required = false, lines = false } = {}) => {
  const clean = String(value ?? '')
    .replace(lines ? /[\u0000-\u0008\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]+/g, lines ? '' : ' ')
    .trim();
  if (required && !clean) throw new Invalid('A title is missing.');
  if (clean.length > max) throw new Invalid(`Text is longer than ${max} characters.`);
  return clean;
};
const id = (value) => {
  if (typeof value !== 'string' || !/^[\w-]{1,40}$/.test(value)) throw new Invalid('An id is not valid.');
  return value;
};
const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
const date = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(Date.parse(value)) ? value : '');
const stamp = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null);
const list = (value, max, what) => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max || value.some((v) => !v || typeof v !== 'object')) throw new Invalid(`The list of ${what} is not valid.`);
  return value;
};
const unique = (entries, what) => {
  if (new Set(entries.map((e) => e.id)).size !== entries.length) throw new Invalid(`Two ${what} share an id.`);
  return entries;
};

/** Rebuild a document from untrusted input. `previous` keeps server-owned fields honest. */
export function sanitize(input, previous = null, now = new Date().toISOString()) {
  if (!input || typeof input !== 'object') throw new Invalid('The document is not valid.');
  const before = new Map((previous?.items ?? []).map((i) => [i.id, i]));
  const milestones = unique(list(input.milestones, LIMITS.milestones, 'milestones').map((m, order) => ({
    id: id(m.id), title: text(m.title, 120, { required: true }), summary: text(m.summary, 300), public: m.public === true, order,
  })), 'milestones');
  const known = new Set(milestones.map((m) => m.id));
  const items = unique(list(input.items, LIMITS.items, 'items').map((i) => {
    const old = before.get(i.id);
    const status = oneOf(i.status, STATUSES, 'backlog');
    return {
      id: id(i.id),
      title: text(i.title, 160, { required: true }),
      type: oneOf(i.type, TYPES, 'task'),
      status,
      priority: oneOf(i.priority, PRIORITIES, 'normal'),
      due: date(i.due),
      notes: text(i.notes, 8000, { lines: true }),
      nextStep: text(i.nextStep, 300),
      checklist: list(i.checklist, LIMITS.checklist, 'checklist steps').map((c) => ({ text: text(c.text, 200), done: c.done === true })).filter((c) => c.text),
      milestoneId: known.has(i.milestoneId) ? i.milestoneId : '',
      public: i.public === true, // private unless explicitly published
      publicSummary: text(i.publicSummary, 500),
      createdAt: old?.createdAt ?? stamp(i.createdAt) ?? now,
      updatedAt: stamp(i.updatedAt) ?? now,
      completedAt: status === 'done' ? (old?.completedAt ?? stamp(i.completedAt) ?? now) : null,
    };
  }), 'items');
  const updates = unique(list(input.updates, LIMITS.updates, 'updates').map((u) => ({
    id: id(u.id), date: date(u.date) || now.slice(0, 10), title: text(u.title, 160, { required: true }), body: text(u.body, 2000, { lines: true }), public: u.public === true,
  })), 'updates');
  return { version: 1, sessionVersion: previous?.sessionVersion ?? 1, updatedAt: now, milestones, items, updates };
}

/** A milestone is complete only when every item in it is done, private ones included. */
export const milestoneDone = (data, milestoneId) => {
  const items = data.items.filter((i) => i.milestoneId === milestoneId);
  return items.length > 0 && items.every((i) => i.status === 'done');
};

export function publicView(data) {
  const milestones = data.milestones.filter((m) => m.public).map((m) => {
    const shown = data.items.filter((i) => i.public && i.milestoneId === m.id);
    return {
      id: m.id, title: m.title, summary: m.summary, done: milestoneDone(data, m.id),
      itemsDone: shown.filter((i) => i.status === 'done').length, itemsTotal: shown.length,
    };
  });
  const shownMilestones = new Set(milestones.map((m) => m.id));
  return {
    updatedAt: data.updatedAt,
    progress: { completed: milestones.filter((m) => m.done).length, total: milestones.length },
    milestones,
    items: data.items.filter((i) => i.public).map((i) => ({
      title: i.title, summary: i.publicSummary, type: i.type, status: i.status,
      milestoneId: shownMilestones.has(i.milestoneId) ? i.milestoneId : '',
      completedAt: i.completedAt ? i.completedAt.slice(0, 10) : null,
    })),
    updates: data.updates.filter((u) => u.public).reverse().map((u) => ({ date: u.date, title: u.title, body: u.body })).sort((a, b) => b.date.localeCompare(a.date)),
  };
}
