// Entry of the backend page: the adapter first, then the unchanged app with a sample project in it.
import './shim';
import { createRoot } from 'react-dom/client';
import '../src/styles.css';
import App from '../src/App';
import { loadSample } from './sample';

let shown = false;
const show = () => {
  if (shown) return;
  shown = true;
  createRoot(document.getElementById('root')!).render(<App />);
};
// The app opens once the sample is saved, or after eight seconds without it.
setTimeout(show, 8000);
loadSample().catch((e) => console.warn('sample project:', e)).finally(show);
