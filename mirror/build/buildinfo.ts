// Facts a build states about itself. The site writes them to /version.json, so a release can be checked against
// what is really being served (scripts/site-version.mjs reads them back).

/** The first seven characters of the commit. `git --short` can give eight, and Vercel's number is cut at seven. */
export function shortCommit(env: Record<string, string | undefined>, git: (args: string[]) => string): string {
  if (env.VERCEL_GIT_COMMIT_SHA) return env.VERCEL_GIT_COMMIT_SHA.slice(0, 7);
  try { return git(['rev-parse', 'HEAD']).slice(0, 7) || 'unknown'; } catch { return 'unknown'; }
}

export const versionJson = (version: string, commit: string): string => JSON.stringify({ version, commit }) + '\n';

/** Does this answer from the site say that it serves that commit? Anything that is not such a version file says no. */
export function sameCommit(body: string, commit: string): boolean {
  try { return (JSON.parse(body) as { commit?: unknown } | null)?.commit === commit; } catch { return false; }
}
