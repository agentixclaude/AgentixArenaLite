// Gets a mirror build ready to publish to the backend page. Run after `npm run build:mirror`:
//
//   node scripts/mirror-pack.mjs <live index.html> <live file list, a JSON array of paths> <version id> [--cfg <file>]
//
// <version id> is the page version that came with the saved index.html. --cfg is needed once, for a page that has no
// cfg/arena.json yet: it is the file with the page's private values.
// The script puts the live page's locked template lines into dist-mirror/index.html and prints the publish plan: what
// to send, what to remove, in patch mode, over that version. It changes nothing outside dist-mirror.
// Publishing itself is done by Claude with its Artifact tools (mirror/README.md).
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { lockedLines, withLocked, publishPlan } from '../mirror/build/carry.ts';

const args = process.argv.slice(2), at = args.indexOf('--cfg'), cfg = at >= 0 ? args.splice(at, 2)[1] : '';
const [liveHtml, liveList, version] = args;
if (!liveHtml || !liveList || !version) { console.error('Usage: node scripts/mirror-pack.mjs <live index.html> <live file list json> <version id> [--cfg <file>]'); process.exit(1); }

const dist = new URL('../dist-mirror/', import.meta.url);
const lines = lockedLines(readFileSync(liveHtml, 'utf8'));
const index = new URL('index.html', dist);
writeFileSync(index, withLocked(readFileSync(index, 'utf8'), lines));
if (cfg) { mkdirSync(new URL('cfg/', dist), { recursive: true }); copyFileSync(cfg, new URL('cfg/arena.json', dist)); }

const built = ['index.html', ...readdirSync(new URL('assets/', dist)).map((f) => 'assets/' + f), ...(existsSync(new URL('cfg/arena.json', dist)) ? ['cfg/arena.json'] : [])];
const plan = publishPlan(built, JSON.parse(readFileSync(liveList, 'utf8')), version);
console.log(JSON.stringify({ lockedTemplates: lines.split('\n').filter((l) => l.includes('"id":"TPL_')).length, ...plan }, null, 1));
