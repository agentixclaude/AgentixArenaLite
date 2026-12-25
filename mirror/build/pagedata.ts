// The backend page's data files, remade from the site's own files under public/ (scripts/mirror-data.mjs).
// The formats are the ones the page has always had, byte for byte, so a file that did not change is not sent again.

/** One packed file: every name with its content as base64, names in order, no spaces. */
export function packJson(entries: [name: string, bytes: Uint8Array][]): string {
  const sorted = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return '{' + sorted.map(([name, bytes]) => `${JSON.stringify(name)}:"${Buffer.from(bytes).toString('base64')}"`).join(',') + '}';
}

/** The page has no site root, so paths to its own looks and demo files inside a data file lose their leading slash. */
export const relativeData = (text: string): string => text.replace(/"\/(looks|demo)\//g, '"$1/');
