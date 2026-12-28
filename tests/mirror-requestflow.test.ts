import { test } from 'node:test';
import assert from 'node:assert/strict';
import { send, ask, again, sendByComment, startReason, type Flow } from '../mirror/requestflow.ts';
import { readRequest, type Request } from '../mirror/requests.ts';

const at = new Date('2026-12-25T10:00:00Z');
const note = (id: string, extra: Record<string, unknown> = {}) => ({ id, kind: 'Button', name: 'Export', where: 'Editor', text: 'Make it bigger', at: '2026-12-25T09:00:00.000Z', ...extra });

/** A stand-in for the page: every call in order, and switches that make one of them fail. */
function page(opts: { taken?: string[]; failSet?: string; failUpdate?: boolean; failFire?: boolean; failNote?: string; hold?: Promise<unknown> } = {}) {
  const log: string[] = [], writes: Record<string, unknown>[] = [], saved: Record<string, unknown>[] = [];
  const flow: Flow = {
    db: { doc: (path) => ({
      get: async () => { log.push('get ' + path); return { exists: (opts.taken ?? []).includes(path) }; },
      set: async (data) => { log.push('set ' + path.replace(/^events\/.*/, 'events/E')); if (opts.failSet && path.startsWith(opts.failSet)) throw new Error('unavailable'); writes.push({ path, ...data }); },
      update: async (data) => { log.push('update ' + path); await opts.hold; if (opts.failUpdate) throw new Error('unavailable'); writes.push({ path, ...data }); },
    }) },
    fire: async (text) => { log.push('fire ' + text); if (opts.failFire) throw new Error('tool failed'); },
    saveNote: async (n) => { log.push('note ' + n.id); if (opts.failNote === n.id) throw new Error('unavailable'); saved.push(n); },
    mirror: { version: '0.29.1', commit: '272a297' },
    now: () => at,
    random: (() => { let i = 0; return () => (i++ % 3 === 0 ? i / 100 : 0); })(), // a different id on each try
  };
  return { flow, log, writes, saved };
}
const ready = (id = 'CR-261225-AAA'): Request => ({ ...readRequest(id, { notes: [{ id: 'n1' }] }), state: 'ready', askAt: '2026-12-25T09:00:00.000Z' });

test('send: the request is saved before any note changes, then the event, then the task is started', async () => {
  const p = page();
  const out = await send(p.flow, [note('n1'), note('n2')]);
  const id = out.id;
  assert.match(id, /^CR-261225-[A-HJ-NP-Z2-9]{3}$/);
  assert.deepEqual(p.log, ['get requests/' + id, 'set requests/' + id, 'note n1', 'note n2', 'set events/E', 'fire Agentix_Arena: change ' + id, 'set events/E']);
  assert.deepEqual([out.started, out.request?.state, out.request?.ask, out.request?.notes.map((n) => n.id)], [true, 'queued', 'build', ['n1', 'n2']]);
  assert.deepEqual(p.saved.map((n) => [n.id, n.status, n.request, n.sentAt, n.text]), [['n1', 'sent', id, at.toISOString(), 'Make it bigger'], ['n2', 'sent', id, at.toISOString(), 'Make it bigger']]);
  assert.deepEqual(p.writes[0].mirror, { version: '0.29.1', commit: '272a297' });
});

test('send: when the request cannot be saved, no note changes and no task is started', async () => {
  const p = page({ failSet: 'requests/' });
  const out = await send(p.flow, [note('n1')]);
  assert.deepEqual([out.request, out.started, p.saved.length, p.log.some((l) => l.startsWith('fire'))], [null, false, 0, false]);
});

test('send: an id that is taken is never written over', async () => {
  const first = await send(page().flow, [note('n1')]);
  const p = page({ taken: ['requests/' + first.id] });
  const second = await send(p.flow, [note('n1')]);
  assert.notEqual(second.id, first.id);
  assert.equal(p.log.includes('set requests/' + first.id), false);
  // every id it tries is taken: nothing is written at all
  const stuck = page();
  stuck.flow.db = { doc: (path) => ({ get: async () => ({ exists: true }), set: async () => { stuck.log.push('set ' + path); }, update: async () => {} }) };
  const none = await send(stuck.flow, [note('n1')]);
  assert.deepEqual([none.request, stuck.log, stuck.saved], [null, [], []]);
});

test('send: one note that does not save does not stop the others or the start', async () => {
  const p = page({ failNote: 'n1' });
  const out = await send(p.flow, [note('n1'), note('n2')]);
  assert.deepEqual([out.started, p.saved.map((n) => n.id), out.request?.notes.map((n) => n.id)], [true, ['n2'], ['n1', 'n2']]);
});

test('send: a task that does not start leaves the request saved', async () => {
  const p = page({ failFire: true });
  const out = await send(p.flow, [note('n1')]);
  assert.deepEqual([out.started, out.request?.id, p.saved.length], [false, out.id, 1]);
});

test('ask: the page writes the ask and nothing else, then starts the task', async () => {
  const p = page();
  const out = await ask(p.flow, ready(), 'change', 'Make it blue');
  assert.deepEqual(p.log, ['update requests/CR-261225-AAA', 'set events/E', 'fire Agentix_Arena: change CR-261225-AAA', 'set events/E']);
  assert.deepEqual(p.writes[0], { path: 'requests/CR-261225-AAA', ask: 'change', askAt: at.toISOString(), askText: 'Make it blue' });
  assert.deepEqual([out.did, out.request?.ask, out.request?.askText, out.request?.state], ['started', 'change', 'Make it blue', 'ready']);
});

test('ask: nothing is written when the request no longer allows it', async () => {
  const p = page();
  assert.equal((await ask(p.flow, { ...ready(), ask: 'approve' }, 'discard')).did, 'moved');
  assert.equal((await ask(p.flow, { ...ready(), state: 'approved' }, 'approve')).did, 'moved');
  assert.deepEqual(p.log, []);
});

test('ask: a second press while the first is on its way does nothing', async () => {
  let release = () => {};
  const p = page({ hold: new Promise((r) => { release = () => r(null); }) });
  const first = ask(p.flow, ready(), 'approve'), second = await ask(p.flow, ready(), 'approve');
  release();
  assert.deepEqual([second.did, (await first).did], ['busy', 'started']);
  assert.deepEqual(p.log.filter((l) => l.startsWith('update') || l.startsWith('fire')).length, 2); // one write, one start
  assert.equal((await ask(p.flow, ready(), 'approve')).did, 'started'); // and the request is free again afterwards
});

test('ask: an ask that was not saved starts nothing, and one whose task does not start says so', async () => {
  const p = page({ failUpdate: true });
  assert.deepEqual([(await ask(p.flow, ready(), 'approve')).did, p.log], ['unsaved', ['update requests/CR-261225-AAA']]);
  const q = page({ failFire: true });
  const out = await ask(q.flow, ready(), 'approve');
  assert.deepEqual([out.did, out.request?.ask], ['unstarted', 'approve']);
});

test('again: "started again" is written only when the task really started', async () => {
  const waiting = { ...ready(), ask: 'build' as const };
  const p = page();
  assert.equal(await again(p.flow, waiting), 'started');
  assert.deepEqual(p.log, ['fire Agentix_Arena: change CR-261225-AAA', 'set events/E', 'set events/E']);
  const q = page({ failFire: true });
  assert.equal(await again(q.flow, waiting), 'unstarted');
  assert.deepEqual(q.log, ['fire Agentix_Arena: change CR-261225-AAA', 'set events/E']); // only the line that says why
});

test('sendByComment: the comment goes first, and a note sent this way no longer names an old request', async () => {
  const p = page();
  await sendByComment(async () => { p.log.push('comment'); }, p.flow.saveNote, [note('n1', { request: 'CR-OLD', status: 'sent' }), note('n2')], at);
  assert.deepEqual(p.log, ['comment', 'note n1', 'note n2']);
  assert.deepEqual(p.saved.map((n) => [n.id, n.status, n.sentAt, 'request' in n]), [['n1', 'sent', at.toISOString(), false], ['n2', 'sent', at.toISOString(), false]]);
  const q = page();
  await assert.rejects(sendByComment(async () => { throw Object.assign(new Error('no'), { code: 'consent_required' }); }, q.flow.saveNote, [note('n1')], at), { code: 'consent_required' });
  assert.deepEqual(q.saved, []);
});

test('a page that has no way to start the task says "not started" instead of failing', async () => {
  const p = page();
  p.flow.fire = () => { throw new TypeError('no connector'); };
  assert.equal((await send(p.flow, [note('n1')])).started, false);
  assert.equal((await ask(p.flow, ready(), 'approve')).did, 'unstarted');
  assert.equal(await again(p.flow, { ...ready(), ask: 'build' }), 'unstarted');
});

test('send: a second Send while the first is still saving does nothing', async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const p = page(), save = p.flow.saveNote, tick = () => new Promise((r) => setTimeout(r, 5));
  p.flow.saveNote = async (n) => { await gate; return save(n); };
  const first = send(p.flow, [note('n1')]);
  await tick(); // the first now waits on its note
  const second = send(p.flow, [note('n1')]);
  await tick();
  release();
  assert.deepEqual([(await second).busy, (await second).request, (await first).started], [true, null, true]);
  assert.equal(p.log.filter((l) => l.startsWith('set requests/')).length, 1);
  assert.equal(p.log.filter((l) => l.startsWith('fire')).length, 1);
  assert.equal(!!(await send(page().flow, [note('n2')])).request, true); // and Send is free again afterwards
});

test('a start that fails says why: in Updates and to the page', async () => {
  const p = page(), heard: string[][] = [];
  p.flow.failed = (id, why) => { heard.push([id, why]); };
  p.flow.fire = async () => { throw Object.assign(new Error('Ask the owner'), { code: 'consent_required' }); };
  assert.equal((await ask(p.flow, ready(), 'approve')).did, 'unstarted');
  assert.deepEqual(heard, [['CR-261225-AAA', 'consent_required: Ask the owner']]);
  assert.deepEqual(p.writes.at(-1)?.text, 'The cloud task did not start. Reason: consent_required: Ask the owner');
});

test('an answer that reports an error is not a start, and the answer to a start is kept short', async () => {
  const p = page();
  p.flow.fire = async () => ({ isError: true, content: [{ type: 'text', text: 'no such trigger' }] });
  assert.equal((await ask(p.flow, ready(), 'approve')).did, 'unstarted');
  assert.match(String(p.writes.at(-1)?.text), /no such trigger/);
  const q = page();
  q.flow.fire = async () => ({ payload: 'x'.repeat(5000) });
  assert.equal((await ask(q.flow, ready(), 'approve')).did, 'started');
  assert.equal(String(q.writes.at(-1)?.answer).length, 300);
});

test('startReason: something to read whatever was thrown', () => {
  assert.equal(startReason(new Error('tool failed')), 'tool failed');
  assert.equal(startReason({ code: 'timeout' }), 'timeout');
  assert.equal(startReason('plain words'), 'plain words');
  assert.equal(startReason(undefined), 'no reason given');
  assert.equal(startReason(new Error('y'.repeat(900))).length, 300);
});
