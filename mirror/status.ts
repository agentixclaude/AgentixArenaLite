// What the backend page says about itself: is this mirror the live site, a preview, or behind?
// It compares the build's own facts (mirror.json, written by the mirror build) with what the owner's Vercel
// connector reports. Nothing has to write a status anywhere, so the page tells the truth even when a sync was missed.

/** The facts a mirror build states about itself. */
export interface MirrorInfo { version: string; commit: string; live: boolean; builtAt: string }
/** One production release, as Vercel reports it. */
export interface Deploy { version: string; commit: string; state: 'ready' | 'building' | 'failed'; at: number }
export interface Status { kind: 'live' | 'preview' | 'unknown'; behind: boolean; bar: string; rows: [string, string][] }

export const str = (v: unknown) => (typeof v === 'string' ? v : '');
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** mirror.json as the page got it. A page without it (or with something else in its place) still knows its version. */
export function readInfo(raw: unknown, version: string): MirrorInfo {
  const r = obj(raw);
  if (!str(r.commit) || !str(r.version)) return { version, commit: '', live: false, builtAt: '' };
  return { version: str(r.version), commit: str(r.commit), live: r.live === true, builtAt: str(r.builtAt) };
}

/**
 * The facts as the page itself may believe them. mirror.json can reach the page without the code it describes (a
 * publish that sent only some of its files), and the page would then call itself the live mirror while running older
 * code. So facts for another version, and facts that list the build's files but not the code file now running, count
 * as no facts. `url` is the address of the running code file; an address that does not name the file cannot be checked.
 */
export function ownInfo(raw: unknown, version: string, url: string): MirrorInfo {
  const info = readInfo(raw, version), files = Object.keys(obj(obj(raw).files));
  const self = /index-[\w-]{6,}\.js/.exec(url)?.[0];
  const other = info.version !== version || (!!self && files.length > 0 && !files.includes('assets/' + self));
  return other ? readInfo(null, version) : info;
}

const FAILED = ['ERROR', 'CANCELED', 'BLOCKED'];

/** The production releases in a list_deployments answer, newest first. The answer comes as an object or as JSON text. */
export function readDeploys(payload: unknown): Deploy[] {
  let p = payload;
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch { return []; } }
  let list: unknown = obj(obj(p).result ?? p).deployments;
  if (!Array.isArray(list)) list = obj(list).deployments;
  if (!Array.isArray(list)) return [];
  return list.map((d): Deploy => {
    const meta = obj(obj(d).meta), state = str(obj(d).state);
    return {
      version: /^v(\d+\.\d+\.\d+)/.exec(str(meta.githubCommitMessage))?.[1] ?? '',
      commit: str(meta.githubCommitSha).slice(0, 7),
      state: state === 'READY' ? 'ready' : FAILED.includes(state) ? 'failed' : 'building',
      at: Number(obj(d).created) || 0,
    };
  }).sort((a, b) => b.at - a.at);
}

const named = (version: string, commit: string) => [version && 'v' + version, commit].filter(Boolean).join(' · ');

/**
 * deploys is null when Vercel was not asked or did not answer. notLive is the number of changes that are noted or
 * approved and not released. when() writes a time the way the page shows times.
 */
export function statusOf(info: MirrorInfo, deploys: Deploy[] | null, notLive: number, when: (t: string | number) => string): Status {
  const kind = !info.commit ? 'unknown' : info.live ? 'live' : 'preview';
  const live = deploys?.find((d) => d.state === 'ready') ?? null, newest = deploys?.[0] ?? null;
  const comparable = !!live && !!live.commit; // a release without a commit cannot be compared with this build
  const behind = kind === 'live' && comparable && live.commit !== info.commit;
  const mine = named(info.version, info.commit);
  // Two releases can carry one version number, so then the commits tell them apart.
  const byVersion = !!live && !!live.version && live.version !== info.version;

  const bar = kind === 'unknown' ? `Mirror · v${info.version}`
    : kind === 'preview' ? `Preview, not live · ${mine}`
    : !live || !comparable ? `Mirror · ${mine} · live site not checked`
    : behind ? `Behind the live site · this mirror ${byVersion ? 'v' + info.version : info.commit} · live ${byVersion ? 'v' + live.version : live.commit}`
    : `Live mirror · ${mine} · synced ${when(info.builtAt)}`;

  const rows: [string, string][] = [['Live site', live ? `${named(live.version, live.commit)} · ready since ${when(live.at)}` : 'not checked']];
  if (newest && newest !== live) rows.push(['Newest release', `${newest.version ? 'v' + newest.version : newest.commit} ${newest.state === 'failed' ? 'failed to publish' : 'is being published'}`]);
  rows.push(['This mirror', kind === 'unknown' ? `v${info.version} · build not known` : mine + (kind === 'preview' ? ' · preview' : '')]);
  rows.push(['Last synced', info.builtAt ? when(info.builtAt) : 'not known']);
  rows.push(['Changes not live', String(notLive)]);
  return { kind, behind, bar, rows };
}
