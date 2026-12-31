import React from 'react';
import ReactDOM from 'react-dom/client';
import { AppProvider } from './context/AppContext';
import App from './App';
import './styles/index.css';

if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol.startsWith('http')) {
  let _khSwReloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (_khSwReloading) return;
    // Never interrupt a student actively solving an exam
    try { if (sessionStorage.getItem('kh_in_active_exam') === '1') return; } catch {}
    _khSwReloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => reg.update().catch(() => {})).catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </React.StrictMode>
);
