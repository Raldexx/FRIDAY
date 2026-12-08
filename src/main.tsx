import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initStorage } from './store/storage';
import './index.css';

// Saved data is loaded first, so the app starts with the right settings and notes.
initStorage().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
});
