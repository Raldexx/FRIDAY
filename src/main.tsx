import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initStorage } from './store/storage';
import { logError } from './lib/log';
import './index.css';

// Whatever slips through ends up in the log file instead of nowhere.
window.addEventListener('error', e => logError('uncaught error', e.error ?? e.message));
window.addEventListener('unhandledrejection', e => logError('unhandled promise rejection', e.reason));

// Saved data is loaded first, so the app starts with the right settings and notes.
initStorage().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
});
