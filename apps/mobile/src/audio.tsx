import React, { createContext, useCallback, useContext, useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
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

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [state, dispatch] = useReducer(queueReducer, undefined, initialQueue);
  const label = useRef('');
  const loaded = useRef<{ index: number; url: string } | null>(null);
  const prevFinished = useRef(false);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'doNotMix', allowsRecording: false }).catch(() => undefined);
  }, []);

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
    const sub = AppState.addEventListener('change', s => { if (s !== 'active') dispatch({ type: 'interrupted' }); });
    return () => sub.remove();
  }, []);

  const api: PlayerApi = {
    state, item: currentItem(state), label: label.current,
    play: useCallback((items: PlayItem[], l: string) => { label.current = l; loaded.current = null; dispatch({ type: 'load', items }); }, []),
    toggle: () => dispatch(state.status === 'playing' || state.status === 'loading' ? { type: 'pause' } : { type: 'play' }),
    stop: () => dispatch({ type: 'stop' }),
    retry: () => dispatch({ type: 'retry' }),
    errorText: state.status === 'error' ? (/timeout|network|connect|host|unable/i.test(state.error ?? '') ? AUDIO_ERROR_AR.offline : AUDIO_ERROR_AR.generic) : null,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function usePlayer(): PlayerApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePlayer outside PlayerProvider');
  return c;
}
