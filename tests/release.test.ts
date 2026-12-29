import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newer, factProblems, keyFinds, section, checksSay, testCount, type Facts } from '../mirror/build/release.ts';

const LOG = '# Changelog\n\n## 1.2.4 · 29 Dec 2026\n\n- Cards are smaller\n- A link\n\n## 1.2.3 · 28 Dec 2026\n\n- Older\n';
const good: Facts = {
  pkg: '{"version":"1.2.4"}', lock: '{"version":"1.2.4","packages":{"":{"version":"1.2.4"}}}',
  versionTs: "export const VERSION = '1.2.4';\nexport const RELEASED = '29 Dec 2026';\n", changelog: LOG,
  subject: 'v1.2.4: smaller cards', mainPkg: '{"version":"1.2.3"}',
};

test('newer: compares numbers, not text', () => {
  assert.equal(newer('0.30.0', '0.29.9'), true);
  assert.equal(newer('0.29.10', '0.29.9'), true);
  assert.equal(newer('0.29.4', '0.29.4'), false);
  assert.equal(newer('0.9.0', '0.10.0'), false);
});

test('factProblems: a release says one version everywhere, and a newer one than the live site', () => {
  assert.deepEqual(factProblems(good), []);
  const bad = (f: Partial<Facts>) => factProblems({ ...good, ...f }).join(' ');
  assert.match(bad({ lock: '{"version":"1.2.3","packages":{"":{"version":"1.2.3"}}}' }), /package-lock\.json says 1\.2\.3/);
  assert.match(bad({ versionTs: "export const VERSION = '1.2.3';" }), /src\/lib\/version\.ts says 1\.2\.3/);
  assert.match(bad({ changelog: '# Changelog\n\n## 1.2.3 · 28 Dec 2026\n\n- Older\n' }), /CHANGELOG\.md has nothing under 1\.2\.4/);
  assert.match(bad({ subject: 'Merge main' }), /last commit/);
  assert.match(bad({ mainPkg: '{"version":"1.2.4"}' }), /not newer than the live 1\.2\.4/);
  assert.match(bad({ pkg: 'not json' }), /package\.json/);
});

test('section: the words of one version, and nothing of the next', () => {
  assert.equal(section(LOG, '1.2.4'), '- Cards are smaller\n- A link');
  assert.equal(section(LOG, '1.2.3'), '- Older');
  assert.equal(section(LOG, '1.2'), '');
});

test('keyFinds: a key in an added line is found by its file and kind, and is never repeated', () => {
  const key = 'sk-ant-' + 'api03-' + 'A1b2C3d4E5f6G7h8I9j0';
  const diff = `diff --git a/x.ts b/x.ts\n--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-const old = '${key}';\n+const now = '${key}';\n`;
  assert.deepEqual(keyFinds(diff), ['x.ts: an Anthropic key']);
  assert.equal(keyFinds(diff).join().includes(key), false);
  assert.deepEqual(keyFinds(diff.replace(/^\+const.*$/m, '+const now = 1;')), []); // only taken away
  for (const [text, kind] of [['ghp_' + 'a'.repeat(36), 'GitHub'], ['AIza' + 'b'.repeat(35), 'Google'], ['AKIA' + 'ABCDEFGHIJKLMNOP', 'AWS'], ['-----BEGIN ' + 'PRIVATE KEY-----', 'private key'], ['vercel_blob_rw_' + 'c'.repeat(30), 'Vercel']])
    assert.match(keyFinds(`+++ b/y.ts\n+${text}\n`).join(), new RegExp(kind));
  assert.deepEqual(keyFinds('+++ b/z.ts\n+see sk-ant-... and AIza\n'), []); // a mention is not a key
});

test('checksSay: go only when GitHub itself calls the pull request clean', () => {
  const ok = { name: 'Tests and build', bucket: 'pass' };
  assert.deepEqual(checksSay([ok], 'CLEAN'), { go: true });
  assert.deepEqual(checksSay([ok], 'BLOCKED'), {}); // another required check has not reported
  assert.deepEqual(checksSay([ok], 'UNSTABLE'), { go: true }); // only a check that is not required failed
  assert.deepEqual(checksSay([], 'CLEAN'), {});
  assert.deepEqual(checksSay([ok, { name: 'Vercel', bucket: 'pending' }], 'CLEAN'), {});
  assert.match(checksSay([ok, { name: 'Vercel', bucket: 'fail' }], 'BLOCKED').stop ?? '', /Vercel/);
  assert.match(checksSay([{ name: 'Vercel', bucket: 'cancel' }], 'BLOCKED').stop ?? '', /Vercel/);
  assert.match(checksSay([ok], 'DIRTY').stop ?? '', /conflict/);
});

test('testCount: reads the runner\'s own totals', () => {
  assert.equal(testCount('ℹ tests 643\nℹ pass 643\nℹ fail 0\n'), '643 of 643');
  assert.equal(testCount('# tests 5\n# pass 4\n# fail 1\n'), '4 of 5');
  assert.equal(testCount('nothing'), '');
  assert.equal(testCount('ℹ tests 0\nℹ pass 0\n'), '');
});
