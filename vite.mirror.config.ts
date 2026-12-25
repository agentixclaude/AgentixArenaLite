import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { relativePaths } from './mirror/build/relative.ts';
import { liveCommit } from './mirror/build/livecommit.ts';

// The backend page (a Claude Artifact): the unchanged app wrapped with its management panels. See mirror/README.md.
// The page has no site root and no server, so public paths are made relative and nothing from public/ is copied:
// the page keeps its own data files (looks, media, demo, sample, prev) between publishes.

const relative = (): Plugin => ({
  name: 'mirror-relative-paths',
  enforce: 'pre',
  transform(code, id) {
    if (!/\/src\/[^?]*\.tsx?$/.test(id)) return null;
    const out = relativePaths(code);
    return out === code ? null : { code: out, map: null };
  },
});

// The app's own font list, so a font added for a new template reaches the mirror without a second edit.
const appFonts = (): Plugin => ({
  name: 'mirror-app-fonts',
  transformIndexHtml(html) {
    const links = readFileSync(new URL('./index.html', import.meta.url), 'utf8').match(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>/g) ?? [];
    return html.replace('<!-- app fonts -->', links.join('\n    '));
  },
});

const git = (args: string[]) => execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const { commit, live } = liveCommit(git);

export default defineConfig({
  root: 'mirror',
  base: './',
  publicDir: false,
  plugins: [react(), relative(), appFonts()],
  worker: { format: 'es' },
  define: { __MIRROR_COMMIT__: JSON.stringify(commit), __MIRROR_LIVE__: JSON.stringify(live) },
  build: { outDir: '../dist-mirror', emptyOutDir: true, chunkSizeWarningLimit: 2500 },
});
