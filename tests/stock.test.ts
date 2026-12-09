import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normPexels, normPixabay, interleave, stockUrlAllowed, parseStockQuery, byOrientation, type StockItem } from '../src/lib/stock.ts';

const pexels = { videos: [
  { id: 101, width: 1080, height: 1920, duration: 12, image: 'https://images.example/a.jpg', url: 'https://www.pexels.com/video/a-101/', user: { name: 'Author A' },
    video_files: [
      { link: 'https://videos.pexels.com/a-sd.mp4', width: 360, height: 640 },
      { link: 'https://videos.pexels.com/a-hd.mp4', width: 720, height: 1280 },
      { link: 'https://videos.pexels.com/a-uhd.mp4', width: 1080, height: 1920 },
    ] },
  { id: 102, width: 640, height: 360, duration: 5, image: 'https://images.example/b.jpg', url: 'https://www.pexels.com/video/b-102/', user: { name: 'Author B' },
    video_files: [
      { link: 'https://videos.pexels.com/b-s.mp4', width: 320, height: 180 },
      { link: 'https://videos.pexels.com/b-m.mp4', width: 640, height: 360 },
    ] },
] };
const pixabay = { hits: [
  { id: 7, pageURL: 'https://pixabay.com/videos/x-7/', duration: 9, user: 'Author C', picture_id: 'pic7',
    videos: { medium: { url: 'https://cdn.pixabay.com/m.mp4', width: 1280, height: 720 }, small: { url: 'https://cdn.pixabay.com/s.mp4', width: 640, height: 360 } } },
  { id: 8, pageURL: 'https://pixabay.com/videos/y-8/', duration: 4, user: 'Author D', picture_id: 'pic8',
    videos: { small: { url: 'https://cdn.pixabay.com/s8.mp4', width: 640, height: 360 } } },
] };

test('normPexels picks the smallest file with height >= 720, else the largest', () => {
  const [a, b] = normPexels(pexels);
  assert.equal(a.file, 'https://videos.pexels.com/a-hd.mp4');
  assert.equal(b.file, 'https://videos.pexels.com/b-m.mp4');
  assert.deepEqual([a.src, a.id, a.dur, a.w, a.h, a.author, a.page], ['pexels', '101', 12, 1080, 1920, 'Author A', 'https://www.pexels.com/video/a-101/']);
});
test('normPixabay picks medium, else small', () => {
  const [a, b] = normPixabay(pixabay);
  assert.equal(a.file, 'https://cdn.pixabay.com/m.mp4');
  assert.equal(b.file, 'https://cdn.pixabay.com/s8.mp4');
  assert.equal(a.src, 'pixabay'); assert.equal(a.w, 1280); assert.equal(a.author, 'Author C');
});
test('bad input gives []', () => {
  assert.deepEqual(normPexels(null), []);
  assert.deepEqual(normPixabay({ hits: [{ id: 1 }] }), []);
});
test('interleave alternates and keeps the rest', () => {
  const m = (id: string) => ({ id }) as StockItem;
  assert.deepEqual(interleave([m('a1'), m('a2')], [m('b1')]).map((x) => x.id), ['a1', 'b1', 'a2']);
});
test('stockUrlAllowed', () => {
  assert.equal(stockUrlAllowed('https://cdn.pixabay.com/x.mp4'), true);
  assert.equal(stockUrlAllowed('http://cdn.pixabay.com/x'), false);
  assert.equal(stockUrlAllowed('https://evil.com/x'), false);
  assert.equal(stockUrlAllowed('https://cdn.pixabay.com.evil.com/x'), false);
  assert.equal(stockUrlAllowed('nope'), false);
});
test('parseStockQuery validates q and orientation', () => {
  assert.deepEqual(parseStockQuery(' sea ', 'portrait'), { q: 'sea', orientation: 'portrait' });
  assert.deepEqual(parseStockQuery('sea', 'weird'), { q: 'sea', orientation: '' });
  assert.equal(parseStockQuery('  ', ''), null);
  assert.equal(parseStockQuery(null, ''), null);
  assert.equal(parseStockQuery('x'.repeat(101), ''), null);
  assert.notEqual(parseStockQuery('x'.repeat(100), ''), null);
});
test('byOrientation filters by shape', () => {
  const all = [...normPexels(pexels), ...normPixabay(pixabay)];
  assert.deepEqual(byOrientation(all, 'portrait').map((x) => x.id), ['101']);
  assert.equal(byOrientation(all, 'landscape').length, 3);
  assert.equal(byOrientation(all, '').length, 4);
});
