import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, type Timestamp } from 'firebase/firestore';
import {
  APP_CONFIG_PATH, APP_FEATURES_AR, AUDIO_HOST_CREDIT, canUseAdminPortal, CONTENT_SOURCES_AR, countAyahRanges, DAILY_INSPIRATION, DEFAULT_APP_CONFIG,
  DEVELOPER_MESSAGE_AR, exactCoverage, HOME_TEXTS, inspirationText, isProductionApproved, MAHYAY_APP, MODE_LABELS_AR, parseAppConfig, PLAY_APP_FACTS,
  PLAY_CHECKLIST, PLAY_CONTENT_RATING, PLAY_DATA_SAFETY, PLAY_LIMITS, PLAY_PERMISSIONS, PLAY_URLS, QUIZ_LEVEL_AR, QUIZ_LEVEL_MODES, QUIZ_LEVELS,
  QUIZ_MODE_AR, RECITERS, STORE_LISTING_AR, SURAH_AYAH_COUNTS, WEEKDAYS_AR, type AppConfig, type PlayRow,
} from '@rafiq/core';
import { getAyah, surahs, toDisplayText } from '@rafiq/quran-text';
import { arNum, AuthPanel, Brand, Card, DemoBadge, EnvBanner, ProgressView, UserChip, useSession, type StudentSnapshot } from '@rafiq/web-shared';

/**
 * Rafiq web admin dashboard (0.7.2, owner: «لوحة تحكم كاملة على الويب فقط»). Admin accounts only (custom claim).
 * Learner data is read-only here: Firestore rules refuse every admin write except the app settings document.
 */
type Page = 'overview' | 'users' | 'settings' | 'content' | 'audio' | 'play' | 'security';
const PAGES: readonly [Page, string][] = [['overview', 'نظرة عامة'], ['users', 'المستخدمون'], ['settings', 'إعدادات التطبيق'], ['content', 'المحتوى'], ['audio', 'التلاوات والحقوق'], ['play', 'Google Play'], ['security', 'الأمان والبيئة']];
const SITE = (import.meta.env.VITE_RAFIQ_SITE_URL as string | undefined) ?? 'https://rafiq.tech-bokra.com';
const RIGHTS_AR: Record<string, string> = { unverified: 'غير موثّقة — للاختبار الداخلي فقط', 'host-terms-pending': 'شروط المضيف لم تُعتمد — للاختبار الداخلي فقط', approved: 'معتمدة للإصدار' };
const name = (n: number) => surahs()[n - 1]?.name ?? String(n);

export function App() {
  const s = useSession();
  const [page, setPage] = useState<Page>('overview');
  const admin = s.user ? canUseAdminPortal(s.user.roles) : false;
  return <div className="rq-app">
    <EnvBanner app="لوحة التحكم" />
    <header className="rq-top"><div className="rq-top__inner">
      <Brand subtitle="لوحة تحكم رفيق" />
      {admin && <nav className="rq-nav" aria-label="التنقل">
        {PAGES.map(([id, label]) => <button key={id} data-testid={'admin-nav-' + id} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>{label}</button>)}
      </nav>}
      <UserChip />
    </div></header>
    <main className="rq-main">
      {!s.ready ? <p className="rq-muted">جارٍ التحميل…</p>
        : !s.user ? <AuthPanel heading="دخول المشرفين" personas={['admin']} />
        : !admin ? <Card title="لا تملك صلاحية المشرف">
            <p className="rq-muted">لوحة التحكم متاحة فقط للحسابات التي تحمل الصلاحية <code>admin</code> في رمز الدخول، وتُمنح من سكربت خادم موثوق (انظر «الأمان والبيئة»).</p>
          </Card>
        : page === 'overview' ? <Overview go={setPage} />
        : page === 'users' ? <Users />
        : page === 'settings' ? <Settings />
        : page === 'content' ? <Content />
        : page === 'audio' ? <Audio />
        : page === 'play' ? <Play />
        : <Security />}
    </main>
    <footer className="rq-footer">رفيق · لوحة التحكم · Tech Bokra</footer>
  </div>;
}

// ─────────────── data ───────────────
interface UserRow { uid: string; displayName: string; createdAt: Date | null; deleting: boolean }
const toDate = (v: unknown) => (v && typeof (v as Timestamp).toDate === 'function' ? (v as Timestamp).toDate() : null);
function useUsers() {
  const s = useSession();
  const [rows, setRows] = useState<UserRow[] | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!s.db) { setRows([]); return; }
    getDocs(query(collection(s.db, 'users'), limit(500))).then(q => setRows(q.docs.map(d => {
      const x = d.data();
      return { uid: d.id, displayName: String(x.displayName ?? ''), createdAt: toDate(x.createdAt), deleting: 'deletionRequestedAt' in x };
    })), e => setErr(String(e)));
  }, [s.db]);
  return { rows, err };
}
function useConfig() {
  const s = useSession();
  const [cfg, setCfg] = useState<AppConfig | null>(null), [meta, setMeta] = useState<{ at: Date | null; by: string } | null>(null);
  const load = () => { if (!s.db) { setCfg(DEFAULT_APP_CONFIG); return; } getDoc(doc(s.db, APP_CONFIG_PATH)).then(d => { setCfg(parseAppConfig(d.data())); setMeta(d.exists() ? { at: toDate(d.data()?.updatedAt), by: String(d.data()?.updatedBy ?? '') } : null); }, () => setCfg(DEFAULT_APP_CONFIG)); };
  useEffect(load, [s.db]);
  return { cfg, meta, reload: load };
}
const Kpi = ({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) =>
  <div className="rq-card" data-testid={testId} style={{ textAlign: 'center' }}><div className="rq-small rq-muted">{label}</div><div style={{ fontSize: '2rem', fontWeight: 700 }}>{value}</div></div>;
const Rows = ({ rows }: { rows: readonly PlayRow[] }) => <table className="rq-table"><tbody>{rows.map(r =>
  <tr key={r.item}><th style={{ width: '30%' }}>{r.item}</th><td>{r.answer}{r.note && <div className="rq-small rq-muted">{r.note}</div>}</td></tr>)}</tbody></table>;

// ─────────────── pages ───────────────
function Overview({ go }: { go: (p: Page) => void }) {
  const s = useSession(); const { rows } = useUsers(); const { cfg } = useConfig();
  const now = Date.now(), days = (n: number) => (rows ?? []).filter(u => u.createdAt && now - u.createdAt.getTime() <= n * 864e5).length;
  const approved = RECITERS.filter(isProductionApproved).length;
  return <>
    <section className="rq-hero"><span>رفيق ٠٫٧٫٢</span><h1>لوحة التحكم</h1><p>المستخدمون، إعدادات التطبيق، المحتوى، التلاوات وحقوقها، ومتطلبات Google Play — في مكان واحد.</p></section>
    {!s.db && <p className="rq-note"><DemoBadge /> وضع العرض: لا اتصال بقاعدة بيانات، فالأرقام صفر.</p>}
    <div className="rq-grid">
      <Kpi testId="kpi-users" label="الحسابات" value={rows ? arNum(rows.filter(u => !u.deleting).length) + (rows.length >= 500 ? '+' : '') : '…'} />
      <Kpi label="جدد آخر ٧ أيام" value={rows ? arNum(days(7)) : '…'} />
      <Kpi label="جدد آخر ٣٠ يومًا" value={rows ? arNum(days(30)) : '…'} />
      <Kpi label="طلبات حذف قيد التنفيذ" value={rows ? arNum(rows.filter(u => u.deleting).length) : '…'} />
      <Kpi label="قرّاء معتمدون للإصدار" value={arNum(approved)} />
      <Kpi label="رسائل «آية وحكمة اليوم»" value={arNum(DAILY_INSPIRATION.length)} />
    </div>
    <div className="rq-grid">
      <Card title="إعدادات التطبيق الآن">{!cfg ? <p className="rq-muted">…</p> : <ul className="rq-list">
        <li><span>الإعلان في الصفحة الرئيسية</span><span>{cfg.announcement.active ? 'ظاهر' : 'مخفي'}</span></li>
        {(Object.keys(APP_FEATURES_AR) as (keyof AppConfig['features'])[]).map(k => <li key={k}><span>{APP_FEATURES_AR[k].title}</span><span>{cfg.features[k] ? 'مفعّل' : 'موقوف'}</span></li>)}
      </ul>}<button className="rq-btn" onClick={() => go('settings')}>تعديل الإعدادات</button></Card>
      <Card title="قبل الإصدار على Google Play"><ul className="rq-list">{PLAY_CHECKLIST.map(c => <li key={c.step}><span>{c.step}</span><span className="rq-small">{c.owner ? 'المالك' : 'جاهز للمراجعة'}</span></li>)}</ul>
        <button className="rq-btn" onClick={() => go('play')}>صفحة Google Play</button></Card>
      <Card title="مبادئ ثابتة"><ul className="rq-list">
        <li><span>التسجيلات الصوتية</span><span>على جهاز المتعلم فقط</span></li>
        <li><span>تقييم التلاوة</span><span>لا تقييم آلي؛ التسميع بالكتابة تجريبي وعلى الجهاز</span></li>
        <li><span>بدون حساب</span><span>كل الميزات تعمل والتقدّم على الجهاز</span></li>
        <li><span>الإشعارات</span><span>محلية على الهاتف، بلا خادم</span></li>
        <li><span>الخطة</span><span>Spark (مجانية) — بلا Cloud Functions</span></li>
      </ul></Card>
    </div>
  </>;
}

function Users() {
  const s = useSession(); const { rows, err } = useUsers();
  const [q, setQ] = useState(''), [sel, setSel] = useState<string | null>(null), [snap, setSnap] = useState<StudentSnapshot | null>(null), [e2, setE2] = useState<string | null>(null);
  useEffect(() => { if (!sel) return; setSnap(null); setE2(null); s.repo.load(sel).then(setSnap, e => setE2(String(e))); }, [sel, s.repo]);
  const shown = useMemo(() => (rows ?? []).filter(u => !q.trim() || u.displayName.includes(q.trim()) || u.uid.startsWith(q.trim())).sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)), [rows, q]);
  if (!s.db) return <Card title="المستخدمون" aside={<DemoBadge />}><p className="rq-muted">قائمة المستخدمين متاحة حين تتصل اللوحة بمشروع Firebase.</p></Card>;
  const memorized = snap ? (() => { try { return countAyahRanges(exactCoverage(snap).all); } catch { return 0; } })() : 0;
  const p = snap?.plan;
  return <>
    <p className="rq-note">عرض للقراءة فقط. لا يستطيع المشرف تعديل بيانات المستخدمين؛ قواعد Firestore ترفض أي كتابة منه. ضيوف التطبيق (بلا حساب) لا يظهرون هنا لأن بياناتهم على أجهزتهم.</p>
    {err && <p className="rq-error">{err}</p>}
    <div className="rq-grid" style={{ gridTemplateColumns: 'minmax(240px, 1fr) minmax(0, 3fr)' }}>
      <Card title={`الحسابات (${arNum(shown.length)})`}>
        <input placeholder="ابحث بالاسم أو المعرّف" value={q} onChange={e => setQ(e.target.value)} data-testid="users-search" />
        {!rows ? <p className="rq-muted">جارٍ التحميل…</p> : <ul className="rq-list">{shown.map(u =>
          <li key={u.uid} style={{ cursor: 'pointer', outline: sel === u.uid ? '2px solid var(--rafiq-green)' : undefined }} onClick={() => setSel(u.uid)}>
            <div><div className="rq-list__t">{u.deleting ? 'حساب قيد الحذف' : u.displayName || '—'}</div><div className="rq-list__s"><span dir="ltr">{u.uid.slice(0, 10)}…</span>{u.createdAt ? ' · ' + u.createdAt.toLocaleDateString('ar-EG') : ''}</div></div>
          </li>)}</ul>}
      </Card>
      <div className="rq-stack">
        {!sel ? <Card title="اختر حسابًا"><p className="rq-muted">اختر حسابًا لعرض خطته ومحفوظه وتقدّمه.</p></Card>
          : e2 ? <p className="rq-error">{e2}</p>
          : !snap ? <p className="rq-muted">جارٍ التحميل…</p>
          : <>
            <Card title="الخطة">{p ? <table className="rq-table"><tbody>
              <tr><th>الهدف</th><td>{p.mode === 'revise' ? 'تعهّد (مراجعة فقط)' : 'حفظ مع مراجعة'}</td></tr>
              <tr><th>النطاق</th><td>{p.surahs?.length ? 'سور: ' + p.surahs.map(name).join('، ') : p.juzs?.length ? 'أجزاء: ' + p.juzs.map(arNum).join('، ') : `صفحات ${arNum(p.scope.fromPage)}–${arNum(p.scope.toPage)}`} ({p.direction === 'backward' ? 'من الآخر' : 'من الأول'})</td></tr>
              <tr><th>المقدار اليومي</th><td>{p.mode === 'revise' ? `${arNum(p.revisePagesPerDay ?? 0)} صفحة مراجعة` : p.unit === 'ayah' ? `${arNum(p.newAyahsPerDay)} آيات` : `${arNum(p.newPagesPerDay)} صفحة`}</td></tr>
              <tr><th>الأيام</th><td>{p.studyDays.map(d => WEEKDAYS_AR[d]).join('، ')}</td></tr>
              <tr><th>البداية</th><td>{p.startDate}</td></tr>
            </tbody></table> : <p className="rq-muted">بلا خطة.</p>}</Card>
            <Card title="المحفوظ"><p>{arNum(memorized)} آية من ٦٬٢٣٦ {snap.exactLedger ? '· الورد الموحد مفعّل' : ''}</p></Card>
            <ProgressView snap={snap} />
          </>}
      </div>
    </div>
  </>;
}

function Settings() {
  const s = useSession(); const { cfg, meta, reload } = useConfig();
  const [draft, setDraft] = useState<AppConfig | null>(null), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (cfg) setDraft(cfg); }, [cfg]);
  if (!draft) return <p className="rq-muted">جارٍ التحميل…</p>;
  const save = async () => {
    if (!s.db || !s.user) return;
    setBusy(true); setMsg(null);
    try { await setDoc(doc(s.db, APP_CONFIG_PATH), { ...draft, updatedAt: serverTimestamp(), updatedBy: s.user.uid }); setMsg({ ok: true, t: 'حُفظت الإعدادات. تصل إلى التطبيقات عند فتحها.' }); reload(); }
    catch (e) { setMsg({ ok: false, t: 'تعذّر الحفظ: ' + String(e) }); } finally { setBusy(false); }
  };
  const a = draft.announcement;
  return <>
    {!s.db && <p className="rq-note"><DemoBadge /> وضع العرض: لا يمكن الحفظ.</p>}
    <Card title="إعلان في الصفحة الرئيسية">
      <p className="rq-small rq-muted">رسالة قصيرة تظهر لكل المستخدمين (مع الضيوف) أعلى الصفحة الرئيسية على الويب وأندرويد. لا تُرسل إشعارًا.</p>
      <label className="rq-check"><input type="checkbox" data-testid="cfg-ann-active" checked={a.active} onChange={e => setDraft({ ...draft, announcement: { ...a, active: e.target.checked } })} />إظهار الإعلان</label>
      <label>النص ({arNum(a.text.length)} من ٤٠٠)<textarea data-testid="cfg-ann-text" rows={3} maxLength={400} value={a.text} onChange={e => setDraft({ ...draft, announcement: { ...a, text: e.target.value } })} /></label>
      <div className="rq-seg"><button aria-pressed={a.tone === 'info'} onClick={() => setDraft({ ...draft, announcement: { ...a, tone: 'info' } })}>عادي</button><button aria-pressed={a.tone === 'warn'} onClick={() => setDraft({ ...draft, announcement: { ...a, tone: 'warn' } })}>تنبيه</button></div>
    </Card>
    <Card title="تشغيل الميزات وإيقافها">
      {(Object.keys(APP_FEATURES_AR) as (keyof AppConfig['features'])[]).map(k => <label key={k} className="rq-check"><input type="checkbox" data-testid={'cfg-' + k} checked={draft.features[k]} onChange={e => setDraft({ ...draft, features: { ...draft.features, [k]: e.target.checked } })} />
        <span><strong>{APP_FEATURES_AR[k].title}</strong> <span className="rq-small rq-muted">— {APP_FEATURES_AR[k].sub}</span></span></label>)}
      <p className="rq-small rq-muted">الإيقاف من هنا يغلب اختيار المستخدم؛ التشغيل لا يفرض شيئًا على من أوقف الميزة بنفسه.</p>
    </Card>
    {msg && <p className={msg.ok ? 'rq-success' : 'rq-error'} role="status">{msg.t}</p>}
    <div className="rq-row"><button className="rq-btn rq-btn--primary" data-testid="cfg-save" disabled={busy || !s.db} onClick={() => void save()}>حفظ الإعدادات</button>
      {meta && <span className="rq-small rq-muted">آخر تعديل: {meta.at?.toLocaleString('ar-EG') ?? '—'} · <span dir="ltr">{meta.by.slice(0, 8)}…</span></span>}</div>
  </>;
}

function Content() {
  const read = (s: number, a: number) => toDisplayText(getAyah(s, a).text);
  const counts = { ayah: 0, hadith: 0, advice: 0 }; for (const x of DAILY_INSPIRATION) counts[x.kind]++;
  return <>
    <Card title="رسالة المطوّر"><p>{DEVELOPER_MESSAGE_AR}</p><p className="rq-small">إشارة إلى {MAHYAY_APP.name}: {MAHYAY_APP.pitch} — <a href={MAHYAY_APP.url} target="_blank" rel="noreferrer">صفحته على Google Play</a></p></Card>
    <Card title="نص أعلى الصفحة الرئيسية (يتبدّل يوميًا)"><ol>{HOME_TEXTS.map((t, i) => <li key={i}>{t.kind === 'ayah' ? <>﴿{read(t.surah, t.ayah)}﴾ — سورة {name(t.surah)} {arNum(t.ayah)}</> : <>{t.text} — <span className="rq-small">{t.source}</span></>}</li>)}</ol></Card>
    <Card title={`آية وحكمة اليوم (${arNum(DAILY_INSPIRATION.length)} رسالة: ${arNum(counts.ayah)} آية، ${arNum(counts.hadith)} حديثًا، ${arNum(counts.advice)} وصية)`}>
      <p className="rq-small rq-muted">الآيات تُقرأ من نص المصحف المعتمد بالإحالة. الأحاديث من الصحيحين أو بتصحيح الترمذي، ومصدر كل حديث معروض. الوصايا من كلام Tech Bokra غير منسوبة لأحد. يُستحسن مراجعتها شرعيًا قبل الإصدار.</p>
      <ol data-testid="content-inspiration">{DAILY_INSPIRATION.map((x, i) => { const t = inspirationText(x, read, name); return <li key={i} style={{ marginBottom: 6 }}><strong className="rq-small">{t.title}:</strong> {t.body}</li>; })}</ol>
    </Card>
    <Card title="الاختبارات"><table className="rq-table"><thead><tr><th>المستوى</th><th>الأنواع</th></tr></thead><tbody>{QUIZ_LEVELS.map(l => <tr key={l}><td>{QUIZ_LEVEL_AR[l].title}</td><td>{QUIZ_LEVEL_MODES[l].map(m => QUIZ_MODE_AR[m]).join('، ')}</td></tr>)}</tbody></table></Card>
    <Card title="مصادر المحتوى وتراخيصه"><table className="rq-table"><tbody>{CONTENT_SOURCES_AR.map(c => <tr key={c.what}><th>{c.what}</th><td>{c.source} — {c.license} · <a href={c.url} target="_blank" rel="noreferrer">{c.url.replace('https://', '')}</a></td></tr>)}</tbody></table></Card>
  </>;
}

function Audio() {
  return <>
    <p className="rq-note">اعتمد المالك MP3Quran للإصدار في ٢ يناير ٢٠٢٧ بناءً على بيان الموقع بإتاحة مواده لكل زائر أو مطوّر. حقوق المنتجين الأصليين لكل تسجيل لم تُخلَّص منفصلة (مخاطرة قبلها المالك). بقية المصادر للاختبار الداخلي فقط ولا تدخل نسخة المتجر. السجل الكامل: docs/AUDIO-RIGHTS-REGISTER.md.</p>
    <Card title={`القرّاء (${arNum(RECITERS.length)})`}><table className="rq-table"><thead><tr><th>القارئ</th><th>الرواية</th><th>المضيف</th><th>الحقوق</th><th>نسخة المتجر</th></tr></thead>
      <tbody>{RECITERS.map(r => <tr key={r.id}><td>{r.nameAr}</td><td>{r.styleAr}</td><td>{AUDIO_HOST_CREDIT[r.host]}</td><td>{RIGHTS_AR[r.rights.status]}{r.rights.approvedOn ? ` (${r.rights.approvedOn})` : ''}</td><td>{isProductionApproved(r) ? '✓' : '—'}</td></tr>)}</tbody></table></Card>
    <Card title="الاستماع للسور كاملة"><p>قائمة قرّاء MP3Quran الكاملة تُقرأ من واجهته العامة وتُخزَّن أسبوعًا، والملفات تُبث من خوادمه مباشرة. مفعّل في كل النسخ منذ اعتماد MP3Quran.</p></Card>
  </>;
}

function Play() {
  const urls = PLAY_URLS(SITE);
  const len = (t: string) => [...t].length;
  const Field = ({ label, text, max, id }: { label: string; text: string; max: number; id: string }) => <div className="rq-stack">
    <div className="rq-row"><strong>{label}</strong><span className={len(text) > max ? 'rq-error' : 'rq-small rq-muted'} data-testid={'play-len-' + id}>{arNum(len(text))} / {arNum(max)}</span>
      <button className="rq-btn rq-btn--ghost" onClick={() => void navigator.clipboard?.writeText(text)}>نسخ</button></div>
    <div className="rq-card" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.9 }}>{text}</div></div>;
  return <>
    <p className="rq-note">مسودات لما تطلبه Google Play. لا شيء يُرسل من هنا؛ المالك يراجعها ثم ينسخها إلى Play Console. النسخة المحفوظة في المستودع: docs/store/.</p>
    <Card title="صفحة المتجر"><Field id="title" label="اسم التطبيق" text={STORE_LISTING_AR.title} max={PLAY_LIMITS.title} /><Field id="short" label="الوصف القصير" text={STORE_LISTING_AR.short} max={PLAY_LIMITS.short} /><Field id="full" label="الوصف الكامل" text={STORE_LISTING_AR.full} max={PLAY_LIMITS.full} /></Card>
    <Card title="الروابط المطلوبة"><table className="rq-table"><tbody>
      <tr><th>سياسة الخصوصية</th><td><a href={urls.privacy} target="_blank" rel="noreferrer" dir="ltr">{urls.privacy}</a></td></tr>
      <tr><th>حذف الحساب والبيانات</th><td><a href={urls.deletion} target="_blank" rel="noreferrer" dir="ltr">{urls.deletion}</a></td></tr>
      <tr><th>الشروط</th><td><a href={urls.terms} target="_blank" rel="noreferrer" dir="ltr">{urls.terms}</a></td></tr>
      <tr><th>الدعم</th><td><a href={urls.support} target="_blank" rel="noreferrer" dir="ltr">{urls.support}</a></td></tr>
    </tbody></table><p className="rq-small rq-muted">تُنشر على نطاق الإصدار حين يُنشأ مشروع الإصدار؛ الروابط على النطاق المخطط (site/config.json) ولم تُنشر بعد.</p></Card>
    <Card title="بيانات التطبيق"><Rows rows={PLAY_APP_FACTS} /></Card>
    <Card title="أمان البيانات (Data safety)"><Rows rows={PLAY_DATA_SAFETY} /></Card>
    <Card title="الأذونات وسببها"><Rows rows={PLAY_PERMISSIONS} /></Card>
    <Card title="تصنيف المحتوى"><Rows rows={PLAY_CONTENT_RATING} /></Card>
    <Card title="خطوات الإصدار"><ol>{PLAY_CHECKLIST.map(c => <li key={c.step}>{c.step} {c.owner && <span className="rq-small rq-muted">(المالك)</span>}</li>)}</ol></Card>
  </>;
}

function Security() {
  const s = useSession();
  const rows: [string, string][] = [
    ['البيئة الحالية', MODE_LABELS_AR[s.mode]],
    ['المشروع', s.projectId ?? 'لا يوجد (وضع العرض)'],
    ['قواعد Firestore', 'منع افتراضي؛ بيانات كل مستخدم له وحده؛ المشرف يقرأ فقط؛ config/app يكتبه المشرف فقط بشكل محدد ويقرؤه الجميع'],
    ['الصلاحيات', 'custom claims فقط (admin، tester) عبر سكربت خادم؛ لا أزرار لمنحها هنا'],
    ['التسجيلات', 'لا تُرفع إلى Firebase إطلاقًا'],
    ['الخطة', 'Spark (مجانية)، بلا فوترة'],
  ];
  return <>
    <Card title="الأمان والبيئة"><table className="rq-table"><tbody>{rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table></Card>
    <Card title="منح صلاحية المشرف"><p className="rq-note">تُمنح كـ custom claim بسكربت يشغّله مشغّل معتمد:</p>
      <pre dir="ltr" className="rq-card" style={{ overflowX: 'auto', fontSize: 13 }}>{`cd firebase && npm run grant-role -- --project <project-id> --uid <UID> --role admin --confirm`}</pre></Card>
    <Card title="عدد آيات المصحف"><p className="rq-small">{arNum(SURAH_AYAH_COUNTS.reduce((a, b) => a + b, 0))} آية في {arNum(SURAH_AYAH_COUNTS.length)} سورة — يُتحقق منه آليًا في كل بناء.</p></Card>
  </>;
}
