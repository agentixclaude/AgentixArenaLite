// Runs one release, in parts, so the backend page can be told what happened between them (mirror/README.md, "Releases"):
//
//   node scripts/release.mjs check   <release id> --live <commit that was live at the press> [--practice]
//   node scripts/release.mjs publish <release id>
//   node scripts/release.mjs page    <release id>     after the backend page was updated and checked
//   node scripts/release.mjs finish  <release id>
//   node scripts/release.mjs stop    <release id> --why "<sentence>"     before the merge only
//
// check     tests, type check, both builds, known problems in packages, keys in the change, and one version everywhere
// publish   pull request into main, GitHub's required checks, the merge, and the wait until the live site shows it
// finish    main back into the work branch, and the work branch to the backup repository (the git remote "backup")
//
// publish needs a check that passed for exactly this commit, page a release that is live, finish one that is merged. A
// ledger in .agentix/release/ remembers that, so a part that was cut off can be run again; if it is lost, GitHub is asked.
// The last line, RECORD {...}, holds the fields for the release's record on the backend page. Without one, nothing changed.
//
// "stopped" means that nothing went live and nothing can any more, so it is said only when GitHub confirms that the pull
// request was not merged. When GitHub does not answer, the release stays under way and publish is run again.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checksSay, factProblems, keyFinds, testCount, versionOf } from '../mirror/build/release.ts';

const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? '' : args.splice(i, 2)[1] ?? ''; };
const flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const live = option('--live').slice(0, 7), site = option('--site') || 'https://agentix-arena-lite.vercel.app/version.json', why = option('--why'), practice = flag('--practice');
const [part, id] = args;
/** Says why nothing was done. No record changes. */
const refuse = (text) => { console.error(text); process.exit(1); };
if (args.length !== 2 || !['check', 'publish', 'page', 'finish', 'stop'].includes(part) || !/^r[\w-]{1,40}$/.test(id) || (part === 'stop' && !why)) refuse('Usage: node scripts/release.mjs <check|publish|page|finish|stop> <release id> [--live <commit>] [--practice] [--why "<sentence>"]');
const POLL = Number(process.env.RELEASE_POLL_MS ?? 5000), WAIT = Number(process.env.RELEASE_WAIT_S ?? 600) * 1000;
const WORK = 'reboot-step3';

const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const git = (...a) => run('git', a);
const ok = (f) => { try { f(); return true; } catch { return false; } };
/** What a failed command said, in one line: the line that names the trouble, else the first. */
const said = (e) => { const lines = String(e.stderr || e.message).trim().split('\n'); return (lines.find((l) => /rejected|fatal|error/i.test(l)) ?? lines[0]).trim(); };
process.chdir(git('rev-parse', '--show-toplevel'));
const repo = /github\.com[/:]([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(git('remote', 'get-url', 'origin'))?.[1];
const gh = (...a) => run('gh', repo ? [...a, '--repo', repo] : a);
const short = (sha) => sha.slice(0, 7), now = () => new Date().toISOString(), sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// one run at a time: two of them would tell each other's ledger wrong things
const folder = '.agentix/release', running = join(folder, 'running');
mkdirSync(folder, { recursive: true });
for (let tries = 0; ; tries++) {
  if (ok(() => writeFileSync(running, String(process.pid), { flag: 'wx' }))) break;
  const pid = Number(readFileSync(running, 'utf8'));
  if (tries || (pid && ok(() => process.kill(pid, 0)))) refuse(`A release is still running in this folder (process ${pid}). Wait for it.`);
  rmSync(running, { force: true }); // left behind by a run that was killed
}
process.on('exit', () => rmSync(running, { force: true }));

const ledger = join(folder, id + '.json');
let r = null;
try { r = JSON.parse(readFileSync(ledger, 'utf8')); } catch { /* new, lost or damaged: recover() asks GitHub before anything is claimed */ }
const save = () => { r.at = now(); writeFileSync(ledger, JSON.stringify(r, null, 1) + '\n'); };
const record = () => { save(); const { state, version, at, proof, pr, note, liveAt } = r; console.log('RECORD ' + JSON.stringify({ state, version, at, proof, pr, note, ...(liveAt && { liveAt }) })); };
const prove = (step, text, url) => { r.proof[step] = { at: now(), text, ...(url && { url }) }; };

const refresh = () => git('fetch', '-q', 'origin');
const clean = () => git('status', '--porcelain') === '';
const inside = (a, b) => ok(() => git('merge-base', '--is-ancestor', a, b));

/** The release stays what it is, and the record says what is left. */
const left = (note) => { r.note = note; console.error(note); record(); process.exit(1); };
const UNKNOWN = 'GitHub did not answer, so it is not known yet whether this went live. Run publish again.';
/** GitHub's word on this release's pull request. null when it does not answer. */
const asked = () => { try { return JSON.parse(gh('pr', 'view', String(r.number), '--json', 'state,mergeCommit,mergeStateStatus')); } catch { return null; } };
/** Learns from GitHub whether the merge happened, whoever made it. False: it did not. Without an answer it ends here. */
const wasMerged = () => {
  if (r.merged) return true;
  if (!r.number) return false;
  const pr = asked();
  if (!pr || (pr.state === 'MERGED' && !pr.mergeCommit?.oid)) left(UNKNOWN);
  if (pr.state !== 'MERGED') return false;
  Object.assign(r, { merged: pr.mergeCommit.oid, state: 'publishing', note: '' });
  prove('github', `Pull request ${r.number}`, r.pr);
  save();
  return true;
};
/**
 * Ends a release that did not go live. If GitHub says that it did, it is not stopped, whatever went wrong here. The wish
 * is kept: if its pull request cannot be closed now, running any part again closes it and never merges it.
 */
const stop = (note, code = 1) => {
  r.stopWanted = note;
  if (!wasMerged() && r.number) {
    ok(() => gh('pr', 'close', String(r.number))); // an open one could be published with one click
    if (wasMerged() || asked()?.state !== 'CLOSED') left(r.merged ? 'It was merged. Run publish again.' : 'Its pull request could not be closed. Run publish again.');
  }
  if (r.merged) left('It was merged, so it is going live. Run publish again.');
  Object.assign(r, { state: 'stopped', note });
  console.error(note); record(); process.exit(code);
};
/**
 * A release without a ledger: a new one, or one whose ledger is lost. The pull request it opened is known by the commit.
 * A merge that main has not been merged back for could be this one's or an earlier one's, so then nothing is claimed.
 */
const recover = () => {
  let all = [];
  try { refresh(); all = JSON.parse(gh('pr', 'list', '--base', 'main', '--head', WORK, '--state', 'all', '--json', 'number,url,state,headRefOid,mergeCommit,isCrossRepository')); } catch { refuse('GitHub did not answer, so it is not known how far this release got. Try again.'); }
  const own = all.filter((p) => !p.isCrossRepository && p.state !== 'CLOSED'), mine = own.find((p) => p.headRefOid === git('rev-parse', 'HEAD'));
  const other = own.find((p) => p.state === 'MERGED' && p !== mine && !inside(p.mergeCommit?.oid ?? '', 'HEAD'));
  if (other) refuse(`Pull request ${other.number} went live, and main is not merged back into ${WORK} yet. Finish that release first, with its own id.`);
  r = { id, state: 'testing', version: versionOf(readFileSync('package.json', 'utf8')), proof: {}, pr: '', note: '', head: git('rev-parse', 'HEAD') };
  if (mine) {
    Object.assign(r, { number: mine.number, pr: mine.url });
    if (mine.state === 'MERGED') prove('checked', "GitHub's own checks"); // it could not be merged without them
  }
};
const mainMoved = () => stop(`The live site changed after you pressed GO LIVE. It is at ${short(git('rev-parse', 'origin/main'))} now.`);

async function check() {
  if (!r) recover();
  if (wasMerged()) refuse('This release is already merged. Go on with publish.');
  if (r.state === 'stopped') refuse('This release was stopped. A new press gives a new one.');
  if (r.stopWanted) stop(r.stopWanted);
  if (!live && !practice) refuse('Say which commit was live at the press: --live <commit>.');
  // the number of a pull request that is already open stays known: GitHub is asked about it before anything is claimed
  r = { id, practice, state: 'testing', version: versionOf(readFileSync('package.json', 'utf8')), proof: {}, pr: r.pr, note: '', ...(r.number && { number: r.number }) };
  save();
  refresh();
  if (git('branch', '--show-current') !== WORK) stop(`This folder is not on ${WORK}.`);
  if (!clean()) stop('This folder has work that is not in git yet.');
  r.head = git('rev-parse', 'HEAD'); r.main = git('rev-parse', 'origin/main');
  if (r.head !== git('rev-parse', 'origin/' + WORK)) stop('This folder is not at the newest state of the work branch.');
  if (live && short(r.main) !== live) mainMoved();
  if (!inside(r.main, r.head)) stop('The work branch does not hold the newest live version. Merge main into it first.');
  const text = (f) => readFileSync(f, 'utf8');
  const problems = factProblems({ pkg: text('package.json'), lock: text('package-lock.json'), versionTs: text('src/lib/version.ts'), changelog: text('CHANGELOG.md'), subject: git('log', '-1', '--format=%s'), mainPkg: git('show', 'origin/main:package.json') });
  if (problems.length && !practice) stop(problems.join(' '));
  if (problems.length) console.log('In a real release this would stop here: ' + problems.join(' '));
  const keys = keyFinds(git('diff', r.main, r.head));
  if (keys.length) stop(`There may be a key in this change: ${keys.join(', ')}.`);

  const jobs = [['The tests', 'test'], ['The type check', 'run', 'typecheck'], ["The site's build", 'run', 'build'], ["The backend page's build", 'run', 'build:mirror'], ['The check for known problems in packages', 'audit', '--omit=dev', '--audit-level=high']];
  const env = { ...process.env, NO_COLOR: '1' };
  delete env.FORCE_COLOR; // coloured totals cannot be read
  const done = await Promise.all(jobs.map(([name, ...a]) => new Promise((end) => {
    const p = spawn('npm', a, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
    p.on('error', (e) => end({ name, out: String(e), failed: true }));
    p.on('close', (code) => end({ name, out, failed: code !== 0 }));
  })));
  const failed = done.filter((d) => d.failed);
  for (const f of failed) console.error(`--- ${f.name}\n${f.out.trim().split('\n').slice(-40).join('\n')}`);
  if (failed.length) stop(`${failed.map((f) => f.name).join(' and ')} did not pass. Nothing went live.`);
  const count = testCount(done[0].out);
  if (!count) stop('The tests did not say how many passed, so they do not count.');
  if (!clean() || git('rev-parse', 'HEAD') !== r.head) stop('The folder changed while the checks ran.');
  prove('checked', `${count} tests`);
  r.state = 'pushing';
  record();
}

/** Opens the pull request, waits for GitHub's required checks, and merges. */
async function merge() {
  refresh();
  if (!clean() || git('rev-parse', 'HEAD') !== r.head || git('rev-parse', 'origin/' + WORK) !== r.head) refuse('This is not the commit that was checked. Run check again.');
  if (git('rev-parse', 'origin/main') !== r.main) mainMoved();
  const subject = git('log', '-1', '--format=%s'), body = git('log', '-1', '--format=%b');
  // a pull request from someone else's copy of this repository can carry the same branch name
  let open = JSON.parse(gh('pr', 'list', '--base', 'main', '--head', WORK, '--state', 'open', '--json', 'number,url,isCrossRepository')).find((p) => !p.isCrossRepository);
  if (!open) {
    const url = gh('pr', 'create', '--base', 'main', '--head', WORK, '--title', r.practice ? 'Practice run of a release, not to be merged' : subject,
      '--body', `${r.practice ? 'This closes by itself once the checks have passed.' : `The changes are in CHANGELOG.md, under ${r.version}.`}\n\nChecked before this was opened: ${r.proof.checked.text}, the type check, both builds, packages and keys, on ${short(r.head)}.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)`).split('\n').findLast((l) => l.startsWith('https://'));
    open = { url, number: Number(url?.split('/').pop()) };
  }
  if (!open.number) stop('GitHub did not give a pull request. Nothing went live.');
  Object.assign(r, { number: open.number, pr: open.url });
  save();

  for (const until = Date.now() + WAIT; ; await sleep(POLL)) {
    let checks = [];
    // gh ends with an error while checks run or when one failed, and still prints the list; no list yet means wait
    try { checks = JSON.parse(gh('pr', 'checks', String(r.number), '--required', '--json', 'name,bucket')); } catch (e) { try { checks = JSON.parse(e.stdout); } catch { /* nothing reported yet */ } }
    const pr = asked();
    if (pr?.state === 'MERGED') return; // someone did it by hand
    if (pr?.state === 'CLOSED') stop('The pull request was closed by someone. Nothing went live.');
    const says = pr ? checksSay(checks, pr.mergeStateStatus) : {};
    if (says.stop) stop(`${says.stop} Nothing went live.`);
    if (says.go) break;
    if (Date.now() > until) stop('GitHub did not finish its checks in time. Nothing went live.');
  }
  if (r.practice) stop('Practice run: every step passed, and it stopped before going live.', 0);
  refresh();
  if (git('rev-parse', 'origin/main') !== r.main) mainMoved();
  let trouble = '';
  try { gh('pr', 'merge', String(r.number), '--squash', '--match-head-commit', r.head, '--subject', `${subject} (#${r.number})`, '--body', body); } catch (e) { trouble = said(e); }
  // what counts is what GitHub says it is now, not what the merge command said
  if (!wasMerged()) stop(`GitHub did not merge it${trouble && `: ${trouble}`}. Nothing went live.`);
}

/** Waits until the live site serves the merge, or a newer commit that holds it. */
async function shown() {
  for (const until = Date.now() + WAIT; ; await sleep(POLL)) {
    let commit = '';
    try { const a = await fetch(site, { cache: 'no-store' }); if (a.ok) commit = String((await a.json()).commit); } catch { /* asked again below */ }
    if (/^[0-9a-f]{7,40}$/.test(commit)) {
      if (r.merged.startsWith(commit)) return true;
      if (ok(refresh) && inside(r.merged, commit)) return true;
    }
    if (Date.now() + POLL > until) return false;
  }
}

async function publish() {
  if (!r) recover();
  if (!wasMerged()) {
    if (r.stopWanted && r.state !== 'stopped') stop(r.stopWanted);
    if (!r.proof.checked || r.state === 'stopped') refuse('Nothing to publish: run check first, and it has to pass.');
    await merge();
    wasMerged();
  }
  if (r.state !== 'live') {
    if (!(await shown())) left('It is merged, but the live site does not show it yet. Look at Vercel, and run publish again.');
    Object.assign(r, { state: 'live', liveAt: now() });
    prove('live', `v${r.version} · ${short(r.merged)}`, site.replace(/version\.json$/, ''));
  }
  r.note = '';
  record();
}

function page() {
  if (r?.state !== 'live') refuse('This release is not live yet.');
  prove('page', `v${r.version}`);
  record();
}

function finish() {
  if (!r?.merged) refuse('This release is not merged, so there is nothing to finish.');
  if (git('branch', '--show-current') !== WORK || !clean()) refuse(`Run this in a clean checkout of ${WORK}.`);
  refresh();
  if (!inside('HEAD', 'origin/' + WORK)) refuse('This folder has commits that are not online. Send them or set them aside first, then run finish again.');

  // The merge is made from what is online and sent as it is, so a push that fails leaves nothing behind in this folder.
  const work = git('rev-parse', 'origin/' + WORK), main = git('rev-parse', 'origin/main');
  if (!inside(main, work)) {
    // main holds a squash of what was checked. Both sides are compared with exactly that, so git does not see one change
    // as two: nothing the work branch did since then is in conflict with it, and nothing it took out comes back.
    const same = inside(r.merged, main) && inside(r.head, work) && ok(() => git('diff', '--quiet', r.head, r.merged));
    let tree = '';
    try { tree = git('merge-tree', '--write-tree', ...(same ? [`--merge-base=${r.head}`] : []), work, main).split('\n')[0]; } catch { left('Main could not be merged back into the work branch without a conflict.'); }
    const both = git('commit-tree', tree, '-p', work, '-p', main, '-m', `Merge main (v${r.version}) into ${WORK}`);
    try { git('push', '-q', 'origin', `${both}:refs/heads/${WORK}`); } catch (e) { left(`Main merged back could not be sent to the work branch: ${said(e)}`); }
    refresh();
  }
  git('merge', '-q', '--ff-only', 'origin/' + WORK);

  const sha = git('rev-parse', 'HEAD');
  let url = '';
  try { url = git('remote', 'get-url', 'backup'); } catch { left('There is no git remote named "backup", so the backup is not updated.'); }
  try {
    // the backup belongs to another account: its own login is used for this one push, and never written down
    const owner = /^https:\/\/github\.com\/([\w-]+)\//.exec(url)?.[1], login = owner ? ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'] : [];
    const as = owner ? { env: { ...process.env, GH_TOKEN: run('gh', ['auth', 'token', '--user', owner]) } } : {};
    const at = (branch) => run('git', [...login, 'ls-remote', 'backup', 'refs/heads/' + branch], as).split('\t')[0];
    const before = at('main');
    run('git', [...login, 'push', '-q', 'backup', `${sha}:refs/heads/${WORK}`], as);
    if (at(WORK) !== sha || at('main') !== before) left('The backup does not show what was sent. Look at it before the next release.');
  } catch (e) { left(`The backup was not updated: ${said(e)}`); }
  prove('backup', short(sha));
  if (r.state === 'live') r.note = ''; // before that, the note says what the site is missing
  record();
}

function end() {
  if (!r) recover();
  if (r.state !== 'stopped') stop(why, 0);
  record();
}

try {
  await { check, publish, page, finish, stop: end }[part]();
} catch (e) {
  const text = `Something went wrong: ${said(e)}`;
  if (!r) refuse(text);
  if (r.merged) left(text);
  stop(`${text} Nothing went live.`);
}
