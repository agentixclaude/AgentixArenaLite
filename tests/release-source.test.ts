import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name: string) => readFileSync(new URL('../.github/workflows/' + name, import.meta.url), 'utf8');

test('Release source: the check on pull requests into main cannot be changed by the pull request itself', () => {
  const yml = read('release-source.yml');
  // pull_request_target takes this file from main, not from the branch being merged
  assert.match(yml, /^on:\n  pull_request_target:\n/m);
  assert.doesNotMatch(yml, /^\s*pull_request:/m);
  assert.match(yml, /^    branches: \[main\]$/m);
  // and so it must never run that branch's code: no checkout, no action at all, no rights
  assert.doesNotMatch(yml, /uses:/);
  assert.match(yml, /^permissions: \{\}$/m);
  assert.match(yml, /^    name: Release source$/m);
  assert.match(yml, /github\.head_ref != 'reboot-step3' \|\| github\.event\.pull_request\.head\.repo\.full_name != github\.repository/);
});

test('Release source: one workflow only reports under that name', () => {
  assert.doesNotMatch(read('ci.yml'), /Release source$/m);
});
