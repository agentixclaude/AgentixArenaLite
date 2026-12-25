// Entry of the backend page: the adapter first, then the unchanged app with a sample project in it and the panels around it.
import './shim';
import { createRoot } from 'react-dom/client';
import '../src/styles.css';
import './mirror.css';
import App from '../src/App';
import { VERSION } from '../src/lib/version';
import { loadSample } from './sample';
import { loadCfg } from './config';
import { ownInfo } from './status';

// The panels read the page's private values when their files are first loaded, so they are loaded after those values.
// What this build says about itself (mirror.json, written by the build). A page without it still shows its version,
// and so does a page whose mirror.json is about other code than this file.
const facts = fetch('mirror.json').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((raw) => ownInfo(raw, VERSION, import.meta.url));

const panels = Promise.all([facts, loadCfg()])
  .then(([info]) => Promise.all([import('./notes.js'), import('./panels.js')]).then(([notes, tabs]) => { notes.initNotes(VERSION, info.commit); tabs.initPanels(info); }))
  .catch((e) => console.warn('backend panels:', e));

let shown = false;
const show = () => {
  if (shown) return;
  shown = true;
  createRoot(document.getElementById('root')!).render(<App />);
};
// The app opens once the panels are up and the sample is saved, or after eight seconds without them.
setTimeout(show, 8000);
Promise.all([panels, loadSample().catch((e) => console.warn('sample project:', e))]).finally(show);
