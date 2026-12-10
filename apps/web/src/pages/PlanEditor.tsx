import React, { useEffect, useState } from 'react';
import { defaultPlan, localToday, validatePlan, WEEKDAYS_AR, type MemorizationPlan } from '@rafiq/core';
import { firstPageOfSurah, lastPageOfSurah, surahs } from '@rafiq/quran-text';
import { arNum, Card, ensureQuran, authErrorAr } from '@rafiq/web-shared';

const PRESETS: { id: string; label: string; apply: (p: MemorizationPlan) => MemorizationPlan }[] = [
  { id: 'juz-amma', label: 'جزء عمّ (من الناس إلى النبأ)', apply: p => ({ ...p, scope: { fromPage: 582, toPage: 604 }, direction: 'backward' }) },
  { id: 'mulk', label: 'جزء تبارك', apply: p => ({ ...p, scope: { fromPage: 562, toPage: 581 }, direction: 'forward' }) },
  { id: 'baqarah', label: 'سورة البقرة', apply: p => ({ ...p, scope: { fromPage: 2, toPage: 49 }, direction: 'forward' }) },
  { id: 'all', label: 'القرآن كاملًا من البداية', apply: p => ({ ...p, scope: { fromPage: 1, toPage: 604 }, direction: 'forward' }) },
];

export function PlanEditor({ initial, onSave, onboarding }: { initial: MemorizationPlan | null; onSave: (p: MemorizationPlan) => Promise<void>; onboarding?: boolean }) {
  const [plan, setPlan] = useState<MemorizationPlan>(initial ?? defaultPlan(localToday()));
  const [intervals, setIntervals] = useState(plan.review.intervalsDays.join('، '));
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void ensureQuran().then(() => setReady(true)); }, []);
  const set = (patch: Partial<MemorizationPlan>) => setPlan(p => ({ ...p, ...patch }));
  const setR = (patch: Partial<MemorizationPlan['review']>) => setPlan(p => ({ ...p, review: { ...p.review, ...patch } }));
  const parsedIntervals = intervals.split(/[،,\s]+/).filter(Boolean).map(x => Number(x.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))));
  const candidate: MemorizationPlan = { ...plan, review: { ...plan.review, intervalsDays: parsedIntervals } };
  const errors = validatePlan(candidate);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (errors.length) return;
    setBusy(true); setMsg(null);
    try { await onSave(candidate); setMsg('تم حفظ الخطة.'); } catch (err) { setMsg(authErrorAr(err)); } finally { setBusy(false); }
  }
  return <Card title={onboarding ? 'لنبدأ: خطة الحفظ والمراجعة' : 'خطة الحفظ والمراجعة'}>
    <form className="rq-stack" onSubmit={save}>
      <p className="rq-note">طرق الحفظ والمراجعة هنا <strong>قابلة للتعديل بالكامل</strong> وقيمها الافتراضية مؤقتة إلى حين جلسة اكتشاف المنتج مع عمر ومراجعة المعلمين.</p>
      <div className="rq-row">{PRESETS.map(p => <button type="button" key={p.id} className="rq-btn" onClick={() => setPlan(cur => p.apply(cur))}>{p.label}</button>)}</div>
      <div className="rq-form">
        <label>من الصفحة<input type="number" min={1} max={604} value={plan.scope.fromPage} onChange={e => set({ scope: { ...plan.scope, fromPage: Number(e.target.value) } })} /></label>
        <label>إلى الصفحة<input type="number" min={1} max={604} value={plan.scope.toPage} onChange={e => set({ scope: { ...plan.scope, toPage: Number(e.target.value) } })} /></label>
        {ready && <label>أو اختر سورة
          <select value="" onChange={e => { const n = Number(e.target.value); if (n) set({ scope: { fromPage: firstPageOfSurah(n), toPage: lastPageOfSurah(n) } }); }}>
            <option value="">—</option>{surahs().map(s => <option key={s.n} value={s.n}>{arNum(s.n)}. {s.name}</option>)}
          </select></label>}
        <label>اتجاه الحفظ
          <select value={plan.direction} onChange={e => set({ direction: e.target.value as MemorizationPlan['direction'] })}>
            <option value="forward">من أول النطاق إلى آخره</option><option value="backward">من آخر النطاق إلى أوله (مثل جزء عمّ)</option>
          </select></label>
        <label>صفحات جديدة يوميًا<input type="number" min={0} max={5} value={plan.newPagesPerDay} onChange={e => set({ newPagesPerDay: Number(e.target.value) })} /></label>
        <label>مراجعة قريبة (آخر كم يوم)<input type="number" min={0} max={30} value={plan.review.recentDays} onChange={e => setR({ recentDays: Number(e.target.value) })} /></label>
        <label>طريقة المراجعة البعيدة
          <select value={plan.review.farMethod} onChange={e => setR({ farMethod: e.target.value as 'spaced' | 'cycle' })}>
            <option value="spaced">مراجعة متباعدة حسب الإتقان</option><option value="cycle">دورة ثابتة على كل المحفوظ</option>
          </select></label>
        {plan.review.farMethod === 'spaced'
          ? <label>فواصل المراجعة (أيام)<input value={intervals} onChange={e => setIntervals(e.target.value)} dir="ltr" /></label>
          : <label>طول الدورة (أيام)<input type="number" min={1} max={60} value={plan.review.cycleDays} onChange={e => setR({ cycleDays: Number(e.target.value) })} /></label>}
        <label>أقصى مراجعة بعيدة يوميًا (صفحات)<input type="number" min={1} max={40} value={plan.review.maxReviewPerDay} onChange={e => setR({ maxReviewPerDay: Number(e.target.value) })} /></label>
      </div>
      <fieldset style={{ border: 0, padding: 0 }}><legend className="rq-small" style={{ fontWeight: 600 }}>أيام الحفظ</legend>
        <div className="rq-days">{WEEKDAYS_AR.map((d, i) => <label key={i}><input type="checkbox" checked={plan.studyDays.includes(i)} onChange={e => set({ studyDays: e.target.checked ? [...plan.studyDays, i].sort() : plan.studyDays.filter(x => x !== i) })} />{d}</label>)}</div>
      </fieldset>
      <p className="rq-small rq-muted">النطاق: {arNum(plan.scope.toPage - plan.scope.fromPage + 1)} صفحة. بمعدل {arNum(plan.newPagesPerDay)} يوميًا ≈ {plan.newPagesPerDay ? arNum(Math.ceil((plan.scope.toPage - plan.scope.fromPage + 1) / plan.newPagesPerDay)) : '—'} يوم دراسة.</p>
      {errors.length > 0 && <div className="rq-error">{errors.map(x => <div key={x}>{x}</div>)}</div>}
      <div className="rq-row"><button className="rq-btn rq-btn--primary" disabled={busy || errors.length > 0}>{onboarding ? 'ابدأ الخطة' : 'حفظ الخطة'}</button>{msg && <span className="rq-small">{msg}</span>}</div>
    </form>
  </Card>;
}
