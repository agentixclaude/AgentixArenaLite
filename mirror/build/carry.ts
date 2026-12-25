// What a publish has to carry over from the live backend page. The lock command writes approved templates into the
// page file itself, one line each under "const LOCKED_TEMPLATES = [". A new build starts with that list empty, so the
// lines of the live page are put into it. Losing them would lose approved templates.
const START = 'const LOCKED_TEMPLATES = [\n';

function block(html: string): { from: number; to: number } {
  const at = html.indexOf(START);
  if (at < 0 || html.indexOf(START, at + 1) >= 0) throw new Error('This page does not have exactly one "const LOCKED_TEMPLATES = [" line.');
  const from = at + START.length, end = html.indexOf('\n];', from - 1); // an empty list closes on the marker's own line break
  if (end < 0) throw new Error('The LOCKED_TEMPLATES list in this page is never closed.');
  return { from, to: end + 1 };
}

/** The template lines of a page, exactly as they are, each ending in a line break. */
export function lockedLines(html: string): string {
  const { from, to } = block(html);
  return html.slice(from, to);
}

/** The page with these template lines in place of whatever its list held. */
export function withLocked(html: string, lines: string): string {
  const { from, to } = block(html);
  return html.slice(0, from) + lines + html.slice(to);
}

// The page keeps its data between publishes (media, previews, looks, demo, sample, brand, cfg). Only code is replaced.
// shortcut: the 27 MB speech model runtime (.wasm) is not sent. Captions cannot run in the page anyway, because it may
// not download the speech model. Send it if the page platform ever allows that.
const skip = (f: string) => f.endsWith('.wasm');

export function manifest(built: string[], live: string[]): { add: string[]; remove: string[]; skipped: string[] } {
  const have = new Set(live), made = new Set(built);
  return {
    add: ['index.html', ...built.filter((f) => f !== 'index.html' && !have.has(f) && !skip(f))],
    remove: live.filter((f) => f.startsWith('assets/') && !made.has(f)),
    skipped: built.filter(skip),
  };
}
