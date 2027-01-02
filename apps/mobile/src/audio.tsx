import React, { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useStore } from './store';
import { surahName } from './quran';
import {
  AUDIO_ERROR_AR, clipSpan, currentItem, initialQueue, pauseLengthMs, queueReducer,
  type PlayItem, type QueueState,
} from '@rafiq/core';

/**
 * One app-wide Quran player (streaming). Since 0.6 listening may continue with the screen locked or in
 * another app (preference "backgroundPlay", on by default) using the lock-screen media controls; recording
 * never runs in the background. The queue logic is the tested pure
 * reducer in @rafiq/core; this file only connects it to expo-audio:
 *  - each queue item is one ayah file, so the highlighted ayah is exactly what is playing;
 *  - one silent retry on a failed load, then a visible error with "retry" (never skips an ayah);
 *  - a 20 s load timeout counts as a failure (slow or no network);
 *  - a call or losing audio focus pauses playback; leaving the app pauses it only when background listening is off.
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
  /** Go to a queue index (⏮ ⏭ in the Mushaf). */
  jump(index: number): void;
  /** In a «تلقين» silence (repeat now). */
  silence: boolean;
}
const Ctx = createContext<PlayerApi | null>(null);
const toAr = (n: number) => String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
export const lockTitle = (it: PlayItem) => it.kind === 'basmala' ? 'البسملة' : `سورة ${surahName(it.surah)} — آية ${toAr(it.ayah)}`;

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useRef<AudioPlayer | null>(null);
  const [state, dispatch] = useReducer(queueReducer, undefined, initialQueue);
  const label = useRef('');
  // «تلقين» (Mahyay): an ayah marked pauseAfter is followed by a silence as long as it played.
  const stateRef = useRef(state); stateRef.current = state;
  const startedAt = useRef<{ gen: number; at: number }>({ gen: -1, at: 0 });
  const [silence, setSilence] = useState(false);
  useEffect(() => { setSilence(false); }, [state.generation, state.status]);
  const began = (generation: number) => { if (startedAt.current.gen !== generation) startedAt.current = { gen: generation, at: Date.now() }; };
  const finish = (generation: number, p: AudioPlayer | null) => {
    const it = currentItem(stateRef.current);
    if (it?.pauseAfter && stateRef.current.generation === generation) {
      try { p?.pause(); } catch { /* released */ }
      setSilence(true);
      setTimeout(() => dispatch({ type: 'finished', generation }), pauseLengthMs(Date.now() - startedAt.current.at));
    } else dispatch({ type: 'finished', generation });
  };
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const prefs = useStore().prefs;
  const background = prefs.backgroundPlay !== false;
  const rate = useRef(1);
  rate.current = [0.75, 1, 1.25].includes(prefs.rate) ? prefs.rate : 1;
  const bg = useRef(background);
  bg.current = background;
  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: background, interruptionMode: 'doNotMix', allowsRecording: false }).catch(() => undefined);
  }, [background]);

  const pre = useRef<{ url: string; player: AudioPlayer } | null>(null);
  // Preload the next occurrence once the current one is playing; drop it when playback stops or changes.
  useEffect(() => {
    if (state.status === 'playing') {
      const next = state.items[state.index + 1];
      if (next && !next.clip && !pre.current) { try { pre.current = { url: next.url, player: createAudioPlayer({ uri: next.url }, { updateInterval: 250 }) }; } catch { pre.current = null; } }
    } else if (state.status !== 'loading' && pre.current) {
      try { pre.current.player.remove(); } catch { /* released */ }
      pre.current = null;
    }
  }, [state.status, state.index, state.generation]);

  // 0.7 timed sources (MP3Quran): one native player per surah file, reused across its consecutive clips so contiguous
  // ayahs play without a gap; each clip seeks to its start (unless already there) and ends at its span's end.
  const timed = useRef<{ url: string; player: AudioPlayer } | null>(null);
  const dropTimed = () => { const t = timed.current; timed.current = null; if (t) { try { t.player.setActiveForLockScreen(false); } catch { /* */ } try { t.player.pause(); t.player.remove(); } catch { /* released */ } } };
  useEffect(() => { if (['idle', 'ended', 'error'].includes(state.status)) dropTimed(); }, [state.status]);
  useEffect(() => () => dropTimed(), []);
  useEffect(() => {
    const it = currentItem(state);
    if (state.status !== 'loading' || !it?.clip) return;
    const generation = state.generation, clip = it.clip;
    let live = true, done = false, endMs = 0, sub: { remove(): void } | null = null, p: AudioPlayer | null = null;
    const t = setTimeout(() => dispatch({ type: 'failed', message: 'timeout', generation }), 20000);
    clipSpan(clip).then(async span => {
      if (!live) return;
      endMs = span.endMs;
      if (timed.current?.url !== it.url) { dropTimed(); timed.current = { url: it.url, player: createAudioPlayer({ uri: it.url }, { updateInterval: 50 }) }; }
      p = timed.current!.player;
      player.current = p;
      if (rate.current !== 1) { try { p.shouldCorrectPitch = true; p.setPlaybackRate(rate.current, 'high'); } catch { /* not supported */ } }
      if (bg.current) { try { p.setActiveForLockScreen(true, { title: lockTitle(it), artist: label.current || 'رفيق', albumTitle: 'رفيق' }, { showSeekForward: false, showSeekBackward: false }); } catch { /* not available */ } }
      const me = p;
      sub = me.addListener('playbackStatusUpdate', status => {
        if (!live || player.current !== me) return;
        if (status.playing) { clearTimeout(t); began(generation); dispatch({ type: 'started', generation }); }
        if (status.error) dispatch({ type: 'failed', message: status.error, generation });
        else if (!done && (status.didJustFinish || status.currentTime * 1000 >= endMs - 40)) { done = true; finish(generation, me); }
      });
      for (let i = 0; i < 50 && !me.isLoaded; i++) await new Promise(r => setTimeout(r, 100));
      if (!live) return;
      if (!me.playing || Math.abs(me.currentTime * 1000 - span.startMs) > 400) { try { await me.seekTo(span.startMs / 1000); } catch { /* seek before load */ } }
      if (!live) return;
      try { me.play(); } catch (e) { dispatch({ type: 'failed', message: String(e), generation }); }
    }).catch(() => { if (live) dispatch({ type: 'failed', message: 'timing', generation }); });
    return () => { live = false; clearTimeout(t); sub?.remove(); if (player.current === p) player.current = null; };
  }, [state.generation]);

  // A separate native player per occurrence (including repetitions and retries). Stale events from
  // a previous source cannot start or finish the next ayah. Release each retired player.
  useEffect(() => {
    const it = currentItem(state);
    if (state.status !== 'loading' || !it || it.clip) return;
    const generation = state.generation;
    let p: AudioPlayer;
    // 0.7: use the next ayah's player preloaded while the previous one played (fewer gaps between ayahs).
    const ready = pre.current;
    pre.current = null;
    if (ready && ready.url === it.url && state.retries === 0) p = ready.player;
    else {
      if (ready) { try { ready.player.remove(); } catch { /* released */ } }
      try { p = createAudioPlayer({ uri: it.url }, { updateInterval: 250 }); }
      catch (e) { dispatch({ type: 'failed', message: String(e), generation }); return; }
    }
    player.current = p;
    if (rate.current !== 1) { try { p.shouldCorrectPitch = true; p.setPlaybackRate(rate.current, 'high'); } catch { /* not supported */ } }
    // Android needs the lock-screen media session for sustained background playback (each ayah is a new player).
    if (bg.current) { try { p.setActiveForLockScreen(true, { title: lockTitle(it), artist: label.current || 'رفيق', albumTitle: 'رفيق' }, { showSeekForward: false, showSeekBackward: false }); } catch { /* not available in this build */ } }
    const sub = p.addListener('playbackStatusUpdate', status => {
      if (player.current !== p) return;
      if (status.playing) { began(generation); dispatch({ type: 'started', generation }); }
      if (status.error) dispatch({ type: 'failed', message: status.error, generation });
      else if (status.didJustFinish) finish(generation, p);
    });
    return () => {
      player.current = null;
      sub.remove();
      try { p.setActiveForLockScreen(false); } catch { /* released */ }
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
    const sub = AppState.addEventListener('change', s => { if (s !== 'active' && !background) dispatch({ type: 'interrupted' }); });
    return () => sub.remove();
  }, [background]);

  const api: PlayerApi = {
    state, item: state.status === 'playing' ? currentItem(state) : null, label: label.current,
    play: useCallback((items: PlayItem[], l: string) => { label.current = l; try { player.current?.pause(); } catch { /* released */ } dispatch({ type: 'load', items }); }, []),
    toggle: () => dispatch(state.status === 'playing' || state.status === 'loading' ? { type: 'pause' } : { type: 'play' }),
    stop: () => dispatch({ type: 'stop' }),
    retry: () => dispatch({ type: 'retry' }),
    jump: (index: number) => dispatch({ type: 'jump', index }), silence,
    errorText: state.status === 'error' ? AUDIO_ERROR_AR.offline : null,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function usePlayer(): PlayerApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePlayer outside PlayerProvider');
  return c;
}
