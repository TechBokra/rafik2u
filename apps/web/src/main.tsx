import React from 'react';
import { createRoot } from 'react-dom/client';
import { installRafiqTheme } from '@rafiq/web-shared';
import { StoreProvider } from './store';
import { PlayerProvider } from './media';
import { App } from './App';

installRafiqTheme('رفيق — حفظ القرآن ومراجعته');
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><StoreProvider><PlayerProvider><App /></PlayerProvider></StoreProvider></React.StrictMode>,
);
