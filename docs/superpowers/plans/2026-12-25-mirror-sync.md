# Mirror sync implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The backend page says truthfully whether it matches the live site, and the run that puts a release live can bring the page in step by sending only what changed.

**Architecture:** The site build writes `version.json` (version and commit). The mirror build writes `mirror.json` (the same facts about itself) and remakes the page's data files from `public/`. In the page, one status module compares `mirror.json` with what the owner's Vercel connector reports, and drives the bar and a table in the Go live tab. The publish helper compares file contents with the live page's file list and decides: nothing to do, a preview is showing, or publish these files.

**Tech stack:** Vite 8, React 19, TypeScript 5.9, `node --test`. No new dependencies.

**Spec:** step 2 of the owner's private page "Arena audit and plan" (25 Dec 2026), with the owner's choice of the same day: the page is updated as the last step of each release run, not by an unattended task.

## What a proof run showed (25 Dec 2026)

A Claude cloud task can install, type check, build the mirror, push a `claude/` branch, create a page and read and write a page's database. Two limits shape this plan:

- The cloud runs Node 22. `node --test tests/` needs Node 26 and fails there. `node --test tests/*.test.ts` passes on both.
- The publish tool says Claude reads a file before publishing it, unless Claude wrote it. The cloud task published only the files it had read in full, so the compiled bundles stayed behind. An unattended task cannot be relied on to update the page.

## Global constraints

- Nothing under `src/`, `api/` or `server/` changes, except the version number in the test release (Task 7).
- This repository is public: no task ids, texts for Claude, private page links, team names or client names.
- The sync never writes to the page database, never removes a file outside `assets/`, and never sends `cfg/arena.json` over one the page already has.
- The sync publishes only a build whose app equals `origin/main`, and only after `version.json` on the site shows that commit.
- A page whose `mirror.json` says `"live": false` (a preview) is not replaced, unless the person running the sync says so.
- Every publish carries the locked template lines over and uses patch mode over the saved version.
- Whoever publishes builds the files in the same run, and first reads the source changes since the page's commit.
- No cloud task publishes to the page.
- A merge to main needs the owner's yes.
- `npm test` passes on Node 22 and on Node 26.

## Review focus

1. The page has no `mirror.json`, or what comes back is not JSON (the first sync after this plan): the bar still shows the version, and the sync treats the page as ready to publish.
2. Vercel's newest production deploy is still building, or failed: the last ready one stays "live" and the table says what the newest one is doing.
3. The Vercel connector is not allowed, or answers nothing: the bar says the live site was not checked, and nothing throws.
4. A preview file has a new family prefix, or a name with no dash: it lands in the pack the adapter will look in.
5. The site never shows the expected commit (failed deploy, rollback): the wait ends with an error that names what the site reported, and nothing is published.

---

### Task 1: The site states its version, and the tests run on Node 22

**Files:**
- Create: `mirror/build/buildinfo.ts`
- Modify: `vite.config.ts` (plugin `versionFile`), `package.json` (`"test": "node --test tests/*.test.ts"`)
- Test: `tests/buildinfo.test.ts`

**Interfaces:**
- Produces: `shortCommit(env: Record<string, string | undefined>, git: (args: string[]) => string): string` (the first 7 characters of `VERCEL_GIT_COMMIT_SHA`, else `git rev-parse --short HEAD`, else `'unknown'`); `versionJson(version: string, commit: string): string`; `sameCommit(body: string, commit: string): boolean`.

- [ ] Test `shortCommit`: `{ VERCEL_GIT_COMMIT_SHA: 'df65fb3a1bcc186e0585057d2366846b2478c3f1' }` gives `'df65fb3'` without calling git; `{}` with a git that answers `'abc1234'` gives `'abc1234'`; `{}` with a git that throws gives `'unknown'`.
- [ ] Test `versionJson('0.29.0', 'df65fb3')` equals `'{"version":"0.29.0","commit":"df65fb3"}\n'`.
- [ ] Test `sameCommit`: true for that text and `'df65fb3'`; false for another commit, for `'<!doctype html>'`, for `''` and for `'{"commit":7}'`.
- [ ] Run the tests; expect a module-not-found failure. Implement; expect a pass.
- [ ] Add the plugin (build only): it emits `version.json` from `VERSION` in `src/lib/version.ts` and `shortCommit(process.env, git)`.
- [ ] Run `npm run build`; expect `dist/version.json` to hold the version `0.29.0` and a 7-character commit. Run `npm test`; expect every test to pass.
- [ ] Commit.

### Task 2: The mirror states its facts, and the status rules

**Files:**
- Create: `mirror/status.ts`
- Modify: `vite.mirror.config.ts` (emit `mirror.json`, drop the two `define` values), `mirror/notes.js` (no `__MIRROR_COMMIT__`)
- Delete: `mirror/env.d.ts`
- Test: `tests/mirror-status.test.ts`

**Interfaces:**
- Produces: `interface MirrorInfo { version: string; commit: string; live: boolean; builtAt: string }`; `readInfo(raw: unknown, version: string): MirrorInfo`; `interface Deploy { version: string; commit: string; state: 'ready' | 'building' | 'failed'; at: number }`; `readDeploys(payload: unknown): Deploy[]` (newest first); `statusOf(info: MirrorInfo, deploys: Deploy[] | null, notLive: number, when: (t: string | number) => string): { kind: 'live' | 'preview' | 'unknown'; behind: boolean; bar: string; rows: [string, string][] }`.
- `mirror.json` is `{"version","commit","live","builtAt"}`, written by the build from `VERSION`, `liveCommit(git)` and the build time.

Fixtures for the tests: `info = { version: '0.29.0', commit: 'df65fb3', live: true, builtAt: '2026-12-25T08:57:00Z' }`, `ready = { version: '0.29.0', commit: 'df65fb3', state: 'ready', at: 1798117867459 }`, `when = (t) => 'T(' + t + ')'`.

- [ ] `readInfo`: a well-formed object is returned as it is; `undefined`, `'x'`, `[]` and `{ commit: 7 }` give `{ version: <the given version>, commit: '', live: false, builtAt: '' }`.
- [ ] `readDeploys`: the connector's nesting `{ result: { deployments: { deployments: [d] } } }`, the same as a JSON string, and a plain `{ deployments: [d] }` all give one deploy; `d = { state: 'READY', created: 1798117867459, meta: { githubCommitSha: 'df65fb3a1bcc…', githubCommitMessage: 'v0.29.0: Claude edit (#16)' } }` gives `ready` above; states `ERROR`, `CANCELED` and `BLOCKED` give `'failed'`, any other state `'building'`; a message without a version gives `version: ''`; `null`, `'x'` and `{}` give `[]`.
- [ ] `statusOf`, in step: `statusOf(info, [ready], 0, when)` has kind `'live'`, behind `false`, bar `'Live mirror · v0.29.0 · df65fb3 · synced T(2026-12-25T08:57:00Z)'` and rows `[['Live site', 'v0.29.0 · df65fb3 · ready since T(1798117867459)'], ['This mirror', 'v0.29.0 · df65fb3'], ['Last synced', 'T(2026-12-25T08:57:00Z)'], ['Changes not live', '0']]`.
- [ ] Behind: with the newest ready deploy `{ version: '0.29.1', commit: 'ab12cd3' }`, behind is `true` and the bar is `'Behind the live site · this mirror v0.29.0 · live v0.29.1'`.
- [ ] Preview: `{ ...info, live: false, version: '0.30.0', commit: '9f8e7d6' }` gives kind `'preview'`, bar `'Preview, not live · v0.30.0 · 9f8e7d6'`, and the row `['This mirror', 'v0.30.0 · 9f8e7d6 · preview']`.
- [ ] Not checked: `statusOf(info, null, 2, when)` gives bar `'Mirror · v0.29.0 · df65fb3 · live site not checked'`, rows that start with `['Live site', 'not checked']` and end with `['Changes not live', '2']`.
- [ ] Newest still building, with a ready one behind it: the Live site row names the ready one, a row `['Newest release', 'v0.29.1 is being published']` follows it, and behind is `false` when the mirror matches the ready one. Newest failed: `['Newest release', 'v0.29.1 failed to publish']`.
- [ ] No build facts: `statusOf(readInfo(undefined, '0.29.0'), [ready], 0, when)` gives kind `'unknown'`, bar `'Mirror · v0.29.0'`, and the row `['This mirror', 'v0.29.0 · build not known']`.
- [ ] Run; expect failures. Implement; expect passes. Run `npm run build:mirror`; expect `dist-mirror/mirror.json` with the four fields.
- [ ] Commit.

### Task 3: The bar and the Go live tab show the status

**Files:**
- Modify: `mirror/notes.js` (export `setStatus(text, behind)`), `mirror/panels.js` (ask Vercel for 5 production deploys, use `readDeploys` and `statusOf`, show the rows above the Go live steps, a link to the test editor), `mirror/main.tsx` (load `mirror.json`, pass it on), `mirror/mirror.css`, `mirror/config.ts` and `mirror/cfg.example.json` (`testEditorUrl`), `tests/mirror-config.test.ts`

**Interfaces:**
- Consumes: Task 2. `initNotes(version)` and `initPanels(info: MirrorInfo)`.
- The count of changes not live is `unapprovedCount() + approvedNotes().length`.

- [ ] Test first: `readCfg` keeps a string `testEditorUrl` and gives `''` otherwise.
- [ ] Wire it. The bar's text comes only from `statusOf`; `behind` adds the class `late` to the bar's text.
- [ ] Check in the local preview, with screenshots: in step; behind (seed a newer ready deploy); preview (`mirror.json` with `"live": false`); connector missing. Expect the four bar texts of Task 2 and no error in the page.
- [ ] Commit.

### Task 4: The page's data files come from the site's files

**Files:**
- Create: `mirror/packname.ts`, `mirror/build/pagedata.ts`, `scripts/mirror-data.mjs`
- Modify: `mirror/shim.ts` (uses `packOf`), `package.json` (`build:mirror` runs the script after the build)
- Test: `tests/mirror-pagedata.test.ts`

**Interfaces:**
- Produces: `packOf(file: string): string | null` in `mirror/packname.ts`, the one rule both the adapter and the script use (`'stills'` for `.jpg`; for `.mp4`, `'motion-tpl'` when the name starts with `TPL`, else `'motion-'` plus the text before the first dash; `null` for anything else); `packJson(entries: [name: string, bytes: Uint8Array][]): string` (names sorted, base64 values, no spaces); `relativeData(text: string): string` (`"/looks/` and `"/demo/` lose their leading slash).
- The script writes into `dist-mirror/`: `media/<pack>.json` from `public/looks/classic`, `looks/classic/old-styles.json`, `looks/pinterest.json` and `demo/cast.json` through `relativeData`, and copies of `demo/*.mp4` and `brand/emblem.png`.

- [ ] Test `packOf`: `'ac-behind_45.jpg'` gives `'stills'`, `'TPL_081.jpg'` gives `'stills'`, `'TPL_081.mp4'` gives `'motion-tpl'`, `'r3-x_916.mp4'` gives `'motion-r3'`, `'plain.mp4'` gives `'motion-plain.mp4'` (a name with no dash is its own family), `'notes.txt'` gives `null`.
- [ ] Test `packJson([['b.jpg', bytes(1, 2)], ['A.jpg', bytes(255)]])` equals `'{"A.jpg":"/w==","b.jpg":"AQI="}'`.
- [ ] Test `relativeData('{"a":"/looks/x.jpg","b":"/demo/s01.mp4","c":"/api/x","d":"https://h/looks/y"}')` changes only `a` and `b`.
- [ ] Run; expect failures. Implement; expect passes.
- [ ] Run `npm run build:mirror`, then compare with the live page's files as they were on 25 Dec 2026: the sha256 of `media/stills.json` starts `33a825940eb9e3c1`, `media/motion-ac.json` `3b39372314e7d410`, `media/motion-r2.json` `3fefd033cc6350b5`, `media/motion-r3.json` `61d89cc3170e16cf`, `media/motion-st.json` `710eb31c3d93a1d8`, `media/motion-tpl.json` `61290032e8958213`, `media/motion-tr.json` `2eb915876b113891`, `looks/classic/old-styles.json` `4b213cbc5fc444e1`, `looks/pinterest.json` `7f3b05cff80040af`, `demo/cast.json` `082fccf39a9cee26`, `brand/emblem.png` `55fd458f7bb2a418`.
- [ ] Commit.

### Task 5: The publish plan compares content, and decides

**Files:**
- Modify: `mirror/build/carry.ts`, `scripts/mirror-pack.mjs`, `tests/mirror-carry.test.ts`

**Interfaces:**
- Produces: `interface FileSum { path: string; sha256: string }`; `publishPlan(built: FileSum[], live: FileSum[], baseVersion: string)` returns `{ mode: 'patch', baseVersion, add, remove, skipped, same }`: `add` holds built paths the page lacks or holds with other content, `remove` holds live `assets/` paths the build no longer has, `skipped` the `.wasm` files, `same` the count of built files the page already holds; `syncDecision(page: unknown, build: MirrorInfo, plan: { add: string[]; remove: string[] }, replacePreview = false): 'publish' | 'up-to-date' | 'preview-showing' | 'not-a-live-build'`.
- The script: `node scripts/mirror-pack.mjs <live index.html> <live file list> <version id> [--page-info <the page's mirror.json>] [--cfg <file>] [--replace-preview]`. The file list is the page's list as the Artifact tool gives it (`{ files: [{ path, sha256 }] }`) or a plain array of such entries. It prints `{ decision, lockedTemplates, ...plan }`.

- [ ] Test `publishPlan`: a built file with the same sha256 as the page's is not in `add` and counts in `same`; one with another sha256 is in `add`; one the page lacks is in `add`; a live `assets/` file the build lacks is in `remove`; live `prev/`, `sample/`, `cfg/` and `media/` files the build lacks are never in `remove`; `cfg/arena.json` that the page already has is never in `add`, whatever its content; the two refusals of the earlier plan still hold (no version id, no `cfg/arena.json` anywhere).
- [ ] Test `syncDecision`: a page with `"live": false` gives `'preview-showing'`, and `'publish'` with `replacePreview`; a build with `live: false` gives `'not-a-live-build'`; nothing in `add` or `remove` gives `'up-to-date'`; a page with no facts (`undefined`, `'<html>'`) and something in `add` gives `'publish'`.
- [ ] Run; expect failures. Implement; expect passes.
- [ ] Run the script against the saved copy of the live page and its file list; expect `lockedTemplates: 22`, and in `add` only `index.html`, `mirror.json` and code files that changed since the page was published. No data file is listed, because Task 4 remakes them exactly.
- [ ] Commit.

### Task 6: Waiting for the site, and the sync steps written down

**Files:**
- Create: `scripts/site-version.mjs`
- Modify: `mirror/README.md` (section "Sync after a release", the reading duty, the new commands), `.github/workflows/ci.yml` only if a step changed name

**Interfaces:**
- Consumes: `sameCommit` (Task 1).
- The script: `node scripts/site-version.mjs <commit> [--url <address>] [--timeout <seconds>]`. It asks every 15 seconds, for 600 seconds unless told otherwise. It exits 0 once the site's `version.json` shows the commit, and exits 1 with what the site last answered.

- [ ] Run `node scripts/site-version.mjs df65fb3 --timeout 5`; expect exit 1 and a message that the site has no version file yet (it is not released until Task 7).
- [ ] Write the README section: fetch, check out `origin/main` in a clean folder, wait for the site, read the page (its `mirror.json`, its `index.html` byte for byte, its file list and version id), read the source changes since the page's commit, build, run the helper, publish exactly its plan when the decision is `publish`, read `mirror.json` back.
- [ ] Commit.

### Task 7: The test release, and the first sync (needs the owner's yes)

- [ ] Version `0.29.1` in `package.json`, `package-lock.json` and `src/lib/version.ts` (with the date); a `CHANGELOG.md` entry. `WHATS_NEW` stays as it is: customers get nothing new.
- [ ] Pull request into `reboot-step3`; after the checks, merge it. Then a pull request `reboot-step3` into `main` titled `v0.29.1: the site states its version`. Merge only with the owner's yes and green checks.
- [ ] The page gets this build once before the release (with the owner's yes), built from the work branch while its app is still the live one: until then the page has no status code and cannot say anything about itself.
- [ ] After the release and before the sync, read the bar's facts: the page must say it is behind the live site. Then follow the README's sync steps.
- [ ] Verify: the site's `version.json` shows `0.29.1` and the main commit; the page's `mirror.json` shows the same; the template block is unchanged; the database counts are unchanged; no data file was sent.
