import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name: string) => readFileSync(new URL('../.github/workflows/' + name, import.meta.url), 'utf8');

test('Release source: the check on pull requests into main runs nothing from the branch and has no rights', () => {
  const yml = read('release-source.yml');
  // GitHub blocks pull_request_target on public repositories ("startup failure"), so the check runs on pull_request
  assert.match(yml, /^on:\n  pull_request:\n/m);
  assert.doesNotMatch(yml, /^\s*pull_request_target:/m);
  assert.match(yml, /^    branches: \[main\]$/m);
  // no checkout, no action at all, no rights
  assert.doesNotMatch(yml, /uses:/);
  assert.match(yml, /^permissions: \{\}$/m);
  assert.match(yml, /^    name: Release source$/m);
  assert.match(yml, /github\.head_ref != 'reboot-step3' \|\| github\.event\.pull_request\.head\.repo\.full_name != github\.repository/);
});

test('Release source: one workflow only reports under that name', () => {
  assert.doesNotMatch(read('ci.yml'), /Release source$/m);
});
