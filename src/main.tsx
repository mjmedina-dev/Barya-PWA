import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

// Works offline after the first visit. An update is used from the next launch:
// reloading right away would throw out whatever is being typed.
registerSW({ immediate: true, onNeedReload() {} });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
