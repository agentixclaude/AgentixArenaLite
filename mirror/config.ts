// Private values of the backend page. This repository is public, so the task ids, the texts Claude is given and the
// page's own history are not in it. They are in cfg/arena.json, a file that exists only inside the page and stays
// there between publishes (mirror/cfg.example.json shows its shape). Without it the page still opens, and each button
// says what is missing or falls back to its Copy path.

export interface Prompts { planSchema: string; plan: string; planMatch: string; planExtra: string; planRetry: string; qcCaptions: string; qcScript: string; qcFrames: string }

export interface Cfg {
  /** The site's Vercel project, to read which version customers have. */
  vercel: { projectId: string; slug: string } | null;
  trackerUrl: string;
  /** The private test copy of the site, where everything the mirror cannot run can be tried. */
  testEditorUrl: string;
  /** The cloud tasks started by "Start the edit" and by Video check. */
  editTrigger: string;
  qcTrigger: string;
  /** The cloud task that builds a change request sent from Make changes. */
  changeTrigger: string;
  /** Texts given to Claude. fill() replaces their {{marks}}. */
  prompts: Prompts;
  /** The page's own history for the Updates tab: date, title, text. */
  updates: [string, string, string][];
}

const PROMPTS: (keyof Prompts)[] = ['planSchema', 'plan', 'planMatch', 'planExtra', 'planRetry', 'qcCaptions', 'qcScript', 'qcFrames'];
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Every field, whatever was in the file: a missing or broken file must not stop the page. */
export function readCfg(raw: unknown): Cfg {
  const r = obj(raw), v = obj(r.vercel), p = obj(r.prompts);
  return {
    vercel: str(v.projectId) && str(v.slug) ? { projectId: str(v.projectId), slug: str(v.slug) } : null,
    trackerUrl: str(r.trackerUrl),
    testEditorUrl: str(r.testEditorUrl),
    editTrigger: str(r.editTrigger),
    qcTrigger: str(r.qcTrigger),
    changeTrigger: str(r.changeTrigger),
    prompts: Object.fromEntries(PROMPTS.map((k) => [k, str(p[k])])) as unknown as Prompts,
    updates: (Array.isArray(r.updates) ? r.updates : []).filter((u): u is [string, string, string] => Array.isArray(u) && u.length === 3 && u.every((x) => typeof x === 'string')),
  };
}

/** Puts values into a text at its {{marks}}. A value goes in as it is; a mark without a value disappears. */
export const fill = (template: string, values: Record<string, string>): string => template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => values[k] ?? '');

/** One of the stored texts for Claude, filled in. A text that is missing is an error to show, never an empty question to Claude. */
export function textFor(prompts: Prompts, key: keyof Prompts, values: Record<string, string>): string {
  if (!prompts[key]) throw new Error('This page has lost its instructions for Claude (cfg/arena.json). Ask Claude to put them back.');
  return fill(prompts[key], values);
}

export let cfg: Cfg = readCfg(null);

/** Reads cfg/arena.json. The panels read cfg when their files are first loaded, so the entry loads them after this. */
export async function loadCfg(): Promise<void> {
  cfg = readCfg(await fetch('cfg/arena.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));
}

export const claudeText = (key: keyof Prompts, values: Record<string, string>): string => textFor(cfg.prompts, key, values);
