# Mirror source implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The backend page (a Claude Artifact that shows a working copy of the site beside its management panels) is built from this repository, so it can be rebuilt at the live version after every release.

**Architecture:** A second Vite build, `npm run build:mirror`, takes the unchanged app (`src/App.tsx`) and wraps it with three things that used to exist only as one compiled file inside the page: an adapter that answers the app's server calls inside the page, the management panels, and a sample project. Private values are read at run time from a file that lives only in the page. Publishing replaces the page's code files and carries the locked template lines over from the live page.

**Tech stack:** Vite 8, React 19, TypeScript 5.9, `node --test`. No new dependencies.

**Spec:** step 1 of the user's private page "Arena audit and plan" (25 Dec 2026). What it fixes for this plan: the page showed app version 0.26.0 while the site was on 0.29.0, because the page's source was in no repository.

## What the compiled page contained (measured, 25 Dec 2026)

- The app, built from unchanged source with public paths made relative (`/looks/…` became `looks/…`).
- An adapter placed before the app: it replaces `window.fetch` for `/api/login`, `/api/drive`, `/api/stock`, `local/…` and `looks/classic/old-styles.json`, turns `looks/…` previews into blob URLs from packed JSON files under `media/`, and makes `window.confirm` answer yes.
- A sample project saved through the app's own project store.
- The panels: "Point at something" and "Make changes" (notes), the tabs with Templates in, Claude edit, Go live and Updates (panels), and Video check (check). They use the app in six places only: `App`, `VERSION`, `WHATS_NEW`, `readPlan`, the React root, and the project store for the sample.

## Global constraints

- Nothing under `src/`, `api/`, `server/` or `public/` changes.
- This repository is public. Task IDs, Claude prompt texts, client names, the page's update history and anything secret stay out of it. They live in the page's private file `cfg/arena.json`.
- The panels keep every user-facing string, element id and class, database path, local storage key and message format of the compiled page. Other Claude sessions read those messages.
- Building and publishing never write to the page database.
- Every publish carries over the lines under `const LOCKED_TEMPLATES = [` from the live page.
- A publish to the backend page happens only after the user says yes.

## Review focus

1. `cfg/arena.json` is missing or broken: the page still loads and each button falls back to its Copy path.
2. A locked template line contains a backtick, `$` or `</script`: it is carried over byte for byte.
3. The app calls a server route the adapter does not know: it gets a JSON error, not a crash.
4. A preview is missing from the packed media: the original path is used and nothing throws.
5. The live page changed after it was downloaded: the publish is refused by its base version and no template is lost.

---

### Task 1: The mirror build

**Files:**
- Create: `vite.mirror.config.ts`, `mirror/index.html`, `mirror/main.tsx`, `mirror/build/relative.ts`, `mirror/build/livecommit.ts`, `tsconfig.mirror.json`
- Modify: `package.json` (script `build:mirror`), `tsconfig.json` (reference), `.gitignore` (`dist-mirror/`, `mirror/.cache/`)
- Test: `tests/mirror-build.test.ts`

**Interfaces:**
- Produces: `relativePaths(code: string): string` turns `'/looks/`, `'/local/`, `'/demo/`, `'/brand/` string starts (any quote) into relative ones and leaves `/api/` alone. `liveCommit(run: (args: string[]) => string): { commit: string; live: boolean }` returns the short commit of `origin/main` when the trees of `src`, `public`, `index.html` and `package-lock.json` equal `HEAD`'s (`package.json` itself gains scripts on this branch), else the short `HEAD` with `live: false`. The build defines `__MIRROR_COMMIT__` and `__MIRROR_LIVE__`.

- [ ] Test: `relativePaths` on `fetch('/looks/a.json')`, `"/brand/emblem.png"`, `` `/demo/cast.json` `` and `fetch('/api/login')`; expect the first three relative and the last unchanged.
- [ ] Test: `liveCommit` with a fake `run`: equal trees give `{ commit: 'abc1234', live: true }`, different trees give the `HEAD` commit and `live: false`.
- [ ] Implement both, the config (base `./`, root `mirror`, out dir `dist-mirror`, no public dir, worker format `es`) and an entry that only renders `App`.
- [ ] Run `npm run build:mirror`; expect `dist-mirror/index.html` and `dist-mirror/assets/mirror-*.js`, with no `"/looks/` left in the entry file.
- [ ] Commit.

### Task 2: The adapter and the sample project

**Files:**
- Create: `mirror/shim.ts`, `mirror/route.ts`, `mirror/sample.ts`
- Test: `tests/mirror-route.test.ts`

**Interfaces:**
- Produces: `route(url: string, method: string): Reply | null` where `Reply = { status: number; body: unknown } | { demoClip: string } | { styles: true }`; `null` means "let the request through". `installShim(): void` and `loadSample(): Promise<void>`.

- [ ] Test `route`: `/api/login` GET gives 200 `{ user: 'Mirror' }`, DELETE gives `{ user: null }`; `/api/drive?file=sample-clip-s07` gives `{ demoClip: 's07' }`; another file gives 404; `folder=` gives 503; plain `/api/drive` gives 20 sample files; `/api/stock` gives 503; `/api/claude` GET gives 200 with `ready: false` and a reason, other methods 503; `local/x` gives 404 with a null body; `looks/classic/old-styles.json` gives `{ styles: true }`; anything else gives `null`.
- [ ] Implement `route`, then `installShim` around it with the same texts as the compiled page, and `loadSample` with `loadProject`, `saveProject`, `runAiEdit`, `AI_DEFAULTS`, `detectTheme` and `DEFAULT_KEY`.
- [ ] Run the tests; expect all to pass.
- [ ] Commit.

### Task 3: Private values

**Files:**
- Create: `mirror/config.ts`, `mirror/cfg.example.json`
- Test: `tests/mirror-config.test.ts`

**Interfaces:**
- Produces: `readCfg(raw: unknown): Cfg` (pure, fills safe defaults), `cfg: Cfg` (loaded once from `cfg/arena.json`), `fill(template: string, values: Record<string, string>): string` replacing `{{name}}` marks.

- [ ] Test: `readCfg(undefined)` and `readCfg('x')` give a complete `Cfg` with empty triggers and prompts; `fill('a {{b}} {{c}}', { b: '1' })` gives `'a 1 '`.
- [ ] Implement; `cfg.example.json` shows every field with placeholder values.
- [ ] Commit.

### Task 4: The panels

**Files:**
- Create: `mirror/notes.js`, `mirror/panels.js`, `mirror/check.js`, `mirror/check.css`, `mirror/mirror.css`
- Modify: `mirror/main.tsx`

**Interfaces:**
- Consumes: `cfg`, `fill`, `VERSION`, `WHATS_NEW`, `readPlan`, `__MIRROR_COMMIT__`.
- Produces: `initNotes(version: string): void`, `initPanels(): void`, `createCheckApp(root: ShadowRoot, host: { paint(html: string): void })`.

- [ ] Take the three code blocks and the two style blocks from the compiled page, expand the compressed statements, give the top-level names real names, and replace the IDs, prompt texts and update history with `cfg` lookups.
- [ ] Side-by-side check (Task 6) passes before this task is done.
- [ ] Commit.

### Task 5: The publish helper

**Files:**
- Create: `scripts/mirror-pack.mjs`, `mirror/build/carry.ts`
- Test: `tests/mirror-carry.test.ts`

**Interfaces:**
- Produces: `lockedLines(liveHtml: string): string` (the text between `const LOCKED_TEMPLATES = [\n` and the next line that is exactly `];`), `withLocked(builtHtml: string, lines: string): string`, `manifest(builtFiles: string[], liveFiles: string[]): { add: string[]; remove: string[] }` where `remove` holds only live `assets/*` files the build no longer has. Added after review: both functions refuse anything but whole template lines, and `publishPlan(built, live, baseVersion)` returns the manifest in patch mode over the saved page's version and refuses a page that would be left without `cfg/arena.json`.

- [ ] Test: lines with a backtick, `$&` and `</script` survive `withLocked(built, lockedLines(live))` unchanged; a live page with no lines gives an empty block; a built page without the marker throws.
- [ ] Test `manifest`: data files (`media/`, `prev/`, `looks/`, `demo/`, `sample/`, `brand/`, `cfg/`) are never in `remove`.
- [ ] Implement, then the script that writes the final `dist-mirror/index.html` and prints the manifest.
- [ ] Commit.

### Task 6: Local preview and the side-by-side check

**Files:**
- Create: `mirror/dev/serve.mjs`, `mirror/dev/claude-fake.js`, `mirror/README.md`
- Modify: `package.json` (script `mirror:dev`)

- [ ] `serve.mjs` serves `dist-mirror` over a local copy of the page's data files with the page platform's limits as a content security policy, and injects the fake `window.claude`.
- [ ] Run the same scripted clicks against the old compiled page and the new build with the same data; the panel HTML, every database write, every message to Claude and every task call must match, except for the version, the commit and the new `/api/claude` answer.
- [ ] Commit.

### Task 7: Checks on GitHub

**Files:**
- Modify: `.github/workflows/ci.yml`

- [ ] Add `npm run typecheck` and `npm run build:mirror` to the existing job.
- [ ] Push the branch, open a pull request into `reboot-step3`; expect "Tests and build" green.

### Task 8: Publish and verify (needs the user's yes)

- [ ] Build from a tree whose app equals `origin/main`; run the publish helper against the live page.
- [ ] Publish the code files and, the first time, `cfg/arena.json`. Remove only the old `assets/*` files.
- [ ] Verify: bar shows 0.29.0 and the live commit; eight panels open; 28 templates with 9 not on the site; database counts unchanged (11 video checks, 19 tracker cards, 5 changes, 1 release, 51 records).
