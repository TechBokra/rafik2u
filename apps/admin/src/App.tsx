import React, { useState } from 'react';
import { canUseAdminPortal, DEMO_CIRCLES, DEMO_STUDENTS, FOUNDATION_FEATURES, MODE_LABELS_AR } from '@rafiq/core';
import { AuthPanel, Brand, Card, DemoBadge, EnvBanner, StatusPill, UserChip, useSession } from '@rafiq/web-shared';

type Page = 'overview' | 'roles' | 'security';

export function App() {
  const s = useSession();
  const [page, setPage] = useState<Page>('overview');
  const admin = s.user ? canUseAdminPortal(s.user.roles) : false;
  return <div className="rq-app">
    <EnvBanner app="بوابة الإدارة" />
    <header className="rq-top"><div className="rq-top__inner">
      <Brand subtitle="لوحة الإدارة" />
      {admin && <nav className="rq-nav" aria-label="التنقل">
        {([['overview', 'نظرة عامة'], ['roles', 'الصلاحيات'], ['security', 'الأمان والبيئة']] as const).map(([id, label]) =>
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
