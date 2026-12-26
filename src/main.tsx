import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initAnalytics } from './services/analytics';
import { initPwaLifecycle } from './utils/pwa';
import './index.css';

initAnalytics();
initPwaLifecycle();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
