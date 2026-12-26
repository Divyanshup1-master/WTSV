import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { installGlobalErrorCapture } from './diagnostics';
import { installSingleMediaEnforcer } from './mediaPlayback';
import { initUiTheme } from './uiTheme';

initUiTheme();
installSingleMediaEnforcer();
installGlobalErrorCapture();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    navigator.serviceWorker.register(swUrl, { scope: import.meta.env.BASE_URL }).catch(() => {
      // Non-fatal in dev or unsupported contexts
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
