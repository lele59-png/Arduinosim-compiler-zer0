import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { IdeProvider } from './state/useIdeStore';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <IdeProvider>
      <App />
    </IdeProvider>
  </React.StrictMode>
);
