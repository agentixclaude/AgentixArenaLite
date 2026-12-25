// Gets a mirror build ready to publish to the backend page. Run after `npm run build:mirror`:
//
//   node scripts/mirror-pack.mjs <live page's index.html> [<live file list, a JSON array of paths>]
//
// It puts the live page's locked template lines into dist-mirror/index.html and prints what to send and what to remove.
// It changes nothing outside dist-mirror. Publishing itself is done by Claude with its Artifact tools (mirror/README.md).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { lockedLines, withLocked, manifest } from '../mirror/build/carry.ts';

const [liveHtml, liveList] = process.argv.slice(2);
if (!liveHtml) { console.error('Give the path of the live page\'s index.html.'); process.exit(1); }

const dist = new URL('../dist-mirror/', import.meta.url);
const lines = lockedLines(readFileSync(liveHtml, 'utf8'));
const index = new URL('index.html', dist);
writeFileSync(index, withLocked(readFileSync(index, 'utf8'), lines));

const built = ['index.html', ...readdirSync(new URL('assets/', dist)).map((f) => 'assets/' + f)];
const live = liveList ? JSON.parse(readFileSync(liveList, 'utf8')) : [];
console.log(JSON.stringify({ lockedTemplates: lines.split('\n').filter((l) => l.includes('"id":"TPL_')).length, ...manifest(built, live) }, null, 1));
