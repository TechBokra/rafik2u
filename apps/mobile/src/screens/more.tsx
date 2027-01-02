import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { doc, getDoc, setDoc } from '@react-native-firebase/firestore';
import { AUDIO_HOST_CREDIT, APP_DEDICATION_AR, CONTENT_SOURCES_AR, DEFAULT_REMINDER, DEFAULT_INSPIRE, DEFAULT_SURPRISE, FOLLOW_KIND_AR, DEVELOPER_MESSAGE_AR, MAHYAY_APP, type ReminderPrefs, type ReminderTime, reciterById, hijriLabel, localToday, weekdayLabel } from '@rafiq/core';
import { sourcesInfo } from '@rafiq/quran-text';
import { useAudioPlayer } from 'expo-audio';
import { colors } from '../theme';
import { clients, firebaseEnabled, mode } from '../firebase';
import { authErrorAr, googleEnabled, useStore } from '../store';
import { deleteAllRecordings, deleteRecording, listRecordings, type RecordingInfo } from '../recorder';
import { surahName } from '../quran';
import { arNum, Back, Body, Btn, Card, Field, Muted, Notice, Pill, Row, Title, Toggle } from '../ui';
import { GoalEditor, InventoryScreen, Onboarding, ReciterList } from './goal';
import { CoverageScreen } from './coverage';
import { requestReminderPermission, scheduleTestReminder } from '../reminders';

/** Research track R1 runs in the browser (on-device recognition); internal builds link to it. */
const R1_LAB_URL = 'https://rafiq-dev-techbokra.web.app/#r1';

export type Sub = null | 'listening' | 'reciter' | 'goal' | 'inventory' | 'legacy-inventory' | 'account' | 'recordings' | 'journey' | 'about' | 'testers' | 'date';

/** The open sub-screen is kept by the Shell, so a reload (e.g. after signing in) returns to the same place. */
export function MoreScreen({ sub, setSub, scrollToTop }: { sub: Sub; setSub: (s: Sub) => void; scrollToTop?: () => void }) {
  const st = useStore();
  const back = () => setSub(null);
  if (sub === 'goal') return <GoalEditor back={back} />;
  if (sub === 'inventory') return <CoverageScreen key={st.uid} back={back} scrollToTop={scrollToTop} />;
  if (sub === 'legacy-inventory' && st.snap?.plan && !st.snap.exactLedger) return <InventoryScreen back={back} />;
  if (sub === 'listening') return <ListeningSettings back={back} />;
  if (sub === 'reciter') return <><Back onPress={back} /><Card title="القارئ"><ReciterList /></Card></>;
  if (sub === 'account') return <AccountScreen back={back} />;
  if (sub === 'recordings') return <RecordingsScreen back={back} />;
  if (sub === 'journey') return <Onboarding renew done={back} />;
  if (sub === 'about') return <AboutScreen back={back} />;
  if (sub === 'date') return <DateSettings back={back} />;
  if (sub === 'testers') return <TesterTools back={back} />;
  const r = reciterById(st.prefs.reciterId);
  const item = (id: Sub, title: string, sub: string) => <Pressable key={String(id)} testID={`more-${id}`} accessibilityRole="button" onPress={() => setSub(id)}
    style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line, gap: 2 }}>
    <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'right' }}>{title}</Text><Muted>{sub}</Muted>
  </Pressable>;
  return <Card>
    {item('account', st.account.kind === 'account' ? 'حسابي والمزامنة' : 'احفظ تقدّمك في حساب', st.account.kind === 'account' ? (st.account.email ?? '') : 'اختياري — للمزامنة مع الويب وعدم فقدان التقدّم')}
    {item('reciter', 'القارئ', `${r.nameAr} — ${r.styleAr}`)}
    {item('listening', 'الإشعارات والاستماع', st.prefs.reminder?.enabled ? 'الإشعارات مفعّلة' : 'مواعيد الحفظ والمراجعة، آية اليوم، السؤال المفاجئ')}
    {item('journey', 'تخصيص رحلة جديدة', 'ابدأ مسار حفظ جديدًا من البداية، ويبقى ما حفظته')}
    {item('goal', 'هدف الحفظ', 'السور، المقدار اليومي، أيام الحفظ')}
    {item('inventory', 'محفوظي', 'حدّد سورًا وآيات ثم راجعها بنفسك')}
    {st.snap?.plan && !st.snap.exactLedger && item('legacy-inventory', 'محفوظ الصفحات (سابقًا)', 'إضافة صفحات إلى المراجعة وفق الخطة الحالية')}
    {item('date', 'التاريخ الهجري', `${hijriLabel(localToday(), st.prefs.hijriOffset ?? 0)}${st.prefs.hijriOffset ? ' (معدّل)' : ''}`)}
    {item('recordings', 'تسجيلاتي', 'على هذا الجهاز فقط')}
    {item('about', 'عن رفيق', 'رسالة المطوّر، المصادر والحقوق والخصوصية')}
    <Pressable testID="more-mahyay" accessibilityRole="link" onPress={() => void Linking.openURL(MAHYAY_APP.url)} style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line, gap: 2 }}>
      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'right' }}>تطبيق {MAHYAY_APP.name} ↗</Text><Muted>{MAHYAY_APP.pitch}</Muted>
    </Pressable>
    {process.env.EXPO_PUBLIC_RAFIQ_RELEASE !== 'production' && <Pressable testID="more-r1" accessibilityRole="link" onPress={() => void Linking.openURL(R1_LAB_URL)}
      style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line, gap: 2 }}>
      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'right' }}>تجربة: المصحف الخفي (بحث)</Text>
      <Muted>يفتح في المتصفح. للتجربة فقط، وليس تقييمًا للتلاوة</Muted>
    </Pressable>}
    {firebaseEnabled && item('testers', 'أدوات المختبرين', 'لفريق الاختبار فقط')}
  </Card>;
}

/** Hijri adjustment as in Mahyay: one day back or forward to follow the local moon sighting. */
function DateSettings({ back }: { back: () => void }) {
  const st = useStore(); const off = st.prefs.hijriOffset ?? 0; const today = localToday();
  return <><Back onPress={back} /><Card title="التاريخ الهجري">
    <Muted>التقويم: أم القرى. إن اختلف عن رؤية الهلال في بلدك فاضبطه يومًا.</Muted>
    <Row>{([[-1, 'يوم ناقص'], [0, 'بلا تعديل'], [1, 'يوم زائد']] as const).map(([v, t]) =>
      <Toggle key={v} testID={`hijri-${v}`} title={t} selected={off === v} onPress={() => void st.setPrefs({ hijriOffset: v })} />)}</Row>
    <Body testID="hijri-preview">اليوم: {weekdayLabel(today)} {hijriLabel(today, off)}</Body>
  </Card></>;
}

// ─────────────── Account & sync ───────────────
export function AccountScreen({ back }: { back: () => void }) {
  const st = useStore();
  const [modeIn, setModeIn] = useState<'in' | 'up'>('up');
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok?: string) => { setBusy(true); setMsg(null); try { await fn(); if (ok) setMsg({ ok: true, t: ok }); } catch (e) { setMsg({ ok: false, t: authErrorAr(e) }); } finally { setBusy(false); } };
  if (!st.canSync) return <><Back onPress={back} /><Notice>هذه النسخة تعمل على الجهاز فقط ولا تدعم المزامنة.</Notice></>;
  if (st.account.kind === 'account') {
    const a = st.account;
    return <><Back onPress={back} />
      <Card title="حسابي">
        <Body>{a.email}</Body>
        {st.lastImport && <Notice tone="ok">نُقل تقدّمك من هذا الجهاز إلى حسابك: {arNum(st.lastImport.surahs)} سورة و{arNum(st.lastImport.pages)} صفحة{st.lastImport.plan ? ' وهدف الحفظ' : ''}{st.lastImport.inventoryAyahs ? ` و${arNum(st.lastImport.inventoryAyahs)} آية من المحفوظ المحدد` : ''}. لم يُستبدل شيء كان في حسابك.</Notice>}
        <Field testID="display-name" label="اسمك" value={name || a.displayName || ''} onChangeText={setName} maxLength={80} />
        <Btn small title="حفظ الاسم" disabled={busy || !name.trim()} onPress={() => void run(() => st.saveName(name), 'تم حفظ الاسم.')} />
        {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
        <Muted>تقدّمك متزامن مع بوابة الويب. التسجيلات الصوتية لا تُرفع أبدًا.</Muted>
        <Btn kind="ghost" title="تسجيل الخروج" onPress={() => void st.signOut()} />
      </Card>
      <GuestProgressCard />
      <DeleteAccountCard /></>;
  }
  return <><Back onPress={back} />
    <Card title="احفظ تقدّمك في حساب">
      <Body>عند إنشاء حساب أو الدخول، سيعرض رفيق تقدّم الضيف المتاح للنقل. أنت تختار «نقل إلى حسابي» أو «احتفظ به على الجهاز فقط»، دون استبدال ما في حسابك.</Body>
      <Row><Toggle testID="tab-signup" title="حساب جديد" selected={modeIn === 'up'} onPress={() => setModeIn('up')} /><Toggle testID="tab-signin" title="لدي حساب" selected={modeIn === 'in'} onPress={() => setModeIn('in')} /></Row>
      {modeIn === 'up' && <Field testID="name" label="اسمك" value={name} onChangeText={setName} maxLength={80} />}
      <Field testID="email" label="البريد" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Field testID="password" label="كلمة المرور" value={pw} onChangeText={setPw} secureTextEntry placeholder="٨ أحرف على الأقل" />
      <Btn testID="auth-submit" kind="primary" title={modeIn === 'in' ? 'دخول' : 'إنشاء حساب'} disabled={busy || !email || pw.length < (modeIn === 'up' ? 8 : 1)}
        onPress={() => void run(() => (modeIn === 'in' ? st.signIn(email, pw) : st.signUp(email, pw, name)))} />
      {googleEnabled && <Btn testID="auth-google" title="المتابعة باستخدام Google" disabled={busy} onPress={() => void run(async () => {
        if ((await st.signInGoogle()) === 'cancelled') setMsg({ ok: true, t: 'أُلغي اختيار الحساب. لم يتغيّر شيء، وتقدّمك على الجهاز كما هو.' });
      })} />}
      {modeIn === 'in' && <Btn kind="ghost" title="نسيت كلمة المرور" disabled={busy || !email} onPress={() => void run(() => st.resetPassword(email), 'أُرسل رابط الاستعادة إن كان الحساب موجودًا.')} />}
      {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
      <Muted>هذه نسخة تجريبية: استخدم بيانات اختبار فقط.</Muted>
    </Card></>;
}

// ─────────────── Recordings ───────────────
function RecordingsScreen({ back }: { back: () => void }) {
  const [items, setItems] = useState<RecordingInfo[]>(() => listRecordings());
  const player = useAudioPlayer(null);
  const refresh = () => setItems(listRecordings());
  return <><Back onPress={back} />
    <Card title="تسجيلاتي" aside={<Pill label="على هذا الجهاز فقط" />}>
      <Muted>تسجيلاتك خاصة بك: لا تُرفع إلى أي خادم، وتُحذف عند حذفها هنا أو عند حذف التطبيق.</Muted>
      {items.length === 0 ? <Body>لا توجد تسجيلات.</Body> : items.map(x => <View key={x.uri} style={{ gap: 6, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line }}>
        <Body>{labelOf(x.tag)}</Body>
        <Muted>{new Date(x.at).toLocaleString('ar-EG')} · {arNum(Math.max(1, Math.round(x.size / 1024)))} ك.ب</Muted>
        <Row><Btn small title="▶ استمع" onPress={() => { player.replace({ uri: x.uri }); player.play(); }} /><Btn small kind="ghost" title="حذف" onPress={() => { player.pause(); deleteRecording(x.uri); refresh(); }} /></Row>
      </View>)}
      {items.length > 0 && <Btn kind="ghost" title="حذف كل التسجيلات" onPress={() => { player.pause(); deleteAllRecordings(); refresh(); }} />}
    </Card></>;
}
function labelOf(tag: string) {
  const m = tag.match(/^(\d+)-(\d+)-(\d+)$/);
  if (m) return `سورة ${surahName(Number(m[1]))} — الآيات ${arNum(m[2])}–${arNum(m[3])}`;
  const p = tag.match(/^p(\d+)$/);
  return p ? `صفحة ${arNum(p[1])}` : tag;
}

// ─────────────── About / credits ───────────────
function AboutScreen({ back }: { back: () => void }) {
  const src = sourcesInfo();
  return <><Back onPress={back} />
    <Card title="عن رفيق">
      <Body>رفيق تطبيق لمساعدة المتعلم على حفظ القرآن ومراجعته يوميًا: استمع، احفظ، سمّع لنفسك، اختبر نفسك، راجع.</Body>
      <Body bold testID="developer-message">رسالة المطوّر</Body>
      <Body>{DEVELOPER_MESSAGE_AR}</Body>
      {APP_DEDICATION_AR.slice(1).map(t => <Body key={t} bold>{t}</Body>)}
      <Muted>رحمهما الله وجعل هذا العمل في ميزان حسناتهما.</Muted>
      <Body bold>المصادر</Body>
      {CONTENT_SOURCES_AR.map(c => <Muted key={c.what}>{c.what}: {c.source} — {c.license} ({c.url.replace('https://', '')})</Muted>)}
      <Body bold>التلاوات</Body>
      <Muted>تُبث التلاوات من {AUDIO_HOST_CREDIT.mp3quran}{process.env.EXPO_PUBLIC_RAFIQ_RELEASE === 'production' ? '' : `، وفي نسخ الاختبار أيضًا من ${AUDIO_HOST_CREDIT['quran-foundation']} و${AUDIO_HOST_CREDIT.everyayah}`}، وحقوقها لأصحابها. تُستخدم للاستماع الشخصي والتعليمي دون مقابل، ويُذكر القارئ والمصدر عند كل تشغيل.</Muted>
      <Body bold>الخطوط والهوية</Body>
      <Muted>خط المصحف: Amiri Quran (رخصة SIL Open Font License 1.1). الشعار والهوية تصميم أصلي لرفيق.</Muted>
      <Body bold>الخصوصية</Body>
      <Muted>بدون حساب: كل شيء على جهازك. مع حساب: يُحفظ تقدّمك فقط (الهدف والسور والصفحات والأيام). التسجيلات الصوتية لا تغادر جهازك أبدًا. لا يوجد تقييم آلي للتلاوة أو التجويد.</Muted>
      <Muted>نسخة تجريبية {mode === 'dev' ? '(بيئة الاختبار)' : ''}.</Muted>
    </Card></>;
}

// ─────────────── Tester tools (dev builds only) ───────────────
function TesterTools({ back }: { back: () => void }) {
  const st = useStore();
  const [check, setCheck] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function expectDenied(label: string, action: () => Promise<unknown>) {
    setBusy(true);
    try { await action(); setCheck(`✗ خطأ أمني: نجحت عملية «${label}» وكان يجب رفضها. أبلغ الفريق.`); }
    catch (e) { const code = (e as { code?: string })?.code ?? ''; setCheck(code.includes('permission-denied') ? `✓ رُفضت عملية «${label}» كما هو متوقع.` : `تعذّر الاختبار (${code || 'خطأ اتصال'}).`); }
    finally { setBusy(false); }
  }
  if (st.account.kind !== 'account') return <><Back onPress={back} /><Notice>سجّل الدخول بحساب اختبار لتشغيل فحوص الأمان.</Notice></>;
  const uid = st.account.uid;
  return <><Back onPress={back} />
    <Card title="فحوص الأمان (للمختبرين)">
      <Muted>كل فحص يجب أن يُرفض. أي نتيجة ✗ تعني خللًا يجب الإبلاغ عنه.</Muted>
      <Btn small disabled={busy} title="منح نفسي صلاحية معلم" onPress={() => void expectDenied('منح صلاحية', () => setDoc(doc(clients().db, 'users', uid), { role: 'teacher' }, { merge: true }))} />
      <Btn small disabled={busy} title="قراءة بيانات مستخدم آخر" onPress={() => void expectDenied('قراءة مستخدم آخر', () => getDoc(doc(clients().db, 'users', 'some-other-user')))} />
      <Btn small disabled={busy} title="تزوير تقدّم صفحة" onPress={() => void expectDenied('تزوير التقدم', () => setDoc(doc(clients().db, `users/${uid}/pages/1`), { page: 1, stage: 5, memorizedAt: '2026-01-01', nextReview: '2026-02-01', lastReviewed: '2026-01-01', reviews: 0, lapses: 0, updatedAt: new Date() }))} />
      <Btn small disabled={busy} title="تزوير تقدّم سورة" onPress={() => void expectDenied('تزوير السورة', () => setDoc(doc(clients().db, `users/${uid}/surahs/2`), { surah: 2, done: 286, startedOn: '2026-01-01', updatedOn: '2026-01-01', todayStart: 0, completedOn: '2026-01-01', lastSessionId: 'sxxxxxxxxxxxxxxxxxxxx', updatedAt: new Date() }))} />
      {check && <Notice tone={check.startsWith('✓') ? 'ok' : 'error'}>{check}</Notice>}
    </Card></>;
}


/** Keeps a left-to-right value (e.g. an email) from reordering the surrounding Arabic text. */
const isolate = (x: string) => `\u2068${x}\u2069`;

/** Asked once per sign-in when this device holds guest progress that the account does not have yet. Nothing moves without “نقل”. */
/**
 * RAFIQ-14 C: a permanent place in «المزيد ← الحساب» for this device's guest progress, so the transfer can
 * always be found again (after dismissing it, or when the check failed) and its outcome is always stated.
 */
/** «الناس: على الجهاز ٥ آيات، في الحساب ٣» — device progress the account lacks (never transferred automatically). */
const conflictLines = (surahs: { surah: number; deviceDone: number; accountDone: number }[], pages: number[]) => [
  ...surahs.map(c => `${surahName(c.surah)}: على الجهاز ${arNum(c.deviceDone)} آية، وفي الحساب ${arNum(c.accountDone)}`),
  ...(pages.length ? [`${arNum(pages.length)} صفحة لا يمكن نقلها`] : []),
];

export function GuestProgressCard() {
  // All hooks run on every render, before any conditional return (RAFIQ-14 final review).
  const st = useStore();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The archive confirmation belongs to one account, one status and one version of the guest data. It is stored
  // with that key, so a change of account, status or data cancels it on the same render.
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const g = st.guestStatus;
  const accountUid = st.account.kind === 'account' ? st.uid : null;
  const key = g && accountUid ? `${accountUid}|${g.uid}|${g.kind}|${'hash' in g ? g.hash : ''}` : null;
  useEffect(() => { setProblem(null); }, [key]);
  const confirmArchive = !!key && confirmFor === key;
  if (!accountUid || !g || g.kind === 'offer') return null;   // the offer itself is shown by ImportOfferCard
  const again = async () => { setBusy(true); try { await st.checkGuestProgress(); } catch { /* status shows check-failed */ } finally { setBusy(false); } };
  const archive = async () => {
    if (g.kind !== 'conflict' && g.kind !== 'already-in-account') return;
    setBusy(true);
    try { await st.archiveGuestCopy({ uid: g.uid, hash: g.hash }); }
    catch { setProblem('تغيّر الحساب أو تقدّم الجهاز بعد عرض هذه البطاقة، فلم يُؤرشف شيء. راجع الحالة الحالية.'); }
    finally { setBusy(false); setConfirmFor(null); }
  };
  if (g.kind === 'conflict') return <Card title="تقدّم وضع الضيف على هذا الجهاز">
    <Body>على هذا الجهاز آيات محفوظة ليست في حسابك، ولا يمكن نقلها تلقائيًا لأن حسابك فيه تقدّم مختلف للسورة نفسها:</Body>
    {conflictLines(g.surahs, g.pages).map(l => <Body key={l}>• {l}</Body>)}
    <Muted>لم يُحذف شيء ولم يُستبدل شيء: يبقى تقدّم الجهاز محفوظًا هنا، ويبقى حسابك كما هو. يمكنك متابعة الحفظ في حسابك من حيث وصل.</Muted>
    {problem && <Notice tone="error">{problem}</Notice>}
    {!confirmArchive
      ? <Btn testID="guest-archive" kind="ghost" title="الاحتفاظ بتقدّم الحساب فقط…" onPress={() => setConfirmFor(key)} />
      : <><Notice>سيُنقل تقدّم الجهاز إلى أرشيف على هذا الجهاز ولن يُعرض مرة أخرى. حسابك لا يتغيّر. هل أنت متأكد؟</Notice>
        <Row><Btn testID="guest-archive-confirm" kind="primary" disabled={busy} title="نعم، أرشِف نسخة الجهاز" onPress={() => void archive()} />
          <Btn testID="guest-archive-cancel" kind="ghost" title="تراجع" onPress={() => setConfirmFor(null)} /></Row></>}
  </Card>;
  const text = {
    declined: 'تقدّم وضع الضيف ما زال على هذا الجهاز ولم يُنقل إلى حسابك.',
    'already-in-account': 'كل ما حُفظ في وضع الضيف على هذا الجهاز موجود في حسابك بالفعل (بالقدر نفسه أو أكثر)، فلا حاجة إلى نقله.',
    'claimed-by-other': 'تقدّم وضع الضيف على هذا الجهاز مرتبط بنقل لم يكتمل إلى حساب آخر، فلا يُعرض لهذا الحساب.',
    'check-failed': 'تعذّر التحقق من تقدّم وضع الضيف على هذا الجهاز (ربما لا يوجد اتصال). لم يتغيّر شيء.',
  }[g.kind];
  return <Card title="تقدّم وضع الضيف على هذا الجهاز">
    <Body>{text}</Body>
    {(g.kind === 'declined' || g.kind === 'check-failed') && <Btn testID="guest-progress-again" kind="primary" disabled={busy}
      title={busy ? 'جارٍ التحقق…' : g.kind === 'declined' ? 'نقل إلى حسابي' : 'إعادة المحاولة'} onPress={() => void again()} />}
  </Card>;
}

export function ImportOfferCard() {
  const st = useStore();
  const [err, setErr] = useState<string | null>(null);
  const o = st.importOffer;
  if (!o) return null;
  const parts = [o.exactWardToImport ? 'نتائج الحفظ والمراجعة' : '', o.inventoryAyahsToAdd ? `${arNum(o.inventoryAyahsToAdd)} آية من المحفوظ المحدد` : '', o.surahsToAdd ? `${arNum(o.surahsToAdd)} سورة` : '', o.pagesToAdd ? `${arNum(o.pagesToAdd)} صفحة` : '', o.planWillBeAdded ? 'هدف الحفظ' : ''].filter(Boolean);
  const kept = o.surahsAlreadyInAccount + o.pagesAlreadyInAccount;
  return <Card title="تقدّم محفوظ على هذا الجهاز">
    {o.resume && <Notice>لم يكتمل نقلٌ سابق إلى هذا الحساب (ربما انقطع الاتصال). لم يُفقد شيء، ويمكنك إكماله الآن.</Notice>}
    <Body>على هذا الجهاز تقدّم سُجّل قبل الدخول: {parts.join(' و')}. هل تريد نقله إلى هذا الحساب{st.account.kind === 'account' && st.account.email ? ` (${isolate(st.account.email)})` : ''}؟</Body>
    {kept > 0 && <Muted>{arNum(kept)} عنصرًا موجودة في حسابك من قبل وستبقى كما هي دون استبدال.</Muted>}
    {o.accountHasPlan && <Muted>هدف الحفظ الموجود في حسابك يبقى كما هو.</Muted>}
    {o.surahConflicts.length + o.pageConflicts.length > 0
      ? <Notice>لن يُنقل ما يلي لأن حسابك فيه تقدّم مختلف للسورة نفسها، وسيبقى محفوظًا على الجهاز: {conflictLines(o.surahConflicts, o.pageConflicts).join('؛ ')}.</Notice>
      : <Muted>بعد النقل يُحفظ هذا التقدّم في الحساب ويُفرَّغ وضع الضيف على الجهاز، فلا يُعرض لحساب آخر.</Muted>}
    {err && <Notice tone="error">{err}</Notice>}
    <Row>
      <Btn testID="import-confirm" kind="primary" title={st.importing ? 'جارٍ النقل…' : o.resume ? 'إكمال النقل' : 'نقل إلى حسابي'} disabled={st.importing}
        onPress={async () => { setErr(null); try { await st.confirmImport(); } catch { setErr('لم يكتمل النقل. تقدّم الضيف لا يزال محفوظًا؛ قد تكون بعض العناصر نُقلت بالفعل. راجع العرض ثم حاول مجددًا.'); } }} />
      <Btn testID="import-decline" kind="ghost" title="احتفظ به على الجهاز فقط" disabled={st.importing} onPress={st.declineImport} />
    </Row>
  </Card>;
}

/** 0.6 (from v0.4): background listening and an optional local daily reminder. */
function ListeningSettings({ back }: { back: () => void }) {
  const st = useStore();
  const r = st.prefs.reminder ?? DEFAULT_REMINDER;
  const [msg, setMsg] = React.useState<string | null>(null), [note, setNote] = React.useState<string | null>(null);
  const setReminder = (p: Partial<ReminderPrefs>) => st.setPrefs({ reminder: { ...r, ...p } });
  const time = (h: number, m: number) => `${arNum(h % 12 === 0 ? 12 : h % 12)}:${m ? arNum(m) : '٠٠'} ${h < 12 ? 'صباحًا' : 'مساءً'}`;
  const times = r.times ?? [], ins = r.inspire ?? DEFAULT_INSPIRE, sp = r.surprise ?? DEFAULT_SURPRISE;
  const setTime = (id: string, p: Partial<ReminderTime>) => setReminder({ times: times.map(t => t.id === id ? { ...t, ...p } : t) });
  return <>
    <Back onPress={back} />
    <Card title="الاستماع">
      <Row><Toggle testID="bg-play" title="متابعة التلاوة مع قفل الشاشة" selected={st.prefs.backgroundPlay !== false} onPress={() => void st.setPrefs({ backgroundPlay: st.prefs.backgroundPlay === false })} /></Row>
      <Muted>عند التشغيل تظهر أزرار التشغيل والإيقاف على شاشة القفل. التسجيل لا يعمل في الخلفية أبدًا.</Muted>
    </Card>
    <Card title="الإشعارات">
      <Row><Toggle testID="reminder-toggle" title={r.enabled ? 'الإشعارات مفعّلة' : 'الإشعارات متوقفة'} selected={r.enabled} onPress={async () => {
        setMsg(null);
        if (r.enabled) { await setReminder({ enabled: false }); return; }
        const denied = 'لم يُسمح بالإشعارات. يمكنك السماح بها من إعدادات الهاتف ← التطبيقات ← رفيق ← الإشعارات، ثم المحاولة مجددًا.';
        try {
          const p = await requestReminderPermission();
          if (p === 'granted') await setReminder({ enabled: true, times: r.times?.length ? r.times : [{ id: 't' + Date.now().toString(36), kind: 'both', hour: r.hour, minute: r.minute }], inspire: r.inspire ?? DEFAULT_INSPIRE, surprise: r.surprise ?? DEFAULT_SURPRISE });
          else setMsg(denied);
        } catch (e) { console.warn('[reminders] permission request failed', String(e)); setMsg(denied); }
      }} /></Row>
      <Muted>كل الإشعارات تُجدول على هاتفك دون أي خادم ولا يُرسل شيء.</Muted>
      {msg && <Notice tone="error">{msg}</Notice>}
    </Card>
    {r.enabled && <>
      <Card title="١. مواعيد المتابعة">
        <Muted>مواعيد تضعها لنفسك للحفظ أو المراجعة. مواعيد الحفظ تأتي في أيام الحفظ فقط إن ضبطت خطة.</Muted>
        {times.map(t => <View key={t.id} testID={`follow-${t.id}`} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 10, gap: 6 }}>
          <Row>{(['hifz', 'review', 'both'] as const).map(k => <Toggle key={k} title={FOLLOW_KIND_AR[k].title} selected={t.kind === k} onPress={() => void setTime(t.id, { kind: k })} />)}</Row>
          <Row><Body bold>{time(t.hour, t.minute)}</Body>
            <Btn small title="− ساعة" onPress={() => void setTime(t.id, { hour: (t.hour + 23) % 24 })} />
            <Btn small title="+ ساعة" onPress={() => void setTime(t.id, { hour: (t.hour + 1) % 24 })} />
            <Btn small title="± ٣٠ د" onPress={() => void setTime(t.id, { minute: t.minute === 30 ? 0 : 30 })} />
            <Btn small kind="ghost" title="حذف" onPress={() => void setReminder({ times: times.filter(x => x.id !== t.id) })} /></Row>
        </View>)}
        <Row>
          <Btn small testID="follow-add-hifz" title="+ موعد حفظ" disabled={times.length >= 6} onPress={() => void setReminder({ times: [...times, { id: 't' + Date.now().toString(36), kind: 'hifz', hour: 6, minute: 0 }] })} />
          <Btn small testID="follow-add-review" title="+ موعد مراجعة" disabled={times.length >= 6} onPress={() => void setReminder({ times: [...times, { id: 't' + Date.now().toString(36), kind: 'review', hour: 21, minute: 0 }] })} />
        </Row>
        <Btn testID="reminder-test" small title="جرّب: تذكير بعد دقيقة" onPress={async () => { setMsg(null); setNote((await scheduleTestReminder().catch(() => false)) ? 'سيصلك تذكير تجريبي بعد دقيقة تقريبًا، حتى لو أغلقت التطبيق.' : 'تعذّر إرسال التذكير التجريبي. تأكد من السماح بالإشعارات.'); }} />
        {note && <Notice tone="ok">{note}</Notice>}
      </Card>
      <Card title="٢. آية وحكمة كل يوم">
        <Row><Toggle testID="inspire-toggle" title={ins.enabled ? 'مفعّلة' : 'متوقفة'} selected={ins.enabled} onPress={() => void setReminder({ inspire: { ...ins, enabled: !ins.enabled } })} /></Row>
        <Muted>رسالة كل يوم من قائمة طويلة: آيات عن القرآن والصبر، وأحاديث صحيحة بمصادرها، ووصايا قصيرة تعينك على الحفظ والمراجعة.</Muted>
        {ins.enabled && <Row><Body bold>{time(ins.hour, ins.minute)}</Body>
          <Btn small title="− ساعة" onPress={() => void setReminder({ inspire: { ...ins, hour: (ins.hour + 23) % 24 } })} />
          <Btn small title="+ ساعة" onPress={() => void setReminder({ inspire: { ...ins, hour: (ins.hour + 1) % 24 } })} /></Row>}
      </Card>
      <Card title="٣. سؤال مفاجئ من حفظك">
        <Row><Toggle testID="surprise-toggle" title={sp.enabled ? 'مفعّل' : 'متوقف'} selected={sp.enabled} onPress={() => void setReminder({ surprise: { ...sp, enabled: !sp.enabled } })} /></Row>
        <Muted>مرة كل يوم، في وقت عشوائي، يصلك إشعار بثلاثة أسئلة سريعة من محفوظك. يحتاج أن تكون حدّدت محفوظك.</Muted>
        {sp.enabled && <Row>{([[8, 14, 'صباحًا'], [10, 21, 'طوال النهار'], [16, 22, 'مساءً']] as const).map(([f, t2, label]) =>
          <Toggle key={label} testID={`surprise-${f}-${t2}`} title={label} selected={sp.fromHour === f && sp.toHour === t2} onPress={() => void setReminder({ surprise: { ...sp, fromHour: f, toHour: t2 } })} />)}</Row>}
      </Card>
    </>}
  </>;
}

const DELETION_STEP_AR: Record<string, string> = { verify: 'التحقق من هويتك', tombstone: 'إيقاف الكتابة في الحساب', data: 'حذف بياناتك من السحابة', auth: 'حذف الحساب', local: 'حذف نسخ هذا الجهاز', done: 'تم' };
/** 0.7 (from v0.4, with Google re-authentication): delete the account from inside the app (required by Google Play). */
function DeleteAccountCard() {
  const st = useStore();
  const [open, setOpen] = React.useState(false), [typed, setTyped] = React.useState(''), [pw, setPw] = React.useState('');
  const [step, setStep] = React.useState<string | null>(null), [msg, setMsg] = React.useState<string | null>(null), [busy, setBusy] = React.useState(false);
  const providers = st.accountProviders();
  const google = providers.includes('google.com'), password = providers.includes('password') || !google;
  const confirmed = typed.trim() === 'احذف';
  const go = async (verify: { kind: 'password'; password: string } | { kind: 'google' }) => {
    setBusy(true); setMsg(null);
    try { await st.deleteAccount(verify, s => setStep(s)); }
    catch (e) {
      const code = (e as { code?: string })?.code;
      setMsg(code === 'wrong-password' ? 'تعذّر التحقق: كلمة المرور غير صحيحة أو انتهت الجلسة.' : code === 'cancelled' ? 'أُلغي التحقق بجوجل. لم يُحذف شيء.' : code === 'needs-password' ? 'أدخل كلمة المرور للمتابعة.' : 'توقف الحذف عند: ' + (DELETION_STEP_AR[(e as { step?: string })?.step ?? ''] ?? 'خطوة') + '. يمكنك المتابعة من حيث توقف.');
    } finally { setBusy(false); }
  };
  if (!open) return <Card title="حذف الحساب"><Muted>يحذف حسابك وكل بياناته من السحابة ومن هذا الجهاز نهائيًا.</Muted><Btn testID="delete-open" small kind="ghost" title="حذف الحساب نهائيًا…" onPress={() => setOpen(true)} /></Card>;
  return <Card title="حذف الحساب نهائيًا">
    <Body>سيُحذف: خطتك وتقدّمك ومحفوظك وجلساتك في السحابة، وحساب الدخول نفسه، ونسخ هذا الجهاز (التسجيلات والاختبارات والختمة). لا يمكن التراجع.</Body>
    <Muted>التقدّم المحفوظ على الجهاز قبل الدخول (بلا حساب) يبقى كما هو.</Muted>
    <Field testID="delete-confirm" label="اكتب «احذف» للتأكيد" value={typed} onChangeText={setTyped} />
    {password && <><Field testID="delete-password" label="كلمة المرور" secureTextEntry value={pw} onChangeText={setPw} />
      <Btn testID="delete-run-password" kind="forgot" title="احذف حسابي" disabled={busy || !confirmed || !pw} onPress={() => void go({ kind: 'password', password: pw })} /></>}
    {google && <Btn testID="delete-run-google" kind="forgot" title="تحقق بجوجل واحذف حسابي" disabled={busy || !confirmed} onPress={() => void go({ kind: 'google' })} />}
    {step && <Muted>الخطوة: {DELETION_STEP_AR[step] ?? step}</Muted>}
    {msg && <Notice tone="error">{msg}</Notice>}
    <Btn small kind="ghost" title="إلغاء" disabled={busy} onPress={() => { setOpen(false); setTyped(''); setPw(''); setMsg(null); }} />
  </Card>;
}
