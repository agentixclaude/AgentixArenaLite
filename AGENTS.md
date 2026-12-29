# Working in this repository

Rules for every AI session and every person. This repository is public.

## Before you start

- Run `git fetch` and compare with `origin/main` and `origin/reboot-step3`. Other sessions work here too, and their
  work is not on your machine until you fetch.
- `main` is the live site. `reboot-step3` is the work branch, and its Vercel preview is the private test editor.

## How a change gets in

- Never push to `main`. It takes pull requests only, and only from `reboot-step3`. The check "Release source" guards
  that (`.github/workflows/release-source.yml`). Do not change that file or add another check with its name.
- A change reaches `reboot-step3` by pull request from a branch of its own. Direct pushes to `reboot-step3` are for the
  release run only: the version commit, and the merge of `main` back into it after a release.
- No force push, anywhere. A cloud task does not delete branches.
- Before a pull request: `npm test`, `npm run typecheck`, `npm run build` and `npm run build:mirror`.

## Change requests

- A change sent from the backend page is a request with an id like `CR-261225-7QK`, kept in that page's database.
  `mirror/README.md` says what a request holds and who writes which part.
- Claim a request before you work on it, with a write pinned to the version you read. If the write is refused, another
  session has it: stop. If you read it again later and `owner` is no longer yours, you were replaced: stop.
- Do only what the request asks, and only when it fits the state. Approve needs `ready`. An ask that does not fit is
  taken off, not carried out.
- One request, one branch: `claude/cr-<id>` in lower case, cut from `reboot-step3`. One pull request into
  `reboot-step3`, with the id in its title.
- Write a result into the request only with its proof: the commit, the pull request, the test counts.

## Releases

- A release is a pull request from `reboot-step3` into `main`, merged only with the owner's yes and green checks.
  Never bypass a check. A press of GO LIVE on the backend page is that yes, for that one release.
- Use `scripts/release.mjs` and the steps in `mirror/README.md`, "Releases". They cover the checks, the merge, the
  backend page, `main` back into `reboot-step3`, and the backup. Do not do these by hand.
- After it, delete the branches of merged and discarded requests.

## What stays out

- No keys, tokens or passwords. No page address, task id or task instructions. No client's or video's name, chat link
  or path on someone's computer. Not in code, tests, commits or pull request text.
- A pull request's title and text describe the code change in neutral words. They never repeat the owner's words as
  typed.
