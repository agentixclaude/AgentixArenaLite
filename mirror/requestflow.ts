// What Send and a decision write, and in which order. notes.js gives these the page's database and its way to start
// the change task; the tests give them stand-ins. Two rules live here: a request is saved before any of its notes
// changes, and after that the page writes only what the owner asked for.
import { type Ask, type Request, canAsk, eventFor, newRequest, requestId, triggerText } from './requests.ts';

type Body = Record<string, unknown>;
type Note = Body & { id: string };
/** What the flow needs from the page. */
export interface Flow {
  db: { doc(path: string): { get(): Promise<{ exists: boolean }>; set(data: Body): Promise<unknown>; update(data: Body): Promise<unknown> } };
  /** Starts the change task with one line of text. It rejects when the task cannot be started. */
  fire: (text: string) => Promise<unknown>;
  saveNote: (note: Note) => Promise<unknown>;
  mirror: { version: string; commit: string };
  now?: () => Date;
  random?: () => number;
}

const plain = (v: unknown): Body => JSON.parse(JSON.stringify(v));
const busy = new Set<string>(); // requests with a write or a start on its way: a second press does nothing
let sending = false; // one Send at a time, so a note cannot go into two requests

const start = async (f: Flow, id: string): Promise<boolean> => {
  try { await f.fire(triggerText(id)); return true; } catch { return false; } // also when this page has no way to start it at all
};
/** One line for the Updates tab. It may fail without stopping anything: the request itself is the record. */
const tell = (f: Flow, at: Date, event: Body): void => {
  const id = 'e' + at.getTime().toString(36) + Math.floor((f.random ?? Math.random)() * 36 ** 4).toString(36);
  f.db.doc('events/' + id).set(event).catch(() => { /* Updates misses a line */ });
};

/**
 * Send, for the notes that go to the cloud task. `request` is null when nothing was saved, and then no note changed.
 * Once the request is saved it lists its notes, so each of them follows it even if its own save fails.
 * `busy`: an earlier Send is still on its way, and this one did nothing.
 */
export async function send(f: Flow, notes: Note[]): Promise<{ id: string; request: Request | null; started: boolean; busy?: true }> {
  if (sending) return { id: '', request: null, started: false, busy: true };
  sending = true;
  try {
    return await sendNow(f, notes);
  } finally {
    sending = false;
  }
}

async function sendNow(f: Flow, notes: Note[]): Promise<{ id: string; request: Request | null; started: boolean }> {
  const now = (f.now ?? (() => new Date()))(), at = now.toISOString();
  let id = requestId(now, f.random), request: Request;
  try {
    // never write over a request: an id that is taken is left alone, and after five of them nothing is sent
    for (let tries = 1; (await f.db.doc('requests/' + id).get()).exists; tries++) {
      if (tries === 5) throw new Error('no free id');
      id = requestId(now, f.random);
    }
    request = newRequest(id, notes, f.mirror, at);
    await f.db.doc('requests/' + id).set(plain(request));
  } catch {
    return { id, request: null, started: false };
  }
  for (const n of notes) await f.saveNote({ ...n, status: 'sent', request: id, sentAt: at }).catch(() => { /* the request has it */ });
  tell(f, now, eventFor('sent', request, at));
  return { id, request, started: await start(f, id) };
}

/**
 * The owner's decision on a request. The page writes the ask and nothing else; the task answers with the result.
 * `r` is the request as the page last saw it. `moved`: it no longer allows this ask (another tab, or the task, was
 * first). `busy`: an earlier press is still on its way. `request` is the request with the ask, for the card to show at once.
 */
export async function ask(f: Flow, r: Request, what: Ask, text = ''): Promise<{ did: 'busy' | 'moved' | 'unsaved' | 'unstarted' | 'started'; request?: Request }> {
  const now = (f.now ?? (() => new Date()))(), at = now.toISOString();
  if (busy.has(r.id)) return { did: 'busy' };
  if (!canAsk(r, what, +now)) return { did: 'moved' };
  busy.add(r.id);
  try {
    try {
      await f.db.doc('requests/' + r.id).update({ ask: what, askAt: at, askText: text });
    } catch {
      return { did: 'unsaved' };
    }
    tell(f, now, eventFor(what, r, at));
    return { did: (await start(f, r.id)) ? 'started' : 'unstarted', request: { ...r, ask: what, askAt: at, askText: text } };
  } finally {
    busy.delete(r.id);
  }
}

/** "Start it again", for an ask the task has not taken. Nothing is written but the line for Updates, and only after a real start. */
export async function again(f: Flow, r: Request): Promise<'busy' | 'unstarted' | 'started'> {
  if (busy.has(r.id)) return 'busy';
  busy.add(r.id);
  try {
    if (!await start(f, r.id)) return 'unstarted';
    const now = (f.now ?? (() => new Date()))();
    tell(f, now, eventFor('again', r, now.toISOString()));
    return 'started';
  } finally {
    busy.delete(r.id);
  }
}

/**
 * The older way, for notes that stay off the cloud task: one comment for Claude, then the notes are marked. If the
 * comment fails it throws what the comment threw, and no note has changed. A note sent this way belongs to no request,
 * so it drops the name of an earlier, discarded one.
 */
export async function sendByComment(post: () => Promise<unknown>, saveNote: Flow['saveNote'], notes: Note[], now = new Date()): Promise<void> {
  await post();
  for (const note of notes) {
    const n: Note = { ...note, status: 'sent', sentAt: now.toISOString() };
    delete n.request;
    await saveNote(n);
  }
}
