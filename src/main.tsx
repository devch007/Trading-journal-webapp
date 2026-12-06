import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
// Base styles first: the ink stylesheet relies on Tailwind's layer order being declared before it.
import './index.css';
import App from './App.tsx';

// After a new deploy the page files get new names, so an app left open can ask for one that is gone.
// Reload once to pick up the new version instead of showing an error (at most once a minute, so it cannot loop).
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('tradex_chunk_reload') || 0);
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem('tradex_chunk_reload', String(Date.now()));
  e.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
