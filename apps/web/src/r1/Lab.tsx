/**
 * RESEARCH TRACK R1 — hidden mushaf with on-device recognition (docs/research/RAFIQ-R1-Hidden-Mushaf-Recognition.md).
 * Reached only at #r1 on the dev site; not in the tabs and not part of any learner build.
 * Rules: audio stays in this browser (nothing is uploaded); a red word means "the recognizer heard something
 * different", never a verdict; no accuracy is claimed until measured on consented recordings.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildPlaylist, joinSegments, recitationBoard, reciterById, trackRecitation, type TrackedWord } from '@rafiq/core';
import { ensureQuran, arNum, Card } from '@rafiq/web-shared';
import { getAyah, getSurah, surahs, toDisplayText } from '@rafiq/quran-text';
import { useStore } from '../store';
import { usePlayer } from '../media';

const DEFAULT_MODEL = 'aaqibhabib/whisper-base-ar-quran-onnx';
const RATE = 16000, SEGMENT_MAX_S = 25, TICK_MS = 2500;
const lexical = (w: string) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(w);

/** Expected words of the passage, with the ayah each word belongs to (basmala counted as ayah 0). */
function passageWords(surah: number, from: number, to: number): { words: string[]; ayahOf: number[] } {
  const words: string[] = [], ayahOf: number[] = [];
  const push = (text: string, a: number) => text.split(/\s+/).filter(lexical).forEach(w => { words.push(w); ayahOf.push(a); });
  if (from === 1 && surah !== 1 && surah !== 9) push(getAyah(1, 1).text, 0);
  for (let a = from; a <= to; a++) push(getAyah(surah, a).text, a);
  return { words, ayahOf };
}

/** Linear resampling to 16 kHz; good enough for speech recognition. */
function resample(x: Float32Array, from: number): Float32Array {
  if (from === RATE) return x;
  const n = Math.floor(x.length * RATE / from), out = new Float32Array(n), k = from / RATE;
  for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; out[i] = (x[j] ?? 0) * (1 - f) + (x[j + 1] ?? x[j] ?? 0) * f; }
  return out;
}
function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function wav(samples: Float32Array): Blob {
  const b = new ArrayBuffer(44 + samples.length * 2), v = new DataView(b), s = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
  return new Blob([b], { type: 'audio/wav' });
}
const CAPTURE = `class C extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('r1-capture',C);`;

type Stat = { ms: number; seconds: number };
export function R1Lab() {
  const st = useStore(), player = usePlayer();
  const [quran, setQuran] = useState(false);
  useEffect(() => { void ensureQuran().then(() => setQuran(true)); }, []);
  const [surah, setSurah] = useState(112), [from, setFrom] = useState(1), [to, setTo] = useState(4);
  const [model, setModel] = useState(DEFAULT_MODEL), [gpu, setGpu] = useState(false), [gpuOk, setGpuOk] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'listening' | 'finishing' | 'done'>('idle');
  const [progress, setProgress] = useState(''), [err, setErr] = useState<string | null>(null), [loadMs, setLoadMs] = useState<number | null>(null);
  const [heard, setHeard] = useState(''), [stats, setStats] = useState<Stat[]>([]), [recUrl, setRecUrl] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null), pending = useRef(new Map<number, (t: string) => void>()), nextId = useRef(1);
  const committed = useRef<string[]>([]), segment = useRef<Float32Array[]>([]), all = useRef<Float32Array[]>([]), busy = useRef(false);
  const audio = useRef<{ ctx: AudioContext; stream: MediaStream } | null>(null), tick = useRef<number | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } };
    void nav.gpu?.requestAdapter().then(a => setGpuOk(!!a?.features.has('shader-f16'))).catch(() => undefined);
    return () => { worker.current?.terminate(); stopAudio(); };
  }, []);

  const passage = useMemo(() => quran ? passageWords(surah, from, Math.max(from, to)) : { words: [], ayahOf: [] }, [quran, surah, from, to]);
  const tracked: TrackedWord[] = useMemo(() => trackRecitation(passage.words, heard), [passage, heard]);
  const board = useMemo(() => recitationBoard(tracked), [tracked]);

  const run = (samples: Float32Array) => new Promise<string>((resolve, reject) => {
    const id = nextId.current++; pending.current.set(id, resolve);
    worker.current!.postMessage({ type: 'run', id, audio: samples });
    setTimeout(() => { if (pending.current.delete(id)) reject(new Error('timeout')); }, 60000);
  });

  const load = () => {
    setErr(null); setPhase('loading'); setProgress('');
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.current?.terminate(); worker.current = w;
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === 'progress' && m.p?.status === 'progress' && m.p.file) setProgress(`${m.p.file}: ${Math.round(m.p.progress ?? 0)}%`);
      else if (m.type === 'ready') { setLoadMs(m.ms); setPhase('ready'); setProgress(''); }
      else if (m.type === 'result') { setStats(s => [...s, { ms: m.ms, seconds: m.seconds }]); pending.current.get(m.id)?.(m.text); pending.current.delete(m.id); }
      else if (m.type === 'error') { setErr(m.message); if (m.id) pending.current.delete(m.id); else setPhase('idle'); busy.current = false; }
    };
    w.postMessage({ type: 'load', model: model.trim(), device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'fp16' : 'q8' });
  };

  const recognizeCurrent = async (final: boolean) => {
    if (busy.current && !final) return;
    busy.current = true;
    try {
      const samples = concat(segment.current);
      if (samples.length < RATE * 0.8) { if (final) setHeard(joinSegments(committed.current, '')); return; }
      const text = await run(samples);
      if (final || samples.length >= RATE * SEGMENT_MAX_S) { committed.current.push(text); segment.current = []; setHeard(joinSegments(committed.current, '')); }
      else setHeard(joinSegments(committed.current, text));
    } catch (e) { setErr(String((e as Error).message)); }
    finally { busy.current = false; }
  };

  const start = async () => {
    setErr(null); setHeard(''); setStats([]); committed.current = []; segment.current = []; all.current = [];
    if (recUrl) { URL.revokeObjectURL(recUrl); setRecUrl(null); }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([CAPTURE], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'r1-capture');
      node.port.onmessage = (e: MessageEvent<Float32Array>) => { const s = resample(e.data, ctx.sampleRate); segment.current.push(s); all.current.push(s); };
      ctx.createMediaStreamSource(stream).connect(node);
      audio.current = { ctx, stream };
      tick.current = window.setInterval(() => void recognizeCurrent(false), TICK_MS);
      setPhase('listening');
    } catch (e) { setErr('تعذّر فتح الميكروفون: ' + String((e as Error).message)); }
  };
  function stopAudio() {
    if (tick.current) { clearInterval(tick.current); tick.current = null; }
    audio.current?.stream.getTracks().forEach(t => t.stop()); void audio.current?.ctx.close(); audio.current = null;
  }
  const stop = async () => {
    stopAudio(); setPhase('finishing');
    while (busy.current) await new Promise(r => setTimeout(r, 100));
    await recognizeCurrent(true);
    setRecUrl(URL.createObjectURL(wav(concat(all.current))));
    setPhase('done');
  };

  const report = () => {
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const data = {
      kind: 'rafiq-r1-measurement', note: 'No audio is included. Marks are recognizer differences, not verdicts.',
      when: new Date().toISOString(), userAgent: navigator.userAgent, model, device: gpu ? 'webgpu/fp16' : 'wasm/q8', loadMs,
      passage: { surah, from, to }, recognized: heard, board, inferences: stats, jsHeapBytes: mem ?? null,
    };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `rafiq-r1-${surah}-${from}-${to}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (!quran) return <main className="rq-main"><p className="rq-muted">جارٍ التحميل…</p></main>;
  const maxAyah = getSurah(surah).ayahs, avg = stats.length ? Math.round(stats.reduce((s, x) => s + x.ms, 0) / stats.length) : null;
  const listenAyah = (a: number) => player.play(buildPlaylist(reciterById(st.prefs.reciterId), { surah: a === 0 ? 1 : surah, from: a === 0 ? 1 : a, to: a === 0 ? 1 : a, repeatEach: 1, repeatRange: 1 }), 'الآية من الشيخ');
  return <main className="rq-main" data-testid="r1-lab">
    <Card title="مختبر R1 — المصحف الخفي (بحث)">
      <p className="rq-small">صفحة بحث داخلية، ليست جزءًا من التطبيق. الصوت يبقى في هذا المتصفح ولا يُرفع. عند أول استخدام يُنزَّل نموذج التعرّف (نحو ١٠٠ ميجابايت) من huggingface.co. الكلمة الحمراء تعني أن المُتعرِّف سمع شيئًا مختلفًا، وليست حكمًا على التلاوة. لا ندّعي أي دقة قبل القياس.</p>
      <div className="rq-stack">
        <label>السورة<select data-testid="r1-surah" value={surah} disabled={phase === 'listening'} onChange={e => { const n = +e.target.value; setSurah(n); setFrom(1); setTo(Math.min(5, getSurah(n).ayahs)); }}>
          {surahs().map(s => <option key={s.n} value={s.n}>{arNum(s.n)}. {s.name}</option>)}</select></label>
        <label>من آية<input type="number" min={1} max={maxAyah} value={from} disabled={phase === 'listening'} onChange={e => { const v = Math.max(1, Math.min(maxAyah, +e.target.value || 1)); setFrom(v); if (to < v) setTo(v); }} /></label>
        <label>إلى آية<input type="number" min={from} max={Math.min(maxAyah, from + 19)} value={to} disabled={phase === 'listening'} onChange={e => setTo(Math.max(from, Math.min(maxAyah, from + 19, +e.target.value || from)))} /></label>
        <details><summary>إعدادات النموذج</summary>
          <label>النموذج<input value={model} onChange={e => setModel(e.target.value)} dir="ltr" /></label>
          <label><input type="checkbox" checked={gpu} disabled={!gpuOk} onChange={e => setGpu(e.target.checked)} /> WebGPU (fp16){gpuOk ? '' : ' — غير متاح على هذا الجهاز'}</label>
        </details>
        {phase === 'idle' && <button className="rq-btn" data-testid="r1-load" onClick={load}>تحميل النموذج</button>}
        {phase === 'loading' && <p className="rq-muted" data-testid="r1-loading">جارٍ تحميل النموذج… {progress}</p>}
        {(phase === 'ready' || phase === 'done') && <button className="rq-btn" data-testid="r1-start" onClick={() => void start()}>ابدأ التسميع</button>}
        {phase === 'listening' && <button className="rq-btn" data-testid="r1-stop" onClick={() => void stop()}>أنهيت التسميع</button>}
        {phase === 'finishing' && <p className="rq-muted">جارٍ إنهاء التعرّف…</p>}
        {err && <p className="rq-error" role="alert">{err}</p>}
      </div>
    </Card>
    <Card title="النص">
      <p className="rq-passage" data-testid="r1-text" style={{ lineHeight: 2.4, fontSize: '1.5rem' }}>
        {tracked.map((w, i) => w.status === 'pending'
          ? <span key={i} style={{ opacity: 0.35 }}>﹏﹏ </span>
          : <span key={i} data-status={w.status} title={w.status === 'differs' ? 'سُمع: ' + (w.heard ?? '') : undefined}
            style={w.status === 'differs' ? { color: 'var(--rq-danger, #b3261e)', textDecoration: 'underline wavy' } : w.status === 'skipped' ? { opacity: 0.5, textDecoration: 'line-through dotted' } : undefined}>{toDisplayText(w.text)} </span>)}
      </p>
      <p className="rq-small" data-testid="r1-stats">
        {loadMs !== null && <>تحميل النموذج: {arNum(Math.round(loadMs / 100) / 10)} ث · </>}
        {avg !== null && <>متوسط زمن التعرّف: {arNum(avg)} مللي ث على {arNum(stats.length)} مرة</>}
      </p>
    </Card>
    {phase === 'done' && <Card title="لوحة الأخطاء">
      <div className="rq-stack" data-testid="r1-board">
        <p>قُرئت {arNum(board.recited)} كلمة من {arNum(passage.words.length)}. سمعها المتعرّف مطابقة: {arNum(board.matched)}.</p>
        {board.differs.length === 0 && board.skipped.length === 0 && <p>لم يسمع المتعرّف اختلافًا.</p>}
        {board.differs.map(d => <div key={'d' + d.index} className="rq-row">
          <span>«{toDisplayText(d.text)}» — سُمع: «{d.heard}»</span>
          <button className="rq-btn rq-btn--ghost" onClick={() => listenAyah(passage.ayahOf[d.index])}>اسمع الآية من الشيخ</button></div>)}
        {board.skipped.map(d => <div key={'s' + d.index} className="rq-row">
          <span>لم يُسمع: «{toDisplayText(d.text)}»</span>
          <button className="rq-btn rq-btn--ghost" onClick={() => listenAyah(passage.ayahOf[d.index])}>اسمع الآية من الشيخ</button></div>)}
        {recUrl && <label>تسجيلك (على هذا الجهاز فقط)<audio controls src={recUrl} /></label>}
        <p className="rq-small">النص المتعرَّف عليه: {heard || '—'}</p>
        <button className="rq-btn rq-btn--ghost" data-testid="r1-report" onClick={report}>تنزيل تقرير القياس (بدون صوت)</button>
      </div>
    </Card>}
  </main>;
}
