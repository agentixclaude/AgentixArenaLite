import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseView, underWay, stoppedIds, waits } from '../mirror/release.ts';

const at = (hm: string) => `2026-12-29T${hm}:00.000Z`, now = (hm: string) => Date.parse(at(hm));
const asked = { id: 'r1', state: 'asked', askedAt: at('10:00'), items: [{ id: 'n1', name: 'Card', text: 'Smaller' }] };

test('releaseView: a step is done only with proof, and shows it', () => {
  const v = releaseView({ ...asked, state: 'publishing', version: '1.2.4', at: at('10:05'), proof: { checked: { at: at('10:03'), text: '643 of 643 tests' }, github: { at: at('10:05'), text: 'Pull request 7', url: 'https://github.com/o/r/pull/7' } } }, now('10:06'));
  assert.deepEqual(v.steps.map((s) => [s.label, s.done]), [['You pressed GO LIVE', true], ['Tests and safety check', true], ['Sent to GitHub', true], ['Live site shows 1.2.4', false], ['This page updated', false], ['Backup updated', false]]);
  assert.deepEqual([v.steps[1].text, v.steps[2].url, v.steps[0].at], ['643 of 643 tests', 'https://github.com/o/r/pull/7', at('10:00')]);
  assert.deepEqual([v.line, v.cancel, v.copy], ['', false, '']);
});

test('releaseView: a link that is not https is left out', () => {
  assert.equal(releaseView({ ...asked, state: 'pushing', proof: { github: { at: at('10:01'), url: 'javascript:alert(1)' } } }, now('10:02')).steps[2].url, '');
});

test('releaseView: a press nobody picks up says so after ten minutes, with a way out', () => {
  assert.deepEqual([releaseView(asked, now('10:09')).line, releaseView(asked, now('10:09')).cancel], ['', false]);
  const v = releaseView(asked, now('10:10'));
  assert.match(v.line, /Nobody has picked this up yet/);
  assert.equal(v.cancel, true);
  assert.match(v.copy, /^GO LIVE r1: /); assert.match(v.copy, /1\. Card: Smaller \(n1\)/); assert.match(v.copy, /mirror\/README\.md/);
});

test('releaseView: a press that could not be sent says so at once', () => {
  const v = releaseView({ ...asked, unsent: true }, now('10:00'));
  assert.match(v.line, /could not reach Claude/);
  assert.deepEqual([v.cancel, /^GO LIVE r1: /.test(v.copy)], [true, true]);
});

test('releaseView: a run that went silent can be copied, never cancelled: the merge may have happened', () => {
  for (const state of ['testing', 'pushing', 'publishing']) {
    const r = { ...asked, state, at: at('10:20'), proof: {} };
    assert.equal(releaseView(r, now('10:49')).line, '');
    const v = releaseView(r, now('10:50'));
    assert.match(v.line, /No word for 30 minutes/);
    assert.deepEqual([v.cancel, /^Finish release r1/.test(v.copy)], [false, true]);
  }
  // picked up by hand, the way it was before the script: no time of its own, so the press counts
  assert.match(releaseView({ ...asked, state: 'testing' }, now('10:40')).line, /No word/);
});

test('releaseView: a live release says what is left, and an older record without proof shows no steps', () => {
  const live = { ...asked, state: 'live', version: '1.2.4', proof: { checked: {}, github: {}, live: { at: at('10:06') } } };
  assert.equal(releaseView(live, now('10:07')).line, 'Still to do: This page updated, Backup updated.');
  assert.equal(releaseView({ ...live, proof: { ...live.proof, page: { at: at('10:07') }, backup: { at: at('10:08') } } }, now('12:00')).line, '');
  assert.deepEqual([releaseView({ ...asked, state: 'live', version: '0.29.3' }, now('12:00')).steps, releaseView({ ...asked, state: 'live' }, now('12:00')).line], [[], '']);
});

test('underWay and stoppedIds: a stopped release blocks nothing and gives its changes back', () => {
  const list = [{ id: 'r1', state: 'live' }, { id: 'r2', state: 'stopped' }, { id: 'r3', state: 'pushing' }];
  assert.equal(underWay(list)?.id, 'r3');
  assert.equal(underWay(list.slice(0, 2)), undefined);
  const stopped = stoppedIds(list);
  assert.deepEqual([...stopped], ['r2']);
  assert.deepEqual([{}, { release: 'r1' }, { release: 'r2' }, { release: 'r2', told: true }].map((n) => waits(n, stopped)), [true, false, true, false]);
});
