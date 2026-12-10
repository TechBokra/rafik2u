import React, { useMemo, useState } from 'react';
import {
  attributionAr, AUDIO_HOST_CREDIT, AUDIO_RESTRICTED_AR, DELETION_STEP_AR, buildDailyTasks, buildPlaylist, defaultPlan, effectiveSurahDone, goalPagesInOrder, goalSurahsInOrder,
  learnerVisibleLessons, localToday, newSessionId, RATING_LABELS_AR, availableReciters, reciterById, SURAH_AYAH_COUNTS, summarize, TAJWEED_LESSONS,
  validatePlan, WEEKDAYS_AR, type AyahSegment, type MemorizationPlan, type Rating, type SessionInput,
} from '@rafiq/core';
import { firstPageOfSurah, getAyah, getPage, juzOfAyahId, pageLabel, pagesCoveredBySurahs, surahs, toDisplayText, TOTAL_PAGES } from '@rafiq/quran-text';
import { arNum, Card } from '@rafiq/web-shared';
import { errorAr, useStore } from './store';
import { usePlayer, WebRecorder } from './media';

const surahName = (n: number) => surahs()[n - 1]?.name ?? '';
const segLabel = (x: AyahSegment) => `${surahName(x.surah)} ${arNum(x.from)}${x.to > x.from ? `–${arNum(x.to)}` : ''}`;
function pageSegments(page: number): AyahSegment[] {
  const out: AyahSegment[] = [];
  for (const a of getPage(page)) { const l = out[out.length - 1]; if (l && l.surah === a.surah) l.to = a.ayah; else out.push({ surah: a.surah, from: a.ayah, to: a.ayah }); }
  return out;
}
const Pill = ({ children, tone }: { children: React.ReactNode; tone?: 'green' | 'gold' }) => <span className={`rq-pill${tone ? ` rq-pill--${tone}` : ''}`}>{children}</span>;
const Bar = ({ v }: { v: number }) => <div className="rq-bar" role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></div>;
const Msg = ({ m }: { m: { ok: boolean; t: string } | null }) => (m ? <p className={m.ok ? 'rq-success' : 'rq-error'} role="status">{m.t}</p> : null);

// ─────────────── Passage + listening ───────────────
export function Passage({ surah, from, to, hidden, onAyah }: { surah: number; from: number; to: number; hidden?: boolean; onAyah?: (a: number) => void }) {
  const p = usePlayer();
  const on = p.item && (p.state.status === 'playing' || p.state.status === 'loading') ? p.item : null;
  if (hidden) return <div className="rq-passage rq-passage--hidden">النص مخفي — تلُ من حفظك ﴿{arNum(from)}–{arNum(to)}﴾</div>;
  const items = []; for (let a = from; a <= to; a++) items.push(a);
  return <div className="rq-passage" lang="ar">
    {from === 1 && surah !== 1 && surah !== 9 && <div className="rq-passage__basmala">{toDisplayText(getAyah(1, 1).text)}</div>}
    {items.map(a => <span key={a} className={`ayah${on && on.kind === 'ayah' && on.surah === surah && on.ayah === a ? ' on' : ''}`} onClick={onAyah ? () => onAyah(a) : undefined}>
      {toDisplayText(getAyah(surah, a).text)}<span className="no">﴿{arNum(a)}﴾</span>
    </span>)}
  </div>;
}

export function Listen({ surah, from, to, compact }: { surah: number; from: number; to: number; compact?: boolean }) {
  const p = usePlayer(); const st = useStore(); const r = reciterById(st.prefs.reciterId);
  const label = segLabel({ surah, from, to });
  const mine = p.label === label && p.state.items.length > 0;
  const status = mine ? p.state.status : 'idle';
  if (!st.canListen) return <p className="rq-note" data-testid="audio-restricted">{AUDIO_RESTRICTED_AR}</p>;
  return <div className="rq-stack">
    <div className="rq-row">
      {status === 'idle' || status === 'ended'
        ? <button className="rq-btn rq-btn--primary" onClick={() => p.play(buildPlaylist(r, { surah, from, to, repeatEach: st.prefs.repeatEach, repeatRange: st.prefs.repeatRange }), label)}>▶ استمع</button>
        : <button className="rq-btn" onClick={p.toggle}>{status === 'playing' ? '❚❚ إيقاف مؤقت' : status === 'loading' ? '… جارٍ التحميل' : '▶ متابعة'}</button>}
      {mine && status !== 'idle' && <button className="rq-btn rq-btn--ghost" onClick={p.stop}>■ إيقاف</button>}
      {!compact && <>
        <span className="rq-small">تكرار كل آية:</span>
        <div className="rq-seg">{[1, 3, 5, 7, 10].map(n => <button key={n} aria-pressed={st.prefs.repeatEach === n} onClick={() => st.setPrefs({ repeatEach: n })}>{arNum(n)}×</button>)}</div>
        <span className="rq-small">تكرار المقطع:</span>
        <div className="rq-seg">{[1, 2, 3].map(n => <button key={n} aria-pressed={st.prefs.repeatRange === n} onClick={() => st.setPrefs({ repeatRange: n })}>{arNum(n)}×</button>)}</div>
      </>}
    </div>
    {mine && p.item && (status === 'playing' || status === 'loading') && <span className="rq-small">{p.item.kind === 'basmala' ? 'البسملة' : `الآية ${arNum(p.item.ayah)}`}{st.prefs.repeatEach > 1 && p.item.kind === 'ayah' ? ` — التكرار ${arNum(p.item.rep)} من ${arNum(st.prefs.repeatEach)}` : ''}</span>}
    {mine && p.errorText && <div className="rq-row"><p className="rq-error">{p.errorText}</p><button className="rq-btn" onClick={p.retry}>إعادة المحاولة</button></div>}
    <span className="rq-local">{attributionAr(r)}</span>
  </div>;
}

// ─────────────── Home ───────────────
export function Home({ start }: { start: () => void }) {
  const st = useStore(); const snap = st.snap!; const plan = snap.plan!; const today = localToday();
  const t = useMemo(() => buildDailyTasks(plan, snap.progress, today, snap.surahs), [plan, snap, today]);
  const sum = summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today, snap.surahs);
  const ayahMode = plan.unit === 'ayah';
  const reviewCount = t.recentReview.length + t.farReview.length + t.surahReview.length;
  const newCount = ayahMode ? t.newAyahs.reduce((n, x) => n + x.to - x.from + 1, 0) : t.newPages.length;
  const cur = t.currentSurah; const curDone = cur ? effectiveSurahDone(cur, snap.surahs, snap.progress) : 0;
  const name = st.account.kind === 'account' ? st.account.displayName : null;
  const doneSome = t.newAyahsDoneToday + t.newDoneToday + t.reviewDoneToday > 0;
  return <>
    <section className="rq-journey">
      <span>السلام عليكم{name ? `، ${name}` : ''}</span>
      <h1>رحلتك اليوم</h1>
      <div className="flow"><span>١. استمع</span><span>٢. احفظ</span><span>٣. سمّع لنفسك</span><span>٤. راجع</span></div>
      <p>{!t.started ? `تبدأ رحلتك يوم ${plan.startDate}.` : !t.isStudyDay ? 'اليوم يوم راحة في جدولك. يمكنك الاستماع والقراءة متى شئت.'
        : newCount === 0 && reviewCount === 0 && doneSome ? 'أتممت ورد اليوم. بارك الله فيك ✓'
        : `جديد: ${ayahMode ? `${arNum(newCount)} آيات` : `${arNum(newCount)} صفحة`} · مراجعة: ${arNum(reviewCount)}`}</p>
      {t.isStudyDay && (newCount > 0 || reviewCount > 0) && <button className="rq-btn" onClick={start}>{doneSome ? 'أكمل ورد اليوم' : 'ابدأ ورد اليوم'}</button>}
    </section>
    {t.surahsCompletedToday.length > 0 && <p className="rq-success">ما شاء الله! أتممت اليوم: {t.surahsCompletedToday.map(n => `سورة ${surahName(n)}`).join('، ')}.{cur ? ` السورة التالية: ${surahName(cur)}.` : ''}</p>}
    <div className="rq-grid">
      {ayahMode && cur && <Card title={`سورة ${surahName(cur)}`} aside={<Pill tone="green">تحفظها الآن</Pill>}>
        <Bar v={curDone / SURAH_AYAH_COUNTS[cur - 1]} />
        <p className="rq-small">حفظت {arNum(curDone)} من {arNum(SURAH_AYAH_COUNTS[cur - 1])} آية{t.nextSurah ? ` · بعدها: سورة ${surahName(t.nextSurah)}` : ''}</p>
      </Card>}
      {ayahMode && !cur && <Card title="أتممت هدفك"><p>ما شاء الله! اختر هدفًا جديدًا من «المزيد».</p></Card>}
      <Card title="تقدّمك">
        <div className="rq-stats">
          <div className="rq-stat"><div className="rq-stat__v">{arNum(sum.percent)}٪</div><div className="rq-stat__l">من الهدف</div></div>
          <div className="rq-stat"><div className="rq-stat__v">{arNum(sum.streak)}</div><div className="rq-stat__l">أيام متتالية</div></div>
        </div>
      </Card>
    </div>
    {st.account.kind === 'guest' && st.canSync && <p className="rq-note">تقدّمك محفوظ في هذا المتصفح فقط. أنشئ حسابًا من «المزيد» لحفظه ومتابعته على أندرويد.</p>}
  </>;
}

// ─────────────── Guided session ───────────────
type Unit = { kind: 'ayahs'; seg: AyahSegment } | { kind: 'page'; page: number };
export function Session({ close }: { close: () => void }) {
  const st = useStore(); const player = usePlayer(); const snap = st.snap!; const plan = snap.plan!; const today = localToday();
  const t = useMemo(() => buildDailyTasks(plan, snap.progress, today, snap.surahs), [plan, snap, today]);
  const units: Unit[] = plan.unit === 'ayah' ? t.newAyahs.map(seg => ({ kind: 'ayahs' as const, seg })) : t.newPages.map(page => ({ kind: 'page' as const, page }));
  const reviews = [...t.recentReview.map(p => ({ p, near: true })), ...t.farReview.map(p => ({ p, near: false }))];
  const [step, setStep] = useState(0); const [upTo, setUpTo] = useState<number | null>(null);
  const [ratings, setRatings] = useState<Record<number, Rating>>({});
  const [surahRatings, setSurahRatings] = useState<Record<number, Rating>>({});
  const reviewTotal = reviews.length + t.surahReview.length;
  const ratedCount = Object.keys(ratings).length + Object.keys(surahRatings).length;
  const [pendingId, setPendingId] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const unit = units[0];
  const segsOf = (u: Unit) => (u.kind === 'ayahs' ? [u.seg] : pageSegments(u.page));
  async function commit(input: SessionInput) {
    if (busy || st.stale) return false;
    const sid = pendingId ?? newSessionId(); setPendingId(sid); setBusy(true); setMsg(null);
    try {
      const r = await st.repo.commitSession(st.uid, snap, today, input, sid); setPendingId(null);
      const queued = (r as { queued?: boolean }).queued;
      setMsg({ ok: true, t: r.duplicate ? 'هذا محفوظ مسبقًا ولم يُكرَّر.' : queued ? 'حُفظت الجلسة في هذا المتصفح ✓ وستُرفع إلى حسابك تلقائيًا عند عودة الاتصال.' : r.writes!.day.completed ? 'أحسنت! أتممت ورد اليوم ✓' : 'أحسنت! حُفظ تقدّمك.' });
      await st.reload(); return true;
    } catch (e) {
      const m = (e as Error)?.message ?? '';
      if ((e as { code?: string })?.code === 'outbox-conflict') { setPendingId(null); setMsg({ ok: false, t: 'لم تُرفع هذه الجلسة لأن وردك تغيّر من جهاز آخر. حُفظت في هذا المتصفح، وتجدها في «المزيد ← المزامنة».' }); await st.reload(); }
      else if (/not due|not a new page|not today|Nothing to save/.test(m)) { setPendingId(null); setMsg({ ok: false, t: 'تغيّر ورد اليوم (ربما من جهاز آخر). حدّثناه لك.' }); await st.reload(); }
      else setMsg({ ok: false, t: `${errorAr(e)} يمكنك إعادة المحاولة بأمان دون تكرار.` });
      return false;
    } finally { setBusy(false); }
  }
  const steps = ['استمع', 'احفظ', 'سمّع', 'أكّد'];
  return <>
    <button className="rq-btn rq-btn--ghost" style={{ justifySelf: 'start' }} onClick={() => { player.stop(); close(); }}>→ الرئيسية</button>
    <Msg m={msg} />
    {t.warmup && <Card title="ربط: ما حفظته من السورة" aside={<Pill>اختياري</Pill>}>
      <details><summary className="rq-small">عرض</summary><Listen surah={t.warmup.surah} from={t.warmup.from} to={t.warmup.to} compact /><Passage surah={t.warmup.surah} from={t.warmup.from} to={t.warmup.to} /></details>
    </Card>}
    {unit ? <Card title={`الجديد: ${unit.kind === 'ayahs' ? segLabel(unit.seg) : `صفحة ${arNum(unit.page)} — ${pageLabel(unit.page)}`}`}>
      <div className="rq-steps">{steps.map((s, i) => <div key={s} className={i === step ? 'on' : i < step ? 'done' : ''}>{s}</div>)}</div>
      {step === 0 && <><p>استمع إلى المقطع وتابع النص. كرّر الاستماع حتى تألف الآيات.</p>
        {segsOf(unit).map(x => <div key={x.surah} className="rq-stack"><Listen {...x} /><Passage {...x} /></div>)}
        <button className="rq-btn rq-btn--primary" onClick={() => setStep(1)}>التالي: احفظ</button></>}
      {step === 1 && <><p>اقرأ الآيات وكرّرها آية آية حتى تحفظها.</p>
        {segsOf(unit).map(x => <div key={x.surah} className="rq-stack"><Listen {...x} compact /><Passage {...x} /></div>)}
        <div className="rq-row"><button className="rq-btn" onClick={() => setStep(0)}>→ رجوع</button><button className="rq-btn rq-btn--primary" onClick={() => { player.stop(); setStep(2); }}>التالي: سمّع لنفسك</button></div></>}
      {step === 2 && <><p>أُخفي النص. تلُ من حفظك وسجّل إن أردت، ثم استمع وقارن بتلاوة الشيخ.</p>
        <WebRecorder tag={unit.kind === 'ayahs' ? `${unit.seg.surah}-${unit.seg.from}-${unit.seg.to}` : `p${unit.page}`} beforeRecord={() => player.stop()} />
        {segsOf(unit).map(x => <Passage key={x.surah} {...x} hidden />)}
        <div className="rq-row"><button className="rq-btn" onClick={() => setStep(1)}>→ رجوع للنص</button><button className="rq-btn rq-btn--primary" onClick={() => setStep(3)}>التالي</button></div></>}
      {step === 3 && <><p>هل حفظت المقطع؟ هذا تقييمك الذاتي، وليس تقييم معلم.</p>
        {unit.kind === 'ayahs' && unit.seg.to > unit.seg.from && <div className="rq-row"><span className="rq-small">حفظت حتى الآية:</span><div className="rq-seg">
          {Array.from({ length: unit.seg.to - unit.seg.from + 1 }, (_, i) => unit.seg.from + i).map(a => <button key={a} aria-pressed={(upTo ?? unit.seg.to) === a} onClick={() => setUpTo(a)}>{arNum(a)}</button>)}</div></div>}
        <div className="rq-row">
          <button className="rq-btn rq-btn--primary" disabled={busy} onClick={async () => {
            if (await commit(unit.kind === 'ayahs' ? { memorized: [], ratings: {}, ayahs: [{ ...unit.seg, to: upTo ?? unit.seg.to }] } : { memorized: [unit.page], ratings: {} })) { setStep(0); setUpTo(null); }
          }}>{busy ? 'جارٍ الحفظ…' : 'نعم، حفظته ✓'}</button>
          <button className="rq-btn rq-btn--ghost" onClick={() => setStep(0)}>ليس بعد — أعد الاستماع</button>
        </div></>}
    </Card> : (t.newAyahTarget + t.newTarget > 0 && <p className="rq-success">أتممت الحفظ الجديد لهذا اليوم ✓</p>)}
    {reviewTotal > 0 && <Card title="المراجعة" aside={<Pill>تقييم ذاتي</Pill>}>
      <p className="rq-small">استمع أو تلُ كل صفحة أو مقطع من حفظك، ثم قيّم نفسك بصدق: هذا يحدد موعد مراجعتها القادم.</p>
      {reviews.map(({ p, near }) => <div key={p} className="rq-task">
        <div className="rq-row"><strong>صفحة {arNum(p)}</strong><Pill tone={near ? 'gold' : undefined}>{near ? 'ربط قريب' : 'مراجعة'}</Pill><span className="rq-small">{pageLabel(p)}</span></div>
        {pageSegments(p).map(x => <Listen key={x.surah} {...x} compact />)}
        <div className="rq-seg">{(['good', 'hard', 'forgot'] as Rating[]).map(r => <button key={r} aria-pressed={ratings[p] === r} onClick={() => setRatings(x => ({ ...x, [p]: r }))}>{RATING_LABELS_AR[r]}</button>)}</div>
      </div>)}
      {t.surahReview.map(x => <div key={`s${x.surah}`} className="rq-task" data-testid={`surah-review-${x.surah}`}>
        <div className="rq-row"><strong>{x.segments.map(segLabel).join('، ')}</strong><Pill tone={x.near ? 'gold' : undefined}>{x.near ? 'ربط قريب' : 'مراجعة'}</Pill></div>
        {x.segments.map(g => <Listen key={g.from} surah={g.surah} from={g.from} to={g.to} compact />)}
        <div className="rq-seg">{(['good', 'hard', 'forgot'] as Rating[]).map(r => <button key={r} aria-pressed={surahRatings[x.surah] === r} onClick={() => setSurahRatings(v => ({ ...v, [x.surah]: r }))}>{RATING_LABELS_AR[r]}</button>)}</div>
      </div>)}
      <button className="rq-btn rq-btn--primary" disabled={busy || !ratedCount} onClick={async () => { if (await commit({ memorized: [], ratings, surahRatings })) { setRatings({}); setSurahRatings({}); } }}>
        {busy ? 'جارٍ الحفظ…' : `حفظ المراجعة (${arNum(ratedCount)}/${arNum(reviewTotal)})`}</button>
    </Card>}
    {!unit && !reviewTotal && <Card title="انتهى ورد اليوم"><p>بارك الله فيك. استمع إلى ما حفظته متى شئت من «المصحف».</p><button className="rq-btn rq-btn--primary" onClick={close}>العودة للرئيسية</button></Card>}
  </>;
}

// ─────────────── Mushaf ───────────────
export function Mushaf() {
  const st = useStore(); const p = usePlayer(); const r = reciterById(st.prefs.reciterId);
  const page = st.prefs.lastPage; const setPage = (n: number) => st.setPrefs({ lastPage: Math.min(TOTAL_PAGES, Math.max(1, n)) });
  const ayahs = getPage(page); const segs = pageSegments(page);
  const playFrom = (s: number, a: number, wholeSurah = false) => {
    if (!st.canListen) return;
    const to = wholeSurah ? SURAH_AYAH_COUNTS[s - 1] : segs.find(x => x.surah === s)!.to;
    p.play(buildPlaylist(r, { surah: s, from: a, to, repeatEach: 1 }), `${surahName(s)} ${a}-${to}`);
  };
  return <Card title={`صفحة ${arNum(page)} · سورة ${surahName(ayahs[0].surah)}`} aside={<span className="rq-small">الجزء {arNum(juzOfAyahId(ayahs[0].id))}</span>}>
    <div className="rq-row">
      <button className="rq-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>→ السابقة</button>
      <select aria-label="السورة" value="" onChange={e => setPage(firstPageOfSurah(Number(e.target.value)))}><option value="">انتقل إلى سورة…</option>{surahs().map(x => <option key={x.n} value={x.n}>{arNum(x.n)}. {x.name}</option>)}</select>
      <button className="rq-btn" disabled={page >= TOTAL_PAGES} onClick={() => setPage(page + 1)}>التالية ←</button>
      {st.canListen && <><button className="rq-btn rq-btn--primary" onClick={() => playFrom(segs[0].surah, segs[0].from)}>▶ استمع للصفحة</button>
      <button className="rq-btn" onClick={() => playFrom(segs[0].surah, 1, true)}>▶ السورة كاملة</button></>}
      {p.state.status !== 'idle' && <button className="rq-btn" onClick={p.toggle}>{p.state.status === 'playing' ? '❚❚' : '▶'}</button>}
      {p.state.status !== 'idle' && <button className="rq-btn rq-btn--ghost" onClick={p.stop}>■</button>}
    </div>
    {p.errorText && <div className="rq-row"><p className="rq-error">{p.errorText}</p><button className="rq-btn" onClick={p.retry}>إعادة المحاولة</button></div>}
    {segs.map(x => <div key={x.surah}>{x.from === 1 && <h3 style={{ textAlign: 'center', color: 'var(--rafiq-green)' }}>سورة {surahName(x.surah)}</h3>}<Passage {...x} onAyah={a => playFrom(x.surah, a)} /></div>)}
    {st.canListen ? <p className="rq-small">اضغط على أي آية للاستماع منها. {attributionAr(r)}</p> : <p className="rq-note" data-testid="audio-restricted">{AUDIO_RESTRICTED_AR}</p>}
  </Card>;
}

// ─────────────── Progress ───────────────
export function Progress({ openPage }: { openPage: (p: number) => void }) {
  const st = useStore(); const snap = st.snap!; const plan = snap.plan!; const today = localToday();
  const sum = summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today, snap.surahs);
  return <>
    <div className="rq-stats">
      {[[`${arNum(sum.percent)}٪`, 'من الهدف'], [arNum(sum.streak), 'أيام متتالية'], [arNum(sum.memorized), 'صفحات في المراجعة'], [arNum(sum.dueToday), 'مراجعات اليوم']].map(([v, l]) =>
        <div key={l} className="rq-stat"><div className="rq-stat__v">{v}</div><div className="rq-stat__l">{l}</div></div>)}
    </div>
    <p className="rq-note">هذا تقدّم تسجّله أنت (تقييم ذاتي)، وليس تقييمًا من معلم.</p>
    {plan.unit === 'ayah' ? <Card title="السور"><ul className="rq-list">{goalSurahsInOrder(plan).map(n => {
      const d = effectiveSurahDone(n, snap.surahs, snap.progress), tot = SURAH_AYAH_COUNTS[n - 1];
      return <li key={n} onClick={() => openPage(firstPageOfSurah(n))} style={{ cursor: 'pointer' }}><div style={{ flex: 1 }}><div className="rq-list__t">{surahName(n)}</div>{d > 0 && d < tot && <Bar v={d / tot} />}</div>
        {d === tot ? <Pill tone="green">✓ محفوظة</Pill> : d > 0 ? <Pill tone="gold">{arNum(d)}/{arNum(tot)}</Pill> : <span className="rq-small">{arNum(tot)} آية</span>}</li>;
    })}</ul></Card>
      : <Card title="خريطة الصفحات"><div className="rq-pagegrid">{[...goalPagesInOrder(plan)].sort((a, b) => a - b).map(p => {
        const x = snap.progress[p];
        return <button key={p} onClick={() => openPage(p)} style={{ background: x ? ['#D8EADD', '#B7D8C1', '#8FC2A0', '#3F8A5F'][Math.min(3, x.stage)] : undefined, color: x && x.stage >= 2 ? '#fff' : undefined }}>{arNum(p)}</button>;
      })}</div></Card>}
    <Card title="آخر الأيام">{snap.sessions.length === 0 ? <p className="rq-muted">لم تسجّل شيئًا بعد.</p> : <ul className="rq-list">{snap.sessions.slice(0, 10).map(x => <li key={x.id}><div>
      <div className="rq-list__t">{x.date} · {x.client === 'android' ? 'أندرويد' : 'ويب'}</div>
      <div className="rq-list__s">{[...(x.newAyahs ?? []).map(a => `حفظ ${segLabel(a)}`), ...(x.newPages.length && !(x.newAyahs ?? []).length ? [`حفظ صفحة ${x.newPages.map(arNum).join('، ')}`] : []),
        ...(Object.keys(x.ratings).length ? [`مراجعة: ${Object.entries(x.ratings).map(([p, r]) => `${arNum(p)} (${RATING_LABELS_AR[r as Rating] ?? r})`).join('، ')}`] : []),
        ...(Object.keys(x.surahRatings ?? {}).length ? [`مراجعة سور: ${Object.entries(x.surahRatings ?? {}).map(([n, r]) => `${surahName(Number(n))} (${RATING_LABELS_AR[r as Rating] ?? r})`).join('، ')}`] : [])].join(' · ') || '—'}</div>
    </div></li>)}</ul>}</Card>
  </>;
}

// ─────────────── Goal (onboarding + editor) ───────────────
const GOALS: { id: string; label: string; sub: string; plan: Partial<MemorizationPlan> }[] = [
  { id: 'amma', label: 'جزء عمّ', sub: 'من سورة الناس إلى النبأ', plan: { unit: 'ayah', scope: { fromPage: 582, toPage: 604 }, direction: 'backward' } },
  { id: 'tabarak', label: 'جزء تبارك', sub: 'من الملك إلى المرسلات', plan: { unit: 'ayah', scope: { fromPage: 562, toPage: 581 }, direction: 'forward' } },
  { id: 'baqarah', label: 'سورة البقرة', sub: '٢٨٦ آية', plan: { unit: 'ayah', scope: { fromPage: 2, toPage: 49 }, direction: 'forward' } },
  { id: 'all', label: 'القرآن كاملًا', sub: 'صفحة بصفحة من البداية', plan: { unit: 'page', scope: { fromPage: 1, toPage: 604 }, direction: 'forward' } },
];
const goalId = (p: MemorizationPlan) => GOALS.find(g => g.plan.scope!.fromPage === p.scope.fromPage && g.plan.scope!.toPage === p.scope.toPage && g.plan.direction === p.direction)?.id;
function PlanFields({ plan, set }: { plan: MemorizationPlan; set: (p: Partial<MemorizationPlan>) => void }) {
  return <>
    <div className="rq-choice">{GOALS.map(g => <button key={g.id} aria-pressed={goalId(plan) === g.id} onClick={() => set(g.plan)}><strong>{g.label}</strong> — <span className="rq-small">{g.sub}</span></button>)}</div>
    <div className="rq-row"><span className="rq-small">كل يوم:</span><div className="rq-seg">{plan.unit === 'ayah'
      ? [3, 5, 7, 10].map(n => <button key={n} aria-pressed={plan.newAyahsPerDay === n} onClick={() => set({ newAyahsPerDay: n })}>{arNum(n)} آيات</button>)
      : [1, 2].map(n => <button key={n} aria-pressed={plan.newPagesPerDay === n} onClick={() => set({ newPagesPerDay: n })}>{n === 1 ? 'صفحة' : 'صفحتان'}</button>)}</div></div>
    <div className="rq-row"><span className="rq-small">أيام الحفظ:</span><div className="rq-days">{WEEKDAYS_AR.map((d, i) => <label key={d} className="rq-check"><input type="checkbox" checked={plan.studyDays.includes(i)}
      onChange={() => set({ studyDays: plan.studyDays.includes(i) ? plan.studyDays.filter(x => x !== i) : [...plan.studyDays, i].sort() })} />{d}</label>)}</div></div>
    {validatePlan(plan).map(e => <p key={e} className="rq-error">{e}</p>)}
  </>;
}
export function Onboarding({ haveAccount }: { haveAccount?: () => void }) {
  const st = useStore(); const player = usePlayer();
  const [step, setStep] = useState(0);
  const [plan, setPlan] = useState<MemorizationPlan>(() => defaultPlan(localToday(), { ...GOALS[0].plan, newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6] }));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const set = (p: Partial<MemorizationPlan>) => setPlan(x => ({ ...x, ...p }));
  return <Card>
    {step === 0 && <div className="rq-stack"><h1>أهلًا بك في رفيق</h1>
      <p>كل يوم: تستمع إلى آيات قليلة بصوت قارئ متقن، تحفظها، تسمّعها لنفسك وتسجّل تلاوتك إن شئت، ثم تراجع ما حفظته في وقته.</p>
      <p className="rq-small">لا تحتاج حسابًا للبدء؛ تقدّمك يبقى في هذا المتصفح، ويمكنك حفظه في حساب لاحقًا.</p>
      <div className="rq-row"><button className="rq-btn rq-btn--primary" onClick={() => setStep(1)}>لنبدأ</button>{haveAccount && <button className="rq-btn rq-btn--ghost" onClick={haveAccount}>لدي حساب بالفعل</button>}</div></div>}
    {step === 1 && <div className="rq-stack"><h2>ماذا تريد أن تحفظ؟ وكم كل يوم؟</h2><PlanFields plan={plan} set={set} />
      <div className="rq-row"><button className="rq-btn" onClick={() => setStep(0)}>→ رجوع</button><button className="rq-btn rq-btn--primary" disabled={validatePlan(plan).length > 0} onClick={() => setStep(2)}>التالي</button></div></div>}
    {step === 2 && <div className="rq-stack"><h2>اختر القارئ</h2><Reciters /><Msg m={msg} />
      <div className="rq-row"><button className="rq-btn" onClick={() => setStep(1)}>→ رجوع</button><button className="rq-btn rq-btn--primary" onClick={async () => {
        try { player.stop(); await st.repo.savePlan(st.uid, plan); st.setPrefs({ onboarded: true, lastPage: plan.scope.fromPage }); await st.reload(); } catch (e) { setMsg({ ok: false, t: errorAr(e) }); }
      }}>ابدأ رحلتي</button></div></div>}
  </Card>;
}
function Reciters() {
  const st = useStore(); const p = usePlayer();
  if (!availableReciters().length) return <p className="rq-muted">التلاوات غير متاحة في هذا الإصدار بعد.</p>;
  return <div className="rq-choice">{availableReciters().map(r => <div key={r.id} className="rq-row">
    <button style={{ flex: 1 }} aria-pressed={st.prefs.reciterId === r.id} onClick={() => st.setPrefs({ reciterId: r.id })}><strong>{r.nameAr}</strong> — {r.styleAr} {r.country === 'EG' && <Pill tone="gold">مصر</Pill>}{r.noteAr && <div className="rq-small">{r.noteAr}</div>}</button>
    {st.canListen && <button className="rq-btn rq-btn--ghost" onClick={() => { st.setPrefs({ reciterId: r.id }); p.play(buildPlaylist(r, { surah: 1, from: 1, to: 2 }), `sample-${r.id}`); }}>▶ عيّنة</button>}
  </div>)}</div>;
}

// ─────────────── More ───────────────
export type Sub = null | 'sync' | 'delete' | 'account' | 'reciter' | 'goal' | 'inventory' | 'tajweed' | 'about';
export function More({ sub, setSub }: { sub: Sub; setSub: (s: Sub) => void }) {
  const st = useStore();
  const back = <button className="rq-btn rq-btn--ghost" style={{ justifySelf: 'start' }} onClick={() => setSub(null)}>→ رجوع</button>;
  if (sub === 'account') return <>{back}<Account /></>;
  if (sub === 'sync') return <>{back}<SyncPanel /></>;
  if (sub === 'delete') return <>{back}<DeleteAccountPanel /></>;
  if (sub === 'reciter') return <>{back}<Card title="القارئ"><Reciters /></Card></>;
  if (sub === 'goal') return <>{back}<GoalEditor /></>;
  if (sub === 'inventory') return <>{back}<Inventory /></>;
  if (sub === 'tajweed') return <>{back}<Tajweed /></>;
  if (sub === 'about') return <>{back}<About /></>;
  const r = reciterById(st.prefs.reciterId);
  const items: [Sub, string, string][] = [
    ['account', st.account.kind === 'account' ? 'حسابي والمزامنة' : 'احفظ تقدّمك في حساب', st.account.kind === 'account' ? st.account.email ?? '' : 'اختياري — للمزامنة مع أندرويد'],
    ['reciter', 'القارئ', `${r.nameAr} — ${r.styleAr}`], ['goal', 'هدف الحفظ', 'السور، المقدار اليومي، أيام الحفظ'],
    ['inventory', 'ما أحفظه من قبل', 'أضف سورًا تحفظها لتدخل في المراجعة'], ['tajweed', 'التجويد', 'قريبًا بعد مراجعة المعلمين'], ['about', 'عن رفيق', 'المصادر والحقوق والخصوصية'],
  ];
  if (st.account.kind === 'account' || st.pendingDeletion)
    items.push(['delete', 'حذف الحساب', st.pendingDeletion ? 'لم يكتمل حذف سابق — أكمله' : 'يحذف حسابك وكل بياناته نهائيًا']);
  if (st.account.kind === 'account' && (st.pendingSync > 0 || st.conflicts.length > 0))
    items.unshift(['sync', 'المزامنة', st.conflicts.length ? `${arNum(st.conflicts.length)} جلسة بانتظار قرارك` : `${arNum(st.pendingSync)} جلسة بانتظار الاتصال`]);
  return <Card><ul className="rq-list">{items.map(([id, t, s]) => <li key={String(id)} onClick={() => setSub(id)} style={{ cursor: 'pointer' }}><div><div className="rq-list__t">{t}</div><div className="rq-list__s">{s}</div></div><span>←</span></li>)}</ul></Card>;
}
export function Account() {
  const st = useStore();
  const [mode, setMode] = useState<'up' | 'in'>('up'); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok?: string) => { setBusy(true); setMsg(null); try { await fn(); if (ok) setMsg({ ok: true, t: ok }); } catch (e) { setMsg({ ok: false, t: errorAr(e) }); } finally { setBusy(false); } };
  if (!st.canSync) return <Card title="الحساب"><p className="rq-note">هذه المعاينة تعمل في المتصفح فقط دون مزامنة.</p></Card>;
  if (st.account.kind === 'account') return <Card title="حسابي">
    <p>{st.account.email}</p>
    {st.lastImport && <p className="rq-success">نُقل تقدّمك من هذا المتصفح إلى حسابك: {arNum(st.lastImport.surahs)} سورة و{arNum(st.lastImport.pages)} صفحة{st.lastImport.plan ? ' وهدف الحفظ' : ''}. لم يُستبدل شيء كان في حسابك.</p>}
    <label>اسمك<input value={name || st.account.displayName || ''} onChange={e => setName(e.target.value)} maxLength={80} /></label>
    <div className="rq-row"><button className="rq-btn" disabled={busy || !name.trim()} onClick={() => void run(() => st.saveName(name), 'تم حفظ الاسم.')}>حفظ الاسم</button>
      <button className="rq-btn rq-btn--ghost" onClick={() => void st.signOut()}>تسجيل الخروج</button></div>
    <Msg m={msg} /><p className="rq-small">تقدّمك متزامن مع تطبيق أندرويد. التسجيلات الصوتية لا تُرفع أبدًا.</p>
  </Card>;
  return <Card title="احفظ تقدّمك في حساب">
    <p>عند إنشاء حساب أو الدخول، يُنقل تقدّمك من هذا المتصفح إلى حسابك دون حذف شيء أو استبدال ما في حسابك.</p>
    <div className="rq-seg"><button aria-pressed={mode === 'up'} onClick={() => setMode('up')}>حساب جديد</button><button aria-pressed={mode === 'in'} onClick={() => setMode('in')}>لدي حساب</button></div>
    <form className="rq-form" onSubmit={e => { e.preventDefault(); void run(() => (mode === 'in' ? st.signIn(email, pw) : st.signUp(email, pw, name))); }}>
      {mode === 'up' && <label>اسمك<input value={name} onChange={e => setName(e.target.value)} maxLength={80} /></label>}
      <label>البريد<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
      <label>كلمة المرور<input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={mode === 'up' ? 8 : 1} value={pw} onChange={e => setPw(e.target.value)} required /></label>
      <button className="rq-btn rq-btn--primary" disabled={busy}>{mode === 'in' ? 'دخول' : 'إنشاء حساب'}</button>
      {mode === 'in' && <button type="button" className="rq-btn rq-btn--ghost" disabled={busy || !email} onClick={() => void run(() => st.resetPassword(email), 'أُرسل رابط الاستعادة إن كان الحساب موجودًا.')}>نسيت كلمة المرور</button>}
    </form>
    <Msg m={msg} /><p className="rq-small">نسخة تجريبية: استخدم بيانات اختبار فقط.</p>
  </Card>;
}
function GoalEditor() {
  const st = useStore(); const [plan, setPlan] = useState<MemorizationPlan>(st.snap!.plan!); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const set = (p: Partial<MemorizationPlan>) => setPlan(x => ({ ...x, ...p }));
  return <Card title="هدف الحفظ"><div className="rq-stack"><PlanFields plan={plan} set={set} />
    <div className="rq-seg"><button aria-pressed={plan.unit === 'ayah'} onClick={() => set({ unit: 'ayah' })}>بالآيات</button><button aria-pressed={plan.unit === 'page'} onClick={() => set({ unit: 'page' })}>بالصفحات</button></div>
    <details><summary className="rq-small">إعدادات متقدمة (مؤقتة وقابلة للتغيير)</summary><div className="rq-stack">
      <label>أيام الربط<input type="number" min={0} max={30} value={plan.review.recentDays} onChange={e => setPlan(x => ({ ...x, review: { ...x.review, recentDays: Number(e.target.value) } }))} /></label>
      <label>أقصى مراجعة يوميًا (صفحات)<input type="number" min={1} max={40} value={plan.review.maxReviewPerDay} onChange={e => setPlan(x => ({ ...x, review: { ...x.review, maxReviewPerDay: Number(e.target.value) } }))} /></label>
      <div className="rq-seg"><button aria-pressed={plan.review.farMethod === 'spaced'} onClick={() => setPlan(x => ({ ...x, review: { ...x.review, farMethod: 'spaced' } }))}>مراجعة متباعدة</button><button aria-pressed={plan.review.farMethod === 'cycle'} onClick={() => setPlan(x => ({ ...x, review: { ...x.review, farMethod: 'cycle' } }))}>دورة ثابتة</button></div>
    </div></details>
    <Msg m={msg} />
    <button className="rq-btn rq-btn--primary" disabled={validatePlan(plan).length > 0} onClick={async () => { try { await st.repo.savePlan(st.uid, plan); await st.reload(); setMsg({ ok: true, t: 'تم الحفظ. تقدّمك السابق محفوظ كما هو.' }); } catch (e) { setMsg({ ok: false, t: errorAr(e) }); } }}>حفظ</button>
  </div></Card>;
}
function Inventory() {
  const st = useStore(); const snap = st.snap!; const [sel, setSel] = useState<Set<number>>(new Set()); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [busy, setBusy] = useState(false);
  const cover = useMemo(() => pagesCoveredBySurahs(sel), [sel]); const toAdd = cover.full.filter(p => !snap.progress[p]);
  const toggle = (n: number) => setSel(x => { const y = new Set(x); if (y.has(n)) y.delete(n); else y.add(n); return y; });
  return <Card title="ما تحفظه من قبل" aside={<Pill>تصريح ذاتي</Pill>}>
    <p>اختر السور التي تحفظها جيدًا. ستدخل في المراجعة تدريجيًا من الغد.</p>
    <div className="rq-row"><button className="rq-btn" onClick={() => setSel(new Set([...sel, ...Array.from({ length: 37 }, (_, i) => 78 + i)]))}>جزء عمّ</button><button className="rq-btn rq-btn--ghost" onClick={() => setSel(new Set())}>مسح</button></div>
    <div className="rq-days">{surahs().map(x => <label key={x.n} className="rq-check"><input type="checkbox" checked={sel.has(x.n)} onChange={() => toggle(x.n)} />{arNum(x.n)} {x.name}</label>)}</div>
    <Msg m={msg} />
    <button className="rq-btn rq-btn--primary" disabled={busy || !toAdd.length} onClick={async () => {
      setBusy(true); try { const n = await st.repo.addInventory(st.uid, snap, toAdd, localToday()); setMsg({ ok: true, t: `أُضيفت ${arNum(n)} صفحة.` }); setSel(new Set()); await st.reload(); } catch (e) { setMsg({ ok: false, t: errorAr(e) }); } finally { setBusy(false); }
    }}>أضف ({arNum(toAdd.length)} صفحة)</button>
  </Card>;
}
function Tajweed() {
  const v = learnerVisibleLessons();
  return <Card title="التجويد">{v.length === 0 ? <>
    <p className="rq-note">دروس التجويد قيد المراجعة من معلم مؤهل، وستُتاح هنا بعد اعتمادها. لا نعرض محتوى تعليميًا غير مراجَع.</p>
    <ul className="rq-list">{TAJWEED_LESSONS.map(l => <li key={l.id}><span>🔒 {l.titleAr}</span><Pill>قيد المراجعة</Pill></li>)}</ul>
  </> : v.map(l => <div key={l.id}><h3>{l.titleAr}</h3><p>{l.introAr}</p>{l.rules.map(r => <p key={r.id}><strong>{r.nameAr}:</strong> {r.definitionAr}</p>)}<p className="rq-small">راجعه: {l.review.reviewer} ({l.review.qualification})</p></div>)}
    <p className="rq-small">لا يقيّم رفيق التجويد آليًا.</p></Card>;
}
function About() {
  return <Card title="عن رفيق"><div className="rq-stack">
    <p>رفيق من Tech Bokra: رفيقك اليومي في حفظ القرآن ومراجعته — استمع، احفظ، سمّع لنفسك، راجع.</p>
    <p className="rq-small"><strong>نص المصحف:</strong> رواية حفص، مصحف المدينة (مجمع الملك فهد عبر quranenc.com، CC BY-SA 4.0)، مُتحقق منه آليًا. يُعرض دون تغيير، مع تحويل عرض موثّق لعلامات التنوين المفتوح فقط.</p>
    <p className="rq-small"><strong>التلاوات:</strong> تُبث آية آية من {AUDIO_HOST_CREDIT['quran-foundation']} و{AUDIO_HOST_CREDIT.everyayah}، وحقوقها لأصحابها؛ للاستماع الشخصي والتعليمي دون مقابل مع ذكر القارئ والمصدر.</p>
    <p className="rq-small"><strong>الخطوط:</strong> Amiri Quran و IBM Plex Sans Arabic (SIL Open Font License 1.1). الشعار تصميم أصلي لرفيق.</p>
    <p className="rq-small"><strong>الخصوصية:</strong> بدون حساب يبقى كل شيء في متصفحك. مع حساب يُحفظ تقدّمك فقط. التسجيلات الصوتية لا تُحفظ على الويب ولا تُرفع. لا يوجد تقييم آلي للتلاوة أو التجويد.</p>
  </div></Card>;
}


/** Shown after sign-in when this browser holds guest progress the account lacks. Nothing moves without explicit confirmation. */
export function ImportOffer() {
  const st = useStore();
  const [err, setErr] = useState<string | null>(null);
  const o = st.importOffer;
  if (!o) return null;
  const parts = [o.surahsToAdd ? `${arNum(o.surahsToAdd)} سورة` : '', o.pagesToAdd ? `${arNum(o.pagesToAdd)} صفحة` : '', o.planWillBeAdded ? 'هدف الحفظ' : ''].filter(Boolean);
  const kept = o.surahsAlreadyInAccount + o.pagesAlreadyInAccount;
  return <section className="rq-card" data-testid="import-offer" aria-live="polite">
    <div className="rq-card__head"><h2>تقدّم محفوظ في هذا المتصفح</h2></div>
    {o.resume && <p className="rq-muted">لم يكتمل نقلٌ سابق إلى هذا الحساب (ربما انقطع الاتصال). لم يُفقد شيء، ويمكنك إكماله الآن.</p>}
    <p>في هذا المتصفح تقدّم سُجّل قبل الدخول: {parts.join(' و')}. هل تريد نقله إلى هذا الحساب{st.account.kind === 'account' && st.account.email ? <> (<bdi>{st.account.email}</bdi>)</> : ''}؟</p>
    {kept > 0 && <p className="rq-muted">{arNum(kept)} عنصرًا موجودة في حسابك من قبل وستبقى كما هي دون استبدال.</p>}
    {o.accountHasPlan && <p className="rq-muted">هدف الحفظ الموجود في حسابك يبقى كما هو.</p>}
    <p className="rq-muted">بعد النقل يُحفظ التقدّم في الحساب ويُفرَّغ وضع الضيف في هذا المتصفح، فلا يُعرض لحساب آخر.</p>
    {err && <p className="rq-error">{err}</p>}
    <div className="rq-row">
      <button className="rq-btn rq-btn--primary" data-testid="import-confirm" disabled={st.importing}
        onClick={async () => { setErr(null); try { await st.confirmImport(); } catch { setErr('لم يكتمل النقل. لم يتغيّر شيء في حسابك، ويمكنك المحاولة مجددًا.'); } }}>{st.importing ? 'جارٍ النقل…' : o.resume ? 'إكمال النقل' : 'نقل إلى حسابي'}</button>
      <button className="rq-btn rq-btn--ghost" data-testid="import-decline" disabled={st.importing} onClick={st.declineImport}>احتفظ به في هذا المتصفح فقط</button>
    </div>
  </section>;
}


/** v0.4.0: sessions saved offline in this browser; conflicts wait for the learner's decision. */
function SyncPanel() {
  const st = useStore();
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, done: string) => { setBusy(true); setMsg(null); try { await f(); setMsg(done); } catch { setMsg('تعذّر الاتصال الآن. لم يتغيّر شيء.'); } finally { setBusy(false); } };
  return <div className="rq-stack" data-testid="sync-panel">
    <Card title="المزامنة"><p>{st.pendingSync ? `${arNum(st.pendingSync)} جلسة محفوظة في هذا المتصفح وستُرفع تلقائيًا عند الاتصال.` : 'لا توجد جلسات بانتظار الاتصال.'}</p>
      {st.pendingSync > 0 && <button className="rq-btn" disabled={busy} onClick={() => void run(st.syncNow, 'تمت المحاولة.')}>حاول الرفع الآن</button>}</Card>
    {st.conflicts.map(x => <Card key={x.sessionId} title={`جلسة ${x.date}`}>
      <p>{x.conflict || 'تعذّر حفظ هذه الجلسة كما هي.'}</p><p className="rq-muted">لم يُحذف شيء. اختر ما تريد:</p>
      <div className="rq-row">
        <button className="rq-btn rq-btn--primary" disabled={busy} onClick={() => void run(async () => { const r = await st.applyCompatible(x.sessionId); if (!r.applied) throw new Error('none'); }, 'حُفظ ما زال ينطبق من هذه الجلسة.')}>احفظ ما زال ممكنًا</button>
        <button className="rq-btn" disabled={busy} onClick={() => void run(() => st.retryConflict(x.sessionId), 'تمت المحاولة.')}>أعد المحاولة</button>
        <button className="rq-btn rq-btn--ghost" disabled={busy} onClick={() => void run(() => st.discardConflict(x.sessionId), 'حُذفت الجلسة من هذا المتصفح.')}>تجاهل هذه الجلسة</button>
      </div></Card>)}
    {msg && <p className="rq-note">{msg}</p>}
  </div>;
}


/** Public deletion route (#delete-account): sign in first, then the same verified, resumable deletion. */
export function DeleteAccountPage({ close }: { close: () => void }) {
  const st = useStore();
  return <div className="rq-stack" data-testid="delete-page">
    <button className="rq-btn rq-btn--ghost" style={{ justifySelf: 'start' }} onClick={close}>→ رجوع</button>
    <h1>حذف حساب رفيق</h1>
    {st.account.kind !== 'account' && !st.pendingDeletion
      ? <><p>لحذف حسابك سجّل الدخول به أولًا؛ هذا يثبت أنه حسابك. إن نسيت كلمة المرور فاستعدها من نموذج الدخول.</p><Account /></>
      : <DeleteAccountPanel />}
  </div>;
}

/** v0.4.0 web: verified, resumable account deletion (same core workflow as Android). */
function DeleteAccountPanel() {
  const st = useStore();
  const [pw, setPw] = useState(''); const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false); const [step, setStep] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const resuming = !!st.pendingDeletion; const authGone = st.pendingDeletion?.step === 'local';
  const unsynced = st.pendingSync + st.conflicts.length;
  const run = async () => {
    setBusy(true); setMsg(null);
    try { await st.deleteAccount(authGone ? undefined : pw, s => setStep(DELETION_STEP_AR[s])); setMsg({ ok: true, t: 'حُذف حسابك وكل بياناته. يمكنك متابعة استخدام رفيق دون حساب.' }); }
    catch (e) {
      const code = (e as { code?: string }).code;
      setMsg({ ok: false, t: code === 'wrong-password' ? 'كلمة المرور غير صحيحة. لم يُحذف شيء.'
        : code === 'wrong-account' || code === 'not-signed-in' ? 'سجّل الدخول إلى الحساب المراد حذفه ثم أكمل.'
        : 'توقّف الحذف قبل أن يكتمل (ربما انقطع الاتصال). ما حُذف لن يعود، ويمكنك الإكمال الآن أو لاحقًا.' });
    } finally { setBusy(false); }
  };
  if (msg?.ok) return <Card title="تم الحذف"><p data-testid="delete-done">{msg.t}</p></Card>;
  return <div className="rq-stack" data-testid="delete-panel">
    <Card title={resuming ? 'إكمال حذف الحساب' : 'حذف الحساب نهائيًا'}>
      <p>سيُحذف نهائيًا ولا يمكن التراجع:</p>
      <ul>
        <li>خطتك، وتقدّمك في الصفحات والسور، وسجل جلساتك وأيامك على خوادم رفيق.</li>
        <li>الحساب نفسه (البريد وكلمة المرور).</li>
        <li>ما في هذا المتصفح لهذا الحساب: النسخة المحفوظة دون اتصال، والجلسات غير المرفوعة، والتسجيلات المؤقتة، وأي تقدّم نُقل إليه من وضع الضيف.</li>
      </ul>
      {unsynced > 0 && <p className="rq-error">لديك {arNum(unsynced)} جلسة لم تُرفع بعد، وستُحذف أيضًا.</p>}
      <p className="rq-muted">تقدّمك في وضع الضيف في هذا المتصفح لا يتأثر.</p>
    </Card>
    {busy && step && <p className="rq-note">جارٍ: {step}…</p>}
    {!authGone && <Card title="تأكيد هويتك">
      <label className="rq-field">كلمة المرور<input data-testid="delete-password" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
      {!resuming && <label className="rq-field">اكتب «احذف» للتأكيد<input data-testid="delete-confirm" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>}
    </Card>}
    {msg && <p className="rq-error" role="alert">{msg.t}</p>}
    <button className="rq-btn rq-btn--primary" data-testid="delete-run" disabled={busy || (!authGone && !pw) || (!resuming && confirm.trim() !== 'احذف')} onClick={() => void run()}>
      {busy ? 'جارٍ الحذف…' : resuming ? 'أكمل الحذف' : 'احذف حسابي نهائيًا'}</button>
  </div>;
}
