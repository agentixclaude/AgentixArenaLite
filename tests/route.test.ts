import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, routeHash } from '../src/lib/route.ts';

test('empty → projects', () => assert.deepEqual(parseRoute(''), { tab: 'projects', sub: 'new' }));
test('#create → projects', () => assert.deepEqual(parseRoute('#create'), { tab: 'projects', sub: 'new' }));
test('#editor', () => assert.equal(parseRoute('#editor').tab, 'editor'));
test('#library', () => assert.equal(parseRoute('#library').tab, 'library'));
test('#more/status', () => assert.deepEqual(parseRoute('#more/status'), { tab: 'more', sub: 'status' }));
test("#more alone → what's new", () => assert.deepEqual(parseRoute('#more'), { tab: 'more', sub: 'new' }));
test('#pro → plan doc', () => assert.deepEqual(parseRoute('#pro'), { tab: 'more', sub: 'plan' }));
test('#pro/trainer', () => assert.deepEqual(parseRoute('#pro/trainer'), { tab: 'more', sub: 'trainer' }));
test('junk → projects', () => assert.equal(parseRoute('#zzz/9').tab, 'projects'));
test('round trip', () => assert.deepEqual(parseRoute(routeHash('more', 'help')), { tab: 'more', sub: 'help' }));

import { stageTab, newVideoBlocked } from '../src/lib/route.ts';
test('stageTab: leaving drop opens the editor', () => assert.equal(stageTab('editor', 'library'), 'editor'));
test('stageTab: reset to drop from the editor goes to projects', () => assert.equal(stageTab('drop', 'editor'), 'projects'));
test('stageTab: reset to drop elsewhere stays put', () => assert.equal(stageTab('drop', 'library'), null));
test('newVideoBlocked only while working', () => {
  assert.equal(newVideoBlocked('working'), true); assert.equal(newVideoBlocked('editor'), false); assert.equal(newVideoBlocked('drop'), false);
});
