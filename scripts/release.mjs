// Runs one release, in four parts, so the backend page can be told what happened between them (mirror/README.md):
//
//   node scripts/release.mjs check   <release id> --live <commit that was live at the press> [--practice]
//   node scripts/release.mjs publish <release id>
//   node scripts/release.mjs page    <release id>     after the backend page was updated and checked
//   node scripts/release.mjs finish  <release id>
//
// check     tests, type check, both builds, known problems in packages, keys in the change, and one version everywhere
// publish   pull request into main, GitHub's required checks, the merge, and the wait until the live site shows it
// finish    main back into the work branch, and the work branch to the backup repository (the git remote "backup")
//
// Each part runs only when the one before it passed for exactly this commit. A ledger in .agentix/release/ remembers
// that, so a part that was cut off can be run again. The last line, RECORD {...}, holds the fields for the release's
// record on the backend page. Before the merge every failure ends in "stopped", and the live site is as it was. After
// it nothing can be stopped any more: the record says what is left. --practice stops just before the merge.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checksSay, factProblems, keyFinds, testCount, versionOf } from '../mirror/build/release.ts';

const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? '' : args.splice(i, 2)[1] ?? ''; };
const flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const live = option('--live').slice(0, 7), site = option('--site') || 'https://agentix-arena-lite.vercel.app/version.json', practice = flag('--practice');
const [part, id] = args;
/** Says why nothing was done. No record changes. */
const refuse = (why) => { console.error(why); process.exit(1); };
if (args.length !== 2 || !['check', 'publish', 'page', 'finish'].includes(part) || !/^r[\w-]{1,40}$/.test(id)) refuse('Usage: node scripts/release.mjs <check|publish|page|finish> <release id> [--live <commit>] [--practice]');
const POLL = Number(process.env.RELEASE_POLL_MS ?? 5000), WAIT = Number(process.env.RELEASE_WAIT_S ?? 600);
const WORK = 'reboot-step3';

const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const git = (...a) => run('git', a);
const ok = (f) => { try { f(); return true; } catch { return false; } };
const top = git('rev-parse', '--show-toplevel');
process.chdir(top);
const short = (sha) => sha.slice(0, 7), now = () => new Date().toISOString(), sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const ledger = join(top, '.agentix/release', id + '.json');
let r = null;
try { r = JSON.parse(readFileSync(ledger, 'utf8')); } catch { /* a new release */ }
const save = () => {
  r.at = now();
  mkdirSync(join(top, '.agentix/release'), { recursive: true });
  writeFileSync(ledger, JSON.stringify(r, null, 1) + '\n');
};
const record = () => { save(); const { state, version, at, proof, pr, note, liveAt } = r; console.log('RECORD ' + JSON.stringify({ state, version, at, proof, pr, note, ...(liveAt && { liveAt }) })); };
const prove = (step, text, url) => { r.proof[step] = { at: now(), text, ...(url && { url }) }; };
/** Before the merge: nothing went live, and nothing is left open that one click could publish. */
const stop = (note, code = 1) => {
  if (r.number) ok(() => run('gh', ['pr', 'close', String(r.number)]));
  Object.assign(r, { state: 'stopped', note });
  console.error(note); record(); process.exit(code);
};
/** After the merge: the release stays what it is, and the record says what is left. */
const left = (note) => { r.note = note; console.error(note); record(); process.exit(1); };

const clean = () => git('status', '--porcelain') === '';
const inside = (a, b) => ok(() => git('merge-base', '--is-ancestor', a, b));
const fetch = () => git('fetch', '-q', 'origin');
const mainMoved = () => stop(`The live site changed after you pressed GO LIVE. It is at ${short(git('rev-parse', 'origin/main'))} now.`);

async function check() {
  if (r?.merged) refuse('This release is already merged. Go on with publish.');
  if (!live && !practice) refuse('Say which commit was live at the press: --live <commit>.');
  r = { id, practice, state: 'testing', version: versionOf(readFileSync('package.json', 'utf8')), proof: {}, pr: '', note: '' };
  fetch();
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
  save();

  const jobs = [['The tests', 'test'], ['The type check', 'run', 'typecheck'], ["The site's build", 'run', 'build'], ["The backend page's build", 'run', 'build:mirror'], ['The check for known problems in packages', 'audit', '--omit=dev', '--audit-level=high']];
  const done = await Promise.all(jobs.map(([name, ...a]) => new Promise((end) => {
    const p = spawn('npm', a, { stdio: ['ignore', 'pipe', 'pipe'] });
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

/** Is main this release's own merge? Also true when the merge went through and this script was cut off before it knew. */
const ours = () => { const [main, parent] = git('log', '-1', '--format=%H %P', 'origin/main').split(' '); return parent === r.main && ok(() => git('diff', '--quiet', r.head, main)) ? main : ''; };
const merged = (main) => { Object.assign(r, { merged: main, state: 'publishing', note: '' }); prove('github', `Pull request ${r.number}`, r.pr); save(); };

async function publish() {
  if (!r?.proof.checked || (r.state === 'stopped' && !r.merged)) refuse('Nothing to publish: run check first, and it has to pass.');
  if (!r.merged) {
    fetch();
    const cutOff = r.number ? ours() : '';
    if (cutOff) merged(cutOff);
  }
  if (!r.merged) {
    if (!clean() || git('rev-parse', 'HEAD') !== r.head || git('rev-parse', 'origin/' + WORK) !== r.head) refuse('This is not the commit that was checked. Run check again.');
    if (git('rev-parse', 'origin/main') !== r.main) mainMoved();
    const subject = git('log', '-1', '--format=%s'), body = git('log', '-1', '--format=%b');
    let [open] = JSON.parse(run('gh', ['pr', 'list', '--base', 'main', '--head', WORK, '--state', 'open', '--json', 'number,url']));
    if (!open) {
      const url = run('gh', ['pr', 'create', '--base', 'main', '--head', WORK, '--title', r.practice ? 'Practice run of a release, not to be merged' : subject,
        '--body', `${r.practice ? 'This closes by itself once the checks have passed.' : `The changes are in CHANGELOG.md, under ${r.version}.`}\n\nChecked before this was opened: ${r.proof.checked.text}, the type check, both builds, packages and keys, on ${short(r.head)}.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)`]).split('\n').findLast((l) => l.startsWith('https://'));
      open = { url, number: Number(url?.split('/').pop()) };
    }
    if (!open.number) stop('GitHub did not give a pull request. Nothing went live.');
    Object.assign(r, { number: open.number, pr: open.url });
    save();

    const until = Date.now() + WAIT * 1000;
    for (;;) {
      let checks = [];
      // gh ends with an error while checks run or when one failed, and still prints the list; no list yet means wait
      try { checks = JSON.parse(run('gh', ['pr', 'checks', String(r.number), '--required', '--json', 'name,bucket'])); } catch (e) { try { checks = JSON.parse(e.stdout); } catch { /* nothing reported yet */ } }
      const pr = JSON.parse(run('gh', ['pr', 'view', String(r.number), '--json', 'mergeStateStatus,state']));
      const said = checksSay(checks, pr.mergeStateStatus);
      if (said.stop) stop(`${said.stop} Nothing went live.`);
      if (pr.state !== 'OPEN') stop('The pull request was closed by someone. Nothing went live.');
      if (said.go) break;
      if (Date.now() > until) stop('GitHub did not finish its checks in time. Nothing went live.');
      await sleep(POLL);
    }
    if (r.practice) stop('Practice run: every step passed, and it stopped before going live.', 0);
    fetch();
    if (git('rev-parse', 'origin/main') !== r.main) mainMoved();
    let trouble = '';
    try { run('gh', ['pr', 'merge', String(r.number), '--squash', '--match-head-commit', r.head, '--subject', `${subject} (#${r.number})`, '--body', body]); } catch (e) { trouble = String(e.stderr || e.message).trim().split('\n')[0]; }
    fetch();
    const main = ours(); // what counts is what main is now, not what the merge command said
    if (!main) stop(`GitHub did not merge it${trouble && `: ${trouble}`}. Nothing went live.`);
    merged(main);
  }
  if (r.state !== 'live') {
    const shown = ok(() => execFileSync(process.execPath, [fileURLToPath(new URL('site-version.mjs', import.meta.url)), r.merged, '--url', site, '--timeout', String(WAIT)], { stdio: 'inherit' }));
    if (!shown) left('It is merged, but the live site does not show it yet. Run publish again, and look at Vercel.');
    Object.assign(r, { state: 'live', liveAt: now(), note: '' });
    prove('live', `v${r.version} · ${short(r.merged)}`, site.replace(/version\.json$/, ''));
  }
  record();
}

function page() {
  if (r?.state !== 'live') refuse('This release is not live yet.');
  prove('page', `v${r.version}`);
  record();
}

function finish() {
  if (r?.state !== 'live') refuse('This release is not live, so there is nothing to finish.');
  if (git('branch', '--show-current') !== WORK || !clean()) refuse(`Run this in a clean checkout of ${WORK}.`);
  fetch();
  if (!ok(() => git('merge', '-q', '--ff-only', 'origin/' + WORK))) left('This folder has commits the work branch online does not have. Main is not merged back yet.');
  if (!inside('origin/main', 'HEAD')) {
    if (!ok(() => git('merge', '-q', 'origin/main', '-m', `Merge main (v${r.version}) into ${WORK}`))) { ok(() => git('merge', '--abort')); left('Main could not be merged back into the work branch without a conflict.'); }
    if (!ok(() => git('push', '-q', 'origin', WORK))) left('The work branch with main merged back could not be sent to GitHub.');
  }
  const sha = git('rev-parse', 'HEAD');
  let url = '';
  try { url = git('remote', 'get-url', 'backup'); } catch { left('There is no git remote named "backup", so the backup is not updated.'); }
  // the backup belongs to another account: its own login is used for this one push, and never written down
  const owner = /^https:\/\/github\.com\/([\w-]+)\//.exec(url)?.[1], as = {}, login = [];
  if (owner) { as.env = { ...process.env, GH_TOKEN: run('gh', ['auth', 'token', '--user', owner]) }; login.push('-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'); }
  const at = (branch) => run('git', [...login, 'ls-remote', 'backup', 'refs/heads/' + branch], as).split('\t')[0];
  try {
    const main = at('main');
    run('git', [...login, 'push', '-q', 'backup', `${sha}:refs/heads/${WORK}`], as);
    if (at(WORK) !== sha || at('main') !== main) left('The backup does not show what was sent. Look at it before the next release.');
  } catch (e) { left(`The backup was not updated: ${String(e.stderr || e.message).trim().split('\n')[0]}`); }
  prove('backup', short(sha));
  r.note = '';
  record();
}

try {
  await { check, publish, page, finish }[part]();
} catch (e) {
  const why = `Something went wrong: ${String(e.stderr || e.message).trim().split('\n')[0]}`;
  if (!r) refuse(why);
  if (r.merged) left(why);
  stop(`${why} Nothing went live.`);
}
