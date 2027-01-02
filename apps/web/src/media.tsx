import { useStore } from './store';
import React, { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react';
import { AUDIO_ERROR_AR, clipSpan, currentItem, initialQueue, pauseLengthMs, queueReducer, type PlayItem, type QueueState } from '@rafiq/core';

/**
 * Web player: one HTMLAudioElement driven by the same tested queue reducer as Android.
 * One silent retry, then a visible error; a 20 s load timeout counts as a failure; hiding the tab pauses.
 */
interface PlayerApi { state: QueueState; item: PlayItem | null; label: string; play(items: PlayItem[], label: string): void; toggle(): void; stop(): void; retry(): void; errorText: string | null;
  /** Go to a queue index (⏮ ⏭ in the Mushaf). */ jump(index: number): void; /** In a «تلقين» silence (repeat now). */ silence: boolean }
const Ctx = createContext<PlayerApi | null>(null);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, dispatch] = useReducer(queueReducer, undefined, initialQueue);
  // «تلقين» (Mahyay): an ayah marked pauseAfter is followed by a silence as long as it played, then the queue moves on.
  const stateRef = useRef(state); stateRef.current = state;
  const startedAt = useRef(0), [silence, setSilence] = useState(false);
  useEffect(() => { setSilence(false); }, [state.generation, state.status]);
  const finish = useCallback((generation: number, a: HTMLAudioElement | null) => {
    const it = currentItem(stateRef.current);
    if (it?.pauseAfter && stateRef.current.generation === generation) {
      a?.pause(); setSilence(true);
      window.setTimeout(() => dispatch({ type: 'finished', generation }), pauseLengthMs(Date.now() - startedAt.current));
    } else dispatch({ type: 'finished', generation });
  }, []);
  const [label, setLabel] = useState('');
  const { canListen, prefs } = useStore();
  const rate = useRef(1);
  rate.current = [0.75, 1, 1.25].includes(prefs.rate) ? prefs.rate : 1;
  useEffect(() => { if (!canListen) { audio.current?.pause(); dispatch({ type: 'stop' }); } }, [canListen]);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const onHide = () => { if (document.hidden) dispatch({ type: 'interrupted' }); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  // 0.7: preload the next ayah while the current one plays (fewer gaps between ayahs).
  const pre = useRef<{ url: string; a: HTMLAudioElement } | null>(null);
  useEffect(() => {
    if (state.status === 'playing') {
      const next = state.items[state.index + 1];
      if (next && !next.clip && !pre.current) { const n = new Audio(); n.preload = 'auto'; n.src = next.url; pre.current = { url: next.url, a: n }; }
    } else if (state.status !== 'loading' && pre.current) { pre.current.a.removeAttribute('src'); pre.current.a.load(); pre.current = null; }
  }, [state.status, state.index, state.generation]);

  // One HTMLAudioElement per queue occurrence. Late events and promises from a retired
  // element cannot alter the current ayah, including repeated files with the same URL.
  // 0.7 timed sources (MP3Quran): one element per surah file, reused across its consecutive clips so contiguous
  // ayahs play without a gap; each clip seeks to its start (unless already there) and ends at its span's end.
  const timed = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (['idle', 'ended', 'error'].includes(state.status) && timed.current) { timed.current.pause(); timed.current.removeAttribute('src'); timed.current.load(); timed.current = null; }
  }, [state.status]);
  useEffect(() => {
    const it = currentItem(state);
    if (state.status !== 'loading' || !it?.clip) return;
    const generation = state.generation, clip = it.clip;
    let live = true, done = false, a: HTMLAudioElement | null = null, endMs = 0, poll = 0;
    const t = window.setTimeout(() => dispatch({ type: 'failed', generation, message: 'timeout' }), 20000);
    let began = false;
    const started = () => { clearTimeout(t); if (!began) { began = true; startedAt.current = Date.now(); } dispatch({ type: 'started', generation }); };
    const tick = () => { if (!done && a && a.currentTime * 1000 >= endMs - 40) { done = true; finish(generation, a); } };
    const ended = () => { if (!done) { done = true; finish(generation, a); } };
    const failed = () => dispatch({ type: 'failed', generation, message: navigator.onLine ? 'media error' : 'offline' });
    clipSpan(clip).then(span => {
      if (!live) return;
      endMs = span.endMs;
      a = timed.current && timed.current.src === it.url ? timed.current : null;
      if (!a) { if (timed.current) { timed.current.pause(); timed.current.removeAttribute('src'); } a = new Audio(); a.preload = 'auto'; a.src = it.url; timed.current = a; }
      a.playbackRate = rate.current; a.defaultPlaybackRate = rate.current; audio.current = a;
      a.addEventListener('playing', started); a.addEventListener('timeupdate', tick); a.addEventListener('ended', ended); a.addEventListener('error', failed);
      poll = window.setInterval(tick, 40); // 'timeupdate' fires only every ~250 ms (measured overshoot ~120 ms); 40 ms keeps clip ends tight
      if (a.paused || Math.abs(a.currentTime * 1000 - span.startMs) > 400) a.currentTime = span.startMs / 1000;
      if (!a.paused) started();
      a.play().catch(e => { if (live && (e as DOMException).name !== 'AbortError') dispatch({ type: 'failed', generation, message: String(e) }); });
    }).catch(() => { if (live) dispatch({ type: 'failed', generation, message: navigator.onLine ? 'timing' : 'offline' }); });
    return () => {
      live = false; clearTimeout(t); clearInterval(poll);
      if (a) { a.removeEventListener('playing', started); a.removeEventListener('timeupdate', tick); a.removeEventListener('ended', ended); a.removeEventListener('error', failed); }
      if (audio.current === a) audio.current = null;
    };
  }, [state.generation]);

  useEffect(() => {
    const it = currentItem(state);
    if (state.status !== 'loading' || !it || it.clip) return;
    const generation = state.generation;
    const ready = pre.current; pre.current = null;
    const a = ready && ready.url === it.url && state.retries === 0 ? ready.a : new Audio();
    if (ready && ready.a !== a) { ready.a.removeAttribute('src'); ready.a.load(); }
    a.preload = 'auto'; a.playbackRate = rate.current; a.defaultPlaybackRate = rate.current; audio.current = a;
    const started = () => { startedAt.current = Date.now(); dispatch({ type: 'started', generation }); };
    const ended = () => finish(generation, a);
    const failed = () => dispatch({ type: 'failed', generation, message: navigator.onLine ? 'media error' : 'offline' });
    a.addEventListener('playing', started); a.addEventListener('ended', ended); a.addEventListener('error', failed);
    if (a.src !== it.url) a.src = it.url;
    return () => {
      audio.current = null;
      a.removeEventListener('playing', started); a.removeEventListener('ended', ended); a.removeEventListener('error', failed);
      a.pause(); a.removeAttribute('src'); a.load();
    };
  }, [state.generation]);

  useEffect(() => {
    const a = audio.current;
    if (state.status === 'loading' && a) { // also resumes a paused timed clip (same generation)
      const generation = state.generation;
      timer.current = window.setTimeout(() => dispatch({ type: 'failed', generation, message: 'timeout' }), 20000);
      a.play().catch(e => { if (audio.current === a && (e as DOMException).name !== 'AbortError') dispatch({ type: 'failed', generation, message: String(e) }); });
      return () => { if (timer.current) clearTimeout(timer.current); };
    }
    if (['paused', 'idle', 'ended', 'error'].includes(state.status)) { a?.pause(); timed.current?.pause(); }
  }, [state.status, state.generation]);

  const api: PlayerApi = {
    state, item: state.status === 'playing' ? currentItem(state) : null, label,
    play: useCallback((items: PlayItem[], l: string) => { setLabel(l); audio.current?.pause(); dispatch({ type: 'load', items }); }, []),
    toggle: () => dispatch(state.status === 'playing' || state.status === 'loading' ? { type: 'pause' } : { type: 'play' }),
    stop: () => dispatch({ type: 'stop' }),
    retry: () => dispatch({ type: 'retry' }),
    jump: (index: number) => dispatch({ type: 'jump', index }), silence,
    errorText: state.status === 'error' ? AUDIO_ERROR_AR.offline : null,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
export function usePlayer() { const c = useContext(Ctx); if (!c) throw new Error('usePlayer outside PlayerProvider'); return c; }

/**
 * Web self-recitation: MediaRecorder, kept IN MEMORY only (never stored or uploaded). Closing or
 * reloading the page discards it. Each passage keeps at most one take; re-recording replaces it.
 */
const takes = new Map<string, string>(); // tag → object URL (memory)
export function WebRecorder({ tag: unitTag, beforeRecord }: { tag: string; beforeRecord?: () => void }) {
  // Takes are kept in this tab's memory per data owner, so after switching accounts on a shared
  // computer one person's recording is never offered to the next.
  const tag = `${useStore().ownerKey}|${unitTag}`;
  const [url, setUrl] = useState<string | null>(() => takes.get(tag) ?? null);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err' | 'info'; t: string } | null>(null);
  const play = useRef<HTMLAudioElement | null>(null);
  useEffect(() => { setUrl(takes.get(tag) ?? null); setMsg(null); }, [tag]);
  useEffect(() => { if (!rec) return; const t = window.setInterval(() => setSecs(s => s + 1), 1000); return () => clearInterval(t); }, [rec]);
  useEffect(() => () => { rec?.stream.getTracks().forEach(t => t.stop()); }, [rec]);

  const start = async () => {
    setMsg(null); beforeRecord?.();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setMsg({ tone: 'err', t: 'متصفحك لا يدعم التسجيل. جرّب متصفحًا حديثًا أو تطبيق أندرويد.' }); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream); const chunks: Blob[] = [];
      r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
        if (blob.size < 2000) { setMsg({ tone: 'err', t: 'التسجيل قصير جدًا. حاول مرة أخرى.' }); return; }
        const old = takes.get(tag); if (old) URL.revokeObjectURL(old);
        const u = URL.createObjectURL(blob); takes.set(tag, u); setUrl(u);
        setMsg({ tone: 'ok', t: 'سُجّلت تلاوتك في هذه الصفحة فقط (لا تُحفظ ولا تُرفع). استمع وقارن بتلاوة الشيخ.' });
      };
      r.start(); setSecs(0); setRec(r);
      setMsg({ tone: 'info', t: 'جارٍ التسجيل… تلُ من حفظك ثم اضغط «إيقاف».' });
    } catch (e) {
      const n = (e as DOMException).name;
      setMsg({ tone: 'err', t: n === 'NotAllowedError' ? 'لم يُسمح بالميكروفون. اسمح به من إعدادات المتصفح ثم حاول مجددًا.' : n === 'NotFoundError' ? 'لا يوجد ميكروفون متصل.' : 'تعذّر بدء التسجيل.' });
    }
  };
  const stop = () => { rec?.stop(); setRec(null); };
  useEffect(() => { if (rec && secs >= 180) stop(); }, [secs, rec]);
  const remove = () => { play.current?.pause(); const u = takes.get(tag); if (u) URL.revokeObjectURL(u); takes.delete(tag); setUrl(null); setMsg({ tone: 'ok', t: 'حُذف التسجيل.' }); };
  return <div className="rq-stack">
    <div className="rq-row">
      {!rec ? <button className="rq-btn rq-btn--primary" data-testid="rec-start" onClick={() => void start()}>{url ? '● أعد التسجيل' : '● سجّل تلاوتي'}</button>
        : <button className="rq-btn" data-testid="rec-stop" onClick={stop}>■ إيقاف ({secs} ث)</button>}
      {url && !rec && <button className="rq-btn" data-testid="rec-play" onClick={() => {
        if (!play.current) play.current = new Audio();
        const a = play.current; a.src = url;
        a.onplaying = () => setMsg({ tone: 'ok', t: 'يُشغَّل تسجيلك…' });
        a.onerror = () => setMsg({ tone: 'err', t: 'تعذّر تشغيل التسجيل.' });
        void a.play().catch(() => setMsg({ tone: 'err', t: 'تعذّر تشغيل التسجيل.' }));
      }}>▶ استمع لتسجيلي</button>}
      {url && !rec && <button className="rq-btn rq-btn--ghost" data-testid="rec-delete" onClick={remove}>حذف</button>}
    </div>
    {msg && <p data-testid="rec-status" className={msg.tone === 'err' ? 'rq-error' : msg.tone === 'ok' ? 'rq-success' : 'rq-note'}>{msg.t}</p>}
    <p className="rq-local">التسجيل خاص بك: يبقى في هذه الصفحة فقط ولا يُرفع. لا يوجد تقييم آلي للتلاوة.</p>
  </div>;
}
