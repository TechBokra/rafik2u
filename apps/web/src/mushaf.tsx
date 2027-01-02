import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AUDIO_RESTRICTED_AR, attributionAr, availableReciters, buildPlaylist, mushafPlaylist, MUSHAF_LISTEN_DEFAULT, MUSHAF_REPEATS, neighbourAyahIndex, reciterById, SURAH_AYAH_COUNTS, type MushafListenOptions } from '@rafiq/core';
import {
  firstPageOfSurah, getAyah, getPage, juzOfAyahId, pageOfAyahId, QUARTER_AR, quarterOfId, quarterStartsIn, surahInfo, surahInfoCredit, surahs,
  tafsirCredit, tafsirOf, toDisplayText, TOTAL_PAGES, withPauseMarks, type TafsirKind,
} from '@rafiq/quran-text';
import { arNum, Card, ensureTafsir } from '@rafiq/web-shared';
import { useStore } from './store';
import { usePlayer } from './media';
import { SimilarCard } from './similar';
import { PassagePicker } from './screens';

const name = (n: number) => surahs()[n - 1]?.name ?? '';
const JUZ_PAGES: number[] = [];
const juzPages = () => { if (!JUZ_PAGES.length) for (let p = 1; p <= TOTAL_PAGES; p++) { const j = juzOfAyahId(getPage(p)[0].id); if (!JUZ_PAGES[j - 1]) JUZ_PAGES[j - 1] = p; } return JUZ_PAGES; };

/** Omar 0.7: index by surah and juz, page header with juz and hizb quarters, ornamental frame, bookmark, continuous text,
 *  swipe and arrow keys between pages, and an ayah panel (highlight, two tafsirs, look-alike ayahs, about the surah). */
export function Mushaf() {
  const st = useStore(); const p = usePlayer(); const r = reciterById(st.prefs.reciterId);
  const page = st.prefs.lastPage;
  const [sel, setSel] = useState<number | null>(null), [index, setIndex] = useState<'surahs' | 'juz' | null>(null);
  const setPage = (n: number) => { setSel(null); st.setPrefs({ lastPage: Math.min(TOTAL_PAGES, Math.max(1, n)) }); };
  const continuous = st.prefs.mushafMode === 'continuous';
  const ayahs = useMemo(() => getPage(page), [page]);
  const first = ayahs[0].surah;
  const shown = useMemo(() => continuous ? Array.from({ length: SURAH_AYAH_COUNTS[first - 1] }, (_, i) => getAyah(first, i + 1)) : ayahs, [continuous, first, ayahs]);
  const on = p.item && (p.state.status === 'playing' || p.state.status === 'loading') ? p.item : null;
  // Listening inside the Mushaf as in Mahyay (owner, 2 Jan 2027): «تلاوة» from an ayah onwards, or «تلقين» with repeats
  // and a silence to repeat; the page follows the ayah being recited.
  const lo: MushafListenOptions = { ...MUSHAF_LISTEN_DEFAULT, ...(st.prefs.mushafListen ?? {}) };
  const setLo = (x: Partial<MushafListenOptions>) => st.setPrefs({ mushafListen: { ...lo, ...x } });
  const fromMushaf = p.label.startsWith('المصحف:');
  const playFrom = (s: number, a: number, whole = false) => {
    if (!st.canListen) return;
    const pg = pageOfAyahId(getAyah(s, a).id), last = getPage(pg)[getPage(pg).length - 1];
    const to = whole ? { surah: s, ayah: SURAH_AYAH_COUNTS[s - 1] } : lo.range === 'ayah' ? { surah: s, ayah: a } : lo.range === 'page' && !continuous ? { surah: last.surah, ayah: last.ayah } : lo.range === 'page' ? { surah: s, ayah: SURAH_AYAH_COUNTS[s - 1] } : { surah: 114, ayah: 6 };
    p.play(mushafPlaylist(r, { surah: s, ayah: a }, to, lo), `المصحف: ${name(s)} ${arNum(a)}`);
  };
  useEffect(() => {
    if (!fromMushaf || !on || on.kind !== 'ayah' || index) return;
    const pg = pageOfAyahId(getAyah(on.surah, on.ayah).id);
    if (continuous ? on.surah !== first : pg !== page) st.setPrefs({ lastPage: pg });
  }, [on?.surah, on?.ayah]);
  const hl = new Set(st.prefs.highlights), marked = st.prefs.bookmark === page;
  const q0 = quarterOfId(ayahs[0].id), quarters = continuous ? [] : quarterStartsIn(ayahs[0].id, ayahs[ayahs.length - 1].id);
  // Swipe (touch) and arrow keys: in an Arabic mushaf the next page is to the left.
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (continuous || index || (e.target as HTMLElement)?.closest('input,select,textarea')) return; if (e.key === 'ArrowLeft') setPage(page + 1); if (e.key === 'ArrowRight') setPage(page - 1); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [page, continuous, index]);
  const selAyah = sel ? shown.find(x => x.id === sel) ?? null : null;

  if (index) return <Card title="فهرس المصحف">
    <div className="rq-row"><button className="rq-btn" aria-pressed={index === 'surahs'} data-testid="index-surahs" onClick={() => setIndex('surahs')}>السور</button>
      <button className="rq-btn" aria-pressed={index === 'juz'} data-testid="index-juz" onClick={() => setIndex('juz')}>الأجزاء</button>
      {st.prefs.bookmark && <button className="rq-btn" data-testid="index-bookmark" onClick={() => { setPage(st.prefs.bookmark!); setIndex(null); }}>★ العلامة: صفحة {arNum(st.prefs.bookmark)}</button>}
      <button className="rq-btn rq-btn--ghost" onClick={() => setIndex(null)}>إغلاق</button></div>
    <ul className="rq-index">{index === 'surahs'
      ? surahs().map(x => <li key={x.n}><button data-testid={'index-surah-' + x.n} onClick={() => { setPage(firstPageOfSurah(x.n)); setIndex(null); }}>
        <span className="n">{arNum(x.n)}</span><strong>{x.name}</strong><span className="rq-small">{arNum(x.ayahs)} آية</span><span className="pg">ص {arNum(firstPageOfSurah(x.n))}</span></button></li>)
      : juzPages().map((pg, i) => <li key={i}><button data-testid={'index-juz-' + (i + 1)} onClick={() => { setPage(pg); setIndex(null); }}>
        <span className="n">{arNum(i + 1)}</span><strong>الجزء {arNum(i + 1)}</strong><span className="rq-small">{name(getPage(pg)[0].surah)}</span><span className="pg">ص {arNum(pg)}</span></button></li>)}</ul>
  </Card>;

  return <div className="rq-stack">
    <div className="rq-row">
      <button className="rq-btn" disabled={continuous || page <= 1} onClick={() => setPage(page - 1)}>→ السابقة</button>
      <button className="rq-btn" data-testid="mushaf-index" onClick={() => setIndex('surahs')}>الفهرس</button>
      <button className="rq-btn" data-testid="mushaf-bookmark" aria-pressed={marked} onClick={() => st.setPrefs({ bookmark: marked ? null : page })}>{marked ? '★ العلامة هنا' : '☆ ضع علامة'}</button>
      <button className="rq-btn" data-testid="mushaf-mode" onClick={() => { setSel(null); st.setPrefs({ mushafMode: continuous ? 'page' : 'continuous' }); }}>{continuous ? 'عرض الصفحات' : 'نص متصل'}</button>
      <button className="rq-btn" disabled={continuous || page >= TOTAL_PAGES} onClick={() => setPage(page + 1)}>التالية ←</button>
    </div>
    <div className="rq-mushaf" data-testid="mushaf-page"
      onTouchStart={e => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={e => { const t = touch.current; touch.current = null; if (!t || continuous) return; const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) setPage(page + (dx > 0 ? 1 : -1)); }}>
      <div className="rq-mushaf__head"><span data-testid="mushaf-surah">سورة {name(first)}</span><span data-testid="mushaf-juz">الجزء {arNum(juzOfAyahId(ayahs[0].id))}{q0 ? ` · الحزب ${arNum(q0.hizb)}` : ''}</span></div>
      {quarters.map(x => <div key={x.id} className="rq-mushaf__quarter" data-testid="mushaf-quarter">۞ {QUARTER_AR[x.quarter - 1]} {arNum(x.hizb)}</div>)}
      <div className="rq-mushaf__text" lang="ar">{shown.map(a => <React.Fragment key={a.id}>
        {a.ayah === 1 && <div className="rq-mushaf__surah">﴿ سورة {name(a.surah)} ﴾{a.surah !== 1 && a.surah !== 9 && <div className="rq-passage__basmala">{toDisplayText(getAyah(1, 1).text)}</div>}</div>}
        <span role="button" tabIndex={0} data-testid={`ayah-${a.surah}-${a.ayah}`} aria-pressed={sel === a.id}
          className={'ayah' + (hl.has(a.id) ? ' hl' : '') + (on && on.kind === 'ayah' && on.surah === a.surah && on.ayah === a.ayah ? ' on' : '') + (sel === a.id ? ' sel' : '')}
          onClick={() => setSel(sel === a.id ? null : a.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(sel === a.id ? null : a.id); } }}>
          {toDisplayText(withPauseMarks(a))}<span className="no">﴿{arNum(a.ayah)}﴾</span></span> </React.Fragment>)}</div>
      <div className="rq-mushaf__foot">{continuous ? `نص متصل · ${arNum(SURAH_AYAH_COUNTS[first - 1])} آية` : arNum(page)}</div>
    </div>
    {selAyah ? <AyahPanel a={selAyah} highlighted={hl.has(selAyah.id)} canListen={st.canListen} close={() => setSel(null)} play={() => playFrom(selAyah.surah, selAyah.ayah)}
      toggle={() => st.setPrefs({ highlights: hl.has(selAyah.id) ? st.prefs.highlights.filter(x => x !== selAyah.id) : [...st.prefs.highlights, selAyah.id].slice(-500) })} />
      : <p className="rq-small">اسحب على الهاتف أو استخدم الأسهم للتنقل بين الصفحات. المس أي آية لتظليلها أو قراءة تفسيرها أو الاستماع منها.</p>}
    <Card title="الاستماع">
      {st.canListen && <div className="rq-stack" data-testid="mushaf-listen">
        <div className="rq-row"><div className="rq-seg" role="group" aria-label="طريقة الاستماع">
          <button data-testid="listen-recite" aria-pressed={!lo.teach} onClick={() => setLo({ teach: false })}>تلاوة</button>
          <button data-testid="listen-teach" aria-pressed={lo.teach} onClick={() => setLo({ teach: true })}>تلقين</button></div>
          <div className="rq-seg" role="group" aria-label="إلى أين">
            <button data-testid="listen-range-continue" aria-pressed={lo.range === 'continue'} onClick={() => setLo({ range: 'continue' })}>متصل</button>
            <button data-testid="listen-range-page" aria-pressed={lo.range === 'page'} onClick={() => setLo({ range: 'page' })}>{continuous ? 'السورة' : 'الصفحة'}</button>
            <button data-testid="listen-range-ayah" aria-pressed={lo.range === 'ayah'} onClick={() => setLo({ range: 'ayah' })}>آية واحدة</button></div></div>
        {lo.teach && <div className="rq-row"><span className="rq-small">تكرار كل آية:</span><div className="rq-seg">{MUSHAF_REPEATS.map(n => <button key={n} data-testid={'listen-repeat-' + n} aria-pressed={lo.repeat === n} onClick={() => setLo({ repeat: n })}>{arNum(n)}</button>)}</div>
          <label className="rq-check"><input type="checkbox" data-testid="listen-pause" checked={lo.pause} onChange={e => setLo({ pause: e.target.checked })} />سكتة لأردّد بعد كل آية</label></div>}
        <label className="rq-small">القارئ <select data-testid="listen-reciter" value={st.prefs.reciterId} onChange={e => st.setPrefs({ reciterId: e.target.value })}>{availableReciters().map(x => <option key={x.id} value={x.id}>{x.nameAr} — {x.styleAr}</option>)}</select></label>
        {fromMushaf && p.state.status !== 'idle' && p.state.status !== 'ended' && (() => { const it = p.state.items[p.state.index]; return <div className="rq-nowplaying" data-testid="listen-now">
          <span><strong>{it?.kind === 'basmala' ? 'البسملة' : `سورة ${name(it?.surah ?? 1)} · الآية ${arNum(it?.ayah ?? 1)}`}</strong>{lo.teach && it?.kind === 'ayah' ? <span className="rq-small"> · التكرار {arNum(it.rep)} من {arNum(lo.repeat)}</span> : null}{p.silence && <span className="rq-small" data-testid="listen-silence"> · ردّد الآن…</span>}</span>
          <span className="rq-row">
            <button className="rq-btn" aria-label="الآية السابقة" data-testid="listen-prev" disabled={neighbourAyahIndex(p.state.items, p.state.index, -1) < 0} onClick={() => p.jump(neighbourAyahIndex(p.state.items, p.state.index, -1))}>⏮</button>
            <button className="rq-btn rq-btn--primary" aria-label={p.state.status === 'playing' ? 'إيقاف مؤقت' : 'تشغيل'} data-testid="listen-toggle" onClick={p.toggle}>{p.state.status === 'playing' || p.state.status === 'loading' ? '❚❚' : '▶'}</button>
            <button className="rq-btn" aria-label="الآية التالية" data-testid="listen-next" disabled={neighbourAyahIndex(p.state.items, p.state.index, 1) < 0} onClick={() => p.jump(neighbourAyahIndex(p.state.items, p.state.index, 1))}>⏭</button>
            <button className="rq-btn rq-btn--ghost" aria-label="إيقاف" data-testid="listen-stop" onClick={p.stop}>■</button></span></div>; })()}
        <div className="rq-row">
          <button className="rq-btn rq-btn--primary" data-testid="listen-page" onClick={() => playFrom(shown[0].surah, shown[0].ayah)}>{continuous ? '▶ من أول السورة' : '▶ من أول الصفحة'}</button>
          <button className="rq-btn" data-testid="listen-surah" onClick={() => playFrom(first, 1, true)}>▶ السورة كاملة</button>
          {!fromMushaf && p.state.status !== 'idle' && <button className="rq-btn" onClick={p.toggle}>{p.state.status === 'playing' ? '❚❚' : '▶'}</button>}
        </div>
        <p className="rq-small">أو المس آية ثم «استمع من هنا». تتبع الصفحة الآية المتلوّة.</p>
      </div>}
      {st.canListen && <details data-testid="passage"><summary className="rq-small">▶ استمع لمقطع تختاره (من آية إلى آية، ولو عبر سورتين)</summary><PassagePicker start={{ surah: ayahs[0].surah, ayah: ayahs[0].ayah }} end={{ surah: ayahs[ayahs.length - 1].surah, ayah: ayahs[ayahs.length - 1].ayah }} /></details>}
      {p.errorText && <div className="rq-row"><p className="rq-error">{p.errorText}</p><button className="rq-btn" onClick={p.retry}>إعادة المحاولة</button></div>}
      {st.canListen ? <p className="rq-small">{attributionAr(r)}</p> : <p className="rq-note" data-testid="audio-restricted">{AUDIO_RESTRICTED_AR}</p>}
      <p className="rq-small">رواية حفص، مصحف المدينة، ترقيم صفحات طبعة مجمع الملك فهد ١٤٢١هـ (٦٠٤ صفحات). النص يُعرض كما هو. المصادر في «المزيد ← عن رفيق».</p>
    </Card>
  </div>;
}

function AyahPanel({ a, highlighted, canListen, toggle, play, close }: { a: { id: number; surah: number; ayah: number }; highlighted: boolean; canListen: boolean; toggle: () => void; play: () => void; close: () => void }) {
  const [view, setView] = useState<'none' | TafsirKind | 'similar' | 'surah'>('none'), [ready, setReady] = useState(0);
  const open = (v: typeof view) => {
    if (v === 'mukhtasar' || v === 'wajiz') void ensureTafsir(v).then(() => setReady(n => n + 1));
    setView(cur => cur === v && v !== 'mukhtasar' && v !== 'wajiz' ? 'none' : v);
  };
  const info = surahInfo(a.surah), isTafsir = view === 'mukhtasar' || view === 'wajiz';
  return <Card title={`${name(a.surah)} — الآية ${arNum(a.ayah)}`} aside={<button className="rq-btn rq-btn--ghost" aria-label="إغلاق" onClick={close}>✕</button>}>
    <div className="rq-row" data-testid="ayah-panel">
      {canListen && <button className="rq-btn" data-testid="ayah-play" onClick={play}>▶ استمع من هنا</button>}
      <button className="rq-btn" data-testid="ayah-highlight" aria-pressed={highlighted} onClick={toggle}>{highlighted ? 'إزالة التظليل' : 'ظلّل'}</button>
      <button className="rq-btn" data-testid="ayah-tafsir" aria-pressed={isTafsir} onClick={() => open(view === 'wajiz' ? 'wajiz' : 'mukhtasar')}>التفسير</button>
      <button className="rq-btn" data-testid="ayah-similar" aria-pressed={view === 'similar'} onClick={() => open('similar')}>المتشابهات</button>
      <button className="rq-btn" data-testid="ayah-about" aria-pressed={view === 'surah'} onClick={() => open('surah')}>عن السورة</button>
    </div>
    {isTafsir && <div className="rq-stack" key={ready}>
      <div className="rq-row"><button className="rq-btn" data-testid="tafsir-mukhtasar" aria-pressed={view === 'mukhtasar'} onClick={() => open('mukhtasar')}>المختصر</button>
        <button className="rq-btn" data-testid="tafsir-wajiz" aria-pressed={view === 'wajiz'} onClick={() => open('wajiz')}>الوجيز للواحدي</button></div>
      <p data-testid="tafsir-text" style={{ lineHeight: 1.9 }}>{tafsirOf(view, a.id).replace(/_﴿/g, '﴿').replace(/﴾_/g, '﴾') || (tafsirCredit(view) ? (view === 'wajiz' ? 'لم يعلّق الواحدي على هذه الآية في «الوجيز».' : '—') : 'جارٍ التحميل…')}</p>
      <p className="rq-small">{tafsirCredit(view)}</p>
    </div>}
    {view === 'similar' && <><SimilarCard surah={a.surah} from={a.ayah} to={a.ayah} /><p className="rq-small">إن لم تظهر بطاقة، فلا توجد متشابهات مسجّلة لهذه الآية.</p></>}
    {view === 'surah' && info && <div className="rq-stack" data-testid="surah-about">
      <p>ترتيبها في المصحف {arNum(info.s)}، وفي النزول {arNum(info.nuzul)} · {info.type} · من {info.cls}</p>
      <p>آياتها {arNum(SURAH_AYAH_COUNTS[a.surah - 1])}، وكلماتها {arNum(info.words)}، وحروفها {arNum(info.letters)} · تبدأ بـ{info.begin} · فيها سجدة: {info.sujud}</p>
      <p><strong>مقصد السورة:</strong> {info.goal}</p><p className="rq-small">{surahInfoCredit()}</p>
    </div>}
  </Card>;
}
