// Which commit the mirror shows. The mirror is "live" only when the app it was built from is the same, file for
// file, as the app on origin/main. Commit ids differ between branches (main is squash-merged), so trees are compared.
const APP = ['src', 'public', 'index.html', 'package-lock.json'];

export function liveCommit(run: (args: string[]) => string): { commit: string; live: boolean } {
  const short = (ref: string) => run(['rev-parse', ref]).slice(0, 7); // seven characters, as Vercel and the site show it
  const tree = (ref: string) => APP.map((p) => run(['rev-parse', `${ref}:${p}`])).join(' ');
  try {
    if (run(['status', '--porcelain', '--', ...APP]) !== '') return { commit: short('HEAD') + '+', live: false };
    let same = false;
    try { same = tree('origin/main') === tree('HEAD'); } catch { /* this clone has no origin/main */ }
    return same ? { commit: short('origin/main'), live: true } : { commit: short('HEAD'), live: false };
  } catch { return { commit: 'unknown', live: false }; }
}
