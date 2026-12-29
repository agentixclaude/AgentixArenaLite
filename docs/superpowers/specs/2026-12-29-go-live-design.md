# GO LIVE as a real release: design

Step 4 of the backend page plan. Date: 29 Dec 2026. Status: approved by the owner the same day ("Build it on my Mac").

## What this is for

The owner presses GO LIVE once, the same checked steps run every time, and the page shows proof for each. A release must
not depend on one chat remembering the steps. The first release started by the button (0.29.4) worked, but only because
a session was open, and every step was done by hand.

## Goals

1. One fixed script runs the steps in order and stops at the first failure.
2. Until the merge, a failure leaves the live site untouched. After it, the page says which step is left.
3. The page shows each step with its proof: the time, the result, a link.
4. A press that nobody picks up within 10 minutes says so, and offers Copy and Cancel.
5. A release that stopped gives its changes back to the Go live tab.
6. If the live site changed after the press, the release stops.
7. The backup repository's work branch is updated with every release. Its main is never touched.

## Not in this step

- Publishing template data without a code release. It is a step of its own.
- GitHub's auto-merge. The script waits for the required checks itself, and GitHub refuses a merge without them.
- Writing the version, the change log or What's new. A session writes the words; the script checks that they agree.

## Approaches

- **On the owner's computer (chosen).** The press reaches a Claude Code session there, which runs the script. One press,
  and the same run updates the backend page. The computer has to be on, with Claude open.
- **In a cloud task.** The computer can be off. But Claude refuses a start from the page, so it takes two presses, and a
  cloud task does not send the compiled files, so the page stays behind until a session updates it.
- **As it was, with proof written by hand.** Cheapest, and it keeps the weakness this step is meant to remove.

## How it works

- **The record.** `releases/<id>` in the page database: `state` (`asked`, `testing`, `pushing`, `publishing`, `live`,
  `stopped`), `items`, `askedAt`, `unsent` (the page could not send the comment), `live` (the commit that was live at the press), `version`, `at` (last word), `proof`
  (one entry per step: `at`, `text`, `url`), `pr`, `note`, `liveAt`. Older records have no `proof` and look as before.
- **The script.** `scripts/release.mjs`, in four parts, so the page can be told between them: `check`, `publish`,
  `page`, `finish`, and `stop` to end one before the merge. It keeps a ledger outside git. `publish` needs a check that
  passed for exactly this commit. Each part prints the fields to write into the record; the script never talks to the
  page database. A release is called stopped only when GitHub confirms that it was not merged.
- **The session.** Claims the record with a version-pinned write, writes the version and the words, runs the parts, and
  updates the page as "Sync after a release" says.
- **The page.** Reads the record and says only what has proof. A press never counts as a finished step but the first.

## Silence

`asked` for 10 minutes: "Nobody has picked this up yet", with Copy and Cancel. Under way with no word for 30 minutes: it
says so and offers Copy only, because the merge may already have happened.
