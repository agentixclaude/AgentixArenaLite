import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relativePaths } from '../mirror/build/relative.ts';
import { liveCommit } from '../mirror/build/livecommit.ts';

test('relativePaths: public files become relative, whatever the quote', () => {
  assert.equal(relativePaths("fetch('/looks/a.json')"), "fetch('looks/a.json')");
  assert.equal(relativePaths('<img src="/brand/emblem.png" />'), '<img src="brand/emblem.png" />');
  assert.equal(relativePaths('fetch(`/demo/cast.json`)'), 'fetch(`demo/cast.json`)');
  assert.equal(relativePaths("['/local/old/old-styles.json', '/looks/classic/old-styles.json']"), "['local/old/old-styles.json', 'looks/classic/old-styles.json']");
});

test('relativePaths: server routes and paths inside other text are left alone', () => {
  for (const s of ["fetch('/api/login')", "const WASM = '/mp';", "'https://x.test/looks/a.jpg'", 'a /looks/ b']) assert.equal(relativePaths(s), s);
});

const APP = ['src', 'public', 'index.html', 'package-lock.json'];
const STATUS = `status --porcelain -- ${APP.join(' ')}`;
const trees = (ref: string, t: string) => Object.fromEntries(APP.map((p) => [`rev-parse ${ref}:${p}`, t + p]));
/** A git that only knows the answers it is given, and fails like git does for anything else. */
const git = (answers: Record<string, string>) => (args: string[]) => {
  const k = args.join(' ');
  if (!(k in answers)) throw new Error('git ' + k);
  return answers[k];
};
// git answers with the full id; a commit is always shown as its first seven characters, as Vercel shows it
const heads = { 'rev-parse origin/main': 'df65fb3a1bcc186e0585057d2366846b2478c3f1', 'rev-parse HEAD': 'abc1234def5678900000000000000000000000000' };

test('liveCommit: the same app as main is labelled with the live commit', () => {
  assert.deepEqual(liveCommit(git({ ...trees('origin/main', 't'), ...trees('HEAD', 't'), [STATUS]: '', ...heads })), { commit: 'df65fb3', live: true });
});

test('liveCommit: a different app is labelled with its own commit, and not as live', () => {
  assert.deepEqual(liveCommit(git({ ...trees('origin/main', 't'), ...trees('HEAD', 'u'), [STATUS]: '', ...heads })), { commit: 'abc1234', live: false });
});

test('liveCommit: unsaved app changes are never called live', () => {
  assert.deepEqual(liveCommit(git({ ...trees('origin/main', 't'), ...trees('HEAD', 't'), [STATUS]: ' M src/App.tsx', ...heads })), { commit: 'abc1234+', live: false });
});

test('liveCommit: without a main branch, or without git, there is still a label', () => {
  assert.deepEqual(liveCommit(git({ ...trees('HEAD', 't'), [STATUS]: '', 'rev-parse HEAD': heads['rev-parse HEAD'] })), { commit: 'abc1234', live: false });
  assert.deepEqual(liveCommit(() => { throw new Error('no git'); }), { commit: 'unknown', live: false });
});
