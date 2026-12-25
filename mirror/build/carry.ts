// What a publish has to carry over from the live backend page. The lock command writes approved templates into the
// page file itself, one line each under "const LOCKED_TEMPLATES = [". A new build starts with that list empty, so the
// lines of the live page are put into it. Losing them would lose approved templates.
import { readInfo, type MirrorInfo } from '../status.ts';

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

/** What to send for one publish. It is tied to the version the saved live page came with, so a page that changed since is refused. */
export function publishPlan(built: FileSum[], live: FileSum[], baseVersion: string): Plan {
  if (!baseVersion) throw new Error('Give the version id that came with the saved index.html. Publishing over any other version could overwrite a template locked since.');
  const have = new Map(live.map((f) => [f.path, f.sha256])), made = new Set(built.map((f) => f.path));
  if (!have.has(CFG) && !made.has(CFG)) throw new Error(`The live page has no ${CFG}, and this build brings none. Without it the page loses its task ids and its texts for Claude. Run again with --cfg <file>.`);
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
