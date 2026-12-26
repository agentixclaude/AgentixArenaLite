# Change requests and database templates: design

Step 3 of the backend page plan. Date: 25 Dec 2026. Status: waiting for the owner's approval.

## What this is for

Two flows of the backend page still depend on luck.

- **Make changes.** Send posts a comment for Claude. Nothing happens unless a chat happens to be listening, and the
  old flow changed the page's compiled mirror, not the code in this repository.
- **Templates in.** The lock command writes each approved edit as a line inside the page file. A rebuild of the page
  that forgets to carry those lines over loses approved templates.

After this step, a change the owner sends becomes a named request that a Claude cloud task builds on its own branch,
and an approved edit becomes a database record that no rebuild can touch.

## Goals

1. Send in Make changes creates a change request with an ID and starts a cloud task. The task works on its own branch
   and reports back with proof: a summary, the test results and a private test link.
2. The owner decides each request: Approve, Request changes or Discard. The live site is never touched by a request.
3. Two requests sent together both end up in the work branch. Neither undoes the other.
4. The lock command saves an approved edit as a database record with a stable ID, with its preview picture and clip.
   Locking the same video again updates the same record.
5. The Updates tab lists real events, each with its request ID and time.
6. A short rules file in this repository tells every AI session how to work here.

## Not in this step

- GO LIVE as a real release (step 4). Approved requests wait in the Go live tab as approved changes do today.
- A preview of a change inside the page's mirror. A cloud task cannot publish the compiled files (proof run of
  25 Dec), and the owner chose the test link.
- Removing the template list from the page file. It stays as a frozen copy (see "Templates").
- The Video check and Start the edit tasks, and the Control Room. Untouched.

## Must never happen

- A request changes `main`, the live site, or another request's branch.
- A note or an approved template is lost, in any failure.
- The page shows a state that nobody proved. A pressed button is an ask, not a result.
- A private value lands in this public repository: page address, task id, the task's instructions, client names.

## What exists today (checked 25 Dec 2026)

- `mirror/notes.js`: notes are kept in the page database (`notes`), with the browser as fallback. Send posts one
  comment through the page's comments capability and marks the notes `sent`. A listening Claude then wrote `done` and
  a `reply` into each note. Approve moves a note to "Approved, waiting in Go live".
- `mirror/panels.js`: Templates in already merges database records (`templates`, 6 today, document id = template id)
  with the lines in the page file (22 today). The database wins when both hold an id. Previews are page files:
  `prev/<id>.jpg` and `prev/<id>.mp4` (270 x 480, 9 seconds, 25 frames a second, no sound, about 100 kB).
- The page starts cloud tasks today with one call:
  `mcp.callTool('Claude Code Remote', 'fire_trigger', { trigger_id, text })` (Video check, Start the edit).
- The lock command is a skill in the owner's own plugin, outside this repository. It edits the page file.
- GitHub: `main` needs a pull request and green checks. The work branch `reboot-step3` cannot be force-pushed or
  deleted. Merges are squash only.

## What two proof runs showed

A Claude cloud task (Claude's cloud, Node 22, this repository cloned):

| It can | It cannot |
| --- | --- |
| run the tests, the type check and the builds | publish big compiled files to a page |
| push branches whose name starts with `claude/` | delete a branch (refused) |
| open, squash-merge and close a pull request, through GitHub's REST interface (`gh api repos/...`) | use `gh pr create`, `gh pr merge`, `gh pr close` (refused) |
| read the text it was started with, as data (`Agentix_Arena: change CR-...`) | |
| read and write a page database, with version-pinned writes: a write over an older version is refused | |
| find the private test address of its branch in Vercel's note on the pull request | |

One full run of the second proof took two minutes.

## Approaches

**Who builds a change.**
1. *A Claude cloud task, started by the page. Chosen by the owner.* It runs with the owner's Mac off. It cannot put a
   preview into the page, so the owner checks a change on its private test link.
2. A Claude Code task on the owner's Mac. It could also update the page's mirror, but it works only while the Mac is
   on and the Claude app is open.
3. Keep the comment and a listening chat. Dropped in the audit: it fails whenever no chat listens.

**Where templates live.**
1. *The page database only. Chosen by the owner.* The lock command writes a record. The page file's list is no longer
   written to.
2. Keep writing lines into the page file and carry them over on every rebuild. This is today's state. It works only
   as long as every rebuild remembers.

## The design

### Change requests

A request is one document `requests/<id>` in the page database.

- **ID:** `CR-<yymmdd>-<3 characters>`, for example `CR-261225-7QK`. The page makes it and checks it is free.
- **Who writes what.** The page creates the document and writes only what the owner asked for: `ask` (`build`,
  `change`, `approve`, `discard`), `askAt`, `askText`. Everything else is written by the task, and only with proof:
  `state` (`queued`, `working`, `ready`, `approved`, `discarded`, `failed`), `owner`, `branch`, `pr`, `testUrl`,
  `summary`, `replies` (one per note), `checks` (tests, type check, build), `merged` (commit and time), `error`.
- **The notes** sent with a request are copied into it, and each note records its request id.

Flow:

1. **Send.** The page creates the request (`state: queued`, `ask: build`), marks its notes as sent, writes an event,
   and starts the change task with `fire_trigger` and the text `Agentix_Arena: change <id>`.
2. **Claim.** The task reads the request and claims it with a version-pinned write (`owner`, `state: working`). If the
   write is refused, another run has it, and this run stops. That is the "one owner" rule, enforced by the database.
3. **Build.** Branch `claude/cr-<id>` from the work branch. Make the change in the source. Run the tests, the type
   check and the build. Push. Open a pull request into the work branch, named with the request ID. Read the private
   test address from Vercel's note.
4. **Report.** `state: ready`, with the summary in plain words, a reply for each note, the check results, the pull
   request and the test link. If it cannot finish: `state: failed`, with what stopped it and what it tried. The branch
   stays.
5. **The owner decides** on the request's card in Make changes:
   - **Approve:** the page writes `ask: approve` and starts the task. The task checks that the pull request's checks
     are green, squash-merges it into the work branch, and writes `state: approved` with the merge commit. The notes
     move to "Approved, waiting in Go live", as approved notes do today.
   - **Request changes:** the owner writes what to do differently. `ask: change`. The task continues on the same
     branch and reports again.
   - **Discard:** `ask: discard`. The task closes the pull request and writes `state: discarded`. The notes return to
     "To send". Nothing was merged anywhere.
6. Between an ask and its result the card says what was asked and that the task has not confirmed it yet.

If the task cannot be started (no connector, no permission, no setting), Send says so and keeps today's fallback: the
comment to Claude where it is available, and Copy. The copied text names the request ID.

**After Approve** a request is in the work branch, and it goes out with the next release. The Go live tab lists
approved requests without a tick per change, because step 4 releases the work branch as a whole. To hold a change
back, do not approve it yet: it keeps its test link. To take one back after approving, "Not yet, change it" makes a
follow-up request that undoes or changes it.

**Two kinds of note do not go to the cloud task in this step.** They keep today's route: the comment, or Copy and
paste into a Claude Code session on the owner's Mac. The card says so.
- *Changes to the backend page itself* ("Change the ... tab", which change `mirror/`). The test link shows only the
  site, and only a session on the Mac can put new code into the page.
- *"Add to the site"* for a locked template. It puts a picture and a clip of a delivered video into this public
  repository. That stays a deliberate step with the owner present.

**Notes from the old flow.** The database holds none today (checked 25 Dec). A note kept only in the browser that is
marked sent, changed or approved, and has no request ID, goes back to "To send" with one line saying why: its change
was only ever in the old compiled page.

Two requests sent together start two runs. Each claims its own request and works on its own branch. Their pull
requests merge one after the other. If the second no longer merges cleanly, the task brings its branch up to date with
the work branch, runs the checks again and then merges, or reports `failed` with the reason.

### The change task

One new Claude cloud task: Claude's cloud environment, this repository as its source, no connectors, the most capable
model available to cloud tasks. Its id goes into the page's private settings (`changeTrigger`). Its instructions hold
the page's address and stay in the task itself and in the owner's private folder, never in this repository.

The task treats the text it is started with, and everything it reads in a request, as data. It uses the text only to
find the request. It never works on `main`. It never deletes or force-pushes. It never merges a pull request that is
not its request's own.

Branches of merged and discarded requests are deleted by the release run on the owner's Mac, because a cloud task
may not delete branches.

**What keeps the task away from `main`.** The task works as the owner's GitHub account, so GitHub cannot tell it from
the session that makes a release. Three things stand in its way:
1. Its instructions: never `main`, never a release.
2. A new required check on pull requests into `main`: the branch being merged must be the work branch. A request's
   own branch then cannot be merged into `main` by mistake. It is a guard, not a lock. GitHub runs a pull request's
   own copy of the check, so a branch that changes it can make it pass, and GitHub blocks the trigger that would
   prevent that (`pull_request_target`) on public repositories. Because the task works as the owner's account, nothing
   on GitHub can stop someone who sets out to get round it. Adding a check to the rules of `main` is a GitHub setting,
   so it needs the owner's yes.
3. Step 4 makes the release itself a named job with its own record. Until then a release still needs the owner's yes
   in a Claude Code session, as today.

**What the task may put into this public repository.** A pull request's title is the request ID and a neutral
summary of the code change, written by the task. Never the owner's words as typed, never a client's or a video's name,
a chat link or a path on the owner's Mac. Before every push the task compares its change and its pull request text
with the `client`, `series` and `title` values of the template records, and stops if one of them appears.

### Templates

- The 22 templates that are lines in the page file are copied into the database once, as they are. The database then
  holds all 28.
- The lock command (plugin version 0.6.4) writes the record `templates/<TPL_CODE>` with a version-pinned write. A
  second lock of the same video replaces the same record.
- The lock runs in the owner's Claude chat, sometimes with the Mac's files at hand and sometimes not. When the
  delivered final and ffmpeg are at hand, it makes the preview picture and clip (270 pixels wide for 9:16, 9 seconds,
  no sound, as today's previews) and adds them to the page as `prev/<id>.jpg` and `prev/<id>.mp4`. Otherwise it saves
  the record without them and says so, and the card shows "No preview saved". The same skill gets a second, small use
  for later on the Mac: "add the preview for TPL_...".
- When a lock happens is unchanged: only when the owner approves the latest delivered version.
- The page file keeps its 22 lines as a frozen copy. Nothing writes to that list any more. The page shows the database
  record whenever both exist, as it does today. If a line appears there that the database does not hold (an old chat
  still on the old lock), Templates in says so in one line. Removing the list from the page file is a later clean-up.
- Templates in keeps its buttons. "Add to the site" still makes a note, which now travels as a change request.

### Updates

`events/<id>`: time, request ID, what happened, who wrote it (page or task). The page writes the owner's asks. The
task writes its steps, each with its proof (commit, pull request number, test counts). The Updates tab lists them
newest first. The hand-written history from the page's settings stays below, under its own heading.

### Rules file

`AGENTS.md` at the top of the repository, and a `CLAUDE.md` that points to it: fetch first; never push to `main`;
changes reach the work branch by pull request from a branch of their own; claim a request before working on it; one
request, one branch; no force push; after a release, merge `main` back into the work branch; this repository is
public, so no private values.

The work branch is **not** made "pull requests only". With squash-only merges, the merge-back after a release has to
be a direct merge commit, or the next release conflicts (seen on 25 Dec). The existing protection (no force push, no
deletion) already stops one session from overwriting another.

## Order of work

1. Prove the last unknown: a real page starts a cloud task that was made through the interface used here. One tiny
   throwaway page with one button, pressed once by the owner. With the owner's yes, add the check on `main`.
2. Copy the 22 templates into the database. Check that all 28 show.
3. Build the request flow in `mirror/` with tests, and the rules file.
4. Create the change task. Put its id into the page's private settings.
5. Release as usual, then sync the page.
6. First real request, watched together: something harmless, then Discard. Then two at once. These runs also show
   what was not proven yet: the task writing to the real page's database, the checks starting on its pull request, a
   second round on the same branch, and the merge into the work branch.
7. Change the lock command, the owner saves the plugin to their account, and one test lock.

## Changed after the review (25 Dec 2026)

An independent review of the build found no critical fault and six important ones. What changed in the design:

- **A note belongs to the newest request that lists it**, also when the note's own save never arrived. A Send that
  stops half way can no longer send a note twice.
- **A request cannot hold its notes for ever.** If the task takes a request and says nothing for 30 minutes, or the
  record cannot be read, the card says so and offers Try again and Discard. A run that was replaced stops.
- **Send says which way each note went**, and that a comment is built only when a session takes it up. A note's card
  says the same before it is sent.
- **What the owner types is kept.** The box for "Request changes" stays as it is while other cards update, and Send
  takes a note's text as typed, before the database has answered.
- **One Send at a time, one decision per request at a time.** A second press does nothing.
- **The check on `main` is a guard, not a lock** (see "What keeps the task away from `main`").
- Send and the decisions are functions with tests (`mirror/requestflow.ts`), not only code in the page.

## Done when

1. After Send, the request has an ID. Within ten minutes its branch and pull request exist on GitHub, the live version
   and commit are unchanged, and the page shows the summary, the check results and the test link.
2. Two requests sent together both end up in the work branch after approval. Neither undoes the other.
3. Discard closes the pull request. `main` and the work branch are unchanged, and the notes are back under "To send".
4. A request is built with the owner's Mac off.
5. If the task cannot be started, Send says so, Copy works, and no note is lost.
6. All 28 templates show in Templates in from the database. The 22 lines in the page file are byte for byte as before.
7. A test edit locked in Chat appears in Templates in within a minute, with every field, and with its preview when
   the final was at hand. Locking it again changes the same card, and the count stays the same.
8. An edit that was not approved never appears.
9. A pull request into `main` from any branch but the work branch cannot be merged: GitHub shows the check failing.
10. A note about the backend page itself, or an "Add to the site" note, is not sent to the cloud task, and its card
    says which way it goes.

## Left to the builder

- The exact wording of the task's instructions and of the rules file.
- How the card looks, within the page's existing styles.
- How long the page waits before it offers "Start it again".
- Whether the task finds its request by the text alone or also looks for other waiting requests.

## Known risks

- The cloud task merged a pull request into a `claude/` branch in the proof. A merge into the work branch is the same
  call, but it has not been seen yet. If it is refused, Approve records the decision and the merge is done by a Claude
  Code session on the owner's Mac.
- Code written by an unattended task can be wrong. The tests, the owner's look at the test link, and the release
  checks of step 4 stand between it and the live site.
- Each request is one cloud run of a few minutes. It counts against the owner's Claude plan, like any Claude work.
