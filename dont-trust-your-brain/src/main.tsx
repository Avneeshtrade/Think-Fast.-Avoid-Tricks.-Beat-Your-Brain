import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/space-grotesk';
import App from './App';
import { IS_CRAZYGAMES, getSdk, loadingStart } from './platform/crazygames';
import './style.css';

// CrazyGames: load the SDK first thing and report loading (loadingStop runs once the account is resolved).
if (IS_CRAZYGAMES) {
  void getSdk();
  loadingStart();
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root not found.');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline support: cache the built app after the first visit (production builds only).
// Not on CrazyGames: the game runs inside their page, which handles caching itself.
if (import.meta.env.PROD && !IS_CRAZYGAMES && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
      console.warn('Service worker registration failed:', error);
    });
  });
}
