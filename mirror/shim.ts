// The adapter between the app and the backend page. It must be the first import of the entry: it replaces
// window.fetch before any app code can call the server. The answers themselves are in route.ts.
import { route } from './route';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const pageFetch = window.fetch.bind(window);

// Template previews. The page keeps them packed, a few hundred pictures and clips in a handful of JSON files under
// media/, so a publish stays under the page platform's file limit. A preview becomes a blob URL the first time it is asked for.
const TYPES: Record<string, string> = { jpg: 'image/jpeg', mp4: 'video/mp4' };
const packs = new Map<string, Promise<Record<string, string>>>();
const urls = new Map<string, string>();

function pack(name: string): Promise<Record<string, string>> {
  let p = packs.get(name);
  if (!p) {
    p = pageFetch(`media/${name}.json`).then((r) => r.json());
    packs.set(name, p);
    p.catch(() => packs.delete(name));
  }
  return p;
}

/** The blob URL for a preview path such as looks/classic/ac-behind_45.jpg, or the path itself when it is not packed. */
async function previewUrl(path: string): Promise<string> {
  const known = urls.get(path);
  if (known) return known;
  const file = path.split('/').pop()!, ext = file.split('.').pop()!;
  const data = await pack(ext === 'jpg' ? 'stills' : 'motion-' + file.split('-')[0].replace(/^TPL.*/, 'tpl')).then((p) => p[file], () => undefined);
  if (!data) return path;
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: TYPES[ext] }));
  urls.set(path, url);
  return url;
}

async function classicStyles(): Promise<Response> {
  const list = (await (await pageFetch('looks/classic/old-styles.json')).json()) as { previews: Record<string, { still: string }> }[];
  for (const style of list) for (const p of Object.values(style.previews)) p.still = await previewUrl(p.still);
  return json(200, list);
}

const setAttribute = Element.prototype.setAttribute;

export function installShim(): void {
  // The app gives a preview clip its address with setAttribute; the packed clip has to be unpacked first.
  HTMLVideoElement.prototype.setAttribute = function (name: string, value: string) {
    if (name === 'src' && value.startsWith('looks/')) void previewUrl(value).then((url) => { setAttribute.call(this, 'src', url); this.play?.().catch(() => {}); });
    else setAttribute.call(this, name, value);
  };

  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const reply = route(url, init?.method ?? 'GET');
    if (!reply) return pageFetch(input, init);
    if ('styles' in reply) return classicStyles();
    if ('demoClip' in reply) return new Response(await (await pageFetch(`demo/${reply.demoClip}.mp4`)).blob(), { headers: { 'Content-Type': 'video/mp4' } });
    return json(reply.status, reply.body);
  };

  // The page platform ignores confirm(), which would read as "no" and block every delete in the mirror.
  window.confirm = () => true;
}

installShim();
