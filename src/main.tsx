import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

// Android sizes the number pad from the whole screen's height (Configuration.screenHeightDp), bars included. Installed,
// the app does the same; in a browser tab, whose toolbars take part of the screen, it goes by the page's own height.
const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
function setScreenHeight() {
  const root = document.documentElement.style;
  if (!installed.matches || !matchMedia('(pointer: coarse)').matches) return root.removeProperty('--screen-h');
  // Some browsers report the screen as it stands upright, whichever way it is turned.
  const [short, long] = [Math.min(screen.width, screen.height), Math.max(screen.width, screen.height)];
  const tall = innerHeight >= innerWidth;
  root.setProperty('--screen-h', `${Math.max(tall ? long : short, innerHeight)}px`);
}
setScreenHeight();
addEventListener('resize', setScreenHeight);
installed.addEventListener('change', setScreenHeight);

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
