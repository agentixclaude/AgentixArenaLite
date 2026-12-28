# Change requests and database templates: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send in Make changes creates a change request that a Claude cloud task builds on its own branch, and the backend page shows its result and takes the owner's decision.

**Architecture:** The request's rules live in one pure, tested module (`mirror/requests.ts`). `mirror/notes.js` and `mirror/panels.js` only wire it to the page: they write requests and events to the page database, start the task with the page's `fire_trigger` call, and draw the cards. The page writes what the owner asked for; the task writes results. Nothing in this repository names the page, the task or its instructions.

**Tech Stack:** TypeScript 5.9, Vite 8, `node --test`, the page platform's `db`, `mcp` and `comments` capabilities, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-25-requests-and-templates-design.md`

## Global Constraints

- This repository is public. No page address, task id, task instructions, client or video name in any file, test, commit or pull request.
- `mirror/notes.js` and `mirror/panels.js` are converted code. Change only what a task names, keep their texts, ids, classes and database paths, and keep new logic in `mirror/requests.ts`.
- The page never writes a request's `state` after creating it, and never writes `owner`, `branch`, `pr`, `testUrl`, `summary`, `replies`, `checks`, `merged` or `error`.
- A value from the database is shown as text, never as markup. A link is drawn only when it starts with `https://`.
- No note is lost in any failure: a note leaves "To send" only after its request is saved.
- The fallback stays: the comment to Claude where available, and Copy.
- `npm test`, `npm run typecheck`, `npm run build` and `npm run build:mirror` pass after every task.

## Review Focus

- A request document with missing or wrong fields (a task that misbehaved): the page still opens and shows the request as waiting. Pinned by `readRequest` tests in Task 1.
- `testUrl`, `summary` or a reply holding markup or a `javascript:` address: shown as text, no link. Pinned in Task 1 (`card`) and checked in the browser in Task 3.
- The task cannot be started (no connector, permission refused, no setting): the request is saved, the notes are safe, the message says so, Copy works. Browser check in Task 3.
- The owner presses Approve while the task is writing: the page writes only the ask fields with `update`, so nothing of the task's is replaced. Checked in Task 3 with the stand-in.
- Notes that must not go to the cloud task (the backend page itself, "Add to the site") sent together with others: each goes its own way in one Send. Pinned in Task 1 (`route`) and checked in Task 3.

---

### Task 1: The request's rules (`mirror/requests.ts`)

**Files:**
- Create: `mirror/requests.ts`
- Test: `tests/mirror-requests.test.ts`

**Interfaces:**
- Produces:

```ts
export type Ask = 'build' | 'change' | 'approve' | 'discard';
export type State = 'queued' | 'working' | 'ready' | 'approved' | 'discarded' | 'failed';
export interface SentNote { id: string; kind: string; name: string; where: string; view: string; type: string; text: string; words: string; was: string; look: { k: string; from: string; to: string }[] }
export interface Request {
  id: string; createdAt: string; mirror: { version: string; commit: string }; notes: SentNote[];
  ask: Ask | ''; askAt: string; askText: string;
  state: State; owner: string; branch: string; pr: { number: number; url: string } | null; testUrl: string;
  summary: string; replies: Record<string, string>; checks: { tests: string; typecheck: string; build: string } | null;
  merged: { commit: string; at: string } | null; error: string;
}
export interface Card { title: string; status: string; lines: string[]; link: { text: string; href: string } | null; buttons: Ask[]; stuck: boolean }

export function requestId(now: Date, random?: () => number): string;            // 'CR-261225-7QK', UTC date, letters without I O 0 1
export function route(note: { kind?: string }): 'task' | 'mac';                 // 'mac' for kind 'Backend tab' and 'Template'
export function newRequest(id: string, notes: unknown[], mirror: { version: string; commit: string }, now: string): Request;
export function readRequest(id: string, raw: unknown): Request;                 // every field, whatever the document holds
export function canAsk(r: Request, ask: Ask): boolean;
export function card(r: Request, now: number): Card;
export function noteStatus(note: { status?: string; request?: string }, byId: Map<string, Request>): string | undefined;
export function oldFlowReset<T extends { status?: string; request?: string; release?: string; told?: boolean }>(note: T): T | null;
export const triggerText: (id: string) => string;                               // 'Agentix_Arena: change <id>'
export function eventFor(kind: 'sent' | 'again' | Ask, r: Request, now: string): { at: string; request: string; kind: string; text: string; by: 'page' };
```

- [ ] **Step 1: Write the failing tests** in `tests/mirror-requests.test.ts` (style of `tests/mirror-status.test.ts`):

```ts
const at = new Date('2026-12-25T10:00:00Z');
test('requestId: the day and three characters that cannot be misread', () => {
  assert.equal(requestId(at, () => 0), 'CR-261225-AAA');
  assert.match(requestId(at), /^CR-261225-[A-HJ-NP-Z2-9]{3}$/);
});
test('route: changes to the backend page and "Add to the site" stay off the cloud task', () => {
  assert.equal(route({ kind: 'Backend tab' }), 'mac');
  assert.equal(route({ kind: 'Template' }), 'mac');
  for (const kind of ['Button', 'Tab', 'Whole site', undefined]) assert.equal(route({ kind }), 'task');
});
test('newRequest: queued, asked to build, with only the note fields a task needs', () => {
  const r = newRequest('CR-261225-AAA', [{ id: 'n1', kind: 'Button', name: 'Export', where: 'Editor', text: 'Make it bigger', css: 'x', status: 'sent', skip: false }], { version: '0.29.1', commit: '272a297' }, '2026-12-25T10:00:00.000Z');
  assert.deepEqual([r.state, r.ask, r.askAt, r.owner, r.pr, r.error], ['queued', 'build', '2026-12-25T10:00:00.000Z', '', null, '']);
  assert.deepEqual(r.notes, [{ id: 'n1', kind: 'Button', name: 'Export', where: 'Editor', view: '', type: '', text: 'Make it bigger', words: '', was: '', look: [] }]);
});
test('readRequest: a document with anything in it still gives a whole request', () => {
  for (const raw of [undefined, null, 'x', [], { state: 'exploded', pr: 'no', replies: [1], notes: 'none', checks: 3, merged: {} }]) {
    const r = readRequest('CR-1', raw);
    assert.deepEqual([r.id, r.state, r.notes, r.pr, r.replies, r.checks, r.merged, r.testUrl], ['CR-1', 'queued', [], null, {}, null, null, '']);
  }
  const good = readRequest('CR-2', { state: 'ready', ask: '', pr: { number: 21, url: 'https://github.com/o/r/pull/21' }, replies: { n1: 'Done', n2: 5 }, checks: { tests: '606 of 606', typecheck: 'passed', build: 'passed' }, testUrl: 'https://t.example' });
  assert.deepEqual([good.state, good.pr?.number, good.replies, good.checks?.tests], ['ready', 21, { n1: 'Done' }, '606 of 606']);
});
test('canAsk: only what the state allows, and nothing while an ask waits', () => {
  const r = (state: State, ask: Ask | '' = '') => ({ ...readRequest('CR-1', {}), state, ask });
  assert.deepEqual((['build', 'change', 'approve', 'discard'] as Ask[]).filter((a) => canAsk(r('ready'), a)), ['change', 'approve', 'discard']);
  assert.deepEqual((['build', 'change', 'approve', 'discard'] as Ask[]).filter((a) => canAsk(r('failed'), a)), ['build', 'discard']);
  for (const s of ['queued', 'working', 'approved', 'discarded'] as State[]) assert.equal((['build', 'change', 'approve', 'discard'] as Ask[]).some((a) => canAsk(r(s), a)), false);
  assert.equal(canAsk(r('ready', 'approve'), 'discard'), false);
});
test('card: says what is proven, and what was only asked', () => {
  const base = readRequest('CR-261225-AAA', { state: 'ready', summary: 'The Export button is bigger.', testUrl: 'https://t.example', checks: { tests: '606 of 606 passed', typecheck: 'passed', build: 'passed' }, askAt: '2026-12-25T10:00:00.000Z' });
  const ready = card(base, +at);
  assert.equal(ready.status, 'Ready to check');
  assert.deepEqual(ready.link, { text: 'Open the test editor for this change', href: 'https://t.example' });
  assert.deepEqual(ready.buttons, ['approve', 'change', 'discard']);
  assert.equal(card({ ...base, ask: 'approve' }, +at).status, 'You approved it. Waiting for the task to put it into the work branch.');
  assert.deepEqual(card({ ...base, ask: 'approve' }, +at).buttons, []);
  assert.equal(card({ ...base, state: 'approved' }, +at).status, 'In the work branch. It goes out with the next Go live.');
  assert.equal(card({ ...base, state: 'failed', error: 'Two tests fail.' }, +at).status, 'Stopped: Two tests fail.');
});
test('card: an address that is not https is never a link, and a start that got no answer can be tried again', () => {
  const r = readRequest('CR-1', { state: 'ready', testUrl: 'javascript:alert(1)' });
  assert.equal(card(r, +at).link, null);
  const waiting = { ...readRequest('CR-1', {}), ask: 'build' as const, askAt: '2026-12-25T09:57:00.000Z' };
  assert.equal(card(waiting, +at).stuck, true);                                  // three minutes without a start
  assert.equal(card({ ...waiting, askAt: '2026-12-25T09:59:30.000Z' }, +at).stuck, false);
});
test('noteStatus: a note follows its request', () => {
  const byId = new Map([['A', { ...readRequest('A', {}), state: 'approved' as const }], ['D', { ...readRequest('D', {}), state: 'discarded' as const }], ['W', { ...readRequest('W', {}), state: 'working' as const }]]);
  assert.equal(noteStatus({ status: 'sent', request: 'A' }, byId), 'approved');
  assert.equal(noteStatus({ status: 'sent', request: 'D' }, byId), undefined);    // back under "To send"
  assert.equal(noteStatus({ status: 'sent', request: 'W' }, byId), 'sent');
  assert.equal(noteStatus({ status: 'sent', request: 'gone' }, byId), 'sent');    // its request is not loaded yet
  assert.equal(noteStatus({ status: 'done' }, byId), 'done');                     // no request: the note's own word
});
test('oldFlowReset: a note the old flow left half way goes back to "To send"', () => {
  assert.equal(oldFlowReset({ status: 'sent' })?.status, undefined);
  assert.equal(oldFlowReset({ status: 'done' })?.status, undefined);
  assert.equal(oldFlowReset({ status: 'approved' })?.status, undefined);
  for (const keep of [{ status: 'answered' }, { status: 'approved', told: true }, { status: 'approved', release: 'r1' }, { status: 'sent', request: 'CR-1' }, {}]) assert.equal(oldFlowReset(keep), null);
});
test('triggerText and eventFor: what the task is started with, and what Updates will list', () => {
  assert.equal(triggerText('CR-261225-AAA'), 'Agentix_Arena: change CR-261225-AAA');
  const r = newRequest('CR-261225-AAA', [{ id: 'n1' }, { id: 'n2' }], { version: '0.29.1', commit: '272a297' }, 'now');
  assert.deepEqual(eventFor('sent', r, 'now'), { at: 'now', request: 'CR-261225-AAA', kind: 'sent', text: 'You sent 2 changes.', by: 'page' });
  assert.equal(eventFor('approve', r, 'now').text, 'You approved it.');
  assert.equal(eventFor('again', r, 'now').text, 'You started the task again.');
});
```

- [ ] **Step 2: Run** `node --test tests/mirror-requests.test.ts`. Expected: FAIL, cannot find module `../mirror/requests.ts`.
- [ ] **Step 3: Implement `mirror/requests.ts`.** `readRequest` follows `readCfg` in `mirror/config.ts`: one field at a time, a wrong type becomes the empty value. `oldFlowReset` returns the note with `status` removed and `reply` set to one line saying its change was only ever in the old page, or `null` when the note stays as it is. `card.stuck` is true when `ask` is `build`, `change`, `approve` or `discard` and more than 120 seconds have passed since `askAt`. Card texts not pinned by the tests: `queued` "Waiting for the task to start", `working` "Claude is working on it", `change` asked "You asked for changes. Waiting for the task.", `discard` asked "You discarded it. Waiting for the task to close it.", `discarded` "Discarded. Nothing was merged." `card.lines` holds the summary and one line per check.
- [ ] **Step 4: Run** `node --test tests/mirror-requests.test.ts`. Expected: PASS. Then `npm test` and `npm run typecheck`.
- [ ] **Step 5: Commit** `mirror/requests.ts tests/mirror-requests.test.ts`: "The rules of a change request".

### Task 2: The task's id in the page's private settings

**Files:**
- Modify: `mirror/config.ts`, `mirror/cfg.example.json`, `tests/mirror-config.test.ts`

**Interfaces:**
- Produces: `Cfg.changeTrigger: string` (empty when the settings do not name one).

- [ ] **Step 1: Failing test** in `tests/mirror-config.test.ts`: `readCfg({ changeTrigger: 'trig_x' }).changeTrigger === 'trig_x'`, and `readCfg({ changeTrigger: 5 }).changeTrigger === ''`. Add `changeTrigger: ''` wherever the file compares a whole `Cfg`.
- [ ] **Step 2: Run** `node --test tests/mirror-config.test.ts`. Expected: FAIL on the new assertions.
- [ ] **Step 3: Implement.** Field with a one-line comment ("The cloud task that builds a change request"), read with `str`, and `"changeTrigger": "trig_xxxxxxxxxxxxxxxx"` in the example file.
- [ ] **Step 4: Run** the file, then `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit**: "Settings: the id of the change task".

### Task 3: Make changes sends requests and shows their cards

**Files:**
- Modify: `mirror/notes.js`, `mirror/main.tsx`, `mirror/mirror.css`, `mirror/dev/claude-fake.js`, `mirror/dev/seed.json`

**Interfaces:**
- Consumes: everything Task 1 produces; `cfg.changeTrigger` from Task 2.
- Produces for Task 4: `approvedNotes()` items gain `request: string` (empty for a note without one); `export const requestList = () => Request[]`; `export const watchRequests = (fn) => void`; `export const followUp = (note) => void` (adds a new unsent note "Undo or change <request id>: " for the same place and opens Make changes).
- `initNotes(version, commit)`: `mirror/main.tsx` passes `info.commit`.

- [ ] **Step 1:** In `claude-fake.js`, let the seed make a tool fail: `seed.failTools` (a list of tool names) makes `callTool` reject with `{ code: 'tool_error' }` for them. Add to `seed.json` one request in each of the states `ready` and `working`, with two notes that name them.
- [ ] **Step 2: Wire the database.** Beside the `notes` subscription: `collection('requests').onSnapshot` into `requests` (each through `readRequest(doc.id, doc.data())`), then `refreshBar()` and the watchers of `watchRequests`. Every place that reads `note.status` to sort or count (`notesToSend`, `isApproved`, `unapprovedCount`, the section lists) reads `noteStatus(note, byId)` instead. On the first `notes` snapshot, save each note for which `oldFlowReset` returns a note.
- [ ] **Step 3: Send.** Split `notesToSend()` with `route`. For the `task` notes, when the database, the `mcp` capability and `cfg.changeTrigger` are all there: make an id with `requestId`, read `requests/<id>` and take another id while it exists, `set` the `newRequest`, save each note with `status: 'sent'` and `request: id`, add `eventFor('sent', ...)` to `events`, then `callTool('Claude Code Remote', 'fire_trigger', { trigger_id: cfg.changeTrigger, text: triggerText(id) }, { cache: false })`. If the call rejects, say: "Saved as <id>, but the task did not start. Press Start it again on its card, or Copy and paste it to Claude." For the `mac` notes, and for every note when one of the three is missing: today's path, unchanged (`sendToClaude(changesMessage(...))`, then `status: 'sent'`).
- [ ] **Step 4: Cards.** In `showMakeChanges`, a "Requests" group above "To send": one card per request that is not `discarded`, newest first, built from `card(r, Date.now())`: title (the id), status, lines, the link, each note's name with its reply, and a button per entry of `buttons`: Approve, Request changes (opens a text box and a Send button), Discard (asks once more with two buttons, because the platform ignores `confirm`). A pressed button calls `doc('requests/<id>').update({ ask, askAt, askText })`, adds `eventFor(ask, ...)`, and calls `fire_trigger` again. When `stuck`, the card shows "Start it again", which only calls `fire_trigger` and adds `eventFor('again', ...)`. Notes that have a request are shown on its card, not under "With Claude". A last group "Discarded (n)" lists discarded requests closed, with no buttons.
- [ ] **Step 5: Styles** for the card in `mirror/mirror.css`, with the panel's existing colours and spacing.
- [ ] **Step 6: Check in a browser** with `npm run build:mirror` and `npm run mirror:dev`, driving the page with a script: (a) Send two site notes: one request document, two notes carrying its id, one `sent` event, one `fire_trigger` call with `Agentix_Arena: change CR-...`; (b) the seeded `ready` request shows its summary, checks, link and three buttons, and Approve writes only `ask`, `askAt`, `askText`; (c) with `failTools: ['fire_trigger']`, Send keeps the request and says the task did not start, and Copy gives a text that names the id; (d) a "Change the ... tab" note and a site note sent together: one comment and one request; (e) with `without: ['mcp']`, Send behaves as before this task; (f) a request holding `<b>` in its summary and `javascript:` as its address shows the text and no link.
- [ ] **Step 7:** `npm test`, `npm run typecheck`, `npm run build`, `npm run build:mirror`. Expected: PASS.
- [ ] **Step 8: Commit**: "Make changes sends a request and shows what the task reports".

### Task 4: Updates lists events, Go live and Templates in follow

**Files:**
- Modify: `mirror/panels.js`, `mirror/mirror.css`

**Interfaces:**
- Consumes: `approvedNotes()` with `request`, `requestList`, `watchRequests`, `followUp` from Task 3.

- [ ] **Step 1: Updates.** Subscribe to `collection('events').orderBy('at', 'desc').limit(200)`. Above "Changes you asked for", a section "What happened": one line per event with its time (`dateTimeLabel`), its request id and its text. The existing sections stay below.
- [ ] **Step 2: Go live.** An approved note with a `request` shows that id and no checkbox, and it is never in the unticked set. Its "Not yet, change it" calls `followUp(note)` in place of `reopenNote`. The lead line reads "Changes approved on a request are already in the work branch." when at least one such note is listed.
- [ ] **Step 3: Templates in.** When the database has answered, name the templates that are only in the page file: "N templates are only in the page file, not in the database: <ids>. Ask Claude to copy them over." Nothing is said when there are none.
- [ ] **Step 4: Check in a browser** with the stand-in: an event written by Send appears in Updates; a note of an `approved` request shows in Go live with its id and no checkbox, and "Not yet, change it" opens Make changes with a new note; with one page-file template missing from the seeded database, Templates in names it.
- [ ] **Step 5:** `npm test`, `npm run typecheck`, both builds. Expected: PASS.
- [ ] **Step 6: Commit**: "Updates lists what really happened, and Go live knows a request".

### Task 5: Rules file, the check on main, and the guide

**Files:**
- Create: `AGENTS.md`, `CLAUDE.md`
- Modify: `.github/workflows/ci.yml`, `mirror/README.md`

- [ ] **Step 1: `AGENTS.md`**, under 40 lines, plain words: fetch first and compare with `origin/main` and `origin/reboot-step3`; never push to `main`; a change reaches the work branch by pull request from a branch of its own; a change request is claimed before work starts and has one branch `claude/cr-<id>`; no force push, no branch deletion from a cloud task; tests, type check and both builds before a pull request; after a release, merge `main` back into the work branch; a sync of the backend page follows `mirror/README.md`; this repository is public, so no private values and no client names. `CLAUDE.md` holds one line: `@AGENTS.md`.
- [ ] **Step 2: The check.** In `ci.yml`, a second job `release-source`, named "Release source", that runs on pull requests and fails when the base is `main` and the head is not `reboot-step3`, with the message "Pull requests into main must come from reboot-step3."
- [ ] **Step 3: `mirror/README.md`:** a section "Change requests" (the record's fields and who writes which, the flow, the two kinds of note that stay off the cloud task, what the task may put into this repository, branch clean-up at release) and a section "Templates" (records in the database, the frozen list in the page file, previews as page files). Add to the release steps: delete the branches of merged and discarded requests.
- [ ] **Step 4:** `npm test`, `npm run typecheck`, both builds. Expected: PASS.
- [ ] **Step 5: Commit**: "Rules for every session, and a check that only the work branch reaches main".

---

## After the build (each needs the owner's yes where marked)

- [x] One fresh reviewer reads the whole branch. Fix what matters with tests. Push, open the pull request into `reboot-step3`.
  After the review the check moved out of `ci.yml` into `.github/workflows/release-source.yml`, and Send and the
  decisions moved into `mirror/requestflow.ts` with tests. The check first ran on `pull_request_target`. GitHub
  blocks that trigger on public repositories (every run ended in a startup failure), so it runs on `pull_request`.
- [x] Copy the 22 page-file templates into the page database, as they are (approved with the design). Check: 28 records, the page file unchanged.
- [ ] Prove that a real page can start a task: one tiny throwaway page with one button and a throwaway task that only repeats what it was started with. The owner presses once.
- [ ] Merge, release and sync the page (owner's yes at the merge to `main`). Then add "Release source" to the required checks of `main` (approved with the design) and show that a pull request into `main` from another branch cannot be merged.
- [ ] Create the change task and put its id into the page's private settings (owner's yes).
- [ ] First real request with the owner: something harmless, then Discard; then two at once; then one approved.
- [ ] The lock command, version 0.6.4, in the owner's plugin; the owner saves the plugin; one test lock.
