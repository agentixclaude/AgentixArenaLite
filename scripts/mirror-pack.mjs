// Gets a mirror build ready to publish to the backend page, and says whether to publish at all.
// Run after `npm run build:mirror`:
//
//   node scripts/mirror-pack.mjs <live index.html> <version id> [--page-info <the page's mirror.json>]
//                                [--file-list <the page's file list>] [--cfg <file>] [--replace-preview]
//
// <live index.html>  the page's index.html, saved byte for byte. Its locked template lines are carried over.
// <version id>       the page version that came with that file. The publish must be made over exactly this version.
// --page-info        the page's own mirror.json. It says what the page shows and which files it holds.
// --file-list        for a page whose mirror.json lists no files yet: the file list as the Artifact tool gives it
//                    ({ "files": [{ "path", "sha256" }] }), or a plain array of such entries or of paths.
// --cfg              needed once, for a page that has no cfg/arena.json: the file with the page's private values.
// --replace-preview  publish even though the page shows a preview. Only when the person running the sync says so.
//
// It writes into dist-mirror/ only: the template lines into index.html, and the list of the build's files into
// mirror.json. It prints the decision and the publish plan (what to send, what to remove, patch mode, over that
// version). Publishing itself is done by Claude with its Artifact tools (mirror/README.md).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { lockedLines, withLocked, publishPlan, syncDecision } from '../mirror/build/carry.ts';

const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? '' : args.splice(i, 2)[1] ?? ''; };
const pageInfoFile = option('--page-info'), fileListFile = option('--file-list'), cfgFile = option('--cfg');
const replacePreview = args.includes('--replace-preview');
const [liveHtml, version] = args.filter((a) => a !== '--replace-preview');
if (!liveHtml || !version) { console.error('Usage: node scripts/mirror-pack.mjs <live index.html> <version id> [--page-info <mirror.json>] [--file-list <json>] [--cfg <file>] [--replace-preview]'); process.exit(1); }

const dist = new URL('../dist-mirror/', import.meta.url);
const CFG = 'cfg/arena.json', FACTS = 'mirror.json';
const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return undefined; } };

const lines = lockedLines(readFileSync(liveHtml, 'utf8'));
const index = new URL('index.html', dist);
writeFileSync(index, withLocked(readFileSync(index, 'utf8'), lines));
if (cfgFile) { mkdirSync(new URL('cfg/', dist), { recursive: true }); copyFileSync(cfgFile, new URL(CFG, dist)); }

// What the page holds: its own list from the last sync, or the Artifact tool's list.
const page = pageInfoFile ? json(pageInfoFile) : undefined;
const listed = fileListFile ? json(fileListFile) : undefined;
const live = listed
  ? (Array.isArray(listed) ? listed : listed.files ?? []).map((f) => (typeof f === 'string' ? { path: f, sha256: '' } : { path: f.path, sha256: f.sha256 ?? '' }))
  : [...Object.entries(page?.files ?? {}).map(([path, sha256]) => ({ path, sha256 })), ...(page?.cfg ? [{ path: CFG, sha256: '' }] : [])];

// What this build holds. mirror.json is written last, because it lists the others.
const walk = (rel = '') => readdirSync(new URL(rel || '.', dist), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(rel + e.name + '/') : [rel + e.name]));
const sum = (path) => createHash('sha256').update(readFileSync(new URL(path, dist))).digest('hex');
const others = walk().filter((path) => path !== FACTS).map((path) => ({ path, sha256: sum(path) }));
const hasCfg = live.some((f) => f.path === CFG) || others.some((f) => f.path === CFG);
const facts = json(new URL(FACTS, dist)) ?? {};
const files = Object.fromEntries(others.filter((f) => f.path !== CFG && !f.path.endsWith('.wasm')).map((f) => [f.path, f.sha256]));
writeFileSync(new URL(FACTS, dist), JSON.stringify({ version: facts.version, commit: facts.commit, live: facts.live, builtAt: facts.builtAt, cfg: hasCfg, files }) + '\n');

const plan = publishPlan([...others, { path: FACTS, sha256: sum(FACTS) }], live, version);
const size = (paths) => paths.reduce((n, path) => n + readFileSync(new URL(path, dist)).length, 0);
console.log(JSON.stringify({
  decision: syncDecision(page, facts, plan, replacePreview),
  build: `${facts.version} · ${facts.commit}${facts.live ? '' : ' · not the live app'}`,
  page: page?.commit ? `${page.version} · ${page.commit}${page.live ? '' : ' · preview'}` : 'no build facts on the page yet',
  lockedTemplates: lines.split('\n').filter((l) => l.includes('"id":"TPL_')).length,
  bytesToSend: size(plan.add),
  ...plan,
}, null, 1));
