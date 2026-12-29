// What the Go live tab says about a release: its steps with their proof, and what to do when nothing moves.
// The record (releases/<id>) is written by the page at the press, and by the session that runs scripts/release.mjs.
import { obj, str } from './status.ts';

export interface Release { id: string; state?: string; askedAt?: string; at?: string; version?: string; unsent?: boolean; items?: { id: string; name: string; text: string }[]; proof?: unknown }
export interface Step { label: string; done: boolean; at: string; text: string; url: string }
/** `line` says what is wrong or left. `copy` is a message for Claude Code, and `cancel` whether the press can be taken back. */
export interface ReleaseView { steps: Step[]; line: string; copy: string; cancel: boolean }

const UNSEEN_MS = 10 * 60_000, QUIET_MS = 30 * 60_000;
const STEPS: [string, (version: string) => string][] = [
  ['checked', () => 'Tests and safety check'],
  ['github', () => 'Sent to GitHub'],
  ['live', (v) => `Live site shows ${v || 'the new version'}`],
  ['page', () => 'This page updated'],
  ['backup', () => 'Backup updated'],
];

export const underWay = <T extends { state?: string }>(releases: T[]): T | undefined => releases.find((r) => r.state !== 'live' && r.state !== 'stopped');
/** The changes of these went nowhere, so they wait in Go live again. */
export const stoppedIds = (releases: Release[]): Set<string> => new Set(releases.filter((r) => r.state === 'stopped').map((r) => r.id));

/** Does this approved change wait for a release? Not when one took it, unless that release stopped. */
export const waits = (note: { told?: unknown; release?: string }, stopped: Set<string>): boolean => !note.told && (!note.release || stopped.has(note.release));

/** The message a press sends, and the one Copy gives. Longer than a comment may be: the rest is in the record. */
export function goLiveMessage(id: string, items: { id: string; name: string; text: string }[]): string {
  let out = `GO LIVE ${id}: put ${items.length === 1 ? 'this approved change' : `these ${items.length} approved changes`} on the live site. Follow "Releases" in mirror/README.md of AgentixArenaLite. If a step fails, stop.`;
  for (const [i, { id: note, name, text }] of items.entries()) {
    const line = `\n${i + 1}. ${name}: ${text} (${note})`;
    if (new TextEncoder().encode(out + line).length > 3900) return `${out}\nThe rest is in releases/${id}.`;
    out += line;
  }
  return out;
}

export function releaseView(r: Release, now: number): ReleaseView {
  const proof = obj(r.proof), over = r.state === 'live' || r.state === 'stopped';
  // a record from before the script has no proof: once it is over, it says what it always said
  const steps: Step[] = over && !r.proof ? [] : [
    { label: 'You pressed GO LIVE', done: true, at: str(r.askedAt), text: '', url: '' },
    ...STEPS.map(([key, label]): Step => {
      const p = obj(proof[key]), url = str(p.url);
      return { label: label(str(r.version)), done: key in proof, at: str(p.at), text: str(p.text), url: /^https:\/\//.test(url) ? url : '' };
    }),
  ];
  const view = (line = '', copy = '', cancel = false): ReleaseView => ({ steps, line, copy, cancel });
  const silent = (since: string | undefined, ms: number) => now - Date.parse(since ?? '') >= ms;
  if (r.state === 'live') {
    const todo = steps.filter((s) => !s.done).map((s) => s.label);
    return view(todo.length ? `Still to do: ${todo.join(', ')}.` : '');
  }
  if (r.state === 'stopped') return view();
  if (r.state === 'asked') {
    const line = r.unsent ? 'This page could not reach Claude.' : silent(r.askedAt, UNSEEN_MS) ? 'Nobody has picked this up yet.' : '';
    return line ? view(`${line} Open Claude Code on your Mac, press Copy and paste it there. Or cancel it.`, goLiveMessage(r.id, r.items ?? []), true) : view();
  }
  return silent(r.at ?? r.askedAt, QUIET_MS) ? view('No word for 30 minutes. Press Copy and paste it to Claude Code on your Mac, so it finds out what happened and finishes it.', `Finish release ${r.id}: it went silent while "${r.state}". Find out what happened, and follow "Releases" in mirror/README.md of AgentixArenaLite.`) : view();
}
