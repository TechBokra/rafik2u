import React, { useEffect, useState } from 'react';
import { editKhatmaDays, gregorianLabel, KHATMA_DAY_OPTIONS, KHATMA_PAGES, khatmaToday, localToday, markKhatmaRead, passagePlaylist, reciterById, startKhatma, type Khatma, type SurahAyahRange } from '@rafiq/core';
import { getPage } from '@rafiq/quran-text';
import { useStore } from './store';
import { fileKV } from './kv';
import { usePlayer } from './audio';
import { arNum, Body, Btn, Card, Field, Muted, ProgressBar, Row } from './ui';
import { surahName } from './quran';

const key = (uid: string) => 'rafiq.khatma.v1.' + uid.replace(/[^a-z0-9_-]/gi, '_');
/** 0.7 (Omar): a khatma to read/review the whole Mushaf over chosen days. Local only; independent of the ward. */
export function KhatmaCard({ openPage }: { openPage: (p: number) => void }) {
  const st = useStore(), p = usePlayer(), today = localToday();
  const [k, setK] = useState<Khatma | null>(null), [loaded, setLoaded] = useState(false), [setup, setSetup] = useState(false);
  useEffect(() => { let live = true; fileKV.get(key(st.uid)).then(r => { if (live) { try { setK(r ? JSON.parse(r) : null); } catch { setK(null); } setLoaded(true); } }).catch(() => setLoaded(true)); return () => { live = false; }; }, [st.uid]);
  const save = async (n: Khatma | null) => { setK(n); if (n) await fileKV.set(key(st.uid), JSON.stringify(n)).catch(() => undefined); else await fileKV.set(key(st.uid), '').catch(() => undefined); };
  const [custom, setCustom] = useState(''), [upTo, setUpTo] = useState(''), [edit, setEdit] = useState(false), [editDays, setEditDays] = useState(''), [confirmDel, setConfirmDel] = useState(false);
  const num = (t: string) => Number(t.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
  const customDays = Number(custom.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))), validDays = Number.isInteger(customDays) && customDays >= 3 && customDays <= 365;
  if (!loaded) return null;
  if (!k || setup) return <Card title="الختمة">
    {!setup ? <><Muted>اقرأ المصحف كاملًا وراجعه في عدد أيام تختاره، بورد يومي من الصفحات.</Muted><Btn testID="khatma-setup" small title="ابدأ ختمة" onPress={() => setSetup(true)} /></>
      : <><Body bold>أختم خلال:</Body><Row>{KHATMA_DAY_OPTIONS.map(d => <Btn key={d} testID={'khatma-days-' + d} small title={arNum(d) + ' يومًا'} onPress={() => { void save(startKhatma(today, d)); setSetup(false); }} />)}</Row>
        <Field label="أو عدد أيام آخر (٣–٣٦٥)" testID="khatma-days-custom" keyboardType="number-pad" value={custom} onChangeText={setCustom} />
        <Btn small testID="khatma-days-start" title="ابدأ بهذا العدد" disabled={!validDays} onPress={() => { void save(startKhatma(today, customDays)); setSetup(false); }} />
        <Btn small kind="ghost" title="إلغاء" onPress={() => setSetup(false)} /></>}
  </Card>;
  const t = khatmaToday(k, today);
  if (t.finished) return <Card title="الختمة"><Body bold>ختمت المصحف بفضل الله{ k.completedAt ? ' (' + k.completedAt + ')' : ''}. تقبّل الله منك.</Body><Btn small kind="primary" title="ابدأ ختمة جديدة" onPress={() => setSetup(true)} /></Card>;
  // Page data is read only on demand: the Quran text may still be loading when Today first renders.
  const bounds = () => { const first = getPage(t.from)[0], lp = getPage(t.to); return { first, last: lp[lp.length - 1] }; };
  const up = num(upTo), upOk = Number.isInteger(up) && up > k.pagesRead && up <= KHATMA_PAGES;
  const ed = num(editDays), edOk = Number.isInteger(ed) && ed >= 1 && ed <= 365;
  return <Card title={'ختمتي — ' + arNum(t.percent) + '٪'}>
    <ProgressBar value={k.pagesRead / KHATMA_PAGES} />
    <Muted testID="khatma-summary">قرأت {arNum(k.pagesRead)} من {arNum(KHATMA_PAGES)} صفحة · بدأت في {gregorianLabel(k.startDate)} · خطة {arNum(k.days)} يومًا</Muted>
    {t.done ? <Body>أنهيت ورد اليوم. التالي: صفحة {arNum(t.from)}.</Body>
      : <Body bold>اقرأ اليوم: الصفحات {arNum(t.from)}–{arNum(t.to)}</Body>}
    {!t.done && <Muted>{t.perPrayer.map((r, i) => r[0] ? ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'][i] + ': ' + arNum(r[0]) + (r[1] > r[0] ? '–' + arNum(r[1]) : '') : null).filter(Boolean).join(' · ')}</Muted>}
    <Muted>تنتهي الختمة يوم {t.lastDay} (باقي {arNum(t.daysLeft)} يومًا). التأخير يتوزع على الأيام الباقية.</Muted>
    {!t.done && <Row>
      <Btn small testID="khatma-open" title="افتح في المصحف" onPress={() => openPage(t.from)} />
      <Btn small title="▶ استمع للورد" onPress={() => { const { first, last } = bounds(); p.play(passagePlaylist(reciterById(st.prefs.reciterId), { surah: first.surah, ayah: first.ayah }, { surah: last.surah, ayah: last.ayah }), 'ورد الختمة ' + arNum(t.from) + '–' + arNum(t.to)); }} />
      <Btn small testID="khatma-done" kind="primary" title={'قرأت حتى صفحة ' + arNum(t.to)} onPress={() => void save(markKhatmaRead(k, t.to, today))} />
    </Row>}
    <Row><Field label="قرأت حتى صفحة" testID="khatma-upto" keyboardType="number-pad" value={upTo} onChangeText={setUpTo} />
      <Btn small testID="khatma-record" kind="primary" title="سجّل" disabled={!upOk} onPress={() => { void save(markKhatmaRead(k, up, today)); setUpTo(''); }} /></Row>
    {upTo.trim() !== '' && !upOk && <Muted>اكتب رقم صفحة بعد {arNum(k.pagesRead)} وحتى ٦٠٤.</Muted>}
    <Row>
      <Btn small testID="khatma-edit" kind="ghost" title="عدّل الخطة" onPress={() => { setEdit(v => !v); setEditDays(String(k.days)); }} />
      <Btn small testID="khatma-delete" kind="ghost" title={confirmDel ? 'تأكيد حذف الخطة' : 'احذف الخطة'} onPress={() => { if (confirmDel) { void save(null); setConfirmDel(false); } else setConfirmDel(true); }} />
      {confirmDel && <Btn small title="تراجع" onPress={() => setConfirmDel(false)} />}
    </Row>
    {edit && <Row><Field label="عدد أيام الختمة (١–٣٦٥)" testID="khatma-edit-days" keyboardType="number-pad" value={editDays} onChangeText={setEditDays} />
      <Btn small testID="khatma-edit-save" title="حفظ" disabled={!edOk} onPress={() => { void save(editKhatmaDays(k, ed, today)); setEdit(false); }} /></Row>}
  </Card>;
}

const examKey = (uid: string) => 'rafiq.exam.last.v1.' + uid.replace(/[^a-z0-9_-]/gi, '_');
/** 0.7 (Omar: link memorization and testing): ayahs missed in tests are shown on Today until answered correctly. */
export function WeakCard({ test }: { test: (w: SurahAyahRange[]) => void }) {
  const st = useStore();
  const [weak, setWeak] = useState<SurahAyahRange[]>([]);
  useEffect(() => { let live = true; fileKV.get(examKey(st.uid)).then(r => { if (live && r) { try { setWeak(JSON.parse(r).weak ?? []); } catch { /* ignore */ } } }).catch(() => undefined); return () => { live = false; }; }, [st.uid]);
  if (!weak.length) return null;
  const n = weak.reduce((a, x) => a + x.to - x.from + 1, 0);
  return <Card title="راجع أخطاء اختباراتك">
    <Body>{arNum(n)} آية أخطأت فيها: {weak.slice(0, 3).map(x => surahName(x.surah) + ' ' + arNum(x.from) + (x.to > x.from ? '–' + arNum(x.to) : '')).join('، ')}{weak.length > 3 ? '…' : ''}</Body>
    <Btn testID="weak-test" small kind="primary" title="اختبرني فيها الآن" onPress={() => test(weak)} />
    <Muted>تخرج الآية من هذه القائمة عندما تجيبها صحيحة.</Muted>
  </Card>;
}
