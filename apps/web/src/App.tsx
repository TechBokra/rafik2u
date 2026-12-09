import React, { useMemo, useState } from 'react';
import {
  canUseTeacherPortal, compareAyahWithCharacterDiff, DEMO_ASSIGNMENTS, DEMO_CIRCLES,
  DEMO_STUDENTS, DEMO_SURAH_NAMES, FOUNDATION_FEATURES, getJuzNumberForSurahAyah,
  isDue, nextReviewDate, REVIEW_INTERVAL_DAYS,
} from '@rafiq/core';
import {
  AuthPanel, Brand, Card, DemoBadge, EnvBanner, ProfileEditor, StatusPill, UserChip, useSession,
} from '@rafiq/web-shared';

type Page = 'today' | 'practice' | 'teacher' | 'about';
const TODAY = new Date().toISOString().slice(0, 10);

export function App() {
  const s = useSession();
  const [page, setPage] = useState<Page>('today');
  const teacher = s.user ? canUseTeacherPortal(s.user.roles) : false;
  const pages: { id: Page; label: string; show: boolean }[] = [
    { id: 'today', label: 'وِرد اليوم', show: true },
    { id: 'practice', label: 'تدريب الحفظ', show: true },
    { id: 'teacher', label: 'مساحة المعلم', show: teacher },
    { id: 'about', label: 'حالة المنصة', show: true },
  ];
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
        : page === 'today' ? <Today />
        : page === 'practice' ? <Practice />
        : page === 'teacher' && teacher ? <TeacherSpace />
        : <About />}
    </main>
    <footer className="rq-footer">Tech Bokra · RAFIQ foundation preview · ليست نسخة إنتاج</footer>
  </div>;
}

function Today() {
  const s = useSession();
  const reviews = useMemo(() => DEMO_ASSIGNMENTS.map((a, i) => {
    const { date } = nextReviewDate('2026-12-05', i);
    return { ...a, nextReview: date, due: isDue(date, TODAY) };
  }), []);
  return <>
    <section className="rq-hero">
      <span>السلام عليكم{s.user?.displayName ? `، ${s.user.displayName}` : ''}</span>
      <h1>وِرد اليوم</h1>
      <p>خطة الحفظ والمراجعة أدناه بيانات تجريبية لعرض الواجهة. ستُربط بحلقتك بعد تنفيذ وحدة الحلقات.</p>
    </section>
    <div className="rq-stats">
      <Stat v="22" l="صفحة محفوظة" demo /><Stat v="3" l="مراجعات مستحقة" demo /><Stat v="6" l="أيام متتالية" demo />
    </div>
    <div className="rq-grid">
      <Card title="تكليفات الحلقة" aside={<DemoBadge />}>
        <ul className="rq-list">{DEMO_ASSIGNMENTS.map(a => <li key={a.id}>
          <div><div className="rq-list__t">{a.kind === 'hifz' ? 'حفظ' : 'مراجعة'}: سورة {DEMO_SURAH_NAMES[a.surahNumber]} ({a.fromAyah}–{a.toAyah})</div>
            <div className="rq-list__s">الجزء {getJuzNumberForSurahAyah(a.surahNumber, a.fromAyah)} · الموعد {a.dueDate}</div></div>
        </li>)}</ul>
      </Card>
      <Card title="جدول المراجعة المتباعدة" aside={<DemoBadge />}>
        <p className="rq-small rq-muted">الفواصل ({REVIEW_INTERVAL_DAYS.join('، ')} يومًا) تُحسب بالمنطق المشترك نفسه في الجوال والويب.</p>
        <ul className="rq-list">{reviews.map(r => <li key={r.id}>
          <span>سورة {DEMO_SURAH_NAMES[r.surahNumber]}</span>
          <span className="rq-list__s">{r.nextReview} {r.due ? '· مستحقة' : ''}</span>
        </li>)}</ul>
      </Card>
    </div>
    <Card title="ملفي الشخصي">
      <ProfileEditor />
      <p className="rq-small rq-muted">يُحفظ الاسم فقط. لا يمكن تعديل الصلاحيات من هنا.</p>
    </Card>
  </>;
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
