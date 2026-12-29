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

const files = (v: string, extra: Record<string, string> = {}) => ({
  'package.json': JSON.stringify({ name: 'x', version: v, scripts: { test: "echo '# tests 3' && echo '# pass 3'", typecheck: 'true', build: 'true', 'build:mirror': 'true' } }),
  'package-lock.json': JSON.stringify({ name: 'x', version: v, lockfileVersion: 3, requires: true, packages: { '': { name: 'x', version: v } } }),
  'src/lib/version.ts': `export const VERSION = '${v}';\n`,
  'CHANGELOG.md': `# Changelog\n\n## ${v} · today\n\n- Something\n`, '.gitignore': '.agentix/\n', ...extra,
});
const put = (dir: string, all: Record<string, string>) => { for (const [f, text] of Object.entries(all)) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), text); } };
/** A fresh origin (main at 1.0.0, the work branch at 1.0.1), a backup, a checkout, and a gh that merges for real. */
function repo(name: string, extra: Record<string, string> = {}) {
  const base = join(root, name), origin = join(base, 'origin'), backup = join(base, 'backup'), work = join(base, 'work'), bin = join(base, 'bin');
  mkdirSync(work, { recursive: true }); mkdirSync(bin);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]); execFileSync('git', ['init', '-q', '--bare', '-b', 'main', backup]);
  sh(work, 'init', '-q', '-b', 'main'); sh(work, 'config', 'user.name', 't'); sh(work, 'config', 'user.email', 't@t');
  sh(work, 'remote', 'add', 'origin', origin); sh(work, 'remote', 'add', 'backup', backup);
  put(work, files('1.0.0')); sh(work, 'add', '-A'); sh(work, 'commit', '-qm', 'v1.0.0: first'); sh(work, 'push', '-q', 'origin', 'main'); sh(work, 'push', '-q', 'backup', 'main', 'main:reboot-step3');
  sh(work, 'checkout', '-qb', 'reboot-step3'); put(work, files('1.0.1', extra)); sh(work, 'add', '-A'); sh(work, 'commit', '-qm', 'v1.0.1: second'); sh(work, 'push', '-qu', 'origin', 'reboot-step3');
  writeFileSync(join(bin, 'gh'), `#!/usr/bin/env node
const { execFileSync } = require('node:child_process'), fs = require('node:fs');
const a = process.argv.slice(2), log = ${JSON.stringify(join(base, 'gh.log'))}, st = ${JSON.stringify(join(base, 'gh.json'))};
fs.appendFileSync(log, a.slice(0, 2).join(' ') + '\\n');
const s = fs.existsSync(st) ? JSON.parse(fs.readFileSync(st, 'utf8')) : {}, save = () => fs.writeFileSync(st, JSON.stringify(s));
const git = (...x) => execFileSync('git', x, { cwd: ${JSON.stringify(work)}, encoding: 'utf8' }).trim(), url = 'https://github.com/o/r/pull/7';
if (a[1] === 'list') console.log(JSON.stringify(s.open ? [{ number: 7, url }] : []));
else if (a[1] === 'create') { s.open = true; save(); console.log(url); }
else if (a[1] === 'checks') { console.log(JSON.stringify([{ name: 'Tests and build', bucket: process.env.GH_BUCKET || 'pass' }])); process.exit(process.env.GH_BUCKET ? 1 : 0); }
else if (a[1] === 'view') console.log(JSON.stringify({ mergeStateStatus: process.env.GH_BUCKET ? 'BLOCKED' : 'CLEAN', state: s.open ? 'OPEN' : 'CLOSED' }));
else if (a[1] === 'close') { s.open = false; save(); }
else if (a[1] === 'merge') {
  const tree = git('rev-parse', 'origin/reboot-step3^{tree}'), c = git('commit-tree', tree, '-p', 'origin/main', '-m', 'v1.0.1: second (#7)');
  git('push', '-q', 'origin', c + ':refs/heads/main'); s.open = false; save();
} else process.exit(2);
`);
  chmodSync(join(bin, 'gh'), 0o755);
  const live = sh(work, 'rev-parse', 'origin/main').slice(0, 7);
  const run = (args: string[], env: Record<string, string> = {}) => new Promise<{ code: number; out: string; record: Record<string, any> }>((done) => {
    const p = spawn(process.execPath, [SCRIPT, ...args, '--site', `${siteUrl}/${name}/version.json`], { cwd: work, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, RELEASE_POLL_MS: '20', RELEASE_WAIT_S: '1', ...env } });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => { const line = out.split('\n').findLast((l) => l.startsWith('RECORD ')); done({ code: code ?? 1, out, record: line ? JSON.parse(line.slice(7)) : {} }); });
  });
  return { work, origin, backup, live, run, gh: () => (existsSync(join(base, 'gh.log')) ? readFileSync(join(base, 'gh.log'), 'utf8') : ''), main: () => sh(origin, 'rev-parse', 'main').slice(0, 7) };
}

describe('scripts/release.mjs', { concurrency: 4 }, () => {
test('a release: check, publish, page, finish, each with its proof', async () => {
  const r = repo('whole');
  const c = await r.run(['check', 'r1', '--live', r.live]);
  assert.equal(c.code, 0, c.out);
  assert.deepEqual([c.record.state, c.record.version, c.record.proof.checked.text], ['pushing', '1.0.1', '3 of 3 tests']);
  serves.whole = 'main';
  const p = await r.run(['publish', 'r1']);
  assert.equal(p.code, 0, p.out);
  assert.deepEqual([p.record.state, p.record.pr, !!p.record.liveAt, Object.keys(p.record.proof)], ['live', 'https://github.com/o/r/pull/7', true, ['checked', 'github', 'live']]);
  assert.notEqual(r.main(), r.live);
  const again = await r.run(['publish', 'r1']); // the merge is done: nothing is opened or merged twice
  assert.deepEqual([again.code, again.record.state, r.gh().match(/pr merge/g)?.length, r.gh().match(/pr create/g)?.length], [0, 'live', 1, 1]);
  assert.equal((await r.run(['page', 'r1'])).record.proof.page.text, 'v1.0.1');
  const backupMain = sh(r.backup, 'rev-parse', 'main');
  const f = await r.run(['finish', 'r1']);
  assert.equal(f.code, 0, f.out);
  assert.deepEqual(Object.keys(f.record.proof), ['checked', 'github', 'live', 'page', 'backup']);
  const work = sh(r.origin, 'rev-parse', 'reboot-step3');
  assert.equal(sh(r.backup, 'rev-parse', 'reboot-step3'), work);
  assert.equal(sh(r.backup, 'rev-parse', 'main'), backupMain);
  assert.equal(sh(r.origin, 'merge-base', 'main', 'reboot-step3').slice(0, 7), r.main()); // main is in the work branch
});

test('check stops for a failing test, and publish then refuses', async () => {
  const r = repo('failing');
  put(r.work, { 'package.json': files('1.0.1')['package.json'].replace("echo '# tests 3' && echo '# pass 3'", "echo 'not ok: cards' && exit 1") });
  sh(r.work, 'commit', '-qam', 'v1.0.1: second'); sh(r.work, 'push', '-q');
  const c = await r.run(['check', 'r1', '--live', r.live]);
  assert.deepEqual([c.code, c.record.state], [1, 'stopped']);
  assert.match(c.record.note, /tests/i); assert.match(c.out, /not ok: cards/);
  const p = await r.run(['publish', 'r1']);
  assert.equal(p.code, 1); assert.match(p.out, /check/);
  assert.deepEqual([r.main(), r.gh()], [r.live, '']);
});

test('check stops when the live site changed after the press, for unsaved work, and for a key in the change', async () => {
  const moved = repo('moved');
  assert.match((await moved.run(['check', 'r1', '--live', '0000000'])).record.note, /live site changed/);
  const dirty = repo('dirty'); put(dirty.work, { 'notes.txt': 'x' });
  assert.match((await dirty.run(['check', 'r1', '--live', dirty.live])).record.note, /not in git/);
  const key = repo('key', { 'src/k.ts': `const k = '${'ghp_' + 'a'.repeat(36)}';\n` });
  const k = await key.run(['check', 'r1', '--live', key.live]);
  assert.match(k.record.note, /src\/k\.ts: a GitHub token/); assert.doesNotMatch(k.out, /ghp_aaa/);
});

test('publish stops for a failed check on GitHub, and when main moved in between', async () => {
  const r = repo('red'); await r.run(['check', 'r1', '--live', r.live]);
  const p = await r.run(['publish', 'r1'], { GH_BUCKET: 'fail' });
  assert.deepEqual([p.code, p.record.state, r.main()], [1, 'stopped', r.live]);
  assert.match(p.record.note, /Tests and build/);
  const m = repo('raced'); await m.run(['check', 'r1', '--live', m.live]);
  const other = sh(m.work, 'commit-tree', 'origin/main^{tree}', '-p', 'origin/main', '-m', 'someone else'); sh(m.work, 'push', '-q', 'origin', `${other}:refs/heads/main`);
  const q = await m.run(['publish', 'r1']);
  assert.deepEqual([q.code, q.record.state, m.gh().includes('pr merge')], [1, 'stopped', false]);
  assert.match(q.record.note, /live site changed/);
});

test('publish refuses a commit that was not checked', async () => {
  const r = repo('later'); await r.run(['check', 'r1', '--live', r.live]);
  put(r.work, { 'more.txt': 'x' }); sh(r.work, 'add', '-A'); sh(r.work, 'commit', '-qm', 'more'); sh(r.work, 'push', '-q');
  const p = await r.run(['publish', 'r1']);
  assert.equal(p.code, 1); assert.match(p.out, /check/); assert.equal(r.gh(), '');
});

test('a site that never shows the commit leaves the release under way, and publish can be run again', async () => {
  const r = repo('slow'); await r.run(['check', 'r1', '--live', r.live]);
  serves.slow = '1111111';
  const p = await r.run(['publish', 'r1']);
  assert.deepEqual([p.code, p.record.state], [1, 'publishing']);
  assert.match(p.record.note, /merged/i);
  serves.slow = 'main';
  const again = await r.run(['publish', 'r1']);
  assert.deepEqual([again.code, again.record.state, again.record.note, r.gh().match(/pr merge/g)?.length], [0, 'live', '', 1]);
});

test('a merge that went through before the script was cut off is recognised, and not made twice', async () => {
  const r = repo('cut'); await r.run(['check', 'r1', '--live', r.live]);
  serves.cut = 'main';
  await r.run(['publish', 'r1']);
  const file = join(r.work, '.agentix/release/r1.json'), was = JSON.parse(readFileSync(file, 'utf8'));
  delete was.merged; delete was.liveAt; delete was.proof.github; delete was.proof.live;
  writeFileSync(file, JSON.stringify({ ...was, state: 'pushing' }));
  const again = await r.run(['publish', 'r1']);
  assert.deepEqual([again.code, again.record.state, again.record.proof.github.text, r.gh().match(/pr merge/g)?.length], [0, 'live', 'Pull request 7', 1]);
});

test('practice goes through every step and stops before the merge', async () => {
  const r = repo('practice');
  await r.run(['check', 'r1', '--live', r.live, '--practice']);
  const p = await r.run(['publish', 'r1']);
  assert.deepEqual([p.code, p.record.state, r.main(), r.gh().includes('pr merge'), r.gh().includes('pr close')], [0, 'stopped', r.live, false, true]);
  assert.match(p.record.note, /practice/i);
  assert.equal((await r.run(['finish', 'r1'])).code, 1); // nothing went live, so there is nothing to finish
});
});
