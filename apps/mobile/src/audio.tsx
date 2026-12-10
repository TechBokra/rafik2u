import React, { createContext, useCallback, useContext, useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useStore } from './store';
import { surahName } from './quran';
import {
  AUDIO_ERROR_AR, currentItem, initialQueue, queueReducer,
  type PlayItem, type QueueState,
} from '@rafiq/core';

/**
 * One app-wide Quran player (streaming, foreground only). The queue logic is the tested pure
 * reducer in @rafiq/core; this file only connects it to expo-audio:
 *  - each queue item is one ayah file, so the highlighted ayah is exactly what is playing;
 *  - one silent retry on a failed load, then a visible error with "retry" (never skips an ayah);
 *  - a 20 s load timeout counts as a failure (slow or no network);
 *  - leaving the app, a call or losing audio focus pauses playback.
 */
interface PlayerApi {
  state: QueueState;
  item: PlayItem | null;
  /** Label of what is loaded (e.g. "الفاتحة ١–٧"). */
  label: string;
  play(items: PlayItem[], label: string): void;
  toggle(): void;
  stop(): void;
  retry(): void;
  errorText: string | null;
}
const Ctx = createContext<PlayerApi | null>(null);
const toAr = (n: number) => String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
export const lockTitle = (it: PlayItem) => it.kind === 'basmala' ? 'البسملة' : `سورة ${surahName(it.surah)} — آية ${toAr(it.ayah)}`;

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [state, dispatch] = useReducer(queueReducer, undefined, initialQueue);
  const label = useRef('');
  const loaded = useRef<{ index: number; url: string } | null>(null);
  const prevFinished = useRef(false);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // v0.4.0: listening may continue with the screen locked or in another app (preference, on by default).
  // Recording never runs in the background (the recorder stops and saves when the app leaves the foreground).
  const background = useStore().prefs.backgroundPlay;
  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: background, interruptionMode: 'doNotMix', allowsRecording: false }).catch(() => undefined);
  }, [background]);

  // Lock-screen / notification controls (required on Android for sustained background playback).
  const it = currentItem(state);
  const lockKey = state.status === 'playing' || state.status === 'paused' || state.status === 'loading' ? `${it?.surah}:${it?.ayah}` : null;
  useEffect(() => {
    try {
      if (background && lockKey && it) {
        player.setActiveForLockScreen(true, { title: lockTitle(it), artist: label.current || 'رفيق', albumTitle: 'رفيق' }, { showSeekForward: false, showSeekBackward: false });
      } else {
        player.setActiveForLockScreen(false);
      }
    } catch { /* not available on this platform/build */ }
  }, [background, lockKey, player]);

  // Load / resume the current item whenever the queue asks for it.
  useEffect(() => {
    const it = currentItem(state);
    if (state.status !== 'loading' || !it) return;
    const was = loaded.current;
    try {
      if (state.retries > 0 || !was || was.url !== it.url) {
        player.replace({ uri: it.url });                       // new file (or retry): load it
        player.play();
      } else if (was.index === state.index && player.currentTime > 0 && player.currentTime < (player.duration || Infinity) - 0.25) {
        player.play();                                         // resume after a pause
      } else {
        void player.seekTo(0).then(() => player.play());       // same file again (repetition, or replay)
      }
      loaded.current = { index: state.index, url: it.url };
    } catch (e) { dispatch({ type: 'failed', message: String(e) }); }
    if (loadTimer.current) clearTimeout(loadTimer.current);
    loadTimer.current = setTimeout(() => dispatch({ type: 'failed', message: 'timeout' }), 20000);
    return () => { if (loadTimer.current) clearTimeout(loadTimer.current); };
  }, [state.status, state.index, state.retries, player]);

  // Translate player status into queue events.
  useEffect(() => {
    if (status.playing && state.status === 'loading') { if (loadTimer.current) clearTimeout(loadTimer.current); dispatch({ type: 'started' }); }
    if (status.error && (state.status === 'loading' || state.status === 'playing')) dispatch({ type: 'failed', message: status.error });
    if (status.didJustFinish && !prevFinished.current && state.status === 'playing') dispatch({ type: 'finished' });
    prevFinished.current = status.didJustFinish;
  }, [status.playing, status.error, status.didJustFinish, state.status]);

  useEffect(() => {
    if (state.status === 'paused' || state.status === 'idle' || state.status === 'ended' || state.status === 'error') {
      try { player.pause(); } catch { /* player released */ }
    }
  }, [state.status, player]);

  useEffect(() => {
    // Without background listening, leaving the app pauses playback (0.3.x behaviour).
    const sub = AppState.addEventListener('change', s => { if (s !== 'active' && !background) dispatch({ type: 'interrupted' }); });
    return () => sub.remove();
  }, [background]);

  const api: PlayerApi = {
    state, item: currentItem(state), label: label.current,
    play: useCallback((items: PlayItem[], l: string) => { label.current = l; loaded.current = null; dispatch({ type: 'load', items }); }, []),
    toggle: () => dispatch(state.status === 'playing' || state.status === 'loading' ? { type: 'pause' } : { type: 'play' }),
    stop: () => dispatch({ type: 'stop' }),
    retry: () => dispatch({ type: 'retry' }),
    errorText: state.status === 'error' ? AUDIO_ERROR_AR.offline : null,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function usePlayer(): PlayerApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePlayer outside PlayerProvider');
  return c;
}
