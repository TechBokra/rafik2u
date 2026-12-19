import React from 'react';
import { createRoot } from 'react-dom/client';
import { ensureQuran, installRafiqTheme, SessionProvider } from '@rafiq/web-shared';
import { App } from './App';

installRafiqTheme('رفيق — بوابة الإدارة');
// Surah names and content review need the verified Quran data; load it before the first render.
void ensureQuran().finally(() => createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SessionProvider><App /></SessionProvider>
  </React.StrictMode>,
));
