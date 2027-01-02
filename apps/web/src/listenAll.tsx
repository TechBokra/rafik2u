import React, { useEffect, useMemo, useState } from 'react';
import { AUDIO_RESTRICTED_AR, isHafs, MP3QURAN_RECITERS_API, parseMp3QuranReciters, searchReciters, surahFileUrl, type ListenMoshaf, type ListenReciter } from '@rafiq/core';
import { surahs } from '@rafiq/quran-text';
import { arNum, Card } from '@rafiq/web-shared';
import { useStore } from './store';
import { usePlayer } from './media';

const KEY = 'rafiq.mp3quran.reciters.v1', WEEK = 7 * 864e5;
async function loadCatalogue(): Promise<ListenReciter[]> {
  try { const c = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (c && Date.now() - c.at < WEEK) return c.list; } catch { /* no cache */ }
  const list = parseMp3QuranReciters(await (await fetch(MP3QURAN_RECITERS_API)).json());
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list })); } catch { /* storage full */ }
  return list;
}

/** «الاستماع» (Omar 0.7): whole surahs, any reciter in MP3Quran's catalogue, search by name. */
export function ListenAll() {
  const st = useStore(), p = usePlayer();
  const [list, setList] = useState<ListenReciter[] | null>(null), [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState(''), [rid, setRid] = useState<number | null>(null), [mid, setMid] = useState<number | null>(null), [limit, setLimit] = useState(40);
  useEffect(() => { if (st.canListen) loadCatalogue().then(setList).catch(() => setErr('تعذّر تحميل قائمة القرّاء. تأكد من الاتصال ثم أعد المحاولة.')); }, [st.canListen]);
  const found = useMemo(() => list ? searchReciters(list, q) : [], [list, q]);
  const r = list?.find(x => x.id === rid) ?? null;
  const ms = r ? [...r.moshaf].sort((a, b) => Number(isHafs(b)) - Number(isHafs(a))) : [];
  const m: ListenMoshaf | null = ms.find(x => x.id === mid) ?? ms[0] ?? null;
  const play = (s: number) => m && r && p.play([{ surah: s, ayah: 1, url: surahFileUrl(m, s), kind: 'ayah', rep: 1, round: 1 }], `${surahs()[s - 1].name} — ${r.name}`);
  if (!st.canListen) return <Card title="الاستماع"><p className="rq-note" data-testid="audio-restricted">{AUDIO_RESTRICTED_AR}</p></Card>;
  return <Card title="الاستماع" aside={list && <span className="rq-small">{arNum(list.length)} قارئًا</span>}>
    {p.state.status !== 'idle' && <div className="rq-row"><button className="rq-btn" onClick={p.toggle}>{p.state.status === 'playing' ? '❚❚' : '▶'} {p.label}</button><button className="rq-btn rq-btn--ghost" onClick={p.stop}>■</button></div>}
    {p.errorText && <p className="rq-error">{p.errorText}</p>}
    {err && <div className="rq-row"><p className="rq-error">{err}</p><button className="rq-btn" onClick={() => { setErr(null); loadCatalogue().then(setList).catch(() => setErr('تعذّر تحميل قائمة القرّاء.')); }}>إعادة المحاولة</button></div>}
    {!list && !err && <p className="rq-muted">جارٍ تحميل القرّاء…</p>}
    {list && !r && <>
      <label>ابحث عن قارئ<input data-testid="listen-search" value={q} onChange={e => { setQ(e.target.value); setLimit(40); }} placeholder="مثال: المنشاوي" /></label>
      <ul className="rq-index">{found.slice(0, limit).map(x => <li key={x.id}><button data-testid={'listen-reciter-' + x.id} onClick={() => { setRid(x.id); setMid(null); }}>
        <span className="n">🎙</span><strong>{x.name}</strong><span className="rq-small">{arNum(x.moshaf.length)} رواية</span><span className="pg">←</span></button></li>)}</ul>
      {found.length > limit && <button className="rq-btn rq-btn--ghost" onClick={() => setLimit(n => n + 40)}>عرض المزيد</button>}
      {found.length === 0 && <p className="rq-muted">لا يوجد قارئ بهذا الاسم.</p>}
    </>}
    {r && m && <>
      <div className="rq-row"><button className="rq-btn rq-btn--ghost" onClick={() => setRid(null)}>→ كل القرّاء</button><strong data-testid="listen-reciter-name">{r.name}</strong></div>
      {ms.length > 1 && <label>الرواية<select value={m.id} onChange={e => setMid(Number(e.target.value))}>{ms.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
      <ul className="rq-index">{m.surahs.map(s => <li key={s}><button data-testid={'listen-surah-' + s} onClick={() => play(s)}>
        <span className="n">{arNum(s)}</span><strong>{surahs()[s - 1].name}</strong><span className="rq-small">{arNum(surahs()[s - 1].ayahs)} آية</span><span className="pg">▶</span></button></li>)}</ul>
    </>}
    <p className="rq-small">التلاوات من MP3Quran (mp3quran.net)، وتُشغَّل من موقعه مباشرة.</p>
  </Card>;
}
