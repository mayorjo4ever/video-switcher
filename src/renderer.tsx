import '@fontsource-variable/montserrat';
import '@fontsource-variable/playfair-display';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initAppearance } from './lib/appearance';

initAppearance();

const container = document.getElementById('root');
if (!container) throw new Error('Root container #root not found in index.html');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
