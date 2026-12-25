import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route } from '../mirror/route.ts';

test('route: the mirror is always signed in, and signing out answers with nobody', () => {
  assert.deepEqual(route('/api/login', 'GET'), { status: 200, body: { user: 'Mirror' } });
  assert.deepEqual(route('/api/login', 'POST'), { status: 200, body: { user: 'Mirror' } });
  assert.deepEqual(route('/api/login', 'DELETE'), { status: 200, body: { user: null } });
});

test('route: the B-roll library is twenty sample clips that come from the demo folder', () => {
  const list = route('/api/drive', 'GET');
  assert.ok(list && 'body' in list && list.status === 200);
  const body = list.body as { id: string; folders: unknown[]; files: { id: string; name: string }[] };
  assert.equal(body.id, 'mirror-samples');
  assert.deepEqual(body.folders, []);
  assert.equal(body.files.length, 20);
  assert.deepEqual(body.files[0], { id: 'sample-clip-s01', name: 'Mirror sample 1.mp4' });
  assert.deepEqual(body.files[19], { id: 'sample-clip-s20', name: 'Mirror sample 20.mp4' });
  assert.deepEqual(route('/api/drive?file=sample-clip-s07', 'GET'), { demoClip: 's07' });
});

test('route: clips and folders that are not samples say they are not in the mirror', () => {
  assert.deepEqual(route('/api/drive?file=abc123', 'GET'), { status: 404, body: { error: 'Not in the mirror.' } });
  assert.deepEqual(route('/api/drive?folder=xyz', 'GET'), { status: 503, body: { error: 'Folder links do not open in the mirror. Check this on the test site.' } });
});

test('route: stock search and Claude edit point to the test site', () => {
  assert.deepEqual(route('/api/stock?q=city', 'GET'), { status: 503, body: { error: 'Stock search does not run in the mirror. Check it on the test site.' } });
  const why = 'Claude edit does not run in the mirror. Check it on the test site.';
  assert.deepEqual(route('/api/claude', 'GET'), { status: 200, body: { ready: false, why, spent: 0, limit: 0 } });
  assert.deepEqual(route('/api/claude', 'POST'), { status: 503, body: { error: why } });
  assert.deepEqual(route('/api/claude', 'PUT'), { status: 503, body: { error: why } });
});

test('route: private local previews are absent, and the styles list is rebuilt from the packed media', () => {
  assert.deepEqual(route('local/old/old-styles.json', 'GET'), { status: 404, body: null });
  assert.deepEqual(route('looks/classic/old-styles.json', 'GET'), { styles: true });
});

test('route: a server route nobody wrote an answer for gets a JSON error, and everything else passes through', () => {
  assert.deepEqual(route('/api/something-new', 'GET'), { status: 503, body: { error: 'This does not run in the mirror. Check it on the test site.' } });
  for (const u of ['looks/pinterest.json', 'demo/cast.json', 'media/stills.json', 'cfg/arena.json', 'https://fonts.googleapis.com/css2', 'assets/whisper.worker.js']) assert.equal(route(u, 'GET'), null);
});
