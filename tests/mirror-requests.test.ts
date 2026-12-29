import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestId, route, newRequest, readRequest, canAsk, card, startLink, waitsForOwner, followed, requestOf, noteStatus, wayLine, taskSays, commentSays, oldFlowReset, triggerText, eventFor, type Ask, type State } from '../mirror/requests.ts';

const at = new Date('2026-12-25T10:00:00Z');
const ASKS: Ask[] = ['build', 'change', 'approve', 'discard'];

test('requestId: the day and three characters that cannot be misread', () => {
  assert.equal(requestId(at, () => 0), 'CR-261225-AAA');
  assert.match(requestId(at), /^CR-261225-[A-HJ-NP-Z2-9]{3}$/);
});

test('route: changes to the backend page and "Add to the site" stay off the cloud task', () => {
  assert.equal(route({ kind: 'Backend tab' }), 'mac');
  assert.equal(route({ kind: 'Template' }), 'mac');
  for (const kind of ['Button', 'Tab', 'Whole site', undefined]) assert.equal(route({ kind }), 'task');
});

test('newRequest: queued, asked to build, with only the note fields a task needs', () => {
  const r = newRequest('CR-261225-AAA', [{ id: 'n1', kind: 'Button', name: 'Export', where: 'Editor', text: 'Make it bigger', css: 'x', status: 'sent', skip: false }], { version: '0.29.1', commit: '272a297' }, '2026-12-25T10:00:00.000Z');
  assert.deepEqual([r.state, r.ask, r.askAt, r.owner, r.pr, r.error], ['queued', 'build', '2026-12-25T10:00:00.000Z', '', null, '']);
  assert.deepEqual(r.notes, [{ id: 'n1', kind: 'Button', name: 'Export', where: 'Editor', view: '', type: '', text: 'Make it bigger', words: '', was: '', look: [] }]);
  assert.deepEqual([r.id, r.createdAt, r.mirror], ['CR-261225-AAA', '2026-12-25T10:00:00.000Z', { version: '0.29.1', commit: '272a297' }]);
});

test('readRequest: a document with anything in it still gives a whole request', () => {
  for (const raw of [undefined, null, 'x', [], { state: 'exploded', pr: 'no', replies: [1], notes: 'none', checks: 3, merged: {} }]) {
    const r = readRequest('CR-1', raw);
    assert.deepEqual([r.id, r.state, r.notes, r.pr, r.replies, r.checks, r.merged, r.testUrl], ['CR-1', 'queued', [], null, {}, null, null, '']);
  }
  const good = readRequest('CR-2', { state: 'ready', ask: '', pr: { number: 21, url: 'https://github.com/o/r/pull/21' }, replies: { n1: 'Done', n2: 5 }, checks: { tests: '606 of 606', typecheck: 'passed', build: 'passed' }, testUrl: 'https://t.example' });
  assert.deepEqual([good.state, good.pr?.number, good.replies, good.checks?.tests], ['ready', 21, { n1: 'Done' }, '606 of 606']);
});

test('canAsk: only what the state allows, and nothing while an ask waits', () => {
  const r = (state: State, ask: Ask | '' = '') => ({ ...readRequest('CR-1', {}), state, ask, askAt: '2026-12-25T09:59:00.000Z' });
  assert.deepEqual(ASKS.filter((a) => canAsk(r('ready'), a, +at)), ['change', 'approve', 'discard']);
  assert.deepEqual(ASKS.filter((a) => canAsk(r('failed'), a, +at)), ['build', 'discard']);
  for (const s of ['queued', 'working', 'approved', 'discarded'] as State[]) assert.equal(ASKS.some((a) => canAsk(r(s), a, +at)), false);
  assert.equal(canAsk(r('ready', 'approve'), 'discard', +at), false);
});

test('canAsk: a task that took a request and then went silent no longer locks it', () => {
  const taken = { ...readRequest('CR-1', {}), state: 'working' as const, askAt: '2026-12-25T09:29:00.000Z' }; // 31 minutes ago
  assert.deepEqual(ASKS.filter((a) => canAsk(taken, a, +at)), ['build', 'discard']);
  assert.deepEqual(ASKS.filter((a) => canAsk({ ...taken, askAt: '2026-12-25T09:31:00.000Z' }, a, +at)), []); // 29 minutes: it may still be at work
  assert.deepEqual(ASKS.filter((a) => canAsk({ ...taken, state: 'queued' }, a, +at)), ['build', 'discard']);
  // a document nobody can read (no state, no time) must not hold its notes for ever
  assert.deepEqual(ASKS.filter((a) => canAsk(readRequest('CR-2', 5), a, +at)), ['build', 'discard']);
  // silence does not open a request that is finished
  for (const s of ['approved', 'discarded'] as State[]) assert.equal(ASKS.some((a) => canAsk({ ...taken, state: s }, a, +at)), false);
});

test('card: says what is proven, and what was only asked', () => {
  const base = readRequest('CR-261225-AAA', { state: 'ready', summary: 'The Export button is bigger.', testUrl: 'https://t.example', checks: { tests: '606 of 606 passed', typecheck: 'passed', build: 'passed' }, askAt: '2026-12-25T10:00:00.000Z' });
  const ready = card(base, +at);
  assert.equal(ready.title, 'CR-261225-AAA');
  assert.equal(ready.status, 'Ready to check');
  assert.deepEqual(ready.lines, ['The Export button is bigger.', 'Tests: 606 of 606 passed', 'Type check: passed', 'Build: passed']);
  assert.deepEqual(ready.link, { text: 'Open the test editor for this change', href: 'https://t.example' });
  assert.deepEqual(ready.buttons, ['approve', 'change', 'discard']);
  assert.equal(card({ ...base, ask: 'approve' }, +at).status, 'You approved it. Waiting for the task to put it into the work branch.');
  assert.deepEqual(card({ ...base, ask: 'approve' }, +at).buttons, []);
  assert.equal(card({ ...base, state: 'approved' }, +at).status, 'In the work branch. It goes out with the next Go live.');
  assert.equal(card({ ...base, state: 'failed', error: 'Two tests fail.' }, +at).status, 'Stopped: Two tests fail.');
  assert.deepEqual(card({ ...base, state: 'failed', error: 'Two tests fail.' }, +at).buttons, ['build', 'discard']);
});

test('card: an address that is not https is never a link, and a start that got no answer can be tried again', () => {
  const r = readRequest('CR-1', { state: 'ready', testUrl: 'javascript:alert(1)' });
  assert.equal(card(r, +at).link, null);
  const waiting = { ...readRequest('CR-1', {}), ask: 'build' as const, askAt: '2026-12-25T09:57:00.000Z' };
  assert.equal(card(waiting, +at).status, 'Waiting for the task to start');
  assert.equal(card(waiting, +at).stuck, true); // three minutes without a start
  assert.equal(card({ ...waiting, askAt: '2026-12-25T09:59:30.000Z' }, +at).stuck, false);
  assert.equal(card({ ...waiting, ask: '', state: 'working' }, +at).stuck, false); // the task has it
});

test('card: a request the task took and then left silent says so and offers a way out', () => {
  const taken = { ...readRequest('CR-1', {}), state: 'working' as const, askAt: '2026-12-25T09:29:00.000Z' };
  const c = card(taken, +at);
  assert.equal(c.status, 'No word from the task for 30 minutes. It has probably stopped.');
  assert.deepEqual([c.buttons, c.quiet, c.stuck], [['build', 'discard'], true, false]);
  const fresh = card({ ...taken, askAt: '2026-12-25T09:58:00.000Z' }, +at);
  assert.deepEqual([fresh.status, fresh.buttons, fresh.quiet], ['Claude is working on it', [], false]);
  assert.equal(card({ ...taken, state: 'ready' }, +at).quiet, false);
});

test('startLink: an ask the task has not taken can be started by hand, and only with a real task id', () => {
  const r = { ...readRequest('CR-1', {}), state: 'ready' as const, ask: 'approve' as const };
  assert.deepEqual(startLink(r, 'trig_x1'), { text: 'Start the builder', href: 'https://claude.ai/code/routines/trig_x1' });
  assert.equal(startLink({ ...r, ask: '' }, 'trig_x1'), null); // the task has it, or nothing is asked
  for (const bad of ['', 'x', 'trig_x/../y', 'trig_x?z']) assert.equal(startLink(r, bad), null);
});

test('waitsForOwner: a request counts on the Make changes button when the owner can decide something', () => {
  const r = (state: State, ask: Ask | '' = '', askAt = '2026-12-25T09:59:00.000Z') => ({ ...readRequest('CR-1', {}), state, ask, askAt });
  assert.deepEqual((['ready', 'failed', 'working', 'approved', 'discarded'] as State[]).map((s) => waitsForOwner(r(s), +at)), [true, true, false, false, false]);
  assert.equal(waitsForOwner(r('ready', 'approve'), +at), false);
  assert.equal(waitsForOwner(r('working', '', '2026-12-25T09:00:00.000Z'), +at), true);
});

const req = (id: string, state: State, notes: string[] = [], createdAt = '2026-12-25T09:00:00.000Z') => ({ ...readRequest(id, { notes: notes.map((n) => ({ id: n })) }), state, createdAt });

test('noteStatus: a note follows its request', () => {
  assert.equal(noteStatus({ status: 'sent' }, req('A', 'approved')), 'approved');
  assert.equal(noteStatus({ status: 'sent' }, req('D', 'discarded')), undefined); // back under "To send"
  assert.equal(noteStatus({ status: 'sent' }, req('W', 'working')), 'sent');
  assert.equal(noteStatus({}, req('W', 'working')), 'sent'); // the note's own save never arrived: the request still has it
  assert.equal(noteStatus({ status: 'sent' }, undefined), 'sent'); // its request is not loaded yet
  assert.equal(noteStatus({ status: 'done' }, undefined), 'done'); // no request: the note's own word
  assert.equal(noteStatus({}, undefined), undefined);
});

test('requestOf: a note belongs to the newest request that lists it, also when its own save never arrived', () => {
  const old = req('CR-OLD', 'discarded', ['n1', 'n2'], '2026-12-24T09:00:00.000Z'), now = req('CR-NEW', 'queued', ['n1', 'n2']), other = req('CR-APR', 'approved', ['n3'], '2026-12-23T09:00:00.000Z');
  const all = [now, other, old], byId = new Map(all.map((r) => [r.id, r])), listed = followed(all);
  assert.equal(requestOf({ id: 'n1', request: 'CR-NEW' }, byId, listed)?.id, 'CR-NEW');
  assert.equal(requestOf({ id: 'n2' }, byId, listed)?.id, 'CR-NEW'); // half-finished Send: saved in the request, not in the note
  assert.equal(requestOf({ id: 'n2', request: 'CR-OLD' }, byId, listed)?.id, 'CR-NEW'); // sent again after a discard, and the note still names the old one
  assert.equal(requestOf({ id: 'n3', request: 'CR-APR' }, byId, listed)?.id, 'CR-APR');
  assert.equal(requestOf({ id: 'n9' }, byId, listed), undefined);
  // only a discarded request lists it: the note names it, and so returns to "To send"
  const gone = [old], goneById = new Map(gone.map((r) => [r.id, r]));
  assert.equal(noteStatus({ status: 'sent' }, requestOf({ id: 'n1', request: 'CR-OLD' }, goneById, followed(gone))), undefined);
  assert.equal(requestOf({ id: 'n1' }, goneById, followed(gone)), undefined);
  // two live requests list one note (a Send that was repeated): the newer one has it, whatever the order they arrive in
  const first = req('CR-1ST', 'ready', ['n1'], '2026-12-25T08:00:00.000Z'), second = req('CR-2ND', 'queued', ['n1'], '2026-12-25T08:30:00.000Z');
  assert.equal(followed([first, second]).get('n1')?.id, 'CR-2ND');
  assert.equal(followed([second, first]).get('n1')?.id, 'CR-2ND');
});

test('wayLine: a note says which way it goes, or went, when no request card says it', () => {
  assert.equal(wayLine({ kind: 'Backend tab' }, undefined, false, true), 'Goes to Claude on your computer');
  assert.equal(wayLine({ kind: 'Template' }, undefined, false, false), 'Goes to Claude on your computer');
  assert.equal(wayLine({ kind: 'Button' }, undefined, false, true), ''); // the cloud task: its request card will say it
  assert.equal(wayLine({ kind: 'Button' }, undefined, false, false), 'Goes to Claude as a comment'); // this page cannot reach the task
  assert.equal(wayLine({ kind: 'Backend tab' }, 'sent', false, true), 'Sent to Claude on your computer');
  assert.equal(wayLine({ kind: 'Button' }, 'sent', false, false), 'Sent to Claude on your computer');
  assert.equal(wayLine({ kind: 'Button' }, 'sent', true, true), ''); // it has a request
  assert.equal(wayLine({ kind: 'Button', request: 'CR-GONE' }, 'sent', false, true), ''); // it names a request that is not loaded: no claim about the way
  assert.equal(wayLine({ kind: 'Button', request: 'CR-OLD' }, undefined, false, false), 'Goes to Claude as a comment'); // back under "To send" after a discard
  for (const st of ['done', 'answered', 'approved']) assert.equal(wayLine({ kind: 'Backend tab' }, st, false, true), '');
});

test('taskSays and commentSays: Send says which way the notes went and what happens next', () => {
  assert.equal(taskSays(2, 'CR-261225-AAA', true, true), 'Sent 2 to the cloud task as CR-261225-AAA. Its card shows what Claude reports.');
  assert.match(taskSays(1, 'CR-261225-AAA', true, false), /^Saved 1 as CR-261225-AAA, but the task did not start\. Press Start the builder on its card/);
  assert.match(taskSays(1, 'CR-261225-AAA', false, false), /^Not sent, and your list is safe/);
  assert.equal(commentSays(2, 0), 'Sent 2 to Claude on your computer: a change to this page, or a clip for the site, needs a session there.');
  assert.equal(commentSays(0, 1), 'Sent 1 as a comment, because this page cannot reach the cloud task. Nothing is built until a Claude Code session on your computer takes it up.');
  assert.match(commentSays(0, 3), /takes them up\.$/);
  assert.match(commentSays(1, 2), /^Sent 1 to Claude on your computer.* Sent 2 as a comment, because/);
  assert.equal(commentSays(0, 0), '');
});

test('oldFlowReset: a note the old flow left half way goes back to "To send"', () => {
  assert.equal(oldFlowReset({ status: 'sent' })?.status, undefined);
  assert.equal(oldFlowReset({ status: 'done' })?.status, undefined);
  assert.equal(oldFlowReset({ status: 'approved' })?.status, undefined);
  assert.match(String((oldFlowReset({ status: 'sent', id: 'n1' }) as { reply?: string }).reply), /old page/);
  for (const keep of [{ status: 'answered' }, { status: 'approved', told: true }, { status: 'approved', release: 'r1' }, { status: 'sent', request: 'CR-1' }, {}]) assert.equal(oldFlowReset(keep), null);
  // a note sent since requests exist carries the time it was sent, also when it went to Claude on the owner's computer
  assert.equal(oldFlowReset({ status: 'sent', sentAt: '2026-12-26T08:00:00.000Z' }), null);
  assert.equal(oldFlowReset({ status: 'done', sentAt: '2026-12-26T08:00:00.000Z' }), null);
});

test('triggerText and eventFor: what the task is started with, and what Updates will list', () => {
  assert.equal(triggerText('CR-261225-AAA'), 'Agentix_Arena: change CR-261225-AAA');
  const r = newRequest('CR-261225-AAA', [{ id: 'n1' }, { id: 'n2' }], { version: '0.29.1', commit: '272a297' }, 'now');
  assert.deepEqual(eventFor('sent', r, 'now'), { at: 'now', request: 'CR-261225-AAA', kind: 'sent', text: 'You sent 2 changes.', by: 'page' });
  assert.equal(eventFor('sent', { ...r, notes: r.notes.slice(0, 1) }, 'now').text, 'You sent 1 change.');
  assert.equal(eventFor('approve', r, 'now').text, 'You approved it.');
  assert.equal(eventFor('change', r, 'now').text, 'You asked for changes.');
  assert.equal(eventFor('discard', r, 'now').text, 'You discarded it.');
  assert.equal(eventFor('build', r, 'now').text, 'You asked to try again.');
  assert.equal(eventFor('again', r, 'now').text, 'You started the task again.');
});
