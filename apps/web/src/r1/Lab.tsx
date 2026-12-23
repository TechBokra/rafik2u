/**
 * RESEARCH TRACK R1 — hidden mushaf with on-device recognition (docs/research/RAFIQ-R1-Hidden-Mushaf-Recognition.md).
 * Reached only at #r1 on the dev site; not in the tabs and not part of any learner build.
 * Rules: audio stays in this browser (nothing is uploaded); a red word means "the recognizer heard something
 * different", never a verdict; no accuracy is claimed until measured on consented recordings.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildPlaylist, canPlayAudio, joinSegments, recitationBoard, reciterById, trackRecitation, type TrackedWord } from '@rafiq/core';
import { ensureQuran, arNum, Card } from '@rafiq/web-shared';
import { getAyah, getSurah, surahs, toDisplayText } from '@rafiq/quran-text';
import { useStore } from '../store';
import { usePlayer } from '../media';

const DEFAULT_MODEL = 'aaqibhabib/whisper-base-ar-quran-onnx';
const RATE = 16000, SEGMENT_MAX_S = 25, SEGMENT_MIN_S = 3, PAUSE_MS = 600, SILENCE_RMS = 0.012;
// Measured 23 Dec 2026 (desktop Chrome, WASM, single thread): one call takes ~9 s whatever the length, because
// whisper always pads to a 30 s window. So we do not re-recognize a growing buffer; we cut at the reciter's
// pauses (normally between ayat) and recognize each finished piece once, in order.
const SAMPLE_FOLDER = 'muhammad-minshawi/r1';   // Minshawi murattal (MP3Quran), for measurement only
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
  const [model, setModel] = useState(DEFAULT_MODEL), [queued, setQueued] = useState(0);
  // Ground truth for measurement: what the reciter says they did (no audio is kept for it).
  const [truth, setTruth] = useState<'' | 'correct' | 'mistakes'>(''), [truthNote, setTruthNote] = useState(''), [sampleRun, setSampleRun] = useState(false);
  const wake = useRef<{ release(): Promise<void> } | null>(null);
  const keepAwake = async (on: boolean) => {
    try {
      if (on && !wake.current) wake.current = await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? null;
      if (!on && wake.current) { await wake.current.release(); wake.current = null; }
    } catch { /* not supported: the tester keeps the screen on */ }
  };
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'listening' | 'finishing' | 'done'>('idle');
  const [progress, setProgress] = useState(''), [err, setErr] = useState<string | null>(null), [loadMs, setLoadMs] = useState<number | null>(null);
  const [heard, setHeard] = useState(''), [stats, setStats] = useState<Stat[]>([]), [recUrl, setRecUrl] = useState<string | null>(null);
  useEffect(() => { void keepAwake(phase === 'listening' || phase === 'finishing' || phase === 'loading'); }, [phase]);
  const worker = useRef<Worker | null>(null), pending = useRef(new Map<number, (t: string) => void>()), nextId = useRef(1);
  const committed = useRef<string[]>([]), segment = useRef<Float32Array[]>([]), segLen = useRef(0), silent = useRef(0), all = useRef<Float32Array[]>([]);
  const queue = useRef<Float32Array[]>([]), pumping = useRef(false);
  const audio = useRef<{ ctx: AudioContext; stream: MediaStream } | null>(null);

  useEffect(() => {
    return () => { worker.current?.terminate(); stopAudio(); };
  }, []);

  const passage = useMemo(() => quran ? passageWords(surah, from, Math.max(from, to)) : { words: [], ayahOf: [] }, [quran, surah, from, to]);
  const tracked: TrackedWord[] = useMemo(() => trackRecitation(passage.words, heard), [passage, heard]);
  // The basmala before a surah is customary, not part of the surah: leaving it out is not listed on the board.
  const board = useMemo(() => { const b = recitationBoard(tracked); return { ...b, skipped: b.skipped.filter(x => passage.ayahOf[x.index] !== 0) }; }, [tracked, passage]);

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
      else if (m.type === 'error') { setErr(m.message); if (m.id) { pending.current.get(m.id)?.(''); pending.current.delete(m.id); } else setPhase('idle'); }
    };
    w.postMessage({ type: 'load', model: model.trim(), device: 'wasm', dtype: 'q8' });
  };

  /** Recognize finished pieces one at a time, in order. */
  const pump = async () => {
    if (pumping.current) return;
    pumping.current = true;
    try {
      while (queue.current.length) {
        const piece = queue.current[0];
        const text = await run(piece).catch(e => { setErr(String((e as Error).message)); return ''; });
        queue.current.shift(); setQueued(queue.current.length);
        committed.current.push(text); setHeard(joinSegments(committed.current, ''));
      }
    } finally { pumping.current = false; }
  };
  const closeSegment = () => {
    const piece = concat(segment.current); segment.current = []; segLen.current = 0; silent.current = 0;
    const rms = Math.sqrt(piece.reduce((s, x) => s + x * x, 0) / Math.max(1, piece.length));
    if (piece.length < RATE * 0.5 || rms < SILENCE_RMS) return;   // nothing but silence
    queue.current.push(piece); setQueued(queue.current.length); void pump();
  };
  const onSamples = (s: Float32Array) => {
    segment.current.push(s); all.current.push(s); segLen.current += s.length;
    const rms = Math.sqrt(s.reduce((a, x) => a + x * x, 0) / Math.max(1, s.length));
    silent.current = rms < SILENCE_RMS ? silent.current + s.length : 0;
    if ((segLen.current >= RATE * SEGMENT_MIN_S && silent.current >= RATE * PAUSE_MS / 1000) || segLen.current >= RATE * SEGMENT_MAX_S) closeSegment();
  };

  const start = async () => {
    setErr(null); setHeard(''); setStats([]); setTruth(''); setTruthNote(''); setSampleRun(false); committed.current = []; segment.current = []; segLen.current = 0; silent.current = 0; all.current = []; queue.current = []; setQueued(0);
    if (recUrl) { URL.revokeObjectURL(recUrl); setRecUrl(null); }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([CAPTURE], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'r1-capture');
      node.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(resample(e.data, ctx.sampleRate));
      ctx.createMediaStreamSource(stream).connect(node);
      audio.current = { ctx, stream };
      setPhase('listening');
    } catch (e) { setErr('تعذّر فتح الميكروفون: ' + String((e as Error).message)); }
  };
  function stopAudio() {
    audio.current?.stream.getTracks().forEach(t => t.stop()); void audio.current?.ctx.close(); audio.current = null;
  }
  const stop = async () => {
    stopAudio(); setPhase('finishing');
    closeSegment();
    while (queue.current.length || pumping.current) await new Promise(r => setTimeout(r, 200));
    setRecUrl(URL.createObjectURL(wav(concat(all.current))));
    setPhase('done');
  };

  /** Measurement without a microphone: stream a sheikh's surah recording (MP3Quran) through the same pipeline. */
  const sample = async () => {
    setErr(null); setHeard(''); setStats([]); committed.current = []; segment.current = []; segLen.current = 0; silent.current = 0; all.current = []; queue.current = []; setQueued(0);
    if (recUrl) { URL.revokeObjectURL(recUrl); setRecUrl(null); }
    setSampleRun(true); setTruth('correct'); setTruthNote('تلاوة الشيخ المنشاوي (قياس آلي)');
    setPhase('finishing');
    try {
      const buf = await (await fetch(`https://cdn.mp3quran.net/audio/${SAMPLE_FOLDER}/${String(surah).padStart(3, '0')}.mp3`)).arrayBuffer();
      const tmp = new AudioContext(); const dec = await tmp.decodeAudioData(buf); void tmp.close();
      const off = new OfflineAudioContext(1, Math.ceil(dec.duration * RATE), RATE); const src = off.createBufferSource(); src.buffer = dec; src.connect(off.destination); src.start();
      const pcm = (await off.startRendering()).getChannelData(0);
      for (let i = 0; i < pcm.length; i += 1600) onSamples(pcm.slice(i, i + 1600));   // 100 ms frames, as from the mic
      closeSegment();
      while (queue.current.length || pumping.current) await new Promise(r => setTimeout(r, 200));
      setPhase('done');
    } catch (e) { setErr('تعذّر تحميل التلاوة: ' + String((e as Error).message)); setPhase('ready'); }
  };

  const report = () => {
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const data = {
      kind: 'rafiq-r1-measurement', note: 'No audio is included. Marks are recognizer differences, not verdicts.',
      when: new Date().toISOString(), userAgent: navigator.userAgent, model, device: 'wasm/q8', loadMs,
      passage: { surah, from, to }, source: sampleRun ? 'minshawi-mp3quran' : 'microphone', reciterSays: truth || 'not-answered', reciterNote: truthNote.trim() || null,
      recognized: heard, board, inferences: stats, jsHeapBytes: mem ?? null,
      deviceInfo: { cores: navigator.hardwareConcurrency ?? null, memoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null, screen: `${screen.width}x${screen.height}` },
    };
    const fileName = `rafiq-r1-${surah}-${from}-${to}-${Date.now()}.json`, blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const file = new File([blob], fileName, { type: 'application/json' });
    // On a phone, the share sheet lets the tester send the report (WhatsApp, email). Elsewhere it is downloaded.
    if (navigator.canShare?.({ files: [file] })) { void navigator.share({ files: [file], title: 'تقرير قياس رفيق R1' }).catch(() => undefined); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (!quran) return <main className="rq-main"><p className="rq-muted">جارٍ التحميل…</p></main>;
  const maxAyah = getSurah(surah).ayahs, avg = stats.length ? Math.round(stats.reduce((s, x) => s + x.ms, 0) / stats.length) : null;
  const listenAyah = (a: number) => player.play(buildPlaylist(reciterById(st.prefs.reciterId), { surah: a === 0 ? 1 : surah, from: a === 0 ? 1 : a, to: a === 0 ? 1 : a, repeatEach: 1, repeatRange: 1 }), 'الآية من الشيخ');
  return <main className="rq-main" data-testid="r1-lab">
    <Card title="مختبر R1 — المصحف الخفي (بحث)">
      <p className="rq-small">صفحة بحث داخلية، ليست جزءًا من التطبيق. الصوت يبقى في هذا المتصفح ولا يُرفع. عند أول استخدام يُنزَّل نموذج التعرّف (نحو ١٠٠ ميجابايت) من huggingface.co، فيُفضَّل استخدام Wi-Fi. الكلمة الحمراء تعني أن المُتعرِّف سمع شيئًا مختلفًا، وليست حكمًا على التلاوة. لا ندّعي أي دقة قبل القياس.</p>
      <div className="rq-stack">
        <label>السورة<select data-testid="r1-surah" value={surah} disabled={phase === 'listening'} onChange={e => { const n = +e.target.value; setSurah(n); setFrom(1); setTo(Math.min(5, getSurah(n).ayahs)); }}>
          {surahs().map(s => <option key={s.n} value={s.n}>{arNum(s.n)}. {s.name}</option>)}</select></label>
        <label>من آية<input type="number" min={1} max={maxAyah} value={from} disabled={phase === 'listening'} onChange={e => { const v = Math.max(1, Math.min(maxAyah, +e.target.value || 1)); setFrom(v); if (to < v) setTo(v); }} /></label>
        <label>إلى آية<input type="number" min={from} max={Math.min(maxAyah, from + 19)} value={to} disabled={phase === 'listening'} onChange={e => setTo(Math.max(from, Math.min(maxAyah, from + 19, +e.target.value || from)))} /></label>
        <details><summary>إعدادات النموذج</summary>
          <label>النموذج<input value={model} onChange={e => setModel(e.target.value)} dir="ltr" /></label>
          <p className="rq-small">WebGPU غير مفعّل: نسخ النموذج المتاحة فشلت عليه في التجربة (٢٣ ديسمبر).</p>
        </details>
        {phase === 'idle' && <button className="rq-btn" data-testid="r1-load" onClick={load}>تحميل النموذج</button>}
        {phase === 'loading' && <p className="rq-muted" data-testid="r1-loading">جارٍ تحميل النموذج… {progress}</p>}
        {(phase === 'ready' || phase === 'done') && <><button className="rq-btn" data-testid="r1-start" onClick={() => void start()}>ابدأ التسميع</button>
          <button className="rq-btn rq-btn--ghost" data-testid="r1-sample" onClick={() => void sample()}>قياس على تلاوة المنشاوي للسورة كاملة (بدون ميكروفون)</button></>}
        {phase === 'listening' && <button className="rq-btn" data-testid="r1-stop" onClick={() => void stop()}>أنهيت التسميع</button>}
        {phase === 'listening' && <p className="rq-small" data-testid="r1-queue">تظهر الكلمات بعد كل وقفة (عادة نهاية الآية)، بتأخير بضع ثوانٍ.{queued > 0 ? ` في الانتظار: ${arNum(queued)}` : ''}</p>}
        {phase === 'finishing' && <p className="rq-muted">جارٍ إنهاء التعرّف…{queued > 0 ? ` (${arNum(queued)} متبقٍ)` : ''}</p>}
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
          {canPlayAudio() && <button className="rq-btn rq-btn--ghost" onClick={() => listenAyah(passage.ayahOf[d.index])}>اسمع الآية من الشيخ</button>}</div>)}
        {board.skipped.map(d => <div key={'s' + d.index} className="rq-row">
          <span>لم يُسمع: «{toDisplayText(d.text)}»</span>
          {canPlayAudio() && <button className="rq-btn rq-btn--ghost" onClick={() => listenAyah(passage.ayahOf[d.index])}>اسمع الآية من الشيخ</button>}</div>)}
        {recUrl && <label>تسجيلك (على هذا الجهاز فقط)<audio controls src={recUrl} /></label>}
        <p className="rq-small">النص المتعرَّف عليه: {heard || '—'}</p>
        {!sampleRun && <fieldset className="rq-stack" data-testid="r1-truth">
          <legend>للقياس: كيف كانت تلاوتك؟</legend>
          <label><input type="radio" name="truth" checked={truth === 'correct'} onChange={() => setTruth('correct')} /> صحيحة على حد علمي</label>
          <label><input type="radio" name="truth" checked={truth === 'mistakes'} onChange={() => setTruth('mistakes')} /> أخطأت عمدًا في بعض الكلمات</label>
          {truth === 'mistakes' && <label>ما الكلمات التي أخطأت فيها؟ وماذا قلت بدلها؟<textarea data-testid="r1-truth-note" value={truthNote} maxLength={500} onChange={e => setTruthNote(e.target.value)} /></label>}
        </fieldset>}
        <button className="rq-btn" data-testid="r1-report" disabled={!sampleRun && !truth} onClick={report}>إرسال تقرير القياس (بدون صوت)</button>
        <p className="rq-small">التقرير ملف نصي صغير: السورة والآيات، والنص الذي سمعه المتعرّف، والكلمات المعلَّمة، والأزمنة، ونوع الجهاز. لا يحتوي على أي صوت.</p>
      </div>
    </Card>}
  </main>;
}
