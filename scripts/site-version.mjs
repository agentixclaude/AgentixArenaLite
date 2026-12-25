// Waits until the live site says it serves a given commit (its /version.json, written by the site's build), so that
// nothing is done for a release that is not really out. A sync runs it before it rebuilds the backend page.
//
//   node scripts/site-version.mjs <commit> [--url <address of version.json>] [--timeout <seconds>]
//
// It asks every 15 seconds, for 600 seconds unless told otherwise. Exit 0 once the site reports the commit.
// Exit 1 when the time is up, with what the site last answered.
import { sameCommit } from '../mirror/build/buildinfo.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args.splice(i, 2)[1] ?? fallback; };
const url = option('--url', 'https://agentix-arena-lite.vercel.app/version.json');
const seconds = Number(option('--timeout', '600'));
const commit = (args[0] ?? '').slice(0, 7);
if (!commit || !(seconds > 0)) { console.error('Usage: node scripts/site-version.mjs <commit> [--url <address>] [--timeout <seconds>]'); process.exit(1); }

const until = Date.now() + seconds * 1000;
let last = 'no answer';
for (;;) {
  try {
    const answer = await fetch(url, { cache: 'no-store' }), body = await answer.text();
    if (answer.ok && sameCommit(body, commit)) { console.log(`The site serves ${body.trim()}`); process.exit(0); }
    last = /^\s*\{/.test(body) ? body.trim().slice(0, 120) : `HTTP ${answer.status}, and no version file`;
  } catch (e) { last = `the site could not be reached (${e?.cause?.code ?? e?.message ?? e})`; }
  if (Date.now() + 15000 > until) break;
  await new Promise((done) => setTimeout(done, 15000));
}
console.error(`The site does not serve ${commit}. Last answer: ${last}`);
process.exit(1);
