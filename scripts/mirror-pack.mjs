// Gets a mirror build ready to publish to the backend page, and says whether to publish at all.
// Run after `npm run build:mirror`:
//
//   node scripts/mirror-pack.mjs <live index.html> <version id> --index-sha <sum>
//                                [--page-info <the page's mirror.json>] [--file-list <the page's file list>]
//                                [--cfg <file>] [--replace-preview] [--no-templates]
//
// <live index.html>  the page's index.html, saved byte for byte. Its locked template lines are carried over.
// <version id>       the page version that came with that file. The publish must be made over exactly this version.
// --index-sha        the sha256 that the page's file list gives for index.html (16 characters or more). It shows that
//                    the saved file is the page's own, and not an older copy or a build's file with an empty list.
// --page-info        the page's own mirror.json, when the page has one. It says what the page shows and holds.
// --file-list        what the page holds, as the Artifact tool lists it ({ "files": [{ "path", "sha256" }] }), or as a
//                    plain array of such entries or of paths. Needed for a page without a mirror.json, and whenever
//                    the page's files may differ from what its mirror.json says. A path without a sum is sent again.
// --cfg              only for a page that has no cfg/arena.json: the file with the page's private values.
// --replace-preview  publish even though the page shows a preview. Only when the person running the sync says so.
// --no-templates     the page really has no locked template. Without it, an empty template list is refused.
//
// It checks everything first, then writes into dist-mirror/ only: the template lines into index.html, and the list of
// the build's files into mirror.json. It prints the decision and the publish plan (what to send, what to remove,
// patch mode, over that version). Publishing itself is done by Claude with its Artifact tools (mirror/README.md).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { carried, withLocked, liveFiles, publishPlan, syncDecision } from '../mirror/build/carry.ts';

const USAGE = 'Usage: node scripts/mirror-pack.mjs <live index.html> <version id> --index-sha <sum> [--page-info <mirror.json>] [--file-list <json>] [--cfg <file>] [--replace-preview] [--no-templates]';
const fail = (message) => { console.error(message); process.exit(1); };
const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return '';
  const value = args.splice(i, 2)[1];
  return value && !value.startsWith('--') ? value : fail(`${name} needs a value.\n${USAGE}`);
};
const flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const indexSha = option('--index-sha').toLowerCase(), pageInfoFile = option('--page-info'), fileListFile = option('--file-list'), cfgFile = option('--cfg');
const replacePreview = flag('--replace-preview'), noTemplates = flag('--no-templates');
// Anything left over is a mistyped option. Read as nothing, it could hide a preview on the page.
if (args.length !== 2 || args.some((a) => a.startsWith('--')) || !indexSha) fail(USAGE);
const [liveHtml, version] = args;

const dist = new URL('../dist-mirror/', import.meta.url);
const CFG = 'cfg/arena.json', FACTS = 'mirror.json';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const bytes = (file) => { try { return readFileSync(file); } catch (e) { return fail(`Cannot read ${file} (${e.code ?? e.message}).`); } };
// A file that was named has to be there. One that is there but is not JSON holds no facts.
const named = (file) => { const text = bytes(file).toString('utf8'); try { return JSON.parse(text); } catch { return null; } };

try {
  // Checks first: what the page holds, that the saved page file is the page's own, and the build's own facts.
  const page = pageInfoFile ? named(pageInfoFile) : undefined;
  const live = liveFiles(fileListFile ? named(fileListFile) : undefined, page);
  const saved = bytes(liveHtml);
  const lines = carried({ html: saved.toString('utf8'), sum: sha(saved) }, indexSha, noTemplates);
  if (cfgFile && live.some((f) => f.path === CFG)) fail(`The page already has ${CFG}. --cfg is only for a page without one: leave it out.`);
  const facts = named(new URL(FACTS, dist)) ?? {};
  const index = new URL('index.html', dist);
  const built = withLocked(bytes(index).toString('utf8'), lines);

  writeFileSync(index, built);
  if (cfgFile) { mkdirSync(new URL('cfg/', dist), { recursive: true }); copyFileSync(cfgFile, new URL(CFG, dist)); }

  // What this build holds. mirror.json is written last, because it lists the others.
  const walk = (rel = '') => readdirSync(new URL(rel || '.', dist), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(rel + e.name + '/') : [rel + e.name]));
  const sum = (path) => sha(readFileSync(new URL(path, dist)));
  const others = walk().filter((path) => path !== FACTS).map((path) => ({ path, sha256: sum(path) }));
  const hasCfg = live.some((f) => f.path === CFG) || others.some((f) => f.path === CFG);
  const files = Object.fromEntries(others.filter((f) => f.path !== CFG && !f.path.endsWith('.wasm')).map((f) => [f.path, f.sha256]));
  writeFileSync(new URL(FACTS, dist), JSON.stringify({ version: facts.version, commit: facts.commit, live: facts.live, builtAt: facts.builtAt, cfg: hasCfg, files }) + '\n');

  const all = [...others, { path: FACTS, sha256: sum(FACTS) }];
  const plan = publishPlan(all, live, version);
  const size = (paths) => paths.reduce((n, path) => n + readFileSync(new URL(path, dist)).length, 0);
  console.log(JSON.stringify({
    decision: syncDecision(page, facts, plan, replacePreview),
    build: `${facts.version} · ${facts.commit}${facts.live ? '' : ' · not the live app'}`,
    page: page?.commit ? `${page.version} · ${page.commit}${page.live ? '' : ' · preview'}` : 'no build facts on the page yet',
    lockedTemplates: lines.split('\n').filter((l) => l.includes('"id":"TPL_')).length,
    bytesToSend: size(plan.add),
    ...plan,
    // For the check after publishing: the page's file list must give these sums for the files that were sent.
    sums: Object.fromEntries(all.filter((f) => plan.add.includes(f.path)).map((f) => [f.path, f.sha256])),
  }, null, 1));
} catch (e) {
  fail(e.message);
}
