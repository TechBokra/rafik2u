import React, { useEffect, useState } from 'react';
import {
  AUDIO_HOST_CREDIT, canUseAdminPortal, effectiveSurahDone, goalSurahsInOrder, lettersOnly, MODE_LABELS_AR, RECITERS, REVIEW_STATUS_AR,
  SURAH_AYAH_COUNTS, TAJWEED_LESSONS, WEEKDAYS_AR,
} from '@rafiq/core';
import { getAyah, surahs, toDisplayText } from '@rafiq/quran-text';
import { AuthPanel, Brand, Card, DemoBadge, EnvBanner, ensureQuran, ProgressView, UserChip, useSession, listStudents, arNum, type StudentSnapshot } from '@rafiq/web-shared';

type Page = 'overview' | 'content' | 'students' | 'roles' | 'security';

const RIGHTS_AR = { unverified: 'غير موثّقة — للاختبار الداخلي فقط', 'host-terms-pending': 'شروط المضيف لم تُقبل بعد — للاختبار الداخلي فقط', approved: 'معتمدة للإصدار العام' } as const;

export function App() {
const s = useSession();
  const [page, setPage] = useState<Page>('overview');
  const admin = s.user ? canUseAdminPortal(s.user.roles) : false;
  return <div className="rq-app">
    <EnvBanner app="بوابة الإدارة" />
    <header className="rq-top"><div className="rq-top__inner">
      <Brand subtitle="لوحة الإدارة" />
      {admin && <nav className="rq-nav" aria-label="التنقل">
        {([['overview', 'نظرة عامة'], ['content', 'المحتوى'], ['students', 'الطلاب'], ['roles', 'الصلاحيات'], ['security', 'الأمان والبيئة']] as const).map(([id, label]) =>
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
        : page === 'content' ? <Content />
        : page === 'students' ? <Students />
        : page === 'roles' ? <Roles />
        : <Security />}
    </main>
    <footer className="rq-footer">رفيق · بوابة الإدارة · Tech Bokra · بيئة الاختبار</footer>
  </div>;
}

function Overview() {
  return <>
    <section className="rq-hero"><span>رفيق ٠٫٣٫٢</span><h1>لوحة الإدارة</h1><p>إدارة التطبيق والمحتوى والمتابعة التشغيلية. التطبيق موجّه للمتعلم الفرد: استمع ← احفظ ← سمّع لنفسك ← راجع ← تقدّم.</p></section>
    <div className="rq-grid">
      <Card title="مصادر التلاوة">
        <table className="rq-table"><thead><tr><th>القارئ</th><th>الرواية</th><th>المصدر</th><th>الحقوق</th></tr></thead>
          <tbody>{RECITERS.map(r => <tr key={r.id}><td>{r.nameAr}{r.country === 'EG' ? ' 🇪🇬' : ''}</td><td>{r.styleAr}</td><td>{AUDIO_HOST_CREDIT[r.host]}</td><td>{RIGHTS_AR[r.rights.status]}</td></tr>)}</tbody></table>
        <p className="rq-small rq-muted">كل مصدر يُتحقق منه آليًا في CI (مسار الملفات، النوع، تطابق عدد آيات كل سورة، أطوال منطقية). التلاوات تُبث ولا تُستضاف لدينا.</p>
      </Card>
      <Card title="المحتوى التعليمي">
        <ul className="rq-list">{TAJWEED_LESSONS.map(l => <li key={l.id}><span>{l.titleAr}</span><span className="rq-badge rq-badge--placeholder">{REVIEW_STATUS_AR[l.review.status]}</span></li>)}</ul>
        <p className="rq-small rq-muted">لا يظهر أي درس للمتعلمين قبل اعتماده من معلم مؤهل مُسمّى.</p>
      </Card>
      <Card title="مبادئ ثابتة">
        <ul className="rq-list">
          <li><span>التسجيلات الصوتية</span><span>على جهاز المتعلم فقط — لا تُرفع</span></li>
          <li><span>تقييم التلاوة والتجويد</span><span>لا يوجد تقييم آلي</span></li>
          <li><span>بدون حساب</span><span>التقدّم محلي على الجهاز</span></li>
          <li><span>المعلمون والحلقات</span><span>مفهوم مؤرشف (PR #5) — غير مفعّل</span></li>
        </ul>
      </Card>
    </div>
  </>;
}

/** Content review: draft Tajweed lessons with each example shown against the canonical ayah. */
function Content() {
  const [ready, setReady] = useState(false);
  useEffect(() => { void ensureQuran().then(() => setReady(true)); }, []);
  if (!ready) return <p className="rq-muted">جارٍ تحميل نص المصحف…</p>;
  return <>
    <p className="rq-note">مسودات دروس التجويد للمراجعة. لاعتماد درس: يراجعه معلم مؤهل (يُذكر اسمه وإجازته والتاريخ) ثم تُحدَّث حالة المراجعة في <code>packages/core/src/tajweed.ts</code> عبر Pull Request. قبل ذلك لا يظهر الدرس للمتعلمين. أمثلة الآيات مراجع إلى النص الموثق ولا يُنسخ أو يُعدَّل أي نص.</p>
    {TAJWEED_LESSONS.map(l => <Card key={l.id} title={`${arNum(l.order)}. ${l.titleAr}`} aside={<span className="rq-badge rq-badge--placeholder">{REVIEW_STATUS_AR[l.review.status]}</span>}>
      <p>{l.introAr}</p>
      {l.rules.map(r => <div key={r.id} className="rq-task">
        <div className="rq-task__t">{r.nameAr}{r.lettersAr ? ` — الحروف: ${r.lettersAr}` : ''}</div>
        <p>{r.definitionAr}</p>
        {r.examples.map(x => {
          const text = getAyah(x.surah, x.ayah).text;
          const found = lettersOnly(text).includes(lettersOnly(x.words));
          return <div key={`${x.surah}:${x.ayah}`} className="rq-stack">
            <div className="rq-passage" style={{ fontSize: 22 }}>{toDisplayText(text)} <span className="no">﴿{surahs()[x.surah - 1].name} {arNum(x.ayah)}﴾</span></div>
            <span className="rq-small">الموضع: «{x.words}» — {x.noteAr} {found ? '✓ موجود في الآية' : '✗ غير موجود — يحتاج تصحيحًا'}</span>
          </div>;
        })}
      </div>)}
      <p className="rq-small rq-muted">المراجعة: {l.review.notes ?? '—'}</p>
    </Card>)}
  </>;
}

function Roles() {
  return <Card title="منح صلاحية المشرف">
    <div className="rq-stack">
      <p className="rq-note">لا توجد أزرار لمنح الصلاحيات في الواجهة عمدًا. تُمنح الصلاحيات كـ<strong>custom claims</strong> عبر سكربت خادم موثوق يعمل فقط على المحاكي أو مشروع <code>rafiq-dev*</code>، ويطلب تأكيدًا صريحًا.</p>
      <pre dir="ltr" className="rq-card" style={{ overflowX: 'auto', fontSize: 13 }}>{`# local emulator
cd firebase && npm run grant-role -- --emulator --uid <UID> --role admin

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
    ['الصلاحيات', 'custom claims فقط (admin)؛ صلاحية المعلم مؤرشفة ولا تمنح أي وصول'],
    ['بيانات الطلاب', 'حسابات اختبار وهمية فقط في هذه المرحلة'],
    ['التسجيلات', 'لا تُرفع إلى Firebase إطلاقًا'],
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
    <p className="rq-note">عرض للقراءة فقط لدعم الاختبار. لا يستطيع المشرف تعديل بيانات الطلاب، وقواعد Firestore ترفض أي كتابة منه. كل التقدم المعروض <strong>تقييم ذاتي</strong> يسجله المتعلم بنفسه.</p>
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
              <tr><th>الحفظ اليومي</th><td>{snap.plan.unit === 'ayah' ? `${arNum(snap.plan.newAyahsPerDay)} آيات (بالسور)` : `${arNum(snap.plan.newPagesPerDay)} صفحة`}</td></tr>
              <tr><th>أيام الحفظ</th><td>{snap.plan.studyDays.map(d => WEEKDAYS_AR[d]).join('، ')}</td></tr>
              <tr><th>المراجعة</th><td>قريبة {arNum(snap.plan.review.recentDays)} أيام · بعيدة: {snap.plan.review.farMethod === 'spaced' ? `متباعدة (${snap.plan.review.intervalsDays.join('، ')})` : `دورة ${snap.plan.review.cycleDays} يومًا`}</td></tr>
              <tr><th>بداية الخطة</th><td>{snap.plan.startDate}</td></tr>
            </tbody></table> : <p className="rq-muted">لم ينشئ خطة بعد.</p>}</Card>
            {snap.plan?.unit === 'ayah' && <Card title="السور"><ul className="rq-list">{goalSurahsInOrder(snap.plan).filter(n => effectiveSurahDone(n, snap.surahs, snap.progress) > 0).map(n =>
              <li key={n}><span>{surahs()[n - 1].name}</span><span>{arNum(effectiveSurahDone(n, snap.surahs, snap.progress))}/{arNum(SURAH_AYAH_COUNTS[n - 1])}</span></li>)}</ul></Card>}
            <ProgressView snap={snap} />
          </>}
      </div>
    </div>
  </>;
}
