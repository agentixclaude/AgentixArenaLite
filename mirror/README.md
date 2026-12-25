# The backend page

The backend page is a private Claude Artifact: a working copy of the site (the mirror) with management panels around it.
This folder builds it from the same code as the site, so it can be rebuilt at the live version after every release.

## What is in the page

| Part | Files | What it does |
| --- | --- | --- |
| The app | `src/`, unchanged | `vite.mirror.config.ts` builds it with public paths made relative, because the page has no site root. |
| The adapter | `shim.ts`, `route.ts` | Answers the app's server calls inside the page: sign-in always succeeds, the B-roll library is the twenty demo clips, and template previews come from packed files under `media/`. |
| The sample | `sample.ts` | Saves one ready project through the app's own store, so the mirror never opens empty. |
| The panels | `notes.js`, `panels.js`, `check.js`, `check.css`, `mirror.css` | Point at something and Make changes; Templates in, Claude edit, Updates and Go live; Video check. |
| Private values | `config.ts` | Reads `cfg/arena.json`, a file that exists only in the page. `cfg.example.json` shows its shape. |

## Commands

```bash
npm run build:mirror   # writes dist-mirror/
npm run mirror:dev     # local preview on http://localhost:4175
npm test               # includes tests/mirror-*.test.ts
```

The local preview serves `dist-mirror/` over a copy of the page's data files in `mirror/.cache/page/` (not in git) and
stands in for the page platform with `dev/claude-fake.js`. It applies the platform's limits: no other sites inside the
page and no outside connections.

## Publishing

Claude publishes with its Artifact tools, and only after the user says yes.

1. Build from a tree whose app is the same as `origin/main`. The bar then names the live commit. A build from any other
   tree names its own commit.
2. Save the live page's `index.html` and its file list, then run
   `node scripts/mirror-pack.mjs <index.html> <file list as a JSON array>`. It carries the locked template lines into
   `dist-mirror/index.html` and prints which files to send and which old `assets/` files to remove.
3. Publish those files with the live version as the base version. If the page changed in between, the publish is
   refused: start again from step 2.
4. Check the page: the bar shows the version and commit, every panel opens, the template count and the database counts
   are what they were.

Never touched by a publish: the page database, and the page's own `media/`, `prev/`, `looks/`, `demo/`, `sample/`,
`brand/` and `cfg/` files.

## What stays out of this repository

This repository is public. Task ids, the texts Claude is given, the page's update history and client names are not in
it. They are in the page's `cfg/arena.json`. Without that file the page still opens, and each button says what is
missing or falls back to its Copy path.

## Where the panels' code came from

Until 25 Dec 2026 the page existed only as one compiled file, built at app version 0.26.0, while the site was on 0.29.0.
`notes.js`, `panels.js` and `check.js` were lifted from that file: compressed statements were expanded and top-level
names were given real names. Texts, ids, classes, database paths and message formats were kept, because other Claude
sessions read the messages the panels send. The result was run side by side with the old page through the same scripted
clicks: 37 screens and 24 actions, with no difference. Variable names inside functions are still short. The Video
check's readable ancestor is in the old hub page.

## Known limits

- Captions, speaker cut-out, Drive folders, stock search and Claude edit do not run in the page, because the platform
  blocks outside connections. They answer "Check it on the test site."
- The packed previews under `media/` and the relative paths inside the page's `looks/classic/old-styles.json` were made
  by hand in December 2026. When a classic look is added to `public/looks`, they have to be made again. Nothing does
  that yet.
- The 27 MB speech runtime (`.wasm`) is not sent to the page.
