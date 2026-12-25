import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestId, route, newRequest, readRequest, canAsk, card, noteStatus, oldFlowReset, triggerText, eventFor, type Ask, type State } from '../mirror/requests.ts';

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
  const r = (state: State, ask: Ask | '' = '') => ({ ...readRequest('CR-1', {}), state, ask });
  assert.deepEqual(ASKS.filter((a) => canAsk(r('ready'), a)), ['change', 'approve', 'discard']);
  assert.deepEqual(ASKS.filter((a) => canAsk(r('failed'), a)), ['build', 'discard']);
  for (const s of ['queued', 'working', 'approved', 'discarded'] as State[]) assert.equal(ASKS.some((a) => canAsk(r(s), a)), false);
  assert.equal(canAsk(r('ready', 'approve'), 'discard'), false);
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

test('noteStatus: a note follows its request', () => {
  const byId = new Map([['A', { ...readRequest('A', {}), state: 'approved' as const }], ['D', { ...readRequest('D', {}), state: 'discarded' as const }], ['W', { ...readRequest('W', {}), state: 'working' as const }]]);
  assert.equal(noteStatus({ status: 'sent', request: 'A' }, byId), 'approved');
  assert.equal(noteStatus({ status: 'sent', request: 'D' }, byId), undefined); // back under "To send"
  assert.equal(noteStatus({ status: 'sent', request: 'W' }, byId), 'sent');
  assert.equal(noteStatus({ status: 'sent', request: 'gone' }, byId), 'sent'); // its request is not loaded yet
  assert.equal(noteStatus({ status: 'done' }, byId), 'done'); // no request: the note's own word
  assert.equal(noteStatus({}, byId), undefined);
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
