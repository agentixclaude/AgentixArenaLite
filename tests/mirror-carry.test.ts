import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockedLines, withLocked, manifest, publishPlan } from '../mirror/build/carry.ts';

const page = (lines: string) => `<html><body>\n    <script>\nconst LOCKED_TEMPLATES = [\n${lines}];\nwindow.LOCKED = LOCKED_TEMPLATES;\n    </script>\n    <div id="root"></div>\n</body></html>`;
const A = '  {"id":"TPL_A","name":"A `tick`, $& and $1, and <\\/script> in a note","rules":["keep ]; inside text"]},\n';
const B = '  {"id":"TPL_B","status":"locked"},\n';

test('lockedLines: the template lines of a page, exactly as they are', () => {
  assert.equal(lockedLines(page(A + B)), A + B);
  assert.equal(lockedLines(page('')), '');
});

test('withLocked: lines are carried into a new build byte for byte', () => {
  const out = withLocked(page(''), A + B);
  assert.equal(out, page(A + B));
  assert.equal(lockedLines(out), A + B);
});

test('withLocked: doing it twice, or over other lines, leaves only the carried lines', () => {
  assert.equal(withLocked(withLocked(page(''), A), A), page(A));
  assert.equal(withLocked(page(B), A), page(A));
});

test('a page without the marker is refused, so templates are never dropped in silence', () => {
  assert.throws(() => lockedLines('<html></html>'), /LOCKED_TEMPLATES/);
  assert.throws(() => withLocked('<html></html>', A), /LOCKED_TEMPLATES/);
  assert.throws(() => lockedLines(page(A) + page(B)), /LOCKED_TEMPLATES/); // two markers: which one is real?
});

test('manifest: new code goes in, old code goes out, and data files are never removed', () => {
  const built = ['index.html', 'assets/index-NEW.js', 'assets/index-NEW.css', 'assets/three.module-X.js', 'assets/ort-wasm-simd.wasm'];
  const live = ['index.html', 'assets/mirror-OLD.js', 'assets/mirror-OLD.css', 'assets/three.module-X.js', 'media/stills.json', 'prev/TPL_A.jpg', 'looks/pinterest.json', 'demo/s01.mp4', 'sample/talk.mp4', 'brand/emblem.png', 'cfg/arena.json'];
  assert.deepEqual(manifest(built, live), {
    add: ['index.html', 'assets/index-NEW.js', 'assets/index-NEW.css'],
    remove: ['assets/mirror-OLD.js', 'assets/mirror-OLD.css'],
    skipped: ['assets/ort-wasm-simd.wasm'],
  });
});

test('manifest: the page file is always sent, even when nothing else changed', () => {
  assert.deepEqual(manifest(['index.html', 'assets/a.js'], ['index.html', 'assets/a.js']), { add: ['index.html'], remove: [], skipped: [] });
});

test('lockedLines: a list that closes on the same line as an entry is refused, not read on into other code', () => {
  const bad = '<script>\nconst LOCKED_TEMPLATES = [\n  {"id":"TPL_A"}];\nwindow.LOCKED = LOCKED_TEMPLATES;\nconst other = [\n  1,\n];\n</script>';
  assert.throws(() => lockedLines(bad), /LOCKED_TEMPLATES/);
});

test('only whole template lines are carried: anything else in the list is refused', () => {
  assert.throws(() => lockedLines(page(B + '  window.x = 1;\n')), /LOCKED_TEMPLATES/);
  assert.throws(() => withLocked(page(''), 'alert(1)\n'), /LOCKED_TEMPLATES/);
  assert.equal(lockedLines(page(A + '\n' + B)), A + '\n' + B); // an empty line between entries is harmless
});

test('publishPlan: patch mode, with the version the saved page came with', () => {
  assert.deepEqual(publishPlan(['index.html', 'assets/a.js'], ['index.html', 'cfg/arena.json', 'media/stills.json'], '1798180567-036e'), { mode: 'patch', baseVersion: '1798180567-036e', add: ['index.html', 'assets/a.js'], remove: [], skipped: [] });
});

test('publishPlan: without the version of the saved page there is no plan', () => {
  assert.throws(() => publishPlan(['index.html'], ['index.html', 'cfg/arena.json'], ''), /version/);
});

test('publishPlan: a page that would be left without its private settings is refused', () => {
  assert.throws(() => publishPlan(['index.html', 'assets/a.js'], ['index.html', 'assets/old.js'], 'v1'), /cfg\/arena\.json/);
});

test('publishPlan: the first publish sends the private settings, and a later one never overwrites them', () => {
  assert.deepEqual(publishPlan(['index.html', 'cfg/arena.json'], ['index.html'], 'v1').add, ['index.html', 'cfg/arena.json']);
  assert.deepEqual(publishPlan(['index.html', 'cfg/arena.json'], ['index.html', 'cfg/arena.json'], 'v1').add, ['index.html']);
});
