import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortCommit, versionJson, sameCommit } from '../mirror/build/buildinfo.ts';

const FULL = 'df65fb3a1bcc186e0585057d2366846b2478c3f1';
const noGit = () => { throw new Error('git must not be asked'); };

test('shortCommit: on Vercel the commit comes from the build itself, without asking git', () => {
  assert.equal(shortCommit({ VERCEL_GIT_COMMIT_SHA: FULL }, noGit), 'df65fb3');
});

test('shortCommit: elsewhere it comes from git, always as the first seven characters', () => {
  const git = (args: string[]) => { assert.deepEqual(args, ['rev-parse', 'HEAD']); return FULL; };
  assert.equal(shortCommit({}, git), 'df65fb3');
  assert.equal(shortCommit({ VERCEL_GIT_COMMIT_SHA: '' }, git), 'df65fb3');
});

test('shortCommit: a folder without git still gets an answer', () => {
  assert.equal(shortCommit({}, () => { throw new Error('not a git repository'); }), 'unknown');
  assert.equal(shortCommit({}, () => ''), 'unknown');
});

test('versionJson: one line with the version and the commit', () => {
  assert.equal(versionJson('0.29.0', 'df65fb3'), '{"version":"0.29.0","commit":"df65fb3"}\n');
});

test('sameCommit: true only when the site reports exactly this commit', () => {
  assert.equal(sameCommit(versionJson('0.29.0', 'df65fb3'), 'df65fb3'), true);
});

test('sameCommit: another commit, a web page, nothing, or other JSON all say no', () => {
  for (const body of [versionJson('0.29.0', 'ab12cd3'), '<!doctype html><html></html>', '', '{"commit":7}', 'null', '[]']) assert.equal(sameCommit(body, 'df65fb3'), false, body);
});
