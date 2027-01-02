import React, { useMemo, useState } from 'react';
import { SimilarCard } from './similar';
import {
  HIDE_LEVEL_AR, DEVELOPER_MESSAGE_AR, MAHYAY_APP, hijriLabel, weekdayLabel, PLAN_GOALS_AR, SCOPE_KIND_AR, scopeChoicePlan, scopeChoiceRanges, scopeChoiceValid, choiceOfPlan, pagesInChoice, reviseRoundDays, cleanPlan, type PlanGoal, type ScopeChoice,
  maskAyahWords, APP_DEDICATION_AR, CONTENT_SOURCES_AR, segmentCue, passagePlaylist,
  ayahRangeFromSurah, exactCoverage, ledgerEvidence, unionAyahRanges, countAyahRanges, inventoryRangeFromInput, normalizeAyahRanges, rangesToSurahSegments, subtractAyahRanges, TOTAL_AYAH_IDS, type AyahIdRange, type SurahAyahRange,
  attributionAr, AUDIO_HOST_CREDIT, AUDIO_RESTRICTED_AR, buildDailyTasks, buildExtraMemorizationTasks, buildPlaylist, defaultPlan, effectiveSurahDone, goalPagesInOrder, goalSurahsInOrder,
  localToday, newSessionId, RATING_LABELS_AR, availableReciters, reciterById, SURAH_AYAH_COUNTS, summarize,
  validatePlan, WEEKDAYS_AR, CATCH_UP_AR, planFinishFromLedger, type CatchUp, type AyahSegment, type MemorizationPlan, type Rating, type SessionInput,
} from '@rafiq/core';
import { firstPageOfSurah, juzPages, withPauseMarks, getAyah, getPage, juzOfAyahId, pageLabel, pagesCoveredBySurahs, surahs, toDisplayText, TOTAL_PAGES } from '@rafiq/quran-text';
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
export function Passage({ surah, from, to, hidden, onAyah, hideLevel = 0, noNumbers }: { surah: number; from: number; to: number; hidden?: boolean; onAyah?: (a: number) => void; hideLevel?: number; /** quizzes: no ayah numbers until answered */ noNumbers?: boolean }) {
  const p = usePlayer();
  const on = p.item && (p.state.status === 'playing' || p.state.status === 'loading') ? p.item : null;
  if (hidden) return <div className="rq-passage rq-passage--hidden">النص مخفي — تلُ من حفظك ﴿{arNum(from)}–{arNum(to)}﴾</div>;
  const items = []; for (let a = from; a <= to; a++) items.push(a);
  return <div className="rq-passage" lang="ar">
    {!noNumbers && from === 1 && surah !== 1 && surah !== 9 && <div className="rq-passage__basmala">{toDisplayText(getAyah(1, 1).text)}</div>}
    {items.map(a => <span key={a} className={`ayah${on && on.kind === 'ayah' && on.surah === surah && on.ayah === a ? ' on' : ''}`} onClick={onAyah ? () => onAyah(a) : undefined} role={onAyah?'button':undefined} tabIndex={onAyah?0:undefined} aria-label={onAyah?'اختيار الآية '+arNum(a):undefined} onKeyDown={onAyah?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onAyah(a);}}:undefined} style={onAyah?{cursor:'pointer'}:undefined}>
      {hideLevel > 0 ? maskAyahWords(getAyah(surah, a).text, hideLevel).map(w => w.hidden ? '﹏﹏' : toDisplayText(w.text)).join(' ') : toDisplayText(withPauseMarks(getAyah(surah, a)))}{noNumbers ? <span className="no"> ۝ </span> : <span className="no">﴿{arNum(a)}﴾</span>}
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
        <span className="rq-small">سرعة التلاوة:</span>
        <div className="rq-seg">{[0.75, 1, 1.25].map(n => <button key={n} aria-pressed={(st.prefs.rate ?? 1) === n} onClick={() => st.setPrefs({ rate: n })}>{n === 1 ? 'عادية' : n < 1 ? 'أبطأ' : 'أسرع'}</button>)}</div>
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
export function Home({ start }: { start: (extra?: boolean) => void }) {
  const st = useStore(); const snap = st.snap!; const plan = snap.plan!; const today = localToday();
  const t = useMemo(() => buildDailyTasks(plan, snap.progress, today, snap.surahs), [plan, snap, today]);
  const sum = summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today, snap.surahs);
  const ayahMode = plan.unit === 'ayah';
  const reviewCount = t.recentReview.length + t.farReview.length + t.surahReview.length;
  const newCount = ayahMode ? t.newAyahs.reduce((n, x) => n + x.to - x.from + 1, 0) : t.newPages.length;
  const cur = t.currentSurah; const curDone = cur ? effectiveSurahDone(cur, snap.surahs, snap.progress) : 0;
  const name = st.account.kind === 'account' ? st.account.displayName : null;
  const extra = buildExtraMemorizationTasks(plan, snap.progress, today, snap.surahs);
  const doneSome = t.newAyahsDoneToday + t.newDoneToday + t.reviewDoneToday > 0;
  return <>
    <section className="rq-journey">
      <span>السلام عليكم{name ? `، ${name}` : ''}</span>
      <h1>رحلتك اليوم</h1>
      <div className="flow"><span>١. استمع</span><span>٢. احفظ</span><span>٣. سمّع لنفسك</span><span>٤. راجع</span></div>
      <p>{!t.started ? `تبدأ رحلتك يوم ${plan.startDate}.` : !t.isStudyDay ? 'اليوم يوم راحة في جدولك. يمكنك الاستماع والقراءة متى شئت.'
        : newCount === 0 && reviewCount === 0 && doneSome ? 'أتممت ورد اليوم. بارك الله فيك ✓'
        : `جديد: ${ayahMode ? `${arNum(newCount)} آيات` : `${arNum(newCount)} صفحة`} · مراجعة: ${arNum(reviewCount)}`}</p>
      {t.isStudyDay && (newCount > 0 || reviewCount > 0) && <button className="rq-btn" onClick={() => start()}>{doneSome ? 'أكمل ورد اليوم' : 'ابدأ ورد اليوم'}</button>}
      {(extra.newAyahs.length > 0 || extra.newPages.length > 0) && <button className="rq-btn" onClick={() => start(true)}>حفظ إضافي اختياري</button>}
    </section>
    {t.newAyahs.length > 0 && <Card title="الحفظ الجديد اليوم"><p>{t.newAyahs.map(segLabel).join('، ')}</p><p className="rq-small">حفظت اليوم {arNum(t.newAyahsDoneToday)} من هدف {arNum(t.newAyahTarget)} آية.</p></Card>}
    {t.surahReview.length > 0 && <Card title="ربط ومراجعة ما حفظته"><p>{t.surahReview.map(x => x.segments.map(segLabel).join('، ')).join(' · ')}</p></Card>}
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
export function Session({ close, initialExtra = false }: { close: () => void; initialExtra?: boolean }) {
  const st = useStore(); const player = usePlayer(); const snap = st.snap!; const plan = snap.plan!; const today = localToday();
  const t = useMemo(() => buildDailyTasks(plan, snap.progress, today, snap.surahs), [plan, snap, today]);
  const [extraMode, setExtraMode] = useState(initialExtra);
  const extra = buildExtraMemorizationTasks(plan, snap.progress, today, snap.surahs);
  const offered = extraMode ? extra : t;
  const units: Unit[] = plan.unit === 'ayah' ? offered.newAyahs.map(seg => ({ kind: 'ayahs' as const, seg })) : offered.newPages.map(page => ({ kind: 'page' as const, page }));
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
      setMsg({ ok: true, t: r.duplicate ? 'هذا محفوظ مسبقًا ولم يُكرَّر.' : r.writes!.day.completed ? 'أحسنت! أتممت ورد اليوم ✓' : 'أحسنت! حُفظ تقدّمك.' });
      await st.reload(); window.scrollTo({ top: 0, behavior: 'smooth' }); return true;
    } catch (e) {
      const m = (e as Error)?.message ?? '';
      if (/not due|not a new page|not today|Nothing to save/.test(m)) { setPendingId(null); setMsg({ ok: false, t: 'تغيّر ورد اليوم (ربما من جهاز آخر). حدّثناه لك.' }); await st.reload(); }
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
    {unit ? <Card title={`${extraMode ? 'حفظ إضافي' : 'الجديد'}: ${unit.kind === 'ayahs' ? segLabel(unit.seg) : `صفحة ${arNum(unit.page)} — ${pageLabel(unit.page)}`}`}>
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
        {unit.kind === 'ayahs' && unit.seg.to > unit.seg.from && <div className="rq-row"><span className="rq-small">اختر آخر آية حفظتها فعلًا:</span><div className="rq-seg">
          {Array.from({ length: unit.seg.to - unit.seg.from + 1 }, (_, i) => unit.seg.from + i).map(a => <button key={a} aria-pressed={(upTo ?? unit.seg.to) === a} onClick={() => setUpTo(a)}>{arNum(a)}</button>)}</div></div>}
        {unit.kind === 'ayahs' && <p className="rq-note">سيُحفظ: {segLabel({ ...unit.seg, to: upTo ?? unit.seg.to })}.{(upTo ?? unit.seg.to) < unit.seg.to ? ' ستبقى الآيات التالية في الحفظ الجديد.' : ''}</p>}
        <div className="rq-row">
          <button className="rq-btn rq-btn--primary" disabled={busy} onClick={async () => {
            if (await commit(unit.kind === 'ayahs' ? { extra: extraMode, memorized: [], ratings: {}, ayahs: [{ ...unit.seg, to: upTo ?? unit.seg.to }] } : { extra: extraMode, memorized: [unit.page], ratings: {} })) { setStep(0); setUpTo(null); setExtraMode(false); player.stop(); }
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
    {!unit && !reviewTotal && <Card title="انتهى ورد اليوم"><p>بارك الله فيك. استمع إلى ما حفظته متى شئت من «المصحف».</p>{(extra.newAyahs.length > 0 || extra.newPages.length > 0) && <button className="rq-btn rq-btn--primary" onClick={() => { setExtraMode(true); setStep(0); setUpTo(null); window.scrollTo(0,0); }}>حفظ إضافي اختياري</button>}<button className="rq-btn" onClick={close}>العودة للرئيسية</button></Card>}
  </>;
}

// ─────────────── Mushaf ───────────────
/** 0.7 (Omar): a passage chosen by number, possibly spanning surahs. */
export function PassagePicker({ start, end }: { start: { surah: number; ayah: number }; end: { surah: number; ayah: number } }) {
  const st = useStore(), p = usePlayer();
  const [f, setF] = useState(start), [t, setT] = useState(end);
  const valid = f.ayah >= 1 && f.ayah <= SURAH_AYAH_COUNTS[f.surah - 1] && t.ayah >= 1 && t.ayah <= SURAH_AYAH_COUNTS[t.surah - 1] && f.surah * 1000 + f.ayah <= t.surah * 1000 + t.ayah;
  const pickS = (set: (x: { surah: number; ayah: number }) => void, x: { surah: number; ayah: number }) => <select aria-label="السورة" value={x.surah} onChange={e => set({ surah: Number(e.target.value), ayah: 1 })}>{surahs().map(s => <option key={s.n} value={s.n}>{arNum(s.n)}. {s.name}</option>)}</select>;
  const pickA = (set: (x: { surah: number; ayah: number }) => void, x: { surah: number; ayah: number }) => <input aria-label="الآية" type="number" min={1} max={SURAH_AYAH_COUNTS[x.surah - 1]} value={x.ayah} onChange={e => set({ ...x, ayah: Number(e.target.value) })} style={{ width: '5em' }} />;
  return <div className="rq-stack">
    <div className="rq-row"><span>من</span>{pickS(setF, f)}{pickA(setF, f)}<span>إلى</span>{pickS(setT, t)}{pickA(setT, t)}</div>
    {!valid && <p className="rq-muted">تأكد أن رقم الآية داخل السورة وأن البداية قبل النهاية.</p>}
    <button className="rq-btn rq-btn--primary" data-testid="passage-play" disabled={!valid} onClick={() => p.play(passagePlaylist(reciterById(st.prefs.reciterId), f, t, { repeatEach: st.prefs.repeatEach, repeatRange: st.prefs.repeatRange }), `${surahName(f.surah)} ${f.ayah} – ${surahName(t.surah)} ${t.ayah}`)}>▶ استمع</button>
    <p className="rq-small">تكرار كل آية {arNum(st.prefs.repeatEach)} والمقطع كله {arNum(st.prefs.repeatRange)} (من إعدادات الاستماع).</p>
  </div>;
}
export { Mushaf } from './mushaf';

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
/** Scope as in Mahyay: 'Amma, Tabarak, chosen juz, chosen surahs, or the whole Quran (owner, 2 Jan 2027). */
export function ScopePicker({ value, onChange, kinds = ['amma', 'tabarak', 'juzs', 'surahs', 'all'], direction = true, idp = 'scope' }: { value: ScopeChoice; onChange: (c: ScopeChoice) => void; kinds?: ScopeChoice['kind'][]; direction?: boolean; idp?: string }) {
  const [q, setQ] = useState('');
  const flip = (xs: number[], n: number) => xs.includes(n) ? xs.filter(x => x !== n) : [...xs, n].sort((a, b) => a - b);
  const list = surahs().filter(x => !q.trim() || x.name.includes(q.trim()) || String(x.n) === q.trim());
  return <div className="rq-stack">
    <div className="rq-seg" role="group" aria-label="النطاق">{kinds.map(k => <button key={k} data-testid={`${idp}-${k}`} aria-pressed={value.kind === k} onClick={() => onChange({ ...value, kind: k, direction: undefined })}>{SCOPE_KIND_AR[k]}</button>)}</div>
    {value.kind === 'juzs' && <div className="rq-juzgrid" role="group" aria-label="الأجزاء">{Array.from({ length: 30 }, (_, i) => i + 1).map(j =>
      <button key={j} data-testid={`${idp}-juz-${j}`} aria-pressed={value.juzs.includes(j)} onClick={() => onChange({ ...value, juzs: flip(value.juzs, j) })}>{arNum(j)}</button>)}</div>}
    {value.kind === 'surahs' && <><input placeholder="ابحث عن سورة…" value={q} onChange={e => setQ(e.target.value)} data-testid={`${idp}-search`} />
      <div className="rq-days" style={{ maxHeight: 240, overflow: 'auto' }}>{list.map(x => <label key={x.n} className="rq-check"><input type="checkbox" data-testid={`${idp}-surah-${x.n}`} checked={value.surahs.includes(x.n)} onChange={() => onChange({ ...value, surahs: flip(value.surahs, x.n) })} />{arNum(x.n)} {x.name}</label>)}</div>
      {value.surahs.length > 0 && <p className="rq-small">اخترت {arNum(value.surahs.length)} سورة.</p>}</>}
    {direction && (value.kind === 'juzs' || value.kind === 'surahs') && <div className="rq-row"><span className="rq-small">الترتيب:</span><div className="rq-seg">
      <button aria-pressed={(value.direction ?? 'forward') === 'forward'} onClick={() => onChange({ ...value, direction: 'forward' })}>من الأول</button>
      <button aria-pressed={value.direction === 'backward'} onClick={() => onChange({ ...value, direction: 'backward' })}>من الآخر</button></div></div>}
  </div>;
}
function StudyDays({ plan, set }: { plan: MemorizationPlan; set: (p: Partial<MemorizationPlan>) => void }) {
  return <div className="rq-row"><span className="rq-small">{plan.mode === 'revise' ? 'أيام التعهّد:' : 'أيام الحفظ:'}</span><div className="rq-days">{WEEKDAYS_AR.map((d, i) => <label key={d} className="rq-check"><input type="checkbox" checked={plan.studyDays.includes(i)}
    onChange={() => set({ studyDays: plan.studyDays.includes(i) ? plan.studyDays.filter(x => x !== i) : [...plan.studyDays, i].sort() })} />{d}</label>)}</div></div>;
}
function PlanFields({ plan, set, choice, setChoice }: { plan: MemorizationPlan; set: (p: Partial<MemorizationPlan>) => void; choice?: ScopeChoice; setChoice?: (c: ScopeChoice) => void }) {
  const [own, setOwn] = useState<ScopeChoice>(() => choiceOfPlan(plan));
  const c = choice ?? own;
  const onScope = (x: ScopeChoice) => { setOwn(x); setChoice?.(x); if (scopeChoiceValid(x)) set(scopeChoicePlan(x, plan.mode === 'revise' ? 'revise' : 'start')); };
  if (plan.mode === 'revise') {
    const pages = pagesInChoice(c), per = plan.revisePagesPerDay ?? 20;
    return <>
      <ScopePicker value={c} onChange={onScope} direction={false} />
      <div className="rq-row"><span className="rq-small">كل يوم:</span><div className="rq-seg">{[5, 10, 20, 40].map(n => <button key={n} data-testid={'revise-' + n} aria-pressed={per === n} onClick={() => set({ revisePagesPerDay: n })}>{n === 20 ? 'جزء (٢٠ صفحة)' : n === 40 ? 'جزءان' : `${arNum(n)} صفحات`}</button>)}</div></div>
      <StudyDays plan={plan} set={set} />
      {scopeChoiceValid(c) && <p className="rq-note" data-testid="revise-round">تراجع {arNum(pages)} صفحة، فتتمّ الدورة كل {arNum(reviseRoundDays(pages, per, plan.studyDays.length))} يومًا تقريبًا، ثم تبدأ من جديد.</p>}
      {validatePlan(plan).map(e => <p key={e} className="rq-error">{e}</p>)}
    </>;
  }
  return <>
    <ScopePicker value={c} onChange={onScope} />
    {!scopeChoiceValid(c) && <p className="rq-small">اختر جزءًا أو سورة على الأقل.</p>}
    <div className="rq-row"><span className="rq-small">كل يوم:</span><div className="rq-seg">{plan.unit === 'ayah'
      ? [3, 5, 7, 10].map(n => <button key={n} aria-pressed={plan.newAyahsPerDay === n} onClick={() => set({ newAyahsPerDay: n })}>{arNum(n)} آيات</button>)
      : [1, 2].map(n => <button key={n} aria-pressed={plan.newPagesPerDay === n} onClick={() => set({ newPagesPerDay: n })}>{n === 1 ? 'صفحة' : 'صفحتان'}</button>)}</div></div>
    <StudyDays plan={plan} set={set} />
    <PlanChoices plan={plan} set={set} />
    {validatePlan(plan).map(e => <p key={e} className="rq-error">{e}</p>)}
  </>;
}
/** Omar 0.7 (from Mahyay's plan screen): a specific juz, the daily amount, what happens after a missed day, and the expected finish. */
function PlanChoices({ plan, set }: { plan: MemorizationPlan; set: (p: Partial<MemorizationPlan>) => void }) {
  const st = useStore();
  const f = validatePlan(plan).length ? null : planFinishFromLedger(plan, st.snap?.exactLedger ?? null, localToday());
  return <div className="rq-stack">
    <label>{plan.unit === 'ayah' ? 'آيات جديدة كل يوم (١–٢٠)' : 'صفحات جديدة كل يوم (١–٥)'}<input data-testid="plan-dose" type="number" min={1} max={plan.unit === 'ayah' ? 20 : 5}
      value={plan.unit === 'ayah' ? plan.newAyahsPerDay : Math.max(1, plan.newPagesPerDay)} onChange={e => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v)) set(plan.unit === 'ayah' ? { newAyahsPerDay: Math.min(20, Math.max(1, v)) } : { newPagesPerDay: Math.min(5, Math.max(1, v)) }); }} /></label>
    <fieldset className="rq-stack"><legend>إذا فاتك يوم</legend>{(['extend', 'spread', 'rest'] as CatchUp[]).map(c => <label key={c} className="rq-check">
      <input type="radio" name="catchup" data-testid={'catchup-' + c} checked={(plan.catchUp ?? 'extend') === c} onChange={() => set({ catchUp: c })} /><span><strong>{CATCH_UP_AR[c].title}</strong> <span className="rq-small">— {CATCH_UP_AR[c].sub}</span></span></label>)}</fieldset>
    {f && <p className="rq-note" data-testid="plan-finish">{f.total - f.done > 0
      ? <>موعد الإتمام المتوقع: <strong>{f.gregorian}</strong> — {f.hijri}. المتبقي {arNum(f.total - f.done)} {plan.unit === 'ayah' ? 'آية' : 'صفحة'}{f.debt ? ` (فاتك ${arNum(f.debt)})` : ''}.</>
      : <>أتممت هذا الهدف. اختر هدفًا جديدًا.</>}</p>}
  </div>;
}
export function Onboarding({ haveAccount, freeStart, renew, done }: { haveAccount?: () => void; freeStart?: () => void; renew?: boolean; done?: () => void }) {
  const st = useStore(); const player = usePlayer();
  // Owner, 2 Jan 2027: the three goals are on the first screen; each leads to its own short questions.
  // renew = «تخصيص رحلة جديدة» from More: the same questions, then a last confirmation (Omar, 0.7 review).
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<PlanGoal>('start');
  const [plan, setPlan] = useState<MemorizationPlan>(() => defaultPlan(localToday(), { ...GOALS[0].plan, newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6], mode: 'memorize' }));
  const [choice, setChoice] = useState<ScopeChoice>({ kind: 'amma', juzs: [], surahs: [] });
  const [known, setKnown] = useState<ScopeChoice>({ kind: 'amma', juzs: [], surahs: [] });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const set = (p: Partial<MemorizationPlan>) => setPlan(x => ({ ...x, ...p }));
  const pick = (g: PlanGoal) => {
    setGoal(g);
    const c: ScopeChoice = g === 'revise' ? { kind: 'all', juzs: [], surahs: [] } : g === 'continue' ? { kind: 'tabarak', juzs: [], surahs: [] } : { kind: 'amma', juzs: [], surahs: [] };
    setChoice(c); setKnown({ kind: g === 'revise' ? 'all' : 'amma', juzs: [], surahs: [] });
    setPlan(x => ({ ...x, ...scopeChoicePlan(c, g), ...(g === 'revise' ? { revisePagesPerDay: 20 } : {}) }));
    setStep(1);
  };
  const ready = validatePlan(plan).length === 0 && scopeChoiceValid(choice) && (goal !== 'continue' || scopeChoiceValid(known));
  const finish = async () => {
    try {
      player.stop();
      // continue: what the learner already holds; revise: the scope kept by تعهّد. Both are self-declared coverage.
      const declared = goal === 'continue' ? scopeChoiceRanges(known) : goal === 'revise' ? scopeChoiceRanges(choice) : [];
      if (declared.length && st.repo.declareMemorized) await st.repo.declareMemorized(st.uid, declared);
      if (goal !== 'start' && st.repo.activateExactWard) await st.repo.activateExactWard(st.uid);
      await st.repo.savePlan(st.uid, cleanPlan({ ...plan, startDate: localToday() }));
      st.setPrefs({ onboarded: true, lastPage: plan.scope.fromPage }); await st.reload(); done?.();
    } catch (e) { setMsg({ ok: false, t: errorAr(e) }); }
  };
  return <Card>
    {step === 0 && <div className="rq-stack">{renew ? <h2>تخصيص رحلة جديدة</h2> : <><h1>أهلًا بك في رفيق</h1>
      <p>كل يوم: تستمع إلى آيات قليلة بصوت قارئ متقن، تحفظها، تسمّعها لنفسك وتختبر حفظك، ثم تراجع ما حفظته في وقته.</p>
      <p className="rq-small">لا تحتاج حسابًا للبدء؛ تقدّمك يبقى في هذا المتصفح، ويمكنك حفظه في حساب لاحقًا.</p></>}
      <h2>ما هدفك؟</h2>
      <div className="rq-goals">{(Object.keys(PLAN_GOALS_AR) as PlanGoal[]).map(g => <button key={g} className="rq-goal" data-testid={'goal-' + g} onClick={() => pick(g)}>
        <span className="rq-goal__icon" aria-hidden>{PLAN_GOALS_AR[g].icon}</span><strong>{PLAN_GOALS_AR[g].title}</strong><span className="rq-small">{PLAN_GOALS_AR[g].sub}</span></button>)}</div>
      <div className="rq-row">{renew && <button className="rq-btn" onClick={() => done?.()}>→ رجوع</button>}
        {freeStart && <button className="rq-btn rq-btn--ghost rq-small" data-testid="ob-free" onClick={freeStart}>تخطٍّ الآن (المصحف والمراجعة فقط)</button>}
        {haveAccount && <button className="rq-btn rq-btn--ghost" onClick={haveAccount}>لدي حساب</button>}</div></div>}
    {step === 1 && <div className="rq-stack">
      {goal === 'continue' && <><h2>ما الذي تحفظه الآن؟</h2><p className="rq-small">يدخل في مراجعتك من اليوم. يمكنك تعديله لاحقًا من «محفوظي».</p>
        <ScopePicker value={known} onChange={setKnown} direction={false} idp="known" /><hr /></>}
      <h2>{goal === 'revise' ? 'ما الذي تتعهّده؟' : goal === 'continue' ? 'ماذا تحفظ بعده؟ وكم كل يوم؟' : 'ماذا تريد أن تحفظ؟ وكم كل يوم؟'}</h2>
      {goal === 'revise' && <p className="rq-small">تعهّد بلا حفظ جديد: مقدار ثابت كل يوم يدور على ما اخترت.</p>}
      <PlanFields plan={plan} set={set} choice={choice} setChoice={setChoice} />
      <div className="rq-row"><button className="rq-btn" onClick={() => setStep(0)}>→ رجوع</button><button className="rq-btn rq-btn--primary" data-testid="ob-plan-next" disabled={!ready} onClick={() => setStep(2)}>التالي</button></div></div>}
    {step === 2 && <div className="rq-stack"><h2>اختر القارئ</h2><Reciters /><Msg m={msg} />
      <div className="rq-row"><button className="rq-btn" onClick={() => setStep(1)}>→ رجوع</button>{renew
        ? <button className="rq-btn rq-btn--primary" data-testid="ob-next" onClick={() => setStep(3)}>التالي</button>
        : <button className="rq-btn rq-btn--primary" data-testid="ob-finish" onClick={() => void finish()}>{goal === 'revise' ? 'ابدأ التعهّد' : 'ابدأ الخطة'}</button>}</div></div>}
    {step === 3 && <div className="rq-stack"><h2>هل أنت واثق من تغيير طريقة الحفظ؟</h2>
      <p className="rq-small">تبدأ الخطة الجديدة من اليوم. ما حفظته من قبل يبقى في محفوظك ومراجعتك.</p><Msg m={msg} />
      <div className="rq-row"><button className="rq-btn" data-testid="journey-cancel" onClick={() => done?.()}>لا، أبقِ رحلتي الحالية</button>
        <button className="rq-btn rq-btn--primary" data-testid="journey-confirm" onClick={() => void finish()}>نعم، ابدأ الرحلة الجديدة</button></div></div>}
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
export type Sub = null | 'account' | 'reciter' | 'goal' | 'inventory' | 'legacy-inventory' | 'journey' | 'about' | 'date';
export function More({ sub, setSub }: { sub: Sub; setSub: (s: Sub) => void }) {
  const st = useStore();
  const back = <button className="rq-btn rq-btn--ghost" style={{ justifySelf: 'start' }} onClick={() => setSub(null)}>→ رجوع</button>;
  if (sub === 'account') return <>{back}<Account /></>;
  if (sub === 'reciter') return <>{back}<Card title="القارئ"><Reciters /></Card></>;
  if (sub === 'goal') return <>{back}<GoalEditor /></>;
  if (sub === 'inventory') return <>{back}<Coverage key={st.uid} /></>;
  if (sub === 'legacy-inventory' && st.snap?.plan && !st.snap.exactLedger) return <>{back}<Inventory /></>;
  if (sub === 'journey') return <Onboarding renew done={() => setSub(null)} />;
  if (sub === 'about') return <>{back}<About /></>;
  if (sub === 'date') { const off = st.prefs.hijriOffset ?? 0, today = localToday(); return <>{back}<Card title="التاريخ الهجري">
    <p className="rq-note">التقويم: أم القرى. إن اختلف عن رؤية الهلال في بلدك فاضبطه يومًا.</p>
    <div className="rq-seg">{([[-1, 'يوم ناقص'], [0, 'بلا تعديل'], [1, 'يوم زائد']] as const).map(([v, t]) =>
      <button key={v} data-testid={'hijri-' + v} aria-pressed={off === v} onClick={() => st.setPrefs({ hijriOffset: v })}>{t}</button>)}</div>
    <p data-testid="hijri-preview">اليوم: {weekdayLabel(today)} {hijriLabel(today, off)}</p></Card></>; }
  const r = reciterById(st.prefs.reciterId);
  const items: [Sub, string, string][] = [
    ['account', st.account.kind === 'account' ? 'حسابي والمزامنة' : 'احفظ تقدّمك في حساب', st.account.kind === 'account' ? st.account.email ?? '' : 'اختياري — للمزامنة مع أندرويد'],
    ['reciter', 'القارئ', `${r.nameAr} — ${r.styleAr}`], ['goal', 'هدف الحفظ', 'السور، المقدار اليومي، أيام الحفظ'],
    ['journey', 'تخصيص رحلة جديدة', 'ابدأ مسار حفظ جديدًا من البداية، ويبقى ما حفظته'], ['inventory', 'محفوظي', 'حدّد سورًا وآيات ثم راجعها بنفسك'], ['date', 'التاريخ الهجري', hijriLabel(localToday(), st.prefs.hijriOffset ?? 0) + (st.prefs.hijriOffset ? ' (معدّل)' : '')], ['about', 'عن رفيق', 'المصادر والحقوق والخصوصية'],
  ];
  if (st.snap?.plan && !st.snap.exactLedger) items.splice(4,0,['legacy-inventory','محفوظ الصفحات (سابقًا)','إضافة صفحات إلى المراجعة وفق الخطة الحالية']);
  return <Card><ul className="rq-list">{items.map(([id, t, s]) => <li key={String(id)} onClick={() => setSub(id)} style={{ cursor: 'pointer' }}><div><div className="rq-list__t">{t}</div><div className="rq-list__s">{s}</div></div><span>←</span></li>)}
    <li data-testid="more-mahyay"><a href={MAHYAY_APP.url} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'none', flex: 1 }}><div className="rq-list__t">تطبيق {MAHYAY_APP.name} ↗</div><div className="rq-list__s">{MAHYAY_APP.pitch}</div></a></li></ul></Card>;
}
export function Account() {
  const st = useStore();
  const [mode, setMode] = useState<'up' | 'in'>('up'); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok?: string) => { setBusy(true); setMsg(null); try { await fn(); if (ok) setMsg({ ok: true, t: ok }); } catch (e) { setMsg({ ok: false, t: errorAr(e) }); } finally { setBusy(false); } };
  if (!st.canSync) return <Card title="الحساب"><p className="rq-note">هذه المعاينة تعمل في المتصفح فقط دون مزامنة.</p></Card>;
  if (st.account.kind === 'account') return <Card title="حسابي">
    <p>{st.account.email}</p>
    {st.lastImport && <p className="rq-success">نُقل تقدّمك من هذا المتصفح إلى حسابك: {arNum(st.lastImport.surahs)} سورة و{arNum(st.lastImport.pages)} صفحة{st.lastImport.plan ? ' وهدف الحفظ' : ''}{st.lastImport.inventoryAyahs ? ` و${arNum(st.lastImport.inventoryAyahs)} آية من المحفوظ المحدد` : ''}. لم يُستبدل شيء كان في حسابك.</p>}
    <label>اسمك<input value={name || st.account.displayName || ''} onChange={e => setName(e.target.value)} maxLength={80} /></label>
    <div className="rq-row"><button className="rq-btn" disabled={busy || !name.trim()} onClick={() => void run(() => st.saveName(name), 'تم حفظ الاسم.')}>حفظ الاسم</button>
      <button className="rq-btn rq-btn--ghost" onClick={() => void st.signOut()}>تسجيل الخروج</button></div>
    <Msg m={msg} /><p className="rq-small">تقدّمك متزامن مع تطبيق أندرويد. التسجيلات الصوتية لا تُرفع أبدًا.</p>
    <DeleteAccount />
  </Card>;
  return <Card title="احفظ تقدّمك في حساب">
    <p>عند إنشاء حساب أو الدخول، يمكنك اختيار نقل تقدّمك من هذا المتصفح إلى حسابك دون استبدال ما في حسابك.</p>
    <div className="rq-seg"><button aria-pressed={mode === 'up'} onClick={() => setMode('up')}>حساب جديد</button><button aria-pressed={mode === 'in'} onClick={() => setMode('in')}>لدي حساب</button></div>
    <form className="rq-form" onSubmit={e => { e.preventDefault(); void run(() => (mode === 'in' ? st.signIn(email, pw) : st.signUp(email, pw, name))); }}>
      {mode === 'up' && <label>اسمك<input value={name} onChange={e => setName(e.target.value)} maxLength={80} /></label>}
      <label>البريد<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
      <label>كلمة المرور<input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={mode === 'up' ? 8 : 1} value={pw} onChange={e => setPw(e.target.value)} required /></label>
      <button className="rq-btn rq-btn--primary" disabled={busy}>{mode === 'in' ? 'دخول' : 'إنشاء حساب'}</button>
      {mode === 'in' && <button type="button" className="rq-btn rq-btn--ghost" disabled={busy || !email} onClick={() => void run(() => st.resetPassword(email), 'أُرسل رابط الاستعادة إن كان الحساب موجودًا.')}>نسيت كلمة المرور</button>}
    </form>
    <button type="button" className="rq-btn" disabled={busy} onClick={() => void run(() => st.signInWithGoogle())}>المتابعة باستخدام Google</button>
    <Msg m={msg} /><p className="rq-small">نسخة تجريبية: استخدم بيانات اختبار فقط.</p>
  </Card>;
}
function GoalEditor() {
  const st = useStore(); const [plan, setPlan] = useState<MemorizationPlan>(()=>st.snap?.plan??defaultPlan(localToday(),{...GOALS[0].plan,newAyahsPerDay:5,studyDays:[0,1,2,3,4,5,6]})); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const set = (p: Partial<MemorizationPlan>) => setPlan(x => ({ ...x, ...p }));
  return <Card title="هدف الحفظ"><div className="rq-stack"><PlanFields plan={plan} set={set} />
    {plan.mode !== 'revise' && <div className="rq-seg"><button aria-pressed={plan.unit === 'ayah'} onClick={() => set({ unit: 'ayah' })}>بالآيات</button><button aria-pressed={plan.unit === 'page'} onClick={() => set({ unit: 'page' })}>بالصفحات</button></div>}
    <details><summary className="rq-small">إعدادات متقدمة (مؤقتة وقابلة للتغيير)</summary><div className="rq-stack">{st.snap?.exactLedger&&<p className="rq-note">الورد الموحد يستخدم حاليًا فترات مراجعة تجريبية ١/٣/٧ أيام حسب التقييم الذاتي، ووحدة السعة نحو ٢٠ آية. إعدادات الربط والدورة تخص المحرك السابق.</p>}
      <label>أيام الربط<input type="number" min={0} max={30} value={plan.review.recentDays} onChange={e => setPlan(x => ({ ...x, review: { ...x.review, recentDays: Number(e.target.value) } }))} /></label>
      <label>أقصى مراجعة يوميًا (صفحات)<input type="number" min={1} max={40} value={plan.review.maxReviewPerDay} onChange={e => setPlan(x => ({ ...x, review: { ...x.review, maxReviewPerDay: Number(e.target.value) } }))} /></label>
      <div className="rq-seg"><button aria-pressed={plan.review.farMethod === 'spaced'} onClick={() => setPlan(x => ({ ...x, review: { ...x.review, farMethod: 'spaced' } }))}>مراجعة متباعدة</button><button aria-pressed={plan.review.farMethod === 'cycle'} onClick={() => setPlan(x => ({ ...x, review: { ...x.review, farMethod: 'cycle' } }))}>دورة ثابتة</button></div>
    </div></details>
    <Msg m={msg} />
    <button className="rq-btn rq-btn--primary" disabled={validatePlan(plan).length > 0} onClick={async () => { try { await st.repo.savePlan(st.uid, cleanPlan(plan)); await st.reload(); setMsg({ ok: true, t: 'تم الحفظ. تقدّمك السابق محفوظ كما هو.' }); } catch (e) { setMsg({ ok: false, t: errorAr(e) }); } }}>حفظ</button>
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
function About() {
  return <Card title="عن رفيق"><div className="rq-stack">
    <p>رفيق: رفيقك اليومي في حفظ القرآن ومراجعته — استمع، احفظ، سمّع لنفسك، اختبر نفسك، راجع.</p>
    <h3 data-testid="developer-message">رسالة المطوّر</h3><p>{DEVELOPER_MESSAGE_AR}</p>
    {APP_DEDICATION_AR.slice(1).map(t => <p key={t}><strong>{t}</strong></p>)}
    <p className="rq-small">رحمهما الله وجعل هذا العمل في ميزان حسناتهما.</p>
    {CONTENT_SOURCES_AR.map(c => <p key={c.what} className="rq-small"><strong>{c.what}:</strong> {c.source} — {c.license}، <a href={c.url} target="_blank" rel="noreferrer">{c.url.replace('https://', '')}</a></p>)}
    <p className="rq-small"><strong>التلاوات:</strong> تُبث من {AUDIO_HOST_CREDIT.mp3quran}، وللمختبرين أيضًا من {AUDIO_HOST_CREDIT['quran-foundation']} و{AUDIO_HOST_CREDIT.everyayah}، وحقوقها لأصحابها؛ للاستماع الشخصي والتعليمي دون مقابل مع ذكر القارئ والمصدر.</p>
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
  const parts = [o.exactWardToImport ? 'نتائج الحفظ والمراجعة' : '', o.inventoryAyahsToAdd ? `${arNum(o.inventoryAyahsToAdd)} آية من المحفوظ المحدد` : '', o.surahsToAdd ? `${arNum(o.surahsToAdd)} سورة` : '', o.pagesToAdd ? `${arNum(o.pagesToAdd)} صفحة` : '', o.planWillBeAdded ? 'هدف الحفظ' : ''].filter(Boolean);
  const kept = o.surahsAlreadyInAccount + o.pagesAlreadyInAccount;
  return <section className="rq-card" data-testid="import-offer" aria-live="polite">
    <div className="rq-card__head"><h2>تقدّم محفوظ في هذا المتصفح</h2></div>
    {o.resume && <p className="rq-muted">لم يكتمل نقلٌ سابق إلى هذا الحساب (ربما انقطع الاتصال). لم يُفقد شيء، ويمكنك إكماله الآن.</p>}
    <p>في هذا المتصفح تقدّم سُجّل قبل الدخول: {parts.join(' و')}. هل تريد نقله إلى هذا الحساب{st.account.kind === 'account' && st.account.email ? <> (<bdi>{st.account.email}</bdi>)</> : ''}؟</p>
    {kept > 0 && <p className="rq-muted">{arNum(kept)} عنصرًا موجودة في حسابك من قبل وستبقى كما هي دون استبدال.</p>}
    {o.accountHasPlan && <p className="rq-muted">هدف الحفظ الموجود في حسابك يبقى كما هو.</p>}
    {o.surahConflicts.length + o.pageConflicts.length > 0
      ? <p className="rq-note">لن يُنقل ما يلي لأن حسابك فيه تقدّم مختلف للسورة نفسها، وسيبقى محفوظًا في هذا المتصفح: {[...o.surahConflicts.map(c => `${surahName(c.surah)}: هنا ${arNum(c.deviceDone)} آية، وفي الحساب ${arNum(c.accountDone)}`), ...(o.pageConflicts.length ? [`${arNum(o.pageConflicts.length)} صفحة`] : [])].join('؛ ')}.</p>
      : <p className="rq-muted">بعد النقل يُحفظ التقدّم في الحساب ويُفرَّغ وضع الضيف في هذا المتصفح، فلا يُعرض لحساب آخر.</p>}
    {err && <p className="rq-error">{err}</p>}
    <div className="rq-row">
      <button className="rq-btn rq-btn--primary" data-testid="import-confirm" disabled={st.importing}
        onClick={async () => { setErr(null); try { await st.confirmImport(); } catch { setErr('لم يكتمل النقل. تقدّم الضيف لا يزال محفوظًا؛ قد تكون بعض العناصر نُقلت بالفعل. راجع العرض ثم حاول مجددًا.'); } }}>{st.importing ? 'جارٍ النقل…' : o.resume ? 'إكمال النقل' : 'نقل إلى حسابي'}</button>
      <button className="rq-btn rq-btn--ghost" data-testid="import-decline" disabled={st.importing} onClick={st.declineImport}>احتفظ به في هذا المتصفح فقط</button>
    </div>
  </section>;
}

/** Same explicit inventory journey and bounded practice chunks as Android. */
export function Coverage({ goal }: { goal?: () => void } = {}) {
  const st=useStore(), player=usePlayer();
  const [surah,setSurah]=useState(114), [from,setFrom]=useState('1'),[to,setTo]=useState('6');
  const [draft,setDraft]=useState<AyahIdRange[]>([]);
  const [picker,setPicker]=useState(false),[pickEnd,setPickEnd]=useState(false),[preview,setPreview]=useState(1),[showDraft,setShowDraft]=useState(false);
  const [busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;t:string}|null>(null);
  const [practice,setPractice]=useState<SurahAyahRange|null>(null),[hidden,setHidden]=useState(true),[revealed,setRevealed]=useState(0),[showSaved,setShowSaved]=useState(false),[level,setLevel]=useState(0);
  const saved=useMemo(()=>st.snap?unionAyahRanges(exactCoverage(st.snap).all,st.snap.exactLedger?ledgerEvidence(st.snap.exactLedger,localToday()).learned:[]):[],[st.snap]);
  const allSavedSegments=rangesToSurahSegments(saved);
  const savedSegments=allSavedSegments.filter(x=>x.surah===surah);
  const newlyAdded=countAyahRanges(subtractAyahRanges(draft,saved));
  const max=SURAH_AYAH_COUNTS[surah-1], range=inventoryRangeFromInput(surah,from,to);
  const add=(r:AyahIdRange)=>{setDraft(d=>normalizeAyahRanges([...d,r]));setMsg(null);};
  const startPractice=(x:SurahAyahRange)=>{player.stop();setHidden(true);setRevealed(0);setPractice(x);window.scrollTo(0,0);};
  const endPractice=()=>{player.stop();setPractice(null);window.scrollTo(0,0);};
  const draftCount=countAyahRanges(draft),fullDraft=draftCount===TOTAL_AYAH_IDS;
  const draftSegments=fullDraft?[]:rangesToSurahSegments(draft);
  const selectAyah=(a:number)=>{if(!pickEnd){setFrom(String(a));setTo(String(a));setPickEnd(true);}else{setTo(String(a));setPickEnd(false);}};
  const practiceTo=practice?Math.min(practice.to,practice.from+19):0;
  if(practice)return <>
    <button className="rq-btn rq-btn--ghost" onClick={endPractice}>→ محفوظي</button>
    <Card title={'تسميع ذاتي — '+surahName(practice.surah)+' '+arNum(practice.from)+'–'+arNum(practiceTo)}>
      <p>تلُ من حفظك. اكشف آية واحدة عند الحاجة أو أظهر المقطع كاملًا للمقارنة. هذا تدريب حر لا يُحتسب ضمن الورد.</p>
      {hidden&&(()=>{const c=segmentCue(getAyah(practice.surah,practice.from).text,getAyah(practice.surah,practiceTo).text);return <p className="rq-muted" data-testid="practice-cue">يبدأ: «{toDisplayText(c.start)} …» · ينتهي: «… {toDisplayText(c.end)}»</p>;})()}
      {hidden&&revealed>0?<><Passage surah={practice.surah} from={practice.from} to={practice.from+revealed-1}/><p className="rq-muted">باقي المقطع مخفي: {arNum(practice.from+revealed)}–{arNum(practiceTo)}</p></>:<Passage surah={practice.surah} from={practice.from} to={practiceTo} hidden={hidden} hideLevel={level}/>}
      {!hidden&&<><p className="rq-muted">إخفاء تدريجي: {HIDE_LEVEL_AR[level]}</p><div className="rq-row"><button className="rq-btn" data-testid="hide-more" disabled={level>=4} onClick={()=>setLevel(v=>Math.min(4,v+1))}>أخفِ كلمات أكثر</button><button className="rq-btn" data-testid="hide-less" disabled={level<=0} onClick={()=>setLevel(v=>Math.max(0,v-1))}>أظهر كلمات أكثر</button></div></>}
      {!hidden&&<SimilarCard surah={practice.surah} from={practice.from} to={practiceTo}/>}
      <div className="rq-row">{hidden&&revealed<practiceTo-practice.from&&<button className="rq-btn" data-testid="coverage-reveal-next" onClick={()=>setRevealed(v=>v+1)}>اكشف الآية التالية</button>}
        <button className="rq-btn" onClick={()=>{setHidden(v=>!v);setRevealed(0);setLevel(0);}}>{hidden?'أظهر الآيات':'أخفِ الآيات'}</button></div>
      <WebRecorder key={practice.surah+'-'+practice.from} tag={practice.surah+'-'+practice.from+'-'+practiceTo} beforeRecord={()=>player.stop()} />
      <Listen surah={practice.surah} from={practice.from} to={practiceTo} compact />
      {practiceTo<practice.to&&<button className="rq-btn rq-btn--primary" onClick={()=>startPractice({...practice,from:practiceTo+1})}>المقطع التالي</button>}
      <button className="rq-btn rq-btn--ghost" onClick={endPractice}>إنهاء التدريب</button>
    </Card>
  </>;
  return <>
    <Card title="سمّع من محفوظك">
      <h3>{arNum(countAyahRanges(saved))} من {arNum(TOTAL_AYAH_IDS)} آية</h3>
      {allSavedSegments.length===0?<p className="rq-muted">أضف محفوظك أولًا من البطاقة التالية، ثم ستجد هنا مقاطعك جاهزة للتسميع والمصحف مخفي.</p>:<>
        <p className="rq-muted">اختر مقطعًا: يُخفى النص فتتلو من حفظك، ويمكنك كشف آية واحدة أو تسجيل تلاوتك.</p>
        <button className="rq-btn rq-btn--primary" data-testid="coverage-practice" disabled={busy} onClick={()=>startPractice(savedSegments[0]??allSavedSegments[0])}>ابدأ التسميع من محفوظك</button>
        {allSavedSegments.slice(0,showSaved?allSavedSegments.length:6).map(x=><div className="rq-row" key={x.surah+'-'+x.from}><span>{surahName(x.surah)} {arNum(x.from)}–{arNum(x.to)}</span><button className="rq-btn" data-testid={'coverage-recite-'+x.surah+'-'+x.from} onClick={()=>startPractice(x)}>سمّع</button></div>)}
        {allSavedSegments.length>6&&<button className="rq-btn rq-btn--ghost" onClick={()=>setShowSaved(v=>!v)}>{showSaved?'عرض أقل':'عرض كل المقاطع ('+arNum(allSavedSegments.length)+')'}</button>}
      </>}
    </Card>
    <Card title="أضف إلى محفوظك" aside={<Pill>تصريح ذاتي</Pill>}>
      <p className="rq-muted">١) اختر السورة ٢) اكتب من آية وإلى آية ٣) اضغط «أضف المقطع» ٤) اضغط «تأكيد». يمكنك إضافة أكثر من مقطع منفصل من السورة نفسها (مثل ١–٥ ثم ١٧–٢٤) قبل التأكيد. تحديد المحفوظ لا يعني تقييم الإتقان.</p>
      <button className="rq-btn" data-testid="coverage-full-quran" disabled={busy} onClick={()=>add({fromId:1,toId:TOTAL_AYAH_IDS})}>أحفظ القرآن كاملًا</button>
      {!fullDraft && <>
      <label>السورة<select aria-label="السورة" value={surah} disabled={busy} onChange={e=>{const n=Number(e.target.value);player.stop();setPractice(null);setSurah(n);setFrom('1');setTo(String(SURAH_AYAH_COUNTS[n-1]));setPicker(false);setPreview(1);setPickEnd(false);}}>{surahs().map(x=><option key={x.n} value={x.n}>{arNum(x.n)}. {x.name}</option>)}</select></label>
      <button className="rq-btn" data-testid="coverage-whole-surah" disabled={busy} onClick={()=>add(ayahRangeFromSurah({surah,from:1,to:max}))}>السورة كاملة</button>
      <div className="rq-row"><label>من آية<input aria-label="من آية" data-testid="coverage-from" inputMode="numeric" maxLength={3} disabled={busy} value={from} onChange={e=>setFrom(e.target.value)} /></label>
        <label>إلى آية ({arNum(max)})<input aria-label="إلى آية" data-testid="coverage-to" inputMode="numeric" maxLength={3} disabled={busy} value={to} onChange={e=>setTo(e.target.value)} /></label></div>
      {!range&&<p className="rq-muted">اختر بداية ونهاية صحيحتين بين ١ و{arNum(max)}.</p>}
      <button className="rq-btn" disabled={busy} onClick={()=>{setPicker(v=>!v);setPickEnd(false);}}>{picker?'إغلاق المصحف':'اختيار الآيات من المصحف'}</button>
      {picker&&<>
        <p><strong>{pickEnd?'اضغط آخر آية في المقطع':'اضغط أول آية في المقطع'}</strong></p>
        <Passage surah={surah} from={preview} to={Math.min(max,preview+4)} onAyah={selectAyah}/>
        <div className="rq-row"><button className="rq-btn" disabled={preview===1} onClick={()=>setPreview(v=>Math.max(1,v-5))}>الآيات السابقة</button>
          <button className="rq-btn" disabled={preview+4>=max} onClick={()=>setPreview(v=>v+5)}>الآيات التالية</button></div>
        <p>المقطع المحدد: {arNum(from)}–{arNum(to)}</p>
      </>}
      <button className="rq-btn rq-btn--primary" data-testid="coverage-add-range" disabled={busy||!range} onClick={()=>{if(range)add(range);}}>أضف المقطع</button>
      </>}
      <p>الاختيار: {arNum(countAyahRanges(draft))} آية · الجديدة: {arNum(newlyAdded)} آية</p>
      {fullDraft?<p><strong>القرآن كاملًا — جاهز للتأكيد</strong></p>:draftSegments.slice(0,showDraft?draftSegments.length:8).map(x=><div className="rq-row" key={x.surah+'-'+x.from}><span>{surahName(x.surah)} {arNum(x.from)}–{arNum(x.to)}</span><button className="rq-btn rq-btn--ghost" disabled={busy} onClick={()=>setDraft(d=>subtractAyahRanges(d,[ayahRangeFromSurah(x)]))}>إزالة من الاختيار</button></div>)}
      {draftSegments.length>8&&<button className="rq-btn rq-btn--ghost" onClick={()=>setShowDraft(v=>!v)}>{showDraft?'عرض أقل':'عرض بقية الاختيار'}</button>}
      {draftCount>0&&newlyAdded===0&&<p className="rq-note">هذا المقطع موجود بالفعل في محفوظك؛ لن يتكرر ولن يزيد العدد.</p>}
      <Msg m={msg}/>
      <div className="rq-row"><button className="rq-btn rq-btn--ghost" disabled={busy||!draft.length} onClick={()=>setDraft([])}>مسح الاختيار</button>
        <button className="rq-btn rq-btn--primary" data-testid="coverage-save" disabled={busy||st.stale||!newlyAdded||!st.repo.declareMemorized} onClick={async()=>{
          if(!st.repo.declareMemorized)return;
          setBusy(true);setMsg(null);
          try{const n=await st.repo.declareMemorized(st.uid,subtractAyahRanges(draft,saved));setDraft([]);setMsg({ok:true,t:'تم حفظ '+arNum(n)+' آية.'});}
          catch(e){setMsg({ok:false,t:errorAr(e)});}finally{setBusy(false);}
        }}>{busy?'جارٍ الحفظ…':'تأكيد إضافة '+arNum(newlyAdded)+' آية'}</button></div>
      <p className="rq-small">يُستخدم المحفوظ المحدد والحفظ المسجّل لإعداد الورد اليومي دون تكرار.</p>
    </Card>
    {goal&&<Card title="هدف الحفظ"><p>اختياري — يمكنك الحفظ الجديد أو المراجعة فقط.</p><button className="rq-btn rq-btn--primary" onClick={goal}>ضبط هدف الحفظ</button></Card>}
  </>;
}

const DELETION_STEP_AR: Record<string, string> = { verify: 'التحقق من هويتك', tombstone: 'إيقاف الكتابة في الحساب', data: 'حذف بياناتك من السحابة', auth: 'حذف الحساب', local: 'حذف نسخ هذا المتصفح', done: 'تم' };
/** 0.7 (from v0.4, with Google re-authentication): delete the account from inside the app. */
function DeleteAccount() {
  const st = useStore();
  const [open, setOpen] = useState(false), [typed, setTyped] = useState(''), [pw, setPw] = useState('');
  const [step, setStep] = useState<string | null>(null), [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const providers = st.accountProviders(), google = providers.includes('google.com'), password = providers.includes('password') || !google;
  const confirmed = typed.trim() === 'احذف';
  const go = async (verify: { kind: 'password'; password: string } | { kind: 'google' }) => {
    setBusy(true); setMsg(null);
    try { await st.deleteAccount(verify, s => setStep(s)); }
    catch (e) {
      const code = (e as { code?: string })?.code;
      setMsg(code === 'wrong-password' ? 'تعذّر التحقق: كلمة المرور غير صحيحة أو انتهت الجلسة.' : code === 'cancelled' ? 'أُلغي التحقق بجوجل. لم يُحذف شيء.' : 'توقف الحذف عند: ' + (DELETION_STEP_AR[(e as { step?: string })?.step ?? ''] ?? 'خطوة') + '. يمكنك المتابعة من حيث توقف.');
    } finally { setBusy(false); }
  };
  if (!open) return <div className="rq-stack"><button className="rq-btn rq-btn--ghost" data-testid="delete-open" onClick={() => setOpen(true)}>حذف الحساب نهائيًا…</button></div>;
  return <div className="rq-stack" data-testid="delete-panel">
    <strong>حذف الحساب نهائيًا</strong>
    <p>سيُحذف: خطتك وتقدّمك ومحفوظك وجلساتك في السحابة، وحساب الدخول نفسه، ونسخ هذا المتصفح. لا يمكن التراجع. التقدّم المحفوظ في المتصفح قبل الدخول يبقى.</p>
    <label>اكتب «احذف» للتأكيد<input data-testid="delete-confirm" value={typed} onChange={e => setTyped(e.target.value)} /></label>
    {password && <><label>كلمة المرور<input data-testid="delete-password" type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" /></label>
      <button className="rq-btn" data-testid="delete-run-password" disabled={busy || !confirmed || !pw} onClick={() => void go({ kind: 'password', password: pw })}>احذف حسابي</button></>}
    {google && <button className="rq-btn" data-testid="delete-run-google" disabled={busy || !confirmed} onClick={() => void go({ kind: 'google' })}>تحقق بجوجل واحذف حسابي</button>}
    {step && <p className="rq-small">الخطوة: {DELETION_STEP_AR[step] ?? step}</p>}
    {msg && <p className="rq-error" role="alert">{msg}</p>}
    <button className="rq-btn rq-btn--ghost" disabled={busy} onClick={() => { setOpen(false); setTyped(''); setPw(''); setMsg(null); }}>إلغاء</button>
  </div>;
}
