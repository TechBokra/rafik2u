import React, { useMemo } from 'react';
import { goalPagesInOrder, localToday, RATING_LABELS_AR, summarize, type Rating } from '@rafiq/core';
import { arNum } from './quran';
import { Card } from './ui';
import type { StudentSnapshot } from './studentRepo';

/** Shared by the student portal and the admin read-only view. */
export function ProgressView({ snap, onOpenPage }: { snap: StudentSnapshot; onOpenPage?: (p: number) => void }) {
  const today = localToday();
  const plan = snap.plan;
  const summary = useMemo(() => plan ? summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today) : null, [plan, snap, today]);
  if (!plan || !summary) return <Card title="التقدم"><p className="rq-muted">لا توجد خطة بعد.</p></Card>;
  const pages = [...goalPagesInOrder(plan)].sort((a, b) => a - b);
  const inv = Object.values(snap.progress).filter(x => x.origin === 'inventory').length;
  return <>
    <p className="rq-note" role="note"><strong>تقدّم مُبلَّغ ذاتيًا:</strong> الحفظ والتقييمات هنا يسجلها الطالب بنفسه، وليست تقييمًا معتمدًا من معلم. {inv > 0 && `منها ${arNum(inv)} صفحة صرّح الطالب بحفظها قبل البدء.`}</p>
    <div className="rq-stats">
      <div className="rq-stat"><div className="rq-stat__v">{arNum(summary.percent)}٪</div><div className="rq-stat__l">من الهدف</div></div>
      <div className="rq-stat"><div className="rq-stat__v">{arNum(summary.memorized)}</div><div className="rq-stat__l">صفحات محفوظة</div></div>
      <div className="rq-stat"><div className="rq-stat__v">{arNum(summary.dueToday)}</div><div className="rq-stat__l">مراجعات اليوم</div></div>
      <div className="rq-stat"><div className="rq-stat__v">{arNum(summary.streak)}</div><div className="rq-stat__l">أيام متتالية</div></div>
      <div className="rq-stat"><div className="rq-stat__v">{arNum(summary.lapses)}</div><div className="rq-stat__l">مرات النسيان</div></div>
    </div>
    <Card title="خريطة صفحات الهدف" aside={<span className="rq-small rq-muted">الأغمق = إتقان أعلى · الإطار الذهبي = مستحقة · المخطط = محفوظ سابقًا</span>}>
      <div className="rq-pagegrid">{pages.map(p => {
        const x = snap.progress[p];
        const cls = x ? `s${Math.min(3, x.stage)}${x.nextReview <= today ? ' due' : ''}${x.origin === 'inventory' ? ' inv' : ''}` : '';
        return <span key={p} className={cls} title={x ? `صفحة ${p}: ${x.origin === 'inventory' ? 'محفوظة سابقًا (تصريح ذاتي)، ' : ''}مرحلة ${x.stage}، المراجعة القادمة ${x.nextReview}` : `صفحة ${p}: لم تُحفظ`} onClick={() => onOpenPage?.(p)} style={{ cursor: onOpenPage ? 'pointer' : undefined }}>{arNum(p)}</span>;
      })}</div>
    </Card>
    <div className="rq-grid">
      <Card title="آخر الجلسات">
        {snap.sessions.length === 0 ? <p className="rq-muted">لا جلسات بعد.</p> :
          <table className="rq-table"><thead><tr><th>التاريخ</th><th>حفظ</th><th>مراجعة (تقييم ذاتي)</th><th>من</th></tr></thead>
            <tbody>{snap.sessions.map(x => <tr key={x.id}><td>{x.date}</td><td>{x.newPages.map(arNum).join('، ') || '—'}</td>
              <td>{Object.entries(x.ratings).map(([p, r]) => `${arNum(p)} (${RATING_LABELS_AR[r as Rating] ?? r})`).join('، ') || '—'}</td><td>{x.client === 'android' ? 'أندرويد' : 'ويب'}</td></tr>)}</tbody></table>}
      </Card>
      <Card title="الأيام">
        {snap.days.length === 0 ? <p className="rq-muted">لا أيام مسجلة بعد.</p> :
          <ul className="rq-list">{snap.days.slice(0, 14).map(d => <li key={d.date}><span>{d.date}</span><span className="rq-list__s">حفظ {arNum(d.newDone)} · مراجعة {arNum(d.reviewDone)} {d.completed ? '· ✓ مكتمل' : ''}</span></li>)}</ul>}
      </Card>
    </div>
  </>;
}
