import React, { useEffect, useState } from 'react';
import { canUseAdminPortal, DEMO_CIRCLES, DEMO_STUDENTS, FOUNDATION_FEATURES, MODE_LABELS_AR } from '@rafiq/core';
import { AuthPanel, Brand, Card, DemoBadge, EnvBanner, ProgressView, StatusPill, UserChip, useSession, listStudents, arNum, type StudentSnapshot } from '@rafiq/web-shared';
import { WEEKDAYS_AR } from '@rafiq/core';

type Page = 'overview' | 'students' | 'roles' | 'security';

export function App() {
  const s = useSession();
  const [page, setPage] = useState<Page>('overview');
  const admin = s.user ? canUseAdminPortal(s.user.roles) : false;
  return <div className="rq-app">
    <EnvBanner app="بوابة الإدارة" />
    <header className="rq-top"><div className="rq-top__inner">
      <Brand subtitle="لوحة الإدارة" />
      {admin && <nav className="rq-nav" aria-label="التنقل">
        {([['overview', 'نظرة عامة'], ['students', 'الطلاب'], ['roles', 'الصلاحيات'], ['security', 'الأمان والبيئة']] as const).map(([id, label]) =>
          <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>{label}</button>)}
      </nav>}
      <UserChip />
    </div></header>
    <main className="rq-main">
      {!s.ready ? <p className="rq-muted">جارٍ التحميل…</p>
        : !s.user ? <AuthPanel heading="دخول المشرفين" personas={['admin']} />
        : !admin ? <Card title="لا تملك صلاحية المشرف">
            <p className="rq-muted">هذه البوابة متاحة فقط للحسابات التي تحمل الصلاحية <code>admin</code> في رمز الدخول، وتُمنح من الخادم بعد موافقة بشرية. لا يمكن طلبها أو منحها من هذه الواجهة.</p>
          </Card>
        : page === 'overview' ? <Overview />
        : page === 'students' ? <Students />
        : page === 'roles' ? <Roles />
        : <Security />}
    </main>
    <footer className="rq-footer">Tech Bokra · RAFIQ admin foundation preview · ليست نسخة إنتاج</footer>
  </div>;
}

function Overview() {
  return <>
    <div className="rq-stats">
      <div className="rq-stat"><div className="rq-stat__v">{DEMO_CIRCLES.length}</div><div className="rq-stat__l">حلقات <DemoBadge label="تجريبي" /></div></div>
      <div className="rq-stat"><div className="rq-stat__v">{DEMO_STUDENTS.length}</div><div className="rq-stat__l">طلاب <DemoBadge label="تجريبي" /></div></div>
      <div className="rq-stat"><div className="rq-stat__v">{FOUNDATION_FEATURES.filter(f => f.status === 'available').length}/{FOUNDATION_FEATURES.length}</div><div className="rq-stat__l">وظائف متاحة فعليًا</div></div>
    </div>
    <div className="rq-grid">
      <Card title="الحلقات" aside={<DemoBadge />}>
        <table className="rq-table"><thead><tr><th>الحلقة</th><th>المعلم</th><th>الطلاب</th></tr></thead>
          <tbody>{DEMO_CIRCLES.map(c => <tr key={c.id}><td>{c.name}</td><td>{c.teacherName}</td><td>{c.studentCount}</td></tr>)}</tbody></table>
        <p className="rq-small rq-muted">قراءة الحلقات من Firestore غير مفعّلة بعد — القواعد ترفض هذا المسار حتى تُنفّذ الوحدة وتُختبر.</p>
      </Card>
      <Card title="حالة الوظائف">
        <ul className="rq-list">{FOUNDATION_FEATURES.map(f => <li key={f.id}><span>{f.title}</span><StatusPill status={f.status} /></li>)}</ul>
      </Card>
    </div>
  </>;
}

function Roles() {
  return <Card title="منح صلاحيات المعلم والمشرف">
    <div className="rq-stack">
      <p className="rq-note">لا توجد أزرار لمنح الصلاحيات في الواجهة عمدًا. تُمنح الصلاحيات كـ<strong>custom claims</strong> عبر سكربت خادم موثوق يعمل فقط على المحاكي أو مشروع <code>rafiq-dev*</code>، ويطلب تأكيدًا صريحًا.</p>
      <pre dir="ltr" className="rq-card" style={{ overflowX: 'auto', fontSize: 13 }}>{`# local emulator
cd firebase && npm run grant-role -- --emulator --uid <UID> --role teacher

# development project (requires gcloud ADC for an approved operator)
npm run grant-role -- --project rafiq-dev-<id> --uid <UID> --role admin --confirm`}</pre>
      <p className="rq-small rq-muted">قواعد Firestore ترفض أي حقل role يكتبه المستخدم في ملفه، والاختبارات الآلية تتحقق من ذلك.</p>
    </div>
  </Card>;
}

function Security() {
  const s = useSession();
  const rows: [string, string][] = [
    ['البيئة الحالية', MODE_LABELS_AR[s.mode]],
    ['المشروع', s.projectId ?? 'لا يوجد (وضع العرض)'],
    ['قواعد Firestore', 'منع افتراضي لكل المسارات؛ users/{uid} للمالك فقط'],
    ['الصلاحيات', 'custom claims فقط (teacher / admin)'],
    ['بيانات الطلاب', 'بيانات تجريبية فقط في مرحلة التأسيس'],
    ['الإنتاج', 'غير منشور — يتطلب موافقة منفصلة'],
  ];
  return <Card title="الأمان والبيئة">
    <table className="rq-table"><tbody>{rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
  </Card>;
}

/** Read-only student visibility for test support. Firestore rules deny every admin write. */
function Students() {
  const s = useSession();
  const [list, setList] = useState<{ uid: string; displayName: string }[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [snap, setSnap] = useState<StudentSnapshot | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!s.db) { setList([]); return; }
    listStudents(s.db).then(setList, e => setErr(String(e)));
  }, [s.db]);
  useEffect(() => {
    if (!sel) return;
    setSnap(null);
    s.repo.load(sel).then(setSnap, e => setErr(String(e)));
  }, [sel, s.repo]);
  if (!s.db) return <Card title="الطلاب" aside={<DemoBadge />}><p className="rq-muted">قائمة الطلاب متاحة في مشروع التطوير فقط (لا بيانات في وضع العرض).</p></Card>;
  return <>
    <p className="rq-note">عرض للقراءة فقط لدعم الاختبار. لا يستطيع المشرف تعديل بيانات الطلاب، وقواعد Firestore ترفض أي كتابة منه. كل التقدم المعروض <strong>مُبلَّغ ذاتيًا</strong> من الطالب؛ تقييم المعلم سيكون في سجل منفصل (RAFIQ-06).</p>
    {err && <p className="rq-error">{err}</p>}
    <div className="rq-grid" style={{ gridTemplateColumns: 'minmax(220px, 1fr) minmax(0, 3fr)' }}>
      <Card title={`الحسابات (${arNum(list?.length ?? 0)})`}>
        {!list ? <p className="rq-muted">جارٍ التحميل…</p> : <ul className="rq-list">{list.map(u =>
          <li key={u.uid} style={{ cursor: 'pointer', outline: sel === u.uid ? '2px solid var(--rafiq-green)' : undefined }} onClick={() => setSel(u.uid)}>
            <div><div className="rq-list__t">{u.displayName || '—'}</div><div className="rq-list__s" dir="ltr">{u.uid.slice(0, 10)}…</div></div>
          </li>)}</ul>}
      </Card>
      <div className="rq-stack">
        {!sel ? <Card title="اختر طالبًا"><p className="rq-muted">اختر حسابًا لعرض خطته وتقدمه.</p></Card>
          : !snap ? <p className="rq-muted">جارٍ تحميل بيانات الطالب…</p>
          : <>
            <Card title="الخطة">{snap.plan ? <table className="rq-table"><tbody>
              <tr><th>النطاق</th><td>صفحات {arNum(snap.plan.scope.fromPage)}–{arNum(snap.plan.scope.toPage)} ({snap.plan.direction === 'backward' ? 'من الآخر' : 'من الأول'})</td></tr>
              <tr><th>الحفظ اليومي</th><td>{arNum(snap.plan.newPagesPerDay)} صفحة</td></tr>
              <tr><th>أيام الحفظ</th><td>{snap.plan.studyDays.map(d => WEEKDAYS_AR[d]).join('، ')}</td></tr>
              <tr><th>المراجعة</th><td>قريبة {arNum(snap.plan.review.recentDays)} أيام · بعيدة: {snap.plan.review.farMethod === 'spaced' ? `متباعدة (${snap.plan.review.intervalsDays.join('، ')})` : `دورة ${snap.plan.review.cycleDays} يومًا`}</td></tr>
              <tr><th>بداية الخطة</th><td>{snap.plan.startDate}</td></tr>
            </tbody></table> : <p className="rq-muted">لم ينشئ خطة بعد.</p>}</Card>
            <ProgressView snap={snap} />
          </>}
      </div>
    </div>
  </>;
}
