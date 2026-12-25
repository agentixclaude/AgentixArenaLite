import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCfg, fill, textFor } from '../mirror/config.ts';

const NO_PROMPTS = { planSchema: '', plan: '', planMatch: '', planExtra: '', planRetry: '', qcCaptions: '', qcScript: '', qcFrames: '' };
const EMPTY = { vercel: null, trackerUrl: '', testEditorUrl: '', editTrigger: '', qcTrigger: '', changeTrigger: '', prompts: NO_PROMPTS, updates: [] };

test('readCfg: nothing, or something that is not a settings file, still gives every field', () => {
  for (const raw of [undefined, null, 'x', 42, [], { prompts: 'no', updates: 'no', vercel: 'no' }]) assert.deepEqual(readCfg(raw), EMPTY);
});

test('readCfg: keeps what is well formed and drops what is not', () => {
  const c = readCfg({
    editTrigger: 'trig_a', qcTrigger: 7, trackerUrl: 'https://example.test/tracker',
    vercel: { projectId: 'prj_x', slug: 'team-x', extra: true },
    prompts: { plan: 'P {{words}}', qcFrames: 3, unknown: 'dropped' },
    updates: [['1 Jan 2026', 'Title', 'Text'], ['only one'], 'not a row', ['2 Jan 2026', 'T2', 5]],
  });
  assert.equal(c.editTrigger, 'trig_a');
  assert.equal(c.qcTrigger, '');
  assert.equal(c.trackerUrl, 'https://example.test/tracker');
  assert.equal(readCfg({ testEditorUrl: 'https://example.test/editor' }).testEditorUrl, 'https://example.test/editor');
  assert.equal(readCfg({ testEditorUrl: 5 }).testEditorUrl, '');
  assert.equal(readCfg({ changeTrigger: 'trig_x' }).changeTrigger, 'trig_x');
  assert.equal(readCfg({ changeTrigger: 5 }).changeTrigger, '');
  assert.deepEqual(c.vercel, { projectId: 'prj_x', slug: 'team-x' });
  assert.deepEqual(c.prompts, { ...NO_PROMPTS, plan: 'P {{words}}' });
  assert.deepEqual(c.updates, [['1 Jan 2026', 'Title', 'Text']]);
});

test('readCfg: a project without its id or team is no project at all', () => {
  assert.equal(readCfg({ vercel: { projectId: 'prj_x' } }).vercel, null);
  assert.equal(readCfg({ vercel: { slug: 'team-x' } }).vercel, null);
});

test('fill: each mark is replaced once, and a mark without a value disappears', () => {
  assert.equal(fill('a {{b}} {{c}}', { b: '1' }), 'a 1 ');
  assert.equal(fill('{{x}}, {{x}}!', { x: 'hi' }), 'hi, hi!');
});

test('fill: a value is put in as it is, never read again as a mark or a pattern', () => {
  assert.equal(fill('{{a}}', { a: '{{b}}', b: 'X' }), '{{b}}');
  assert.equal(fill('<{{a}}>', { a: '$& $1 $$' }), '<$& $1 $$>');
});

test('textFor: a stored text for Claude is filled in', () => {
  assert.equal(textFor({ ...NO_PROMPTS, qcScript: 'Script: {{script}}' }, 'qcScript', { script: 'hello' }), 'Script: hello');
});

test('textFor: a text that is missing from the page says so, instead of sending Claude nothing', () => {
  assert.throws(() => textFor(NO_PROMPTS, 'plan', { words: 'x' }), /cfg\/arena\.json/);
});
