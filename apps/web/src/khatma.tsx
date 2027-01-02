import React, { useState } from 'react';
import { editKhatmaDays, gregorianLabel, KHATMA_DAY_OPTIONS, KHATMA_PAGES, khatmaToday, localToday, markKhatmaRead, passagePlaylist, reciterById, startKhatma, type Khatma, type SurahAyahRange } from '@rafiq/core';
import { getPage, surahs } from '@rafiq/quran-text';
import { Card, arNum } from '@rafiq/web-shared';
import { useStore } from './store';
import { usePlayer } from './media';

const key = (uid: string) => 'rafiq.khatma.v1.' + uid;
const load = (uid: string): Khatma | null => { try { const r = localStorage.getItem(key(uid)); return r ? JSON.parse(r) : null; } catch { return null; } };
/** 0.7 (Omar): a khatma to read/review the whole Mushaf over chosen days. Stored in this browser only. */
export function KhatmaCard({ openPage }: { openPage: (p: number) => void }) {
  const st = useStore(), p = usePlayer(), today = localToday();
  const [k, setK] = useState<Khatma | null>(() => load(st.uid)), [setup, setSetup] = useState(false), [custom, setCustom] = useState('');
  const [upTo, setUpTo] = useState(''), [edit, setEdit] = useState(false), [editDays, setEditDays] = useState(''), [confirmDel, setConfirmDel] = useState(false);
  const save = (n: Khatma | null) => { setK(n); try { if (n) localStorage.setItem(key(st.uid), JSON.stringify(n)); else localStorage.removeItem(key(st.uid)); } catch { /* storage unavailable */ } };
  if (!k || setup) return <Card title="الختمة"><div className="rq-stack">
    {!setup ? <><p className="rq-muted">اقرأ المصحف كاملًا وراجعه في عدد أيام تختاره، بورد يومي من الصفحات.</p><button className="rq-btn" data-testid="khatma-setup" onClick={() => setSetup(true)}>ابدأ ختمة</button></>
      : <><strong>أختم خلال:</strong><div className="rq-row">{KHATMA_DAY_OPTIONS.map(d => <button key={d} className="rq-btn" data-testid={'khatma-days-' + d} onClick={() => { save(startKhatma(today, d)); setSetup(false); }}>{arNum(d)} يومًا</button>)}</div>
        <div className="rq-row"><label className="rq-small">أو عدد أيام آخر (٣–٣٦٥) <input data-testid="khatma-days-custom" type="number" min={3} max={365} value={custom} onChange={e => setCustom(e.target.value)} style={{ width: '5em' }} /></label>
          <button className="rq-btn" data-testid="khatma-days-start" disabled={!(Number.isInteger(Number(custom)) && Number(custom) >= 3 && Number(custom) <= 365)} onClick={() => { save(startKhatma(today, Number(custom))); setSetup(false); }}>ابدأ بهذا العدد</button></div>
        <button className="rq-btn rq-btn--ghost" onClick={() => setSetup(false)}>إلغاء</button></>}
  </div></Card>;
  const t = khatmaToday(k, today);
  if (t.finished) return <Card title="الختمة"><p><strong>ختمت المصحف بفضل الله. تقبّل الله منك.</strong></p><button className="rq-btn rq-btn--primary" onClick={() => setSetup(true)}>ابدأ ختمة جديدة</button></Card>;
  // Page data is read only on demand: the Quran text may still be loading when Today first renders.
  const bounds = () => { const first = getPage(t.from)[0], lp = getPage(t.to); return { first, last: lp[lp.length - 1] }; };
  const up = Number(upTo), upOk = Number.isInteger(up) && up > k.pagesRead && up <= KHATMA_PAGES;
  const ed = Number(editDays), edOk = Number.isInteger(ed) && ed >= 1 && ed <= 365;
  return <Card title={'ختمتي — ' + arNum(t.percent) + '٪'}><div className="rq-stack">
    <progress max={KHATMA_PAGES} value={k.pagesRead} aria-label="تقدّم الختمة" style={{ width: '100%' }} />
    <p className="rq-small" data-testid="khatma-summary">قرأت {arNum(k.pagesRead)} من {arNum(KHATMA_PAGES)} صفحة · بدأت في {gregorianLabel(k.startDate)} · خطة {arNum(k.days)} يومًا</p>
    {t.done ? <p data-testid="khatma-status">أنهيت ورد اليوم. التالي: صفحة {arNum(t.from)}.</p>
      : <p data-testid="khatma-status"><strong>اقرأ اليوم: الصفحات {arNum(t.from)}–{arNum(t.to)}</strong></p>}
    {!t.done && <p className="rq-small" data-testid="khatma-prayers">{t.perPrayer.map((r, i) => r[0] ? ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'][i] + ': ' + arNum(r[0]) + (r[1] > r[0] ? '–' + arNum(r[1]) : '') : null).filter(Boolean).join(' · ')}</p>}
    <p className="rq-small">تنتهي الختمة يوم {t.lastDay} (باقي {arNum(t.daysLeft)} يومًا). التأخير يتوزع على الأيام الباقية.</p>
    {!t.done && <div className="rq-row">
      <button className="rq-btn" data-testid="khatma-open" onClick={() => openPage(t.from)}>افتح في المصحف</button>
      {st.canListen && <button className="rq-btn" onClick={() => { const { first, last } = bounds(); p.play(passagePlaylist(reciterById(st.prefs.reciterId), { surah: first.surah, ayah: first.ayah }, { surah: last.surah, ayah: last.ayah }), 'ورد الختمة ' + t.from + '-' + t.to); }}>▶ استمع للورد</button>}
      <button className="rq-btn rq-btn--primary" data-testid="khatma-done" onClick={() => save(markKhatmaRead(k, t.to, today))}>قرأت حتى صفحة {arNum(t.to)}</button>
    </div>}
    <div className="rq-row"><label className="rq-small">قرأت حتى صفحة <input data-testid="khatma-upto" type="number" min={k.pagesRead + 1} max={KHATMA_PAGES} value={upTo} onChange={e => setUpTo(e.target.value)} style={{ width: '6em' }} /></label>
      <button className="rq-btn rq-btn--primary" data-testid="khatma-record" disabled={!upOk} onClick={() => { save(markKhatmaRead(k, up, today)); setUpTo(''); }}>سجّل</button></div>
    <div className="rq-row">
      <button className="rq-btn rq-btn--ghost" data-testid="khatma-edit" onClick={() => { setEdit(v => !v); setEditDays(String(k.days)); }}>عدّل الخطة</button>
      <button className="rq-btn rq-btn--ghost" data-testid="khatma-delete" onClick={() => { if (confirmDel) { save(null); setConfirmDel(false); } else setConfirmDel(true); }}>{confirmDel ? 'تأكيد حذف الخطة' : 'احذف الخطة'}</button>
      {confirmDel && <button className="rq-btn" onClick={() => setConfirmDel(false)}>تراجع</button>}
    </div>
    {edit && <div className="rq-row"><label className="rq-small">عدد أيام الختمة (١–٣٦٥) <input data-testid="khatma-edit-days" type="number" min={1} max={365} value={editDays} onChange={e => setEditDays(e.target.value)} style={{ width: '5em' }} /></label>
      <button className="rq-btn" data-testid="khatma-edit-save" disabled={!edOk} onClick={() => { save(editKhatmaDays(k, ed, today)); setEdit(false); }}>حفظ</button></div>}
  </div></Card>;
}

/** 0.7 (Omar: link memorization and testing): ayahs missed in tests are shown on Today until answered correctly. */
export function WeakCard({ test }: { test: (w: SurahAyahRange[]) => void }) {
  const st = useStore();
  const [weak] = useState<SurahAyahRange[]>(() => { try { return JSON.parse(localStorage.getItem('rafiq.exam.last.v1.' + st.uid) ?? 'null')?.weak ?? []; } catch { return []; } });
  if (!weak.length) return null;
  const n = weak.reduce((a, x) => a + x.to - x.from + 1, 0);
  return <Card title="راجع أخطاء اختباراتك"><div className="rq-stack">
    <p>{arNum(n)} آية أخطأت فيها: {weak.slice(0, 3).map(x => surahs()[x.surah - 1].name + ' ' + arNum(x.from) + (x.to > x.from ? '–' + arNum(x.to) : '')).join('، ')}{weak.length > 3 ? '…' : ''}</p>
    <button className="rq-btn rq-btn--primary" data-testid="weak-test" onClick={() => test(weak)}>اختبرني فيها الآن</button>
    <p className="rq-small">تخرج الآية من هذه القائمة عندما تجيبها صحيحة.</p>
  </div></Card>;
}
