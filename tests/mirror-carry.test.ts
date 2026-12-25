import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockedLines, withLocked, carried, liveFiles, publishPlan, syncDecision, type FileSum } from '../mirror/build/carry.ts';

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

test('lockedLines: a list that closes on the same line as an entry is refused, not read on into other code', () => {
  const bad = '<script>\nconst LOCKED_TEMPLATES = [\n  {"id":"TPL_A"}];\nwindow.LOCKED = LOCKED_TEMPLATES;\nconst other = [\n  1,\n];\n</script>';
  assert.throws(() => lockedLines(bad), /LOCKED_TEMPLATES/);
});

test('only whole template lines are carried: anything else in the list is refused', () => {
  assert.throws(() => lockedLines(page(B + '  window.x = 1;\n')), /LOCKED_TEMPLATES/);
  assert.throws(() => withLocked(page(''), 'alert(1)\n'), /LOCKED_TEMPLATES/);
  assert.equal(lockedLines(page(A + '\n' + B)), A + '\n' + B); // an empty line between entries is harmless
});

const sum = 'a3f5'.repeat(16);

test('carried: the template lines of the saved page file, once it is shown to be the page\'s own file', () => {
  assert.equal(carried({ html: page(A + B), sum }, sum), A + B);
  assert.equal(carried({ html: page(A + B), sum }, sum.slice(0, 16)), A + B); // the first 16 characters are enough
});

test('carried: a saved file whose sum is not the one the page\'s file list gives is refused', () => {
  for (const claimed of ['', sum.slice(0, 15), 'b'.repeat(64), sum.toUpperCase(), sum + '0']) assert.throws(() => carried({ html: page(A), sum }, claimed), /not the page's file/);
});

test('carried: a file without one locked template is refused, unless the page is said to have none', () => {
  assert.throws(() => carried({ html: page(''), sum }, sum), /no locked templates/);
  assert.equal(carried({ html: page(''), sum }, sum, true), '');
});

const f = (path: string, sha256 = 'same'): FileSum => ({ path, sha256 });
const PAGE = [f('index.html'), f('mirror.json', 'old'), f('assets/app-OLD.js'), f('assets/three-X.js'), f('media/stills.json'), f('prev/TPL_A.jpg'), f('sample/talk.mp4'), f('looks/pinterest.json'), f('cfg/arena.json', 'private')];

test('publishPlan: only files whose content changed are sent, and old code is removed', () => {
  const built = [f('index.html'), f('mirror.json', 'new'), f('assets/app-NEW.js'), f('assets/three-X.js'), f('media/stills.json'), f('looks/pinterest.json', 'changed'), f('assets/ort.wasm')];
  assert.deepEqual(publishPlan(built, PAGE, 'v7'), {
    mode: 'patch', baseVersion: 'v7',
    add: ['mirror.json', 'assets/app-NEW.js', 'looks/pinterest.json'],
    remove: ['assets/app-OLD.js'],
    skipped: ['assets/ort.wasm'],
    same: 3,
  });
});

test('publishPlan: files only the page has (previews, sample, settings, data) are never removed', () => {
  assert.deepEqual(publishPlan([f('index.html')], PAGE, 'v7').remove, ['assets/app-OLD.js', 'assets/three-X.js']);
});

test('publishPlan: the page\'s private settings are sent once, and never over the ones it has', () => {
  const withCfg = [f('index.html'), f('cfg/arena.json', 'from-disk')];
  assert.deepEqual(publishPlan(withCfg, PAGE, 'v7').add, []);
  assert.deepEqual(publishPlan(withCfg, [f('index.html')], 'v7').add, ['cfg/arena.json']);
});

test('publishPlan: a file the page lists without a content sum is sent again', () => {
  assert.deepEqual(publishPlan([f('index.html', 'abc')], [{ path: 'index.html', sha256: '' }, f('cfg/arena.json')], 'v7').add, ['index.html']);
});

test('publishPlan: no plan without the saved page\'s version, or for a page that would be left without settings', () => {
  assert.throws(() => publishPlan([f('index.html')], PAGE, ''), /version/);
  assert.throws(() => publishPlan([f('index.html')], [f('index.html')], 'v7'), /cfg\/arena\.json/);
});

test('publishPlan: no plan against an empty page list, which would send everything, the settings included', () => {
  assert.throws(() => publishPlan([f('index.html'), f('cfg/arena.json', 'from-disk')], [], 'v7'), /which files the page holds/);
});

const build = { version: '0.29.1', commit: 'ab12cd3', live: true, builtAt: 'now' };
const pageNow = { version: '0.29.0', commit: 'df65fb3', live: true, builtAt: 'then' };

test('liveFiles: the Artifact tool\'s list is taken as given, in either shape', () => {
  assert.deepEqual(liveFiles({ files: [{ path: 'index.html', sha256: 'aa' }, { path: 'cfg/arena.json', sha256: 'bb' }] }, undefined), [f('index.html', 'aa'), f('cfg/arena.json', 'bb')]);
  assert.deepEqual(liveFiles(['index.html', { path: 'prev/TPL_A.jpg' }], undefined), [f('index.html', ''), f('prev/TPL_A.jpg', '')]);
});

test('liveFiles: after the first sync the page\'s own mirror.json says what it holds, settings included', () => {
  assert.deepEqual(liveFiles(undefined, { ...pageNow, cfg: true, files: { 'index.html': 'aa', 'assets/app.js': 'bb' } }), [f('index.html', 'aa'), f('assets/app.js', 'bb'), f('cfg/arena.json', '')]);
});

test('liveFiles: a sync that was not told what the page holds stops, and never suggests sending the settings', () => {
  for (const page of [undefined, null, {}, pageNow, { ...pageNow, files: {} }, { ...pageNow, files: ['index.html'] }]) {
    assert.throws(() => liveFiles(undefined, page), (e: Error) => /--file-list/.test(e.message) && !/--cfg/.test(e.message));
  }
});

test('liveFiles: a file list that cannot be the Artifact tool\'s is refused, not read as an empty page', () => {
  for (const listed of [null, 'index.html', {}, { files: [] }, [], { files: 'index.html' }, [{ sha256: 'aa' }], { files: [{ path: '' }] }]) {
    assert.throws(() => liveFiles(listed, pageNow), /file list/);
  }
});

test('liveFiles: a page that has a mirror.json is not synced without it, so a preview cannot be missed', () => {
  const listed = { files: [{ path: 'index.html', sha256: 'aa' }, { path: 'mirror.json', sha256: 'cc' }] };
  assert.throws(() => liveFiles(listed, undefined), /--page-info/);
  assert.equal(liveFiles(listed, pageNow).length, 2);
  assert.equal(liveFiles(listed, null).length, 2); // a mirror.json that was read but is not JSON holds no facts
});
const some = { add: ['mirror.json', 'assets/app-NEW.js'], remove: ['assets/app-OLD.js'] };
const onlyFacts = { add: ['mirror.json'], remove: [] };

test('syncDecision: a newer live build replaces the page', () => {
  assert.equal(syncDecision(pageNow, build, some), 'publish');
});

test('syncDecision: the same commit with nothing but the build time changed is up to date', () => {
  assert.equal(syncDecision({ ...pageNow, commit: 'ab12cd3', version: '0.29.1' }, build, onlyFacts), 'up-to-date');
  assert.equal(syncDecision({ ...pageNow, commit: 'ab12cd3' }, build, { add: [], remove: [] }), 'up-to-date');
});

test('syncDecision: the same commit with a changed file is published again, so drift heals', () => {
  assert.equal(syncDecision({ ...pageNow, commit: 'ab12cd3' }, build, some), 'publish');
});

test('syncDecision: a preview on the page is left alone, unless the person running the sync says so', () => {
  const preview = { ...pageNow, live: false };
  assert.equal(syncDecision(preview, build, some), 'preview-showing');
  assert.equal(syncDecision(preview, build, some, true), 'publish');
});

test('syncDecision: replacing a preview of the same commit still publishes, so the page stops calling itself a preview', () => {
  assert.equal(syncDecision({ ...pageNow, commit: 'ab12cd3', live: false }, build, onlyFacts, true), 'publish');
});

test('syncDecision: a build that is not the live app is never published by a sync', () => {
  assert.equal(syncDecision(pageNow, { ...build, live: false }, some), 'not-a-live-build');
  assert.equal(syncDecision(pageNow, { ...build, live: false }, some, true), 'not-a-live-build');
});

test('syncDecision: a page with no build facts yet is published to', () => {
  for (const page of [undefined, null, '<!doctype html>', {}, { commit: 5 }]) assert.equal(syncDecision(page, build, onlyFacts), 'publish');
});

