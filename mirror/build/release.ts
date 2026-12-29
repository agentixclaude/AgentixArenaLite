// The rules of a release, without side effects. scripts/release.mjs runs git, npm and gh around them.

/** What has to agree before a release: the files' text, the last commit's first line, and main's package.json. */
export interface Facts { pkg: string; lock: string; versionTs: string; changelog: string; subject: string; mainPkg: string }

const parts = (v: string) => v.split('.').map(Number);
export function newer(a: string, b: string): boolean {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

export const versionOf = (json: string): string => { try { return String((JSON.parse(json) as { version?: unknown }).version ?? ''); } catch { return ''; } };

/** The words the change log has under one version. */
export function section(changelog: string, version: string): string {
  const lines = changelog.split('\n'), from = lines.findIndex((l) => l.startsWith(`## ${version} `));
  if (from < 0) return '';
  const rest = lines.slice(from + 1), to = rest.findIndex((l) => l.startsWith('## '));
  return rest.slice(0, to < 0 ? undefined : to).join('\n').trim();
}

/** What keeps this commit from being a release, in plain sentences. Empty when nothing does. */
export function factProblems(f: Facts): string[] {
  const v = versionOf(f.pkg), live = versionOf(f.mainPkg);
  if (!/^\d+\.\d+\.\d+$/.test(v)) return ['package.json has no version.'];
  const lock = versionOf(f.lock), shown = /VERSION = '([^']*)'/.exec(f.versionTs)?.[1] ?? 'nothing';
  return [
    lock !== v && `package-lock.json says ${lock || 'nothing'}, package.json says ${v}.`,
    shown !== v && `src/lib/version.ts says ${shown}, package.json says ${v}.`,
    !section(f.changelog, v) && `CHANGELOG.md has nothing under ${v}.`,
    !f.subject.startsWith(`v${v}: `) && `The last commit is not the version commit "v${v}: ...".`,
    !(live && newer(v, live)) && `Version ${v} is not newer than the live ${live || 'one, which could not be read'}.`,
  ].filter((p): p is string => !!p);
}

const KEYS: [RegExp, string][] = [
  [/sk-ant-[\w-]{20,}/, 'an Anthropic key'],
  [/\b(?:gh[pousr]_\w{36}|github_pat_\w{40})/, 'a GitHub token'],
  [/\bAIza[\w-]{35}/, 'a Google key'],
  [/\bAKIA[A-Z0-9]{16}\b/, 'an AWS key'],
  [/\bvercel_blob_rw_\w{20,}/, 'a Vercel storage token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
];
/** Keys in the lines a diff adds, as "file: kind". The key itself is never repeated. */
export function keyFinds(diff: string): string[] {
  const found = new Set<string>();
  let file = '';
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) file = line.slice(4).replace(/^b\//, '');
    else if (line.startsWith('+')) for (const [re, kind] of KEYS) if (re.test(line)) found.add(`${file}: ${kind}`);
  }
  return [...found];
}

/**
 * What GitHub's answer about a pull request means, given its required checks. `go` also needs GitHub's own word that
 * nothing required is missing (CLEAN, or UNSTABLE when only a check that is not required failed), because a required
 * check that has not reported yet is not in the list. Neither `go` nor `stop`: wait.
 */
export function checksSay(checks: { name: string; bucket: string }[], mergeState: string): { go?: true; stop?: string } {
  const bad = checks.filter((c) => c.bucket === 'fail' || c.bucket === 'cancel').map((c) => c.name);
  if (bad.length) return { stop: `GitHub's check did not pass: ${bad.join(', ')}.` };
  if (mergeState === 'DIRTY') return { stop: 'The work branch and the live branch are in conflict.' };
  return checks.length && checks.every((c) => c.bucket === 'pass' || c.bucket === 'skipping') && ['CLEAN', 'UNSTABLE'].includes(mergeState) ? { go: true } : {};
}

/** "643 of 643", from the totals the test runner prints. Empty when it says nothing, or that no test ran. */
export function testCount(output: string): string {
  const n = (word: string) => new RegExp(`^\\S+ ${word} (\\d+)$`, 'm').exec(output)?.[1];
  const all = n('tests'), passed = n('pass');
  return Number(all) && passed ? `${passed} of ${all}` : '';
}
