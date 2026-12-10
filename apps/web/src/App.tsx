import React, { useMemo, useState } from 'react';
import {
  canUseTeacherPortal, compareAyahWithCharacterDiff, DEMO_CIRCLES, DEMO_STUDENTS, FOUNDATION_FEATURES,
} from '@rafiq/core';
import {
  AuthPanel, Brand, Card, DemoBadge, EnvBanner, ProfileEditor, ProgressView, StatusPill, UserChip, useSession,
} from '@rafiq/web-shared';
import { useStudent } from './useStudent';
import { Today } from './pages/Today';
import { Reader } from './pages/Reader';
import { PlanEditor } from './pages/PlanEditor';
import { Inventory } from './pages/Inventory';

type Page = 'today' | 'mushaf' | 'progress' | 'plan' | 'inventory' | 'practice' | 'teacher' | 'about';

export function App() {
  const s = useSession();
  const [page, setPage] = useState<Page>('today');
  const [mushafPage, setMushafPage] = useState(582);
  const teacher = s.user ? canUseTeacherPortal(s.user.roles) : false;
  const pages: { id: Page; label: string; show: boolean }[] = [
    { id: 'today', label: 'وِرد اليوم', show: true },
    { id: 'mushaf', label: 'المصحف', show: true },
    { id: 'progress', label: 'تقدّمي', show: true },
    { id: 'plan', label: 'خطتي', show: true },
    { id: 'inventory', label: 'محفوظاتي السابقة', show: true },
    { id: 'practice', label: 'تدريب كتابي', show: true },
    { id: 'teacher', label: 'مساحة المعلم', show: teacher },
    { id: 'about', label: 'حالة المنصة', show: true },
  ];
  const openPage = (p: number) => { setMushafPage(p); setPage('mushaf'); };
  return <div className="rq-app">
    <EnvBanner app="بوابة الطالب والمعلم" />
    <header className="rq-top"><div className="rq-top__inner">
      <Brand subtitle="رفيقك في رحلة القرآن" />
      {s.user && <nav className="rq-nav" aria-label="التنقل">
        {pages.filter(p => p.show).map(p => <button key={p.id} aria-current={page === p.id ? 'page' : undefined} onClick={() => setPage(p.id)}>{p.label}</button>)}
      </nav>}
      <UserChip />
    </div></header>
    <main className="rq-main">
      {!s.ready ? <p className="rq-muted">جارٍ التحميل…</p>
        : !s.user ? <AuthPanel heading="الدخول إلى رفيق" personas={['student', 'teacher']} />
        : <StudentArea page={page} setPage={setPage} mushafPage={mushafPage} setMushafPage={setMushafPage} openPage={openPage} teacher={teacher} />}
    </main>
    <footer className="rq-footer">Tech Bokra · RAFIQ development preview · ليست نسخة إنتاج</footer>
  </div>;
}

function StudentArea({ page, setPage, mushafPage, setMushafPage, openPage, teacher }: {
  page: Page; setPage: (p: Page) => void; mushafPage: number; setMushafPage: (p: number) => void; openPage: (p: number) => void; teacher: boolean;
}) {
  const s = useSession();
  const { snap, error, reload, uid } = useStudent();
  if (error) return <Card title="تعذّر تحميل بياناتك"><p className="rq-error">{error}</p><button className="rq-btn" onClick={() => void reload()}>إعادة المحاولة</button></Card>;
  if (!snap || !uid) return <p className="rq-muted">جارٍ تحميل خطتك…</p>;
  const firstPlan = !snap.plan;
  // New students are offered the inventory step right after creating their first plan.
  const savePlan = async (p: Parameters<typeof s.repo.savePlan>[1]) => { await s.repo.savePlan(uid, p); await reload(); setPage(firstPlan ? 'inventory' : 'today'); };
  if (page === 'mushaf') return <Reader page={mushafPage} setPage={setMushafPage} progress={snap.progress} />;
  if (page === 'practice') return <Practice />;
  if (page === 'teacher' && teacher) return <TeacherSpace />;
  if (page === 'about') return <About />;
  if (!snap.plan || page === 'plan') return <>
    <PlanEditor initial={snap.plan} onSave={savePlan} onboarding={!snap.plan} />
    {page === 'plan' && <Card title="ملفي الشخصي"><ProfileEditor /><p className="rq-small rq-muted">يُحفظ الاسم فقط. لا يمكن تعديل الصلاحيات من هنا.</p></Card>}
  </>;
  if (page === 'inventory') return <Inventory snap={snap} reload={reload} done={() => setPage('today')} />;
  if (page === 'progress') return <ProgressView snap={snap} onOpenPage={openPage} />;
  return <Today snap={snap} reload={reload} openPage={openPage} />;
}

const SAMPLE_AYAH = 'تَبَٰرَكَ ٱلَّذِى بِيَدِهِ ٱلْمُلْكُ وَهُوَ عَلَىٰ كُلِّ شَىْءٍ قَدِيرٌ';
function Practice() {
  const [text, setText] = useState('');
  const result = useMemo(() => text.trim() ? compareAyahWithCharacterDiff(text, SAMPLE_AYAH) : null, [text]);
  return <Card title="تدريب الحفظ بالكتابة" aside={<StatusPill status="placeholder" />}>
    <p className="rq-note">مقارنة <strong>نصية</strong> لما تكتبه مع الآية باستخدام محرك المقارنة المنقول من النموذج الأولي. هذه ليست تقييمًا للتلاوة الصوتية، ولم تُختبر دقتها مع معلمين بعد.</p>
    <div className="rq-ayah" aria-label="الآية المرجعية">سورة الملك — الآية ١</div>
    <label>اكتب الآية من حفظك<textarea value={text} onChange={e => setText(e.target.value)} placeholder="ابدأ الكتابة…" /></label>
    {result && <div className="rq-stack" style={{ marginTop: 16 }}>
      <div aria-live="polite">{result.alignedWords.map(w => <span key={w.id} className={`rq-word ${w.status === 'correct' || w.status === 'keyboard_variant' ? 'rq-word--ok' : w.status === 'missing_word' ? 'rq-word--missing' : 'rq-word--bad'}`}>
        {w.status === 'missing_word' ? '—' : (w.userWordDisplay || w.expectedWordDisplay)}
      </span>)}</div>
      <p className="rq-small">{result.isMemorizationCorrect ? 'مطابقة نصية كاملة.' : `${result.errorWordCount} كلمة تحتاج مراجعة من ${result.totalExpectedWords}.`}</p>
      <details><summary className="rq-small">عرض الآية</summary><div className="rq-ayah">{SAMPLE_AYAH}</div></details>
    </div>}
  </Card>;
}

function TeacherSpace() {
  return <>
    <section className="rq-hero"><span>مساحة المعلم</span><h1>حلقاتي</h1><p>تظهر هذه المساحة فقط لمن يحمل صلاحية «معلم» الممنوحة من الخادم.</p></section>
    <div className="rq-grid">
      <Card title="الحلقات" aside={<DemoBadge />}>
        <ul className="rq-list">{DEMO_CIRCLES.map(c => <li key={c.id}><div><div className="rq-list__t">{c.name}</div><div className="rq-list__s">{c.schedule}</div></div><span>{c.studentCount} طالب</span></li>)}</ul>
      </Card>
      <Card title="متابعة الطلاب" aside={<DemoBadge />}>
        <table className="rq-table"><thead><tr><th>الطالب</th><th>صفحات</th><th>مراجعات مستحقة</th><th>أيام متتالية</th></tr></thead>
          <tbody>{DEMO_STUDENTS.map(st => <tr key={st.studentName}><td>{st.studentName}</td><td>{st.memorizedPages}</td><td>{st.dueReviews}</td><td>{st.streakDays}</td></tr>)}</tbody></table>
      </Card>
    </div>
    <Card title="اعتماد التسميع"><p className="rq-muted">وظيفة مخططة — اعتماد المعلم للتسميع سيُبنى بعد التحقق من الصوت على أجهزة Android حقيقية.</p></Card>
  </>;
}

function About() {
  return <Card title="ما المتاح فعلًا في هذه النسخة؟">
    <ul className="rq-list">{FOUNDATION_FEATURES.map(f => <li key={f.id}><div><div className="rq-list__t">{f.title}</div>{f.note && <div className="rq-list__s">{f.note}</div>}</div><StatusPill status={f.status} /></li>)}</ul>
  </Card>;
}

function Stat({ v, l, demo }: { v: string; l: string; demo?: boolean }) {
  return <div className="rq-stat"><div className="rq-stat__v">{v}</div><div className="rq-stat__l">{l} {demo && <DemoBadge label="تجريبي" />}</div></div>;
}
