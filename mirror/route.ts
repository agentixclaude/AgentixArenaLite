// What the backend page answers when the app calls its server. The page has no server and may not reach other hosts,
// so sign-in always succeeds, the B-roll library is the twenty demo clips, and everything else points to the test site.

export type Reply =
  | { status: number; body: unknown }
  /** Send demo/<name>.mp4 from the page's own files. */
  | { demoClip: string }
  /** Send the classic styles list with its stills taken from the packed media. */
  | { styles: true };

const TEST_SITE = 'Check it on the test site.';
const CLAUDE = `Claude edit does not run in the mirror. ${TEST_SITE}`;

/** null means: not ours, let the request go out as it is. */
export function route(url: string, method = 'GET'): Reply | null {
  if (url.startsWith('/api/login')) return { status: 200, body: { user: method === 'DELETE' ? null : 'Mirror' } };
  if (url.startsWith('/api/drive')) {
    const file = new URLSearchParams(url.split('?')[1]).get('file');
    if (file) {
      const clip = /^sample-clip-(s\d\d)$/.exec(file)?.[1];
      return clip ? { demoClip: clip } : { status: 404, body: { error: 'Not in the mirror.' } };
    }
    if (url.includes('folder=')) return { status: 503, body: { error: 'Folder links do not open in the mirror. Check this on the test site.' } };
    const files = Array.from({ length: 20 }, (_, i) => ({ id: `sample-clip-s${String(i + 1).padStart(2, '0')}`, name: `Mirror sample ${i + 1}.mp4` }));
    return { status: 200, body: { id: 'mirror-samples', folders: [], files } };
  }
  if (url.startsWith('/api/stock')) return { status: 503, body: { error: `Stock search does not run in the mirror. ${TEST_SITE}` } };
  if (url.startsWith('/api/claude')) return method === 'GET' ? { status: 200, body: { ready: false, why: CLAUDE, spent: 0, limit: 0 } } : { status: 503, body: { error: CLAUDE } };
  if (url.startsWith('/api/')) return { status: 503, body: { error: `This does not run in the mirror. ${TEST_SITE}` } };
  if (url.startsWith('local/')) return { status: 404, body: null };
  if (url === 'looks/classic/old-styles.json') return { styles: true };
  return null;
}
