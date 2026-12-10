import React from 'react';
import { createRoot } from 'react-dom/client';
import { configureAudioRelease } from '@rafiq/core';
import { installRafiqTheme } from '@rafiq/web-shared';
import { StoreProvider } from './store';
import { PlayerProvider } from './media';
import { App } from './App';

// Release channel: 'production' refuses audio sources without approved rights (docs/AUDIO-SOURCES.md).
configureAudioRelease(import.meta.env.VITE_RAFIQ_RELEASE === 'production' ? 'production' : 'internal');
installRafiqTheme('رفيق — حفظ القرآن ومراجعته');
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><StoreProvider><PlayerProvider><App /></PlayerProvider></StoreProvider></React.StrictMode>,
);
