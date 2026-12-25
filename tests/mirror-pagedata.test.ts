import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packOf } from '../mirror/packname.ts';
import { packJson, relativeData } from '../mirror/build/pagedata.ts';

test('packOf: all stills share one pack, and clips go in a pack per family', () => {
  assert.equal(packOf('ac-behind_45.jpg'), 'stills');
  assert.equal(packOf('TPL_081.jpg'), 'stills');
  assert.equal(packOf('TPL_081.mp4'), 'motion-tpl');
  assert.equal(packOf('TPL_AI661.mp4'), 'motion-tpl');
  assert.equal(packOf('r3-x_916.mp4'), 'motion-r3');
  assert.equal(packOf('tr-wipe-left_916.mp4'), 'motion-tr');
});

test('packOf: a clip with no dash is its own family, and other files have no pack', () => {
  assert.equal(packOf('plain.mp4'), 'motion-plain.mp4');
  for (const f of ['notes.txt', 'old-styles.json', 'x.png', '']) assert.equal(packOf(f), null, f);
});

test('packJson: names in order, contents as base64, no spaces', () => {
  assert.equal(packJson([['b.jpg', Uint8Array.of(1, 2)], ['A.jpg', Uint8Array.of(255)]]), '{"A.jpg":"/w==","b.jpg":"AQI="}');
  assert.equal(packJson([]), '{}');
});

test('packJson: what goes in comes out again', () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 7) % 256);
  const back = JSON.parse(packJson([['x.mp4', bytes]])) as Record<string, string>;
  assert.deepEqual(Uint8Array.from(atob(back['x.mp4']), (c) => c.charCodeAt(0)), bytes);
});

test('relativeData: only paths to the page\'s own looks and demo files lose their slash', () => {
  assert.equal(
    relativeData('{"a":"/looks/x.jpg","b": "/demo/s01.mp4","c":"/api/x","d":"https://h/looks/y","e":"text /looks/ here"}'),
    '{"a":"looks/x.jpg","b": "demo/s01.mp4","c":"/api/x","d":"https://h/looks/y","e":"text /looks/ here"}',
  );
});
