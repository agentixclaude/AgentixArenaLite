import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockedLines, withLocked, manifest } from '../mirror/build/carry.ts';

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
