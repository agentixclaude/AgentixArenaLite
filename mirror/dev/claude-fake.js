// Local stand-in for the page platform, for preview on this computer only: window.claude with a small in-memory
// database and recorders. Nothing here is part of the real page. serve.mjs puts it in front of the page's own script.
(() => {
  const seed = window.__DEV_SEED__ || {};
  const store = new Map(); // 'collection/id' -> data
  const watchers = []; // { col, order, cap, cb }
  const calls = (window.__devCalls = []); // every write, message and task call, in order
  const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const rec = (kind, data) => calls.push({ kind, ...copy(data) });
  for (const [col, docs] of Object.entries(seed.db || {})) for (const d of docs) store.set(`${col}/${d.id}`, copy(d.data));

  const parent = (path) => path.slice(0, path.lastIndexOf('/'));
  // as on the real platform, what a read hands out is frozen: page code that changes it in place fails here too
  const frozen = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(frozen); Object.freeze(v); } return v; };
  const docSnap = (path) => ({ id: path.split('/').pop(), exists: store.has(path), data: () => frozen(copy(store.get(path))), metadata: { fromCache: false } });
  const list = (col, order, cap) => {
    let docs = [...store.keys()].filter((k) => parent(k) === col).sort().map(docSnap);
    if (order) {
      const sign = order.dir === 'desc' ? -1 : 1;
      docs.sort((a, b) => { const x = a.data()[order.field], y = b.data()[order.field]; return (x < y ? -1 : x > y ? 1 : 0) * sign; });
    }
    if (cap) docs = docs.slice(0, cap);
    return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f), metadata: { fromCache: false } };
  };
  const tell = (col) => watchers.filter((w) => w.col === col).forEach((w) => queueMicrotask(() => w.cb(list(w.col, w.order, w.cap))));

  const doc = (path) => ({
    get: async () => docSnap(path),
    set: async (data) => { rec('db.set', { path, data }); store.set(path, copy(data)); tell(parent(path)); },
    update: async (data) => {
      rec('db.update', { path, data });
      if (!store.has(path)) throw Object.assign(new Error('not found'), { code: 'not-found' });
      store.set(path, { ...store.get(path), ...copy(data) }); tell(parent(path));
    },
    delete: async () => { rec('db.delete', { path }); store.delete(path); tell(parent(path)); },
  });
  const query = (col, order, cap) => ({
    orderBy: (field, dir = 'asc') => query(col, { field, dir }, cap),
    limit: (n) => query(col, order, n),
    get: async () => list(col, order, cap),
    onSnapshot: (cb) => {
      const w = { col, order, cap, cb };
      watchers.push(w);
      queueMicrotask(() => cb(list(col, order, cap)));
      return () => watchers.splice(watchers.indexOf(w), 1);
    },
    doc: (id) => doc(`${col}/${id}`),
  });

  const caps = {
    db: { doc, collection: (name) => query(name) },
    comments: {
      canSendToClaude: async () => 'available',
      anchorFor: async (el) => ({ id: el?.id ?? '' }),
      sendToClaude: async ({ text }) => { rec('comment', { text }); },
    },
    mcp: {
      callTool: async (server, tool, args) => {
        rec('task', { server, tool, args });
        // seed.failTools names tools that fail here, to try the page when a task cannot be started
        if ((seed.failTools ?? []).includes(tool)) throw Object.assign(new Error('tool failed'), { code: 'tool_error' });
        return { payload: tool === 'list_deployments' ? (seed.deploy ?? { deployments: [] }) : {} };
      },
    },
    sample: {
      json: async (text, opts) => { rec('ask', { text, tier: opts?.modelTier, images: opts?.images?.length ?? 0 }); return copy(seed.answer ?? {}); },
      limits: async () => ({}),
    },
    downloads: { save: async ({ filename }) => { rec('download', { filename }); } },
  };
  // seed.without names capabilities this viewer does not have, to try the page without them
  window.claude = { use: async (name) => ((seed.without ?? []).includes(name) ? null : caps[name] ?? null) };
})();
