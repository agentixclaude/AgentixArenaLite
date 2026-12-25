// Entry of the backend page: the unchanged app. The adapter, the sample project and the panels join it in later steps.
import { createRoot } from 'react-dom/client';
import '../src/styles.css';
import App from '../src/App';

createRoot(document.getElementById('root')!).render(<App />);
