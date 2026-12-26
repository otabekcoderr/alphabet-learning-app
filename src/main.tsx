import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initAnalytics } from './services/analytics';
import { initErrorMonitoring } from './services/errorMonitoring';
import { initPwaLifecycle } from './utils/pwa';
import './index.css';

initErrorMonitoring();
initAnalytics();
initPwaLifecycle();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
