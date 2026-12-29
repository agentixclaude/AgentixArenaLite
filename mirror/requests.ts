// A change request: what the owner sent from Make changes, and what the change task reported back.
// The page creates the document and writes only what the owner asked for. The task writes everything else, and only
// with proof. These are the rules that notes.js and panels.js draw from; nothing here touches the page.
import { obj, str } from './status.ts';

/** What the owner can ask of a request. `build` is also "try again" after a stop. */
export type Ask = 'build' | 'change' | 'approve' | 'discard';
export type State = 'queued' | 'working' | 'ready' | 'approved' | 'discarded' | 'failed';
/** A note as it is copied into its request: only what a task needs to make the change. */
export interface SentNote { id: string; kind: string; name: string; where: string; view: string; type: string; text: string; words: string; was: string; look: { k: string; from: string; to: string }[] }
export interface Request {
  id: string; createdAt: string; mirror: { version: string; commit: string }; notes: SentNote[];
  /** Written by the page: the owner's last ask. The task empties it when it takes the ask. */
  ask: Ask | ''; askAt: string; askText: string;
  /** Written by the task only. */
  state: State; owner: string; branch: string; pr: { number: number; url: string } | null; testUrl: string;
  summary: string; replies: Record<string, string>; checks: { tests: string; typecheck: string; build: string } | null;
  merged: { commit: string; at: string } | null; error: string;
}
/** What a request's card shows. */
export interface Card {
  title: string; status: string; lines: string[]; link: { text: string; href: string } | null; buttons: Ask[];
  /** An ask the task has not taken: the card offers to start the task again. */
  stuck: boolean;
  /** The task took the request and then said nothing for too long: the owner may try again or discard. */
  quiet: boolean;
}

const ASKS: Ask[] = ['approve', 'change', 'build', 'discard']; // in the order a card shows them
const STATES: State[] = ['queued', 'working', 'ready', 'approved', 'discarded', 'failed'];
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // none that can be misread: no I, O, 0 or 1

/** A new request's id, such as CR-261225-7QK: the day (UTC) and three characters. The caller checks that it is free. */
export function requestId(now: Date, random: () => number = Math.random): string {
  const day = now.toISOString();
  const pick = () => LETTERS[Math.min(LETTERS.length - 1, Math.floor(random() * LETTERS.length))];
  return `CR-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-${pick()}${pick()}${pick()}`;
}

/**
 * Where a note goes. Two kinds stay off the cloud task: a change to the backend page itself, which only a session on
 * the owner's computer can put into the page, and "Add to the site", which puts a client's clip into a public
 * repository and so stays a deliberate step with the owner present.
 */
export const route = (note: { kind?: string }): 'task' | 'mac' => (note.kind === 'Backend tab' || note.kind === 'Template' ? 'mac' : 'task');

const sent = (raw: unknown): SentNote => {
  const n = obj(raw);
  return {
    id: str(n.id), kind: str(n.kind), name: str(n.name), where: str(n.where), view: str(n.view), type: str(n.type), text: str(n.text), words: str(n.words), was: str(n.was),
    look: (Array.isArray(n.look) ? n.look : []).map((l) => ({ k: str(obj(l).k), from: str(obj(l).from), to: str(obj(l).to) })),
  };
};

/** A request as the database holds it. Every field, whatever the document holds: a broken one must not stop the page. */
export function readRequest(id: string, raw: unknown): Request {
  const r = obj(raw), mirror = obj(r.mirror), pr = obj(r.pr), checks = obj(r.checks), merged = obj(r.merged);
  const lines = { tests: str(checks.tests), typecheck: str(checks.typecheck), build: str(checks.build) };
  return {
    id, createdAt: str(r.createdAt), mirror: { version: str(mirror.version), commit: str(mirror.commit) },
    notes: (Array.isArray(r.notes) ? r.notes : []).map(sent),
    ask: ASKS.includes(r.ask as Ask) ? (r.ask as Ask) : '', askAt: str(r.askAt), askText: str(r.askText),
    state: STATES.includes(r.state as State) ? (r.state as State) : 'queued', owner: str(r.owner), branch: str(r.branch),
    pr: typeof pr.number === 'number' && str(pr.url) ? { number: pr.number, url: str(pr.url) } : null,
    testUrl: str(r.testUrl), summary: str(r.summary),
    replies: Object.fromEntries(Object.entries(obj(r.replies)).filter((e): e is [string, string] => typeof e[1] === 'string')),
    checks: lines.tests || lines.typecheck || lines.build ? lines : null,
    merged: str(merged.commit) ? { commit: str(merged.commit), at: str(merged.at) } : null,
    error: str(r.error),
  };
}

/** The document the page saves on Send: waiting, asked to be built. */
export function newRequest(id: string, notes: unknown[], mirror: { version: string; commit: string }, now: string): Request {
  return { ...readRequest(id, { mirror }), createdAt: now, notes: notes.map(sent), ask: 'build', askAt: now };
}

const WAIT_MS = 120_000; // an ask the task has not taken after this long: the card offers to start the task again
const QUIET_MS = 30 * 60_000; // a run may take 25 minutes: after this long without a word it has stopped

/**
 * The task took the request and then said nothing for too long, or the document cannot be read at all. Without this a
 * run that dies after it claimed a request would hold that request's notes for ever.
 */
export const quiet = (r: Request, now: number): boolean => !r.ask && (r.state === 'queued' || r.state === 'working') && !(now - Date.parse(r.askAt) <= QUIET_MS);

/** May the owner ask this now? Nothing while an earlier ask still waits for the task. */
export function canAsk(r: Request, ask: Ask, now: number): boolean {
  if (r.ask) return false;
  if (r.state === 'ready') return ask !== 'build';
  return (r.state === 'failed' || quiet(r, now)) && (ask === 'build' || ask === 'discard');
}

const ASKED: Record<Ask, string> = {
  build: 'Waiting for the task to start',
  change: 'You asked for changes. Waiting for the task.',
  approve: 'You approved it. Waiting for the task to put it into the work branch.',
  discard: 'You discarded it. Waiting for the task to close it.',
};
const PROVEN: Record<State, string> = {
  queued: 'Waiting for the task to start',
  working: 'Claude is working on it',
  ready: 'Ready to check',
  approved: 'In the work branch. It goes out with the next Go live.',
  discarded: 'Discarded. Nothing was merged.',
  failed: 'Stopped',
};

/** The card of a request: an ask the task has not taken yet is said as an ask, never as a result. */
export function card(r: Request, now: number): Card {
  const silent = quiet(r, now);
  const status = r.ask ? ASKED[r.ask] : r.state === 'failed' ? `Stopped: ${r.error || 'the task did not say why.'}` : silent ? 'No word from the task for 30 minutes. It has probably stopped.' : PROVEN[r.state];
  const checks = r.checks ? [['Tests', r.checks.tests], ['Type check', r.checks.typecheck], ['Build', r.checks.build]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`) : [];
  return {
    title: r.id,
    status,
    lines: [r.summary, ...checks].filter(Boolean),
    link: r.state !== 'discarded' && /^https:\/\//.test(r.testUrl) ? { text: 'Open the test editor for this change', href: r.testUrl } : null,
    buttons: ASKS.filter((a) => canAsk(r, a, now)),
    stuck: !!r.ask && !(now - Date.parse(r.askAt) <= WAIT_MS),
    quiet: silent,
  };
}

/**
 * Where the owner starts the task by hand. Claude can refuse a start that comes from a page, and then this is the way.
 * It is there for as long as the task has not taken the ask, so also after the page was closed and opened again.
 */
export const startLink = (r: Request, trigger: string): { text: string; href: string } | null =>
  r.ask && /^trig_\w+$/.test(trigger) ? { text: 'Start the builder', href: 'https://claude.ai/code/routines/' + trigger } : null;

/** Does this request wait for the owner? Those are counted on the Make changes button. */
export const waitsForOwner = (r: Request, now: number): boolean => card(r, now).buttons.length > 0;

/**
 * Which request each note follows: the newest one that lists it and was not discarded. A request lists its notes from
 * the moment it is saved, so a note belongs to it even when the note's own save never arrived (the page was closed, or
 * one write failed), and Send cannot build the same note twice.
 */
export function followed(requests: Request[]): Map<string, Request> {
  const out = new Map<string, Request>();
  for (const r of [...requests].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) // oldest first, so the newest wins
    if (r.state !== 'discarded') for (const n of r.notes) if (n.id) out.set(n.id, r);
  return out;
}

/** The request a note follows: the one from `followed`, else the one the note names (a discarded one, most often). */
export function requestOf(note: { id?: string; request?: string }, byId: Map<string, Request>, listed: Map<string, Request>): Request | undefined {
  return (note.id ? listed.get(note.id) : undefined) ?? (note.request ? byId.get(note.request) : undefined);
}

/**
 * A note's state once requests exist: a note that belongs to a request follows it. Approved when the request is in the
 * work branch, back under "To send" when it was discarded, with Claude otherwise. A note without a request keeps its own.
 */
export function noteStatus(note: { status?: string }, r: Request | undefined): string | undefined {
  if (!r) return note.status;
  return r.state === 'approved' ? 'approved' : r.state === 'discarded' ? undefined : 'sent';
}

/**
 * One short line for a note's card: which way Send takes it, or which way it went. Empty when the note was sent with a
 * request (that card says it) or will go to the cloud task. `taskReady`: this page can reach the cloud task.
 */
export function wayLine(note: { kind?: string; request?: string }, status: string | undefined, hasRequest: boolean, taskReady: boolean): string {
  if (status === 'sent') return hasRequest || note.request ? '' : 'Sent to Claude on your computer';
  if (status) return '';
  return route(note) === 'mac' ? 'Goes to Claude on your computer' : taskReady ? '' : 'Goes to Claude as a comment';
}

/** What Send says about the notes that became a request. */
export const taskSays = (count: number, id: string, saved: boolean, started: boolean): string =>
  !saved ? 'Not sent, and your list is safe. Press Copy, then paste it to Claude in the chat.'
    : started ? `Sent ${count} to the cloud task as ${id}. Its card shows what Claude reports.`
      : `Saved ${count} as ${id}, but the task did not start. Press Start the builder on its card, or Copy and paste it to Claude.`;

/**
 * What Send says about the notes that went by comment: `mac` of them because of what they are, `site` of them because
 * this page cannot reach the cloud task. Nobody builds a comment unless a session is there to take it up, so it says so.
 */
export const commentSays = (mac: number, site: number): string => [
  mac ? `Sent ${mac} to Claude on your computer: a change to this page, or a clip for the site, needs a session there.` : '',
  site ? `Sent ${site} as a comment, because this page cannot reach the cloud task. Nothing is built until a Claude Code session on your computer takes ${site === 1 ? 'it' : 'them'} up.` : '',
].filter(Boolean).join(' ');

const OLD_WAY = 'This was sent the old way, and its change was only ever in the old page. Send it again to have it built.';

/**
 * A note that the old flow left half way (sent, changed in the old mirror, or approved there) has no change in the
 * source code. It goes back to "To send", with one line that says why. null: the note stays as it is. A note sent
 * since requests exist carries `sentAt`, whichever way it went, and is never one of these.
 */
export function oldFlowReset<T extends { status?: string; request?: string; release?: string; told?: boolean; sentAt?: string }>(note: T): T | null {
  if (note.request || note.release || note.told || note.sentAt) return null;
  if (note.status !== 'sent' && note.status !== 'done' && note.status !== 'approved') return null;
  const out = { ...note, reply: OLD_WAY };
  delete out.status;
  return out;
}

/** What the change task is started with. The task reads it as data and uses it only to find the request. */
export const triggerText = (id: string): string => 'Agentix_Arena: change ' + id;

const SAID: Record<'again' | Ask, string> = {
  again: 'You started the task again.',
  build: 'You asked to try again.',
  change: 'You asked for changes.',
  approve: 'You approved it.',
  discard: 'You discarded it.',
};

/** One line for the Updates tab, for something the owner did on the page. The task writes its own, with its proof. */
export function eventFor(kind: 'sent' | 'again' | Ask, r: Request, now: string): { at: string; request: string; kind: string; text: string; by: 'page' } {
  const n = r.notes.length;
  return { at: now, request: r.id, kind, text: kind === 'sent' ? `You sent ${n} ${n === 1 ? 'change' : 'changes'}.` : SAID[kind], by: 'page' };
}
