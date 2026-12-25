// Template previews are kept on the page as a few packed files under media/, not as hundreds of pictures and clips.
// This is the one rule for which pack holds a preview. The adapter in the page (shim.ts) and the script that makes
// the packs (scripts/mirror-data.mjs) both ask here, so they cannot disagree.

/** 'stills' for a picture, 'motion-<family>' for a clip (the family is the name up to its first dash; TPL… is 'tpl'). */
export function packOf(file: string): string | null {
  if (file.endsWith('.jpg')) return 'stills';
  if (file.endsWith('.mp4')) return 'motion-' + file.split('-')[0].replace(/^TPL.*/, 'tpl');
  return null;
}
