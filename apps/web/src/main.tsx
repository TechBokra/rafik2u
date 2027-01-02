import React from 'react';
import { createRoot } from 'react-dom/client';
import { configureAudioAccess, configureAudioRelease } from '@rafiq/core';
import { installRafiqTheme } from '@rafiq/web-shared';
import { StoreProvider } from './store';
import { PlayerProvider } from './media';
import { App } from './App';

// RESEARCH TRACK R1: hidden lab at #r1 (not in the tabs). Loaded on demand so the app bundle does not grow.
const R1Lab = React.lazy(() => import('./r1/Lab').then(m => ({ default: m.R1Lab })));
const isLab = location.hash === '#r1';

// Release channel: 'production' refuses audio sources without approved rights (docs/AUDIO-SOURCES.md).
configureAudioRelease(import.meta.env.VITE_RAFIQ_RELEASE === 'production' ? 'production' : 'internal');
// The web portal is publicly reachable: Quran audio plays only for accounts with the tester/admin claim
// unless a build explicitly opts in (VITE_RAFIQ_AUDIO_ACCESS=open, e.g. once every source is approved).
configureAudioAccess(import.meta.env.VITE_RAFIQ_AUDIO_ACCESS === 'open' ? 'open' : 'allowlist');
installRafiqTheme('رفيق — حفظ القرآن ومراجعته');
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><StoreProvider><PlayerProvider>{isLab ? <React.Suspense fallback={null}><R1Lab /></React.Suspense> : <App />}</PlayerProvider></StoreProvider></React.StrictMode>,
);
