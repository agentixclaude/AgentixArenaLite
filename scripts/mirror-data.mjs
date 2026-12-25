// Remakes the backend page's data files from the site's own files, into dist-mirror/. `npm run build:mirror` runs it
// after the build. What it writes: the packed previews (media/), the two looks lists and the demo cast with paths
// made relative, the demo clips and the emblem. The page's sample video, the locked templates' previews (prev/) and
// its private settings (cfg/) are not in this repository and are never written here.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { packOf } from '../mirror/packname.ts';
import { packJson, relativeData } from '../mirror/build/pagedata.ts';

const pub = new URL('../public/', import.meta.url), out = new URL('../dist-mirror/', import.meta.url);
const folder = (rel) => mkdirSync(new URL(rel, out), { recursive: true });

const packs = new Map();
for (const file of readdirSync(new URL('looks/classic/', pub))) {
  const pack = packOf(file);
  if (!pack) continue;
  if (!packs.has(pack)) packs.set(pack, []);
  packs.get(pack).push([file, readFileSync(new URL('looks/classic/' + file, pub))]);
}
folder('media/');
for (const [pack, entries] of packs) writeFileSync(new URL(`media/${pack}.json`, out), packJson(entries));

for (const rel of ['looks/classic/old-styles.json', 'looks/pinterest.json', 'demo/cast.json']) {
  folder(rel.slice(0, rel.lastIndexOf('/') + 1));
  writeFileSync(new URL(rel, out), relativeData(readFileSync(new URL(rel, pub), 'utf8')));
}

const clips = readdirSync(new URL('demo/', pub)).filter((f) => f.endsWith('.mp4'));
for (const f of clips) copyFileSync(new URL('demo/' + f, pub), new URL('demo/' + f, out));
folder('brand/');
copyFileSync(new URL('brand/emblem.png', pub), new URL('brand/emblem.png', out));

console.log(`page data: ${packs.size} preview packs, 3 lists, ${clips.length} demo clips, the emblem`);
