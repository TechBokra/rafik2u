import React, { useEffect, useMemo, useState } from 'react';
import { buildDailyTasks, localToday, newSessionId, RATING_LABELS_AR, summarize, type Rating } from '@rafiq/core';
import { pageLabel } from '@rafiq/quran-text';
import { arNum, authErrorAr, Card, ensureQuran, useSession, type StudentSnapshot } from '@rafiq/web-shared';

export function Today({ snap, reload, openPage }: { snap: StudentSnapshot; reload: () => Promise<void>; openPage: (p: number) => void }) {
  const s = useSession();
  const today = localToday();
  const plan = snap.plan!;
  const tasks = useMemo(() => buildDailyTasks(plan, snap.progress, today), [plan, snap.progress, today]);
  const summary = useMemo(() => summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today), [plan, snap, today]);
  const todayDoc = snap.days.find(d => d.date === today);
  const [memorized, setMemorized] = useState<number[]>([]);
  const [ratings, setRatings] = useState<Record<number, Rating>>({});
  const [busy, setBusy] = useState(false);
  // Kept across retries so a resubmission after a network error is recognised as the same session.
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [labels, setLabels] = useState(false);
  useEffect(() => { void ensureQuran().then(() => setLabels(true)); }, []);
  useEffect(() => { setMemorized([]); setRatings({}); }, [snap]);

  const label = (p: number) => labels ? arNum(pageLabel(p)) : '';
  const reviewPages = [...tasks.recentReview.map(p => ({ p, kind: 'قريبة' })), ...tasks.farReview.map(p => ({ p, kind: 'بعيدة' }))];
  const total = tasks.newPages.length + reviewPages.length;
  const chosen = memorized.length + Object.keys(ratings).length;

  async function save() {
    if (!s.user) return;
    if (busy) return;
    const sid = pendingId ?? newSessionId();
    setPendingId(sid); setBusy(true); setMsg(null);
    try {
      const r = await s.repo.commitSession(s.user.uid, snap, today, { memorized, ratings }, sid);
      setPendingId(null);
      setMsg({ ok: true, text: r.duplicate ? 'هذه الجلسة محفوظة مسبقًا (لم تُكرر).' : r.writes!.day.completed ? 'أحسنت! أتممت ورد اليوم وحُفظ التقدم.' : 'حُفظ ما أنجزته، وبقي جزء من ورد اليوم.' });
      await reload();
    } catch (e) {
      const m = (e as Error)?.message ?? '';
      // Task list changed on another device: refresh and start a new session.
      if (/not due|not a new page|Nothing to save/.test(m)) { setPendingId(null); setMsg({ ok: false, text: 'تغيّرت مهام اليوم (ربما من جهاز آخر). حدّثنا القائمة، راجعها ثم احفظ مجددًا.' }); await reload(); }
      else setMsg({ ok: false, text: `${authErrorAr(e)} يمكنك إعادة المحاولة بأمان دون تكرار.` });
    }
    finally { setBusy(false); }
  }

  return <>
    <section className="rq-hero">
      <span>السلام عليكم{s.user?.displayName ? `، ${s.user.displayName}` : ''}</span>
      <h1>ورد اليوم</h1>
      <p>{!tasks.started ? `تبدأ خطتك في ${plan.startDate}.` : tasks.isStudyDay ? `الهدف اليومي: ${arNum(tasks.newTarget)} صفحة جديدة (أُنجز ${arNum(tasks.newDoneToday)}) · مراجعة متبقية: ${arNum(reviewPages.length)}` : 'اليوم ليس من أيام الحفظ في خطتك. يمكنك القراءة والمراجعة الحرة من المصحف.'}</p>
    </section>
    <div className="rq-stats">
      <div className="rq-stat"><div className="rq-stat__v">{arNum(summary.goalDone)}/{arNum(summary.goalTotal)}</div><div className="rq-stat__l">صفحات الهدف</div><div className="rq-progressbar" style={{ marginTop: 8 }}><i style={{ width: `${summary.percent}%` }} /></div></div>
      <div className="rq-stat"><div className="rq-stat__v">{arNum(summary.memorized)}</div><div className="rq-stat__l">صفحة محفوظة</div></div>
      <div className="rq-stat"><div className="rq-stat__v">{arNum(summary.streak)}</div><div className="rq-stat__l">أيام متتالية</div></div>
      <div className="rq-stat"><div className="rq-stat__v">{arNum(tasks.remainingInGoal)}</div><div className="rq-stat__l">صفحة متبقية</div></div>
    </div>
    {todayDoc?.completed && total === 0 && <div className="rq-success">✓ أتممت ورد اليوم. بارك الله فيك.</div>}
    {msg && <div className={msg.ok ? 'rq-success' : 'rq-error'} role="status">{msg.text}</div>}
    {tasks.isStudyDay && total > 0 && <>
      {tasks.newPages.length > 0 && <Card title="الحفظ الجديد">
        <div className="rq-stack">{tasks.newPages.map(p => {
          const done = memorized.includes(p);
          return <div key={p} className={`rq-task ${done ? 'rq-task--done' : ''}`}>
            <div><div className="rq-task__t">صفحة {arNum(p)}</div><div className="rq-task__s">{label(p)}</div></div>
            <div className="rq-row">
              <button className="rq-btn" onClick={() => openPage(p)}>افتح في المصحف</button>
              <label className="rq-check"><input type="checkbox" checked={done} onChange={e => setMemorized(m => e.target.checked ? [...m, p] : m.filter(x => x !== p))} />حفظتها</label>
            </div>
          </div>;
        })}</div>
      </Card>}
      {reviewPages.length > 0 && <Card title="المراجعة" aside={<span className="rq-badge rq-badge--placeholder" title="هذا تقييم ذاتي من الطالب، وليس تقييمًا معتمدًا من معلم">تقييم ذاتي</span>}>
        <div className="rq-stack">{reviewPages.map(({ p, kind }) => <div key={p} className={`rq-task ${ratings[p] ? 'rq-task--done' : ''}`}>
          <div><div className="rq-task__t">صفحة {arNum(p)} <span className="rq-badge rq-badge--available">مراجعة {kind}</span></div><div className="rq-task__s">{label(p)}</div></div>
          <div className="rq-row">
            <button className="rq-btn rq-btn--ghost" onClick={() => openPage(p)}>المصحف</button>
            <div className="rq-rate" role="group" aria-label={`تقييم مراجعة صفحة ${p}`}>
              {(['good', 'hard', 'forgot'] as Rating[]).map(r => <button key={r} type="button" className={r} aria-pressed={ratings[p] === r} onClick={() => setRatings(x => ({ ...x, [p]: r }))}>{RATING_LABELS_AR[r]}</button>)}
            </div>
          </div>
        </div>)}</div>
      </Card>}
      <div className="rq-row">
        <button className="rq-btn rq-btn--primary" disabled={busy || chosen === 0} onClick={() => void save()}>{busy ? 'جارٍ الحفظ…' : `حفظ الجلسة (${arNum(chosen)}/${arNum(total)})`}</button>
        <span className="rq-small rq-muted">يمكنك حفظ ما أنجزته الآن وإكمال الباقي لاحقًا اليوم.</span>
      </div>
    </>}
    {tasks.isStudyDay && total === 0 && !todayDoc?.completed && tasks.remainingInGoal === 0 && <div className="rq-success">ما شاء الله! أتممت حفظ نطاق الهدف. عدّل خطتك لهدف جديد.</div>}
  </>;
}
