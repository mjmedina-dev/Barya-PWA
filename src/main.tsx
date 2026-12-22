import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

// Works offline after the first visit. A new version is switched to as soon as that can't lose anything: straight
// away if it arrives while Barya is still opening, otherwise the next time Barya is left and come back to. Reloading
// while something is being typed would throw it out.
registerSW({ immediate: true, onNeedReload() {} });
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  const openedAt = Date.now();
  let pending = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (Date.now() - openedAt < 6000 && !document.querySelector('[role=dialog]')) location.reload();
    else pending = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (pending && document.visibilityState === 'visible') location.reload();
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
