// What a publish has to carry over from the live backend page. The lock command writes approved templates into the
// page file itself, one line each under "const LOCKED_TEMPLATES = [". A new build starts with that list empty, so the
// lines of the live page are put into it. Losing them would lose approved templates.
import { readInfo, obj, str, type MirrorInfo } from '../status.ts';

const START = 'const LOCKED_TEMPLATES = [\n';

function block(html: string): { from: number; to: number } {
  const at = html.indexOf(START);
  if (at < 0 || html.indexOf(START, at + 1) >= 0) throw new Error('This page does not have exactly one "const LOCKED_TEMPLATES = [" line.');
  const from = at + START.length, end = html.indexOf('\n];', from - 1); // an empty list closes on the marker's own line break
  if (end < 0) throw new Error('The LOCKED_TEMPLATES list in this page is never closed.');
  return { from, to: end + 1 };
}

/** Each line of the list is one template. Anything else means the list was read wrongly, or would not load in the page. */
function onlyTemplates(lines: string): string {
  for (const l of lines.split('\n')) if (l.trim() && !/^\s*\{.*\},?\s*$/.test(l)) throw new Error('The LOCKED_TEMPLATES list holds a line that is not one template: ' + l.trim().slice(0, 60));
  return lines;
}

/** The template lines of a page, exactly as they are, each ending in a line break. */
export function lockedLines(html: string): string {
  const { from, to } = block(html);
  return onlyTemplates(html.slice(from, to));
}

/** The page with these template lines in place of whatever its list held. */
export function withLocked(html: string, lines: string): string {
  const { from, to } = block(html);
  return html.slice(0, from) + onlyTemplates(lines) + html.slice(to);
}

/** The page's index.html as saved to disk, and the sha256 of its bytes. */
export interface Saved { html: string; sum: string }

/**
 * The template lines to carry over, from the saved page file. The file has to be the page's own: its sum must be the one
 * the page's file list gives for index.html (16 characters of it or more). A build's own index.html, or a copy saved
 * before a template was locked, would pass for an empty or a shorter list, and those templates would be gone.
 */
export function carried(saved: Saved, indexSum: string, allowNone = false): string {
  if (!/^[0-9a-f]{16,64}$/.test(indexSum) || !saved.sum.startsWith(indexSum)) throw new Error(`The saved index.html is not the page's file: its sha256 is ${saved.sum}, and the page's file list was said to give "${indexSum}". Save index.html again, and take the sum from the file list read with it.`);
  const lines = lockedLines(saved.html);
  if (!allowNone && !lines.includes('"id":"TPL_')) throw new Error('The saved index.html holds no locked templates. Publishing it would remove every template locked on the page. If the page really has none, run again with --no-templates.');
  return lines;
}

// What a publish sends is decided by content: a file goes up only when the page lacks it or holds other bytes.
// Files that only the page has (the locked templates' previews, the sample video, its private settings) are never
// removed, and the private settings are never sent over the ones the page already has.
// shortcut: the 27 MB speech model runtime (.wasm) is not sent. Captions cannot run in the page anyway, because it may
// not download the speech model. Send it if the page platform ever allows that.
const skip = (path: string) => path.endsWith('.wasm');
const CFG = 'cfg/arena.json';

/** One file and the sha256 of its bytes, as the page's file list gives it. An empty sum means "not known". */
export interface FileSum { path: string; sha256: string }

export interface Plan { mode: 'patch'; baseVersion: string; add: string[]; remove: string[]; skipped: string[]; same: number }

const UNTOLD = 'Nothing says which files the page holds. Pass --file-list <the page\'s file list, as the Artifact tool gives it>.';

/**
 * What the page holds: the Artifact tool's own file list when one is given, else what the page's mirror.json listed at
 * the last sync. It is never guessed. A sync that takes the page for empty would send the private settings over the
 * page's own. `page` is undefined when no mirror.json was read, and a page that has one is not synced without it.
 */
export function liveFiles(listed: unknown, page: unknown): FileSum[] {
  if (listed !== undefined) {
    const rows: unknown = Array.isArray(listed) ? listed : obj(listed).files;
    const out = (Array.isArray(rows) ? rows : []).map((r): FileSum => (typeof r === 'string' ? { path: r, sha256: '' } : { path: str(obj(r).path), sha256: str(obj(r).sha256) }));
    if (!out.length || out.some((f) => !f.path)) throw new Error('The file list names no files, or is not in the shape the Artifact tool gives: { "files": [{ "path", "sha256" }] }.');
    if (page === undefined && out.some((f) => f.path === 'mirror.json')) throw new Error('The page has a mirror.json. Pass it with --page-info, so that a preview on the page is noticed.');
    return out;
  }
  const files = Object.entries(obj(obj(page).files));
  if (!files.length) throw new Error(UNTOLD);
  return [...files.map(([path, sha256]) => ({ path, sha256: str(sha256) })), ...(obj(page).cfg === true ? [{ path: CFG, sha256: '' }] : [])];
}

/** What to send for one publish. It is tied to the version the saved live page came with, so a page that changed since is refused. */
export function publishPlan(built: FileSum[], live: FileSum[], baseVersion: string): Plan {
  if (!baseVersion) throw new Error('Give the version id that came with the saved index.html. Publishing over any other version could overwrite a template locked since.');
  if (!live.length) throw new Error(UNTOLD);
  const have = new Map(live.map((f) => [f.path, f.sha256])), made = new Set(built.map((f) => f.path));
  if (!have.has(CFG) && !made.has(CFG)) throw new Error(`The page's file list shows no ${CFG}, and this build brings none. Without it the page loses its task ids and its texts for Claude. If the list is complete, run again with --cfg <file>.`);
  const ours = built.filter((f) => !skip(f.path) && !(f.path === CFG && have.has(CFG)));
  const changed = (f: FileSum) => !f.sha256 || have.get(f.path) !== f.sha256;
  return {
    mode: 'patch',
    baseVersion,
    add: ours.filter(changed).map((f) => f.path),
    remove: live.filter((f) => f.path.startsWith('assets/') && !made.has(f.path)).map((f) => f.path),
    skipped: built.filter((f) => skip(f.path)).map((f) => f.path),
    same: ours.filter((f) => !changed(f)).length,
  };
}

export type Decision = 'publish' | 'up-to-date' | 'preview-showing' | 'not-a-live-build';

/**
 * Should a sync publish? page is the page's own mirror.json as read (anything else means: no facts yet).
 * A sync only ever publishes the live app, and leaves a preview alone unless the person running it says otherwise.
 */
export function syncDecision(page: unknown, build: MirrorInfo, plan: { add: string[]; remove: string[] }, replacePreview = false): Decision {
  const shown = readInfo(page, '');
  if (!build.live) return 'not-a-live-build';
  if (shown.commit && !shown.live && !replacePreview) return 'preview-showing';
  // mirror.json carries the build time, so it differs on every build: by itself it is no reason to publish.
  const changed = plan.add.some((path) => path !== 'mirror.json') || plan.remove.length > 0;
  return shown.commit === build.commit && shown.live && !changed ? 'up-to-date' : 'publish';
}
