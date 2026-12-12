import React, { createContext, useCallback, useContext, useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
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
  const player = useRef<AudioPlayer | null>(null);
  const [state, dispatch] = useReducer(queueReducer, undefined, initialQueue);
  const label = useRef('');
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'doNotMix', allowsRecording: false }).catch(() => undefined);
  }, []);

  // A separate native player per occurrence (including repetitions and retries). Stale events from
  // a previous source cannot start or finish the next ayah. Release each retired player.
  useEffect(() => {
    const it = currentItem(state);
    if (state.status !== 'loading' || !it) return;
    const generation = state.generation;
    let p: AudioPlayer;
    try { p = createAudioPlayer({ uri: it.url }, { updateInterval: 250 }); }
    catch (e) { dispatch({ type: 'failed', message: String(e), generation }); return; }
    player.current = p;
    const sub = p.addListener('playbackStatusUpdate', status => {
      if (player.current !== p) return;
      if (status.playing) dispatch({ type: 'started', generation });
      if (status.error) dispatch({ type: 'failed', message: status.error, generation });
      else if (status.didJustFinish) dispatch({ type: 'finished', generation });
    });
    return () => {
      player.current = null;
      sub.remove();
      try { p.pause(); } catch { /* released */ }
      try { p.remove(); } catch { /* released */ }
    };
  }, [state.generation]);

  useEffect(() => {
    const p = player.current;
    if (state.status === 'loading' && p) {
      const generation = state.generation;
      if (loadTimer.current) clearTimeout(loadTimer.current);
      loadTimer.current = setTimeout(() => dispatch({ type: 'failed', message: 'timeout', generation }), 20000);
      try { p.play(); } catch (e) { dispatch({ type: 'failed', message: String(e), generation }); }
      return () => { if (loadTimer.current) clearTimeout(loadTimer.current); };
    }
    if (['paused', 'idle', 'ended', 'error'].includes(state.status)) {
      try { p?.pause(); } catch { /* released */ }
    }
  }, [state.status, state.generation]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s !== 'active') dispatch({ type: 'interrupted' }); });
    return () => sub.remove();
  }, []);

  const api: PlayerApi = {
    state, item: state.status === 'playing' ? currentItem(state) : null, label: label.current,
    play: useCallback((items: PlayItem[], l: string) => { label.current = l; try { player.current?.pause(); } catch { /* released */ } dispatch({ type: 'load', items }); }, []),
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
