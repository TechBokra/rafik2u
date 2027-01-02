import { useEffect, useMemo, useRef, useState } from 'react';
import { recitationBoard, trackRecitation } from '@rafiq/core';
import { getAyah, toDisplayText } from '@rafiq/quran-text';

const ar = (n: number) => n.toLocaleString('ar-EG');
const lexical = (w: string) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(w);
type SR = { lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
type SRCtor = { new (): SR; available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>; install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean> };
const ctor = (): SRCtor | undefined => (globalThis as unknown as { SpeechRecognition?: SRCtor }).SpeechRecognition;
const LANGS = ['ar-SA'];

/**
 * Omar 0.7 (item 5), EXPERIMENTAL. Web version: only where the browser can recognise speech on the device
 * (Chrome's processLocally). Browsers that would send audio to a server are refused, so audio never leaves.
 */
export function LiveText({ surah, from, to }: { surah: number; from: number; to: number }) {
  const [state, setState] = useState<'idle' | 'checking' | 'installable' | 'unsupported'>('idle');
  const [on, setOn] = useState(false), [text, setText] = useState(''), [partial, setPartial] = useState(''), [err, setErr] = useState<string | null>(null);
  const rec = useRef<SR | null>(null);
  const expected = useMemo(() => { const w: string[] = []; for (let a = from; a <= to; a++) w.push(...getAyah(surah, a).text.split(' ').filter(lexical)); return w; }, [surah, from, to]);
  // Probed only when the learner presses the button (some headless/embedded browsers crash on the probe).
  useEffect(() => () => rec.current?.abort(), []);
  const start = async () => {
    const C = ctor(); if (!C?.available) { setState('unsupported'); return; }
    setState('checking');
    const s = await C.available({ langs: LANGS, processLocally: true }).catch(() => 'unavailable');
    if (s === 'downloadable' || s === 'downloading') { setState('installable'); return; }
    if (s !== 'available') { setState('unsupported'); return; }
    setState('idle');
    const r = new C(); r.lang = LANGS[0]; r.continuous = true; r.interimResults = true; r.processLocally = true;
    if (r.processLocally !== true) { setState('unsupported'); return; }
    r.onresult = e => { let fin = '', mid = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) fin += ' ' + x[0].transcript; else mid += ' ' + x[0].transcript; }
      if (fin) setText(t => (t + fin).trim()); setPartial(mid.trim()); };
    r.onend = () => setOn(false);
    r.onerror = e => { setOn(false); if (e.error !== 'no-speech' && e.error !== 'aborted') setErr('توقف التعرّف: ' + e.error); };
    rec.current = r; setText(''); setPartial(''); setErr(null); r.start(); setOn(true);
  };
  const heard = (text + ' ' + partial).trim();
  const board = !on && text ? recitationBoard(trackRecitation(expected, text)) : null;
  return <section className="rq-card" data-testid="live-card"><h3>التسميع بالكتابة (تجريبي)</h3>
    <p className="rq-muted">يكتب المتصفح ما يسمعه منك أثناء التسميع. يعمل فقط إن كان التعرّف على جهازك نفسه، ولا يُرسل الصوت. قد يخطئ حتى في التلاوة الصحيحة، فهو ليس تقييمًا.</p>
    {state === 'unsupported' && <p className="rq-note" data-testid="live-unsupported">هذا المتصفح لا يتيح التعرّف على الجهاز. جرّبها في تطبيق رفيق على أندرويد، أو في Chrome حديث.</p>}
    {state === 'installable' && <button className="rq-btn" onClick={() => { ctor()?.install?.({ langs: LANGS, processLocally: true }).then(ok => setState(ok ? 'idle' : 'unsupported')).catch(() => setState('unsupported')); }}>نزّل حزمة العربية للمتصفح</button>}
    {err && <p className="rq-error">{err}</p>}
    {state !== 'unsupported' && state !== 'installable' && (on ? <button className="rq-btn rq-btn--primary" data-testid="live-stop" onClick={() => rec.current?.stop()}>■ أنهيت التسميع</button>
      : <button className="rq-btn rq-btn--primary" data-testid="live-start" disabled={state === 'checking'} onClick={() => void start()}>🎙 ابدأ التسميع بالكتابة</button>)}
    {(on || heard) && <p className="rq-passage" data-testid="live-text">{heard || '…'}</p>}
    {board && <p className="rq-muted">سمع المتصفح {ar(board.matched)} كلمة مطابقة من {ar(expected.length)}{board.differs.length ? ` · مختلفة: ${board.differs.slice(0, 5).map(d => toDisplayText(d.text)).join('، ')}` : ''}{board.skipped.length ? ` · لم تُسمع: ${ar(board.skipped.length)}` : ''}.</p>}
  </section>;
}
