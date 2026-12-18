import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/global.css';
import { App } from './App';
import { AppErrorBoundary } from './v3/shared/AppErrorBoundary';

// Handle hashed asset mismatch gracefully if a page stays open across a release upgrade.
// Uses a one-shot sessionStorage guard to avoid reload loops.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'qb-webui-preload-reloaded';
  try {
    if (window.sessionStorage.getItem(key) === window.location.href) {
      return;
    }
    window.sessionStorage.setItem(key, window.location.href);
  } catch {
    // ignore storage errors in restricted contexts
  }
  event.preventDefault();
  window.location.reload();
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);
