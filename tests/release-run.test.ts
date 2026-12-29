import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The release script against a real git origin in a temporary folder, with a stand-in for gh and for the live site.
const SCRIPT = fileURLToPath(new URL('../scripts/release.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'release-'));
const sh = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
let site: Server, siteUrl = '';
const serves: Record<string, string> = {}; // what each repository's live site answers: a commit, or 'main' for what main is now
before(async () => {
  site = createServer((req, res) => { const name = (req.url ?? '').split('/')[1]; res.end(JSON.stringify({ version: 'x', commit: serves[name] === 'main' ? sh(join(root, name, 'origin'), 'rev-parse', 'main').slice(0, 7) : serves[name] })); });
  await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
  siteUrl = `http://127.0.0.1:${(site.address() as { port: number }).port}`;
});
after(() => { site.close(); rmSync(root, { recursive: true, force: true }); });

const PASS = "echo '# tests 3' && echo '# pass 3'";
const files = (v: string, extra: Record<string, string> = {}) => ({
  'package.json': JSON.stringify({ name: 'x', version: v, scripts: {} }),
  'package-lock.json': JSON.stringify({ name: 'x', version: v, lockfileVersion: 3, requires: true, packages: { '': { name: 'x', version: v } } }),
  'src/lib/version.ts': `export const VERSION = '${v}';\n`,
  'CHANGELOG.md': `# Changelog\n\n## ${v} · today\n\n- Something\n`, '.gitignore': '.agentix/\n', ...extra,
});
const put = (dir: string, all: Record<string, string>) => { for (const [f, text] of Object.entries(all)) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), text); } };
const commit = (work: string, message: string) => { sh(work, 'add', '-A'); sh(work, 'commit', '-qm', message); };

/**
 * A fresh origin (main at 1.0.0, the work branch at 1.0.1), a backup, a checkout, and a gh that merges for real and
 * insists on what the script must ask for. GH_DO makes something happen while the checks are read, once:
 * `main` (someone changes main), `merge` (someone merges it by hand), `late` (the same, right after GitHub said it was
 * open), `close` (someone closes it).
 * GH_AFTER makes something happen right after the merge: `offline` (origin and gh stop answering), `main` (one more commit on main).
 */
function repo(name: string, extra: Record<string, string> = {}, testScript = PASS) {
  const base = join(root, name), origin = join(base, 'origin'), backup = join(base, 'backup'), work = join(base, 'work'), bin = join(base, 'bin'), state = join(base, 'gh.json');
  mkdirSync(work, { recursive: true }); mkdirSync(bin);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]); execFileSync('git', ['init', '-q', '--bare', '-b', 'main', backup]);
  sh(work, 'init', '-q', '-b', 'main'); sh(work, 'config', 'user.name', 't'); sh(work, 'config', 'user.email', 't@t');
  sh(work, 'remote', 'add', 'origin', origin); sh(work, 'remote', 'add', 'backup', backup);
  put(work, files('1.0.0')); commit(work, 'v1.0.0: first'); sh(work, 'push', '-q', 'origin', 'main'); sh(work, 'push', '-q', 'backup', 'main', 'main:reboot-step3');
  sh(work, 'checkout', '-qb', 'reboot-step3'); put(work, files('1.0.1', extra)); commit(work, 'v1.0.1: second'); sh(work, 'push', '-qu', 'origin', 'reboot-step3');
  writeFileSync(state, '{}');
  writeFileSync(join(bin, 'gh'), `#!/usr/bin/env node
const { execFileSync } = require('node:child_process'), fs = require('node:fs');
const a = process.argv.slice(2), st = ${JSON.stringify(state)}, work = ${JSON.stringify(work)}, env = process.env;
fs.appendFileSync(${JSON.stringify(join(base, 'gh.log'))}, a.slice(0, 2).join(' ') + '\\n');
const s = JSON.parse(fs.readFileSync(st, 'utf8')), save = () => fs.writeFileSync(st, JSON.stringify(s));
if (s.offline) { console.error('error connecting to api.github.com'); process.exit(1); }
const git = (...x) => execFileSync('git', ['--git-dir', ${JSON.stringify(origin)}, '-c', 'user.name=t', '-c', 'user.email=t@t', ...x], { encoding: 'utf8' }).trim(), url = 'https://github.com/o/r/pull/7';
const onMain = (tree, m) => { const c = git('commit-tree', tree, '-p', 'main', '-m', m); git('update-ref', 'refs/heads/main', c); return c; };
const merge = () => { s.oid = onMain('reboot-step3^{tree}', 'v1.0.1: second (#7)'); s.is = 'MERGED'; save(); };
const need = (ok, what) => { if (!ok) { console.error('stand-in: ' + what); process.exit(3); } };
const mergeCommit = s.oid ? { oid: s.oid } : null;
if (a[1] === 'list') console.log(JSON.stringify([...s.stranger ? [{ number: 9, url: 'https://github.com/o/r/pull/9', state: 'OPEN', headRefOid: git('rev-parse', 'reboot-step3'), isCrossRepository: true }] : [], ...s.is ? [{ number: 7, url, state: s.is, headRefOid: s.head, mergeCommit, isCrossRepository: false }] : []].filter((p) => a[a.indexOf('--state') + 1] === 'all' || p.state === 'OPEN')));
else if (a[1] === 'create') { Object.assign(s, { is: 'OPEN', oid: '', head: git('rev-parse', 'reboot-step3') }); save(); console.log(url); }
else if (a[1] === 'checks') {
  need(a.includes('--required'), 'checks without --required');
  if (env.GH_DO && !s.did) { s.did = true; save(); if (env.GH_DO === 'main') onMain('main^{tree}', 'someone else'); if (env.GH_DO === 'merge') merge(); if (env.GH_DO === 'close') { s.is = 'CLOSED'; save(); } }
  console.log(JSON.stringify([{ name: 'Tests and build', bucket: env.GH_BUCKET || 'pass' }])); process.exit(env.GH_BUCKET ? 1 : 0);
}
else if (a[1] === 'view') console.log(JSON.stringify({ mergeStateStatus: env.GH_BUCKET ? 'BLOCKED' : 'CLEAN', state: s.is, mergeCommit }));
if (a[1] === 'view' && env.GH_DO === 'late' && !s.late) { s.late = true; merge(); }
if (a[1] === 'close') { need(!s.noclose, 'GitHub is having trouble'); need(s.is === 'OPEN', 'not open'); s.is = 'CLOSED'; save(); }
else if (a[1] === 'merge') {
  need(a[a.indexOf('--match-head-commit') + 1] === git('rev-parse', 'reboot-step3'), 'merge without the checked commit'); need(a.includes('--squash'), 'not squash');
  merge();
  if (env.GH_AFTER === 'main') onMain('main^{tree}', 'one more');
  if (env.GH_AFTER === 'offline') { s.offline = true; save(); execFileSync('git', ['remote', 'set-url', 'origin', '/nowhere'], { cwd: work }); }
} else if (!['list', 'create', 'checks', 'view', 'close'].includes(a[1])) process.exit(2);
`);
  chmodSync(join(bin, 'gh'), 0o755);
  // npm itself takes most of a second for each call: this one runs the test command and lets the rest pass
  writeFileSync(join(bin, 'npm'), `#!/bin/sh\n[ "$1" = test ] || exit 0\n${testScript}\n`); chmodSync(join(bin, 'npm'), 0o755);
  const live = sh(work, 'rev-parse', 'origin/main').slice(0, 7), ledger = join(work, '.agentix/release/r1.json');
  const run = (args: string[], env: Record<string, string> = {}) => new Promise<{ code: number; out: string; record: Record<string, any> }>((done) => {
    const p = spawn(process.execPath, [SCRIPT, ...args, '--site', `${siteUrl}/${name}/version.json`], { cwd: work, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, RELEASE_POLL_MS: '20', RELEASE_WAIT_S: '1', ...env } });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => { const line = out.split('\n').findLast((l) => l.startsWith('RECORD ')); done({ code: code ?? 1, out, record: line ? JSON.parse(line.slice(7)) : {} }); });
  });
  const gh = () => (existsSync(join(base, 'gh.log')) ? readFileSync(join(base, 'gh.log'), 'utf8') : '');
  return {
    work, origin, backup, live, run, gh, ledger, merges: () => gh().match(/pr merge/g)?.length ?? 0,
    main: () => sh(origin, 'rev-parse', 'main').slice(0, 7),
    checked: async () => { const c = await run(['check', 'r1', '--live', live]); assert.equal(c.code, 0, c.out); },
    online: () => { writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, 'utf8')), offline: false })); sh(work, 'remote', 'set-url', 'origin', origin); },
    gh_: (more: object) => writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, 'utf8')), ...more })),
  };
}
/** A release that is live, with the site showing it. */
async function released(name: string) {
  const r = repo(name); serves[name] = 'main'; await r.checked();
  const p = await r.run(['publish', 'r1']); assert.equal(p.record.state, 'live', p.out);
  return r;
}

describe('scripts/release.mjs', { concurrency: 6 }, () => {
  test('a release: check, publish, page, finish, each with its proof, and each safe to run again', async () => {
    const r = repo('whole');
    const c = await r.run(['check', 'r1', '--live', r.live]);
    assert.equal(c.code, 0, c.out);
    assert.deepEqual([c.record.state, c.record.version, c.record.proof.checked.text], ['pushing', '1.0.1', '3 of 3 tests']);
    serves.whole = 'main';
    const p = await r.run(['publish', 'r1']);
    assert.equal(p.code, 0, p.out);
    assert.deepEqual([p.record.state, p.record.pr, !!p.record.liveAt, Object.keys(p.record.proof)], ['live', 'https://github.com/o/r/pull/7', true, ['checked', 'github', 'live']]);
    assert.notEqual(r.main(), r.live);
    const again = await r.run(['publish', 'r1']);
    assert.deepEqual([again.code, again.record.state, r.merges(), r.gh().match(/pr create/g)?.length], [0, 'live', 1, 1]);
    assert.equal((await r.run(['page', 'r1'])).record.proof.page.text, 'v1.0.1');
    const backupMain = sh(r.backup, 'rev-parse', 'main');
    for (const round of [1, 2]) {
      const f = await r.run(['finish', 'r1']);
      assert.equal(f.code, 0, `${round}: ${f.out}`);
      assert.deepEqual([Object.keys(f.record.proof), f.record.note], [['checked', 'github', 'live', 'page', 'backup'], '']);
    }
    const work = sh(r.origin, 'rev-parse', 'reboot-step3');
    assert.deepEqual([sh(r.backup, 'rev-parse', 'reboot-step3'), sh(r.backup, 'rev-parse', 'main'), sh(r.work, 'rev-parse', 'HEAD')], [work, backupMain, work]);
    assert.equal(sh(r.origin, 'merge-base', 'main', 'reboot-step3').slice(0, 7), r.main()); // main is in the work branch
    assert.equal(sh(r.origin, 'rev-list', '--count', 'main..reboot-step3'), '2'); // the version commit and one merge
  });

  test('check stops for a failing test, and a stopped release stays stopped', async () => {
    const r = repo('failing', {}, "echo 'not ok: cards' && exit 1");
    const c = await r.run(['check', 'r1', '--live', r.live]);
    assert.deepEqual([c.code, c.record.state], [1, 'stopped']);
    assert.match(c.record.note, /tests/i); assert.match(c.out, /not ok: cards/);
    assert.match((await r.run(['publish', 'r1'])).out, /check first/);
    assert.match((await r.run(['check', 'r1', '--live', r.live])).out, /stopped/);
    assert.deepEqual([r.main(), /create|merge/.test(r.gh())], [r.live, false]);
  });

  test('check stops for a folder, a branch or a change that is not ready', async () => {
    const note = async (name: string, change: (r: ReturnType<typeof repo>) => string | void, extra = {}, testScript = PASS) => { const r = repo(name, extra, testScript), live = change(r) || r.live; const c = await r.run(['check', 'r1', '--live', live]); assert.deepEqual([c.code, c.record.state], [1, 'stopped'], c.out); return c.record.note + (/ghp_aaa/.test(c.out) ? ' KEY SHOWN' : ''); };
    const all = await Promise.all([
      note('moved', () => '0000000'),
      note('dirty', (r) => put(r.work, { 'notes.txt': 'x' })),
      note('unpushed', (r) => { put(r.work, { 'more.txt': 'x' }); commit(r.work, 'v1.0.1: more'); }),
      note('detached', (r) => { sh(r.work, 'checkout', '-q', '--detach'); }),
      note('ahead', (r) => { const c = sh(r.work, 'commit-tree', 'origin/main^{tree}', '-p', 'origin/main', '-m', 'someone else'); sh(r.work, 'push', '-q', 'origin', `${c}:refs/heads/main`); return c.slice(0, 7); }),
      note('key', () => {}, { 'src/k.ts': `const k = '${'ghp_' + 'a'.repeat(36)}';\n` }),
      note('changed', () => {}, {}, `echo x > made-by-a-test.txt && ${PASS}`),
      note('none', () => {}, {}, "echo '# tests 0' && echo '# pass 0'"),
    ]);
    [/live site changed/, /not in git/, /newest state of the work branch/, /reboot-step3/, /does not hold the newest live/, /^There may be a key in this change: src\/k\.ts: a GitHub token\.$/, /changed while the checks ran/, /how many passed/].forEach((re, i) => assert.match(all[i], re));
  });

  test('publish stops for a failed check, a changed main, and a pull request someone closed: nothing is merged', async () => {
    const go = async (name: string, env: Record<string, string>) => { const r = repo(name); await r.checked(); const p = await r.run(['publish', 'r1'], env); assert.deepEqual([p.code, p.record.state, r.merges()], [1, 'stopped', 0], p.out); return p.record.note; };
    const [red, raced, closed] = await Promise.all([go('red', { GH_BUCKET: 'fail' }), go('raced', { GH_DO: 'main' }), go('closed', { GH_DO: 'close' })]);
    assert.match(red, /Tests and build/); assert.match(raced, /live site changed/); assert.match(closed, /closed by someone/);
  });

  test('publish refuses a commit that was not checked, and leaves a stranger\'s pull request alone', async () => {
    const r = repo('later'); await r.checked();
    put(r.work, { 'more.txt': 'x' }); commit(r.work, 'more'); sh(r.work, 'push', '-q');
    const p = await r.run(['publish', 'r1']);
    assert.equal(p.code, 1); assert.match(p.out, /not the commit that was checked/); assert.doesNotMatch(r.gh(), /create|merge/);
    const s = repo('stranger'); await s.checked(); s.gh_({ stranger: true }); serves.stranger = 'main';
    assert.equal((await s.run(['publish', 'r1'])).record.pr, 'https://github.com/o/r/pull/7');
  });

  test('merged, and then the network drops: never called stopped, and the next run goes on from there', async () => {
    const r = repo('offline'); await r.checked(); serves.offline = 'main';
    const p = await r.run(['publish', 'r1'], { GH_AFTER: 'offline' });
    assert.equal(p.code, 1); assert.notEqual(p.record.state, 'stopped'); assert.match(p.record.note, /publish again/);
    assert.notEqual(r.main(), r.live);
    const blind = await r.run(['publish', 'r1']); // still offline: still no claim either way
    assert.deepEqual([blind.code, blind.record.state === 'stopped'], [1, false]);
    r.online();
    const again = await r.run(['publish', 'r1']);
    assert.deepEqual([again.code, again.record.state, again.record.note, r.merges()], [0, 'live', '', 1], again.out);
  });

  test('merged by someone else, or with one more commit on main: it is live, and says so', async () => {
    const by = repo('byhand'); await by.checked(); serves.byhand = 'main';
    const p = await by.run(['publish', 'r1'], { GH_DO: 'merge' });
    assert.deepEqual([p.code, p.record.state, by.merges()], [0, 'live', 0], p.out);
    const late = repo('late'); await late.checked(); serves.late = 'main'; // main has moved, and it is this release that moved it
    const l = await late.run(['publish', 'r1'], { GH_DO: 'late' });
    assert.deepEqual([l.code, l.record.state], [1, 'publishing'], l.out); assert.match(l.record.note, /was merged/);
    assert.equal((await late.run(['publish', 'r1'])).record.state, 'live');
    const more = repo('onemore'); await more.checked(); serves.onemore = 'main'; // the site shows a newer commit, which holds this one
    const q = await more.run(['publish', 'r1'], { GH_AFTER: 'main' });
    assert.deepEqual([q.code, q.record.state, more.merges()], [0, 'live', 1], q.out);
  });

  test('cut off right after the merge: check does not forget it, and publish finds it', async () => {
    const r = await released('cut');
    const was = JSON.parse(readFileSync(r.ledger, 'utf8'));
    for (const k of ['merged', 'liveAt']) delete was[k];
    delete was.proof.github; delete was.proof.live;
    writeFileSync(r.ledger, JSON.stringify({ ...was, state: 'pushing' }));
    const c = await r.run(['check', 'r1', '--live', r.live]);
    assert.equal(c.code, 1); assert.match(c.out, /already merged/); assert.notEqual(c.record.state, 'stopped');
    const again = await r.run(['publish', 'r1']);
    assert.deepEqual([again.code, again.record.state, again.record.proof.github.text, r.merges()], [0, 'live', 'Pull request 7', 1]);
  });

  test('a ledger that is lost or damaged: GitHub is asked, and a release that is live is never called stopped', async () => {
    const r = await released('lost');
    for (const how of ['gone', 'damaged']) {
      if (how === 'gone') rmSync(r.ledger); else writeFileSync(r.ledger, '{"id":');
      const s = await r.run(['stop', 'r1', '--why', 'x']);
      assert.equal(s.code, 1, how); assert.notEqual(s.record.state, 'stopped'); assert.match(s.out, /was merged/);
      if (how === 'gone') rmSync(r.ledger); else writeFileSync(r.ledger, '{"id":');
      const c = await r.run(['check', 'r1', '--live', r.live]);
      assert.equal(c.code, 1); assert.match(c.out, /already merged/);
      const p = await r.run(['publish', 'r1']);
      assert.deepEqual([p.code, p.record.state, p.record.version, Object.keys(p.record.proof), r.merges()], [0, 'live', '1.0.1', ['checked', 'github', 'live'], 1], p.out);
    }
    rmSync(r.ledger); // and the work branch has gone on: it cannot be told which release that merge belongs to
    put(r.work, { 'more.txt': 'x' }); commit(r.work, 'more'); sh(r.work, 'push', '-q');
    const u = await r.run(['check', 'r1', '--live', r.live]);
    assert.equal(u.code, 1); assert.deepEqual(u.record, {}); assert.match(u.out, /Pull request 7 went live/);
    const off = repo('lostoffline'); off.gh_({ offline: true });
    const o = await off.run(['check', 'r1', '--live', off.live]);
    assert.equal(o.code, 1); assert.deepEqual(o.record, {}); assert.match(o.out, /GitHub did not answer/);
  });

  test('a release that was to be stopped never goes live by running publish again', async () => {
    const r = repo('unwanted'); await r.checked(); serves.unwanted = 'main';
    r.gh_({ is: 'OPEN', noclose: true }); writeFileSync(r.ledger, JSON.stringify({ ...JSON.parse(readFileSync(r.ledger, 'utf8')), number: 7, pr: 'https://github.com/o/r/pull/7' }));
    const s = await r.run(['stop', 'r1', '--why', 'The owner said no.']);
    assert.deepEqual([s.code, s.record.state], [1, 'pushing']); assert.match(s.record.note, /could not be closed/);
    r.gh_({ noclose: false });
    const p = await r.run(['publish', 'r1']);
    assert.deepEqual([p.record.state, p.record.note, r.merges(), r.main()], ['stopped', 'The owner said no.', 0, r.live], p.out);
  });

  test('a merge the site cannot build: the fix goes out as its own release, and the first one ends well', async () => {
    const r = repo('stuck'); await r.checked(); serves.stuck = r.live;
    assert.equal((await r.run(['publish', 'r1'])).record.state, 'publishing');
    const f = await r.run(['finish', 'r1']); // main goes back into the work branch, so that a fix can be built on it
    assert.deepEqual([f.code, f.record.state], [0, 'publishing'], f.out); assert.match(f.record.note, /does not show it yet/);
    put(r.work, files('1.0.2')); commit(r.work, 'v1.0.2: the fix'); sh(r.work, 'push', '-q');
    const c = await r.run(['check', 'r2', '--live', r.main()]);
    assert.equal(c.code, 0, c.out);
    serves.stuck = 'main';
    assert.equal((await r.run(['publish', 'r2'])).record.state, 'live');
    const first = await r.run(['publish', 'r1']);
    assert.deepEqual([first.record.state, first.record.note, r.merges()], ['live', '', 2], first.out);
  });

  test('a site that never shows the commit leaves the release under way, and publish can be run again', async () => {
    const r = repo('slow'); await r.checked();
    serves.slow = r.live;
    const p = await r.run(['publish', 'r1']);
    assert.deepEqual([p.code, p.record.state], [1, 'publishing']);
    assert.match(p.record.note, /merged/i);
    assert.match((await r.run(['stop', 'r1', '--why', 'x'])).out, /merged/); // it cannot be called stopped any more
    serves.slow = 'main';
    const again = await r.run(['publish', 'r1']);
    assert.deepEqual([again.code, again.record.state, again.record.note, r.merges()], [0, 'live', '', 1]);
  });

  test('two runs at once: the second one refuses', async () => {
    const r = repo('twice', {}, `sleep 1 && ${PASS}`);
    const first = r.run(['check', 'r1', '--live', r.live]);
    await new Promise((done) => setTimeout(done, 700));
    const second = await r.run(['check', 'r1', '--live', r.live]);
    assert.equal(second.code, 1); assert.match(second.out, /still running/);
    assert.equal((await first).code, 0);
    writeFileSync(join(r.work, '.agentix/release/running'), '999999'); // left behind by a run that was killed
    assert.equal((await r.run(['check', 'r1', '--live', r.live])).code, 0);
  });

  test('stop ends a release before the merge and closes its pull request', async () => {
    const r = repo('stopped'); await r.checked(); r.gh_({ is: 'OPEN' });
    writeFileSync(r.ledger, JSON.stringify({ ...JSON.parse(readFileSync(r.ledger, 'utf8')), number: 7, pr: 'https://github.com/o/r/pull/7' }));
    const s = await r.run(['stop', 'r1', '--why', 'A change was not built yet.']);
    assert.deepEqual([s.code, s.record.state, s.record.note], [0, 'stopped', 'A change was not built yet.']);
    assert.match(r.gh(), /pr close/);
    const none = repo('stopnew'), t = await none.run(['stop', 'r1', '--why', 'Nothing to send.']); // before any check
    assert.deepEqual([t.code, t.record.state], [0, 'stopped']);
  });

  test('practice goes through every step and stops before the merge', async () => {
    const r = repo('practice');
    await r.run(['check', 'r1', '--live', r.live, '--practice']);
    const p = await r.run(['publish', 'r1']);
    assert.deepEqual([p.code, p.record.state, r.main(), r.merges(), r.gh().includes('pr close')], [0, 'stopped', r.live, 0, true], p.out);
    assert.match(p.record.note, /practice/i);
    assert.equal((await r.run(['finish', 'r1'])).code, 1); // nothing went live, so there is nothing to finish
  });

  test('finish: a push that fails is made up for next time, and nothing of this folder slips in', async () => {
    const r = await released('refused'), hook = join(r.origin, 'hooks/pre-receive');
    writeFileSync(hook, '#!/bin/sh\necho no >&2\nexit 1\n'); chmodSync(hook, 0o755);
    const f = await r.run(['finish', 'r1']);
    assert.deepEqual([f.code, f.record.state, 'backup' in f.record.proof], [1, 'live', false]); assert.match(f.record.note, /could not be sent/);
    rmSync(hook);
    const g = await r.run(['finish', 'r1']);
    assert.equal(g.code, 0, g.out);
    assert.equal(sh(r.origin, 'merge-base', 'main', 'reboot-step3').slice(0, 7), r.main());

    const stray = await released('stray'), before = sh(stray.origin, 'rev-parse', 'reboot-step3');
    put(stray.work, { 'secret-idea.txt': 'x' }); commit(stray.work, 'not for anyone yet');
    const s = await stray.run(['finish', 'r1']);
    assert.equal(s.code, 1); assert.match(s.out, /not online/); assert.equal(sh(stray.origin, 'rev-parse', 'reboot-step3'), before);
    sh(stray.work, 'checkout', '-q', '--detach');
    assert.match((await stray.run(['finish', 'r1'])).out, /reboot-step3/);
  });

  test('finish: a change that reached the work branch meanwhile stays, also on the same lines', async () => {
    const r = await released('meanwhile');
    put(r.work, { 'src/lib/version.ts': "export const VERSION = '1.0.1'; // said better\n" }); commit(r.work, 'better words'); sh(r.work, 'push', '-q');
    const f = await r.run(['finish', 'r1']);
    assert.equal(f.code, 0, f.out);
    assert.match(sh(r.origin, 'show', 'reboot-step3:src/lib/version.ts'), /said better/);
    assert.equal(sh(r.origin, 'merge-base', 'main', 'reboot-step3').slice(0, 7), r.main());
  });

  test('finish: what a later change took out stays out, also when main has moved on', async () => {
    const r = repo('takenout', { 'extra.txt': 'x' }); serves.takenout = 'main'; await r.checked(); assert.equal((await r.run(['publish', 'r1'])).record.state, 'live');
    rmSync(join(r.work, 'extra.txt')); commit(r.work, 'not needed after all'); sh(r.work, 'push', '-q');
    const other = join(r.work, '../other'); sh(join(r.work, '..'), 'clone', '-q', r.origin, other);
    put(other, { 'on-main.txt': 'x' }); commit(other, 'one more on main'); sh(other, 'push', '-q', 'origin', 'main');
    const f = await r.run(['finish', 'r1']);
    assert.equal(f.code, 0, f.out);
    const now = sh(r.origin, 'ls-tree', '--name-only', 'reboot-step3').split('\n');
    assert.deepEqual([now.includes('extra.txt'), now.includes('on-main.txt')], [false, true]);
  });

  test('finish: a backup whose main moved is reported, not passed over', async () => {
    const r = await released('odd'), hook = join(r.backup, 'hooks/post-receive');
    writeFileSync(hook, '#!/bin/sh\ngit update-ref refs/heads/main refs/heads/reboot-step3\n'); chmodSync(hook, 0o755);
    const f = await r.run(['finish', 'r1']);
    assert.deepEqual([f.code, f.record.state, 'backup' in f.record.proof], [1, 'live', false]); assert.match(f.record.note, /backup does not show/);
  });
});
