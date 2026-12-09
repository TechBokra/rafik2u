import React from 'react';
import { createRoot } from 'react-dom/client';
import { installRafiqTheme, SessionProvider } from '@rafiq/web-shared';
import { App } from './App';

installRafiqTheme('رفيق — بوابة الطالب والمعلم (تطوير)');
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SessionProvider><App /></SessionProvider>
  </React.StrictMode>,
);
