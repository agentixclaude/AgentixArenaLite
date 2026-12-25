import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readInfo, ownInfo, readDeploys, statusOf, type Deploy, type MirrorInfo } from '../mirror/status.ts';

const info: MirrorInfo = { version: '0.29.0', commit: 'df65fb3', live: true, builtAt: '2026-12-25T08:57:00Z' };
const ready: Deploy = { version: '0.29.0', commit: 'df65fb3', state: 'ready', at: 1798117867459 };
const newer: Deploy = { version: '0.29.1', commit: 'ab12cd3', state: 'ready', at: 1798200000000 };
const when = (t: string | number) => `T(${t})`;
const vercel = { state: 'READY', created: 1798117867459, meta: { githubCommitSha: 'df65fb3a1bcc186e0585057d2366846b2478c3f1', githubCommitMessage: 'v0.29.0: Claude edit on the website (#16)\n\nmore' } };

test('readInfo: the build facts of a page are kept as they are', () => {
  assert.deepEqual(readInfo({ ...info, extra: 1 }, '9.9.9'), info);
  assert.deepEqual(readInfo({ ...info, live: 'yes' }, '9.9.9'), { ...info, live: false });
});

test('readInfo: a page without build facts still knows its version', () => {
  for (const raw of [undefined, null, 'x', [], { commit: 7 }, { commit: '' }, { commit: 'df65fb3' }]) assert.deepEqual(readInfo(raw, '0.29.0'), { version: '0.29.0', commit: '', live: false, builtAt: '' });
});

test('readDeploys: reads what the Vercel connector answers, however it is wrapped', () => {
  for (const payload of [{ result: { deployments: { pagination: {}, deployments: [vercel] } } }, JSON.stringify({ result: { deployments: { deployments: [vercel] } } }), { deployments: [vercel] }]) assert.deepEqual(readDeploys(payload), [ready]);
});

test('readDeploys: failed, unfinished and unnamed releases', () => {
  const of = (state: string, msg = 'v0.29.1: x') => readDeploys({ deployments: [{ ...vercel, state, meta: { ...vercel.meta, githubCommitMessage: msg } }] })[0];
  for (const s of ['ERROR', 'CANCELED', 'BLOCKED']) assert.equal(of(s).state, 'failed');
  for (const s of ['BUILDING', 'QUEUED', 'INITIALIZING', '']) assert.equal(of(s).state, 'building');
  assert.equal(of('READY', 'Merge something').version, '');
});

test('readDeploys: the newest comes first, and anything else gives an empty list', () => {
  const older = { ...vercel, created: 5 };
  assert.deepEqual(readDeploys({ deployments: [older, vercel] }).map((d) => d.at), [1798117867459, 5]);
  for (const payload of [null, undefined, 'x', {}, { deployments: 'no' }, { result: { deployments: {} } }]) assert.deepEqual(readDeploys(payload), []);
});

test('statusOf: in step with the live site', () => {
  assert.deepEqual(statusOf(info, [ready], 0, when), {
    kind: 'live', behind: false,
    bar: 'Live mirror · v0.29.0 · df65fb3 · synced T(2026-12-25T08:57:00Z)',
    rows: [['Live site', 'v0.29.0 · df65fb3 · ready since T(1798117867459)'], ['This mirror', 'v0.29.0 · df65fb3'], ['Last synced', 'T(2026-12-25T08:57:00Z)'], ['Changes not live', '0']],
  });
});

test('statusOf: a newer release is live, so the mirror is behind', () => {
  const s = statusOf(info, [newer, ready], 0, when);
  assert.equal(s.behind, true);
  assert.equal(s.bar, 'Behind the live site · this mirror v0.29.0 · live v0.29.1');
  assert.deepEqual(s.rows[0], ['Live site', 'v0.29.1 · ab12cd3 · ready since T(1798200000000)']);
});

test('statusOf: behind a release with the same version number is told by its commit', () => {
  assert.equal(statusOf(info, [{ ...newer, version: '0.29.0' }], 0, when).bar, 'Behind the live site · this mirror df65fb3 · live ab12cd3');
  assert.equal(statusOf(info, [{ ...newer, version: '' }], 0, when).bar, 'Behind the live site · this mirror df65fb3 · live ab12cd3');
});

test('statusOf: a preview says so, and is never called behind', () => {
  const s = statusOf({ ...info, live: false, version: '0.30.0', commit: '9f8e7d6' }, [ready], 3, when);
  assert.equal(s.kind, 'preview');
  assert.equal(s.behind, false);
  assert.equal(s.bar, 'Preview, not live · v0.30.0 · 9f8e7d6');
  assert.deepEqual(s.rows[1], ['This mirror', 'v0.30.0 · 9f8e7d6 · preview']);
});

test('statusOf: when Vercel was not asked, or has no finished release, the bar says the live site was not checked', () => {
  for (const deploys of [null, [], [{ ...newer, state: 'failed' as const }]]) {
    const s = statusOf(info, deploys, 2, when);
    assert.equal(s.bar, 'Mirror · v0.29.0 · df65fb3 · live site not checked');
    assert.deepEqual(s.rows[0], ['Live site', 'not checked']);
    assert.deepEqual(s.rows.at(-1), ['Changes not live', '2']);
    assert.equal(s.behind, false);
  }
});

test('statusOf: a newest release that is still going out, or failed, is named beside the live one', () => {
  const going = statusOf(info, [{ ...newer, state: 'building' }, ready], 0, when);
  assert.deepEqual(going.rows.slice(0, 2), [['Live site', 'v0.29.0 · df65fb3 · ready since T(1798117867459)'], ['Newest release', 'v0.29.1 is being published']]);
  assert.equal(going.behind, false);
  assert.equal(going.bar, 'Live mirror · v0.29.0 · df65fb3 · synced T(2026-12-25T08:57:00Z)');
  assert.deepEqual(statusOf(info, [{ ...newer, state: 'failed' }, ready], 0, when).rows[1], ['Newest release', 'v0.29.1 failed to publish']);
  assert.deepEqual(statusOf(info, [{ ...newer, state: 'failed', version: '' }, ready], 0, when).rows[1], ['Newest release', 'ab12cd3 failed to publish']);
});

test('statusOf: a page without build facts shows its version and nothing it cannot know', () => {
  const s = statusOf(readInfo(undefined, '0.29.0'), [ready], 0, when);
  assert.equal(s.kind, 'unknown');
  assert.equal(s.behind, false);
  assert.equal(s.bar, 'Mirror · v0.29.0');
  assert.deepEqual(s.rows.slice(1, 3), [['This mirror', 'v0.29.0 · build not known'], ['Last synced', 'not known']]);
});

test('statusOf: a release Vercel names without a commit cannot be compared, so the page is not called behind', () => {
  const s = statusOf(info, [{ ...ready, commit: '' }], 0, when);
  assert.equal(s.behind, false);
  assert.equal(s.bar, 'Mirror · v0.29.0 · df65fb3 · live site not checked');
  assert.deepEqual(s.rows[0], ['Live site', 'v0.29.0 · ready since T(1798117867459)']);
});

const facts = { version: '0.29.0', commit: 'df65fb3', live: true, builtAt: '2026-12-25T09:00:00.000Z' };
const codeAt = 'https://pages.example/a/b/assets/index-C539ulpQ.js?v=1';

test('ownInfo: facts about the code now running are kept', () => {
  assert.equal(ownInfo({ ...facts, files: { 'index.html': 'aa', 'assets/index-C539ulpQ.js': 'bb' } }, '0.29.0', codeAt).commit, 'df65fb3');
  assert.equal(ownInfo(facts, '0.29.0', codeAt).commit, 'df65fb3'); // a plain build lists no files
  assert.equal(ownInfo({ ...facts, files: { 'assets/index-OTHER123.js': 'bb' } }, '0.29.0', 'blob:https://pages.example/3f1c').commit, 'df65fb3'); // an address that does not name the file cannot be checked
});

test('ownInfo: facts that were sent without the code they describe are not believed', () => {
  const none = { version: '0.29.0', commit: '', live: false, builtAt: '' };
  assert.deepEqual(ownInfo({ ...facts, version: '0.29.1' }, '0.29.0', codeAt), none); // the facts of a newer release, the code of the old one
  assert.deepEqual(ownInfo({ ...facts, files: { 'index.html': 'aa', 'assets/index-NEWER999.js': 'bb' } }, '0.29.0', codeAt), none); // same version, another code file
  assert.deepEqual(ownInfo(null, '0.29.0', codeAt), none);
});
