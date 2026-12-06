import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
// Base styles first: the ink stylesheet relies on Tailwind's layer order being declared before it.
import './index.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
