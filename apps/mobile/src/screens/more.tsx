import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { doc, getDoc, setDoc } from '@react-native-firebase/firestore';
import { AUDIO_HOST_CREDIT, DELETION_STEP_AR, learnerVisibleLessons, reciterById, TAJWEED_LESSONS, type DeletionStep } from '@rafiq/core';
import { sourcesInfo } from '@rafiq/quran-text';
import { useAudioPlayer } from 'expo-audio';
import { colors } from '../theme';
import { clients, firebaseEnabled, mode } from '../firebase';
import { authErrorAr, useStore } from '../store';
import { deleteAllRecordings, deleteRecording, listRecordings, type RecordingInfo } from '../recorder';
import { surahName } from '../quran';
import { arNum, Back, Body, Btn, Card, Field, Muted, Notice, Pill, Row, Title, Toggle } from '../ui';
import { GoalEditor, InventoryScreen, ReciterList } from './goal';

export type Sub = null | 'sync' | 'settings' | 'delete' | 'reciter' | 'goal' | 'inventory' | 'account' | 'recordings' | 'tajweed' | 'about' | 'testers';

/** The open sub-screen is kept by the Shell, so a reload (e.g. after signing in) returns to the same place. */
export function MoreScreen({ sub, setSub }: { sub: Sub; setSub: (s: Sub) => void }) {
  const st = useStore();
  const back = () => setSub(null);
  if (sub === 'goal') return <GoalEditor back={back} />;
  if (sub === 'inventory') return <InventoryScreen back={back} />;
  if (sub === 'reciter') return <><Back onPress={back} /><Card title="القارئ"><ReciterList /></Card></>;
  if (sub === 'account') return <AccountScreen back={back} />;
  if (sub === 'recordings') return <RecordingsScreen back={back} />;
  if (sub === 'sync') return <SyncScreen back={back} />;
  if (sub === 'settings') return <ListeningRemindersScreen back={back} />;
  if (sub === 'delete') return <DeleteAccountScreen back={back} />;
  if (sub === 'tajweed') return <TajweedScreen back={back} />;
  if (sub === 'about') return <AboutScreen back={back} />;
  if (sub === 'testers') return <TesterTools back={back} />;
  const r = reciterById(st.prefs.reciterId);
  const item = (id: Sub, title: string, sub: string) => <Pressable key={String(id)} testID={`more-${id}`} accessibilityRole="button" onPress={() => setSub(id)}
    style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line, gap: 2 }}>
    <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'right' }}>{title}</Text><Muted>{sub}</Muted>
  </Pressable>;
  return <Card>
    {item('account', st.account.kind === 'account' ? 'حسابي والمزامنة' : 'احفظ تقدّمك في حساب', st.account.kind === 'account' ? (st.account.email ?? '') : 'اختياري — للمزامنة مع الويب وعدم فقدان التقدّم')}
    {item('reciter', 'القارئ', `${r.nameAr} — ${r.styleAr}`)}
    {item('goal', 'هدف الحفظ', 'السور، المقدار اليومي، أيام الحفظ')}
    {item('inventory', 'ما أحفظه من قبل', 'أضف سورًا تحفظها لتدخل في المراجعة')}
    {st.account.kind === 'account' && (st.pendingSync > 0 || st.conflicts.length > 0) && item('sync', 'المزامنة', st.conflicts.length ? `${arNum(st.conflicts.length)} جلسة بانتظار قرارك` : `${arNum(st.pendingSync)} جلسة بانتظار الاتصال`)}
    {st.deletedElsewhere && <Notice>حُذف هذا الحساب من جهاز آخر، فحذفنا نسخه من هذا الجهاز وسجّلنا خروجك.</Notice>}
    {st.pendingDeletion && <Notice tone="error">لم يكتمل حذف حسابك. افتح «حذف الحساب» لإكماله.</Notice>}
    {item('settings', 'الاستماع والتذكير', 'الاستماع مع قفل الشاشة، وتذكير يومي اختياري')}
    {item('recordings', 'تسجيلاتي', 'على هذا الجهاز فقط')}
    {item('tajweed', 'التجويد', 'دروس مبسّطة — قريبًا بعد مراجعة المعلمين')}
    {item('about', 'عن رفيق', 'المصادر والحقوق والخصوصية')}
    {(st.account.kind === 'account' || st.pendingDeletion) && item('delete', 'حذف الحساب', st.pendingDeletion ? 'لم يكتمل حذف سابق — أكمله' : 'يحذف حسابك وكل بياناته نهائيًا')}
    {firebaseEnabled && item('testers', 'أدوات المختبرين', 'لفريق الاختبار فقط')}
  </Card>;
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
        {st.lastImport && <Notice tone="ok">نُقل تقدّمك من هذا الجهاز إلى حسابك: {arNum(st.lastImport.surahs)} سورة و{arNum(st.lastImport.pages)} صفحة{st.lastImport.plan ? ' وهدف الحفظ' : ''}. لم يُستبدل شيء كان في حسابك.</Notice>}
        <Field testID="display-name" label="اسمك" value={name || a.displayName || ''} onChangeText={setName} maxLength={80} />
        <Btn small title="حفظ الاسم" disabled={busy || !name.trim()} onPress={() => void run(() => st.saveName(name), 'تم حفظ الاسم.')} />
        {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
        <Muted>تقدّمك متزامن مع بوابة الويب. التسجيلات الصوتية لا تُرفع أبدًا.</Muted>
        {st.pendingSync + st.conflicts.length > 0 && <Notice tone="error">لديك {arNum(st.pendingSync + st.conflicts.length)} جلسة محفوظة على هذا الجهاز ولم تُرفع بعد. تبقى محفوظة لهذا الحساب وتُرفع عند دخولك مجددًا، ولن تظهر لأي حساب آخر.</Notice>}
        <Btn kind="ghost" title="تسجيل الخروج" onPress={() => void st.signOut()} />
      </Card></>;
  }
  return <><Back onPress={back} />
    <Card title="احفظ تقدّمك في حساب">
      <Body>عند إنشاء حساب أو الدخول، يُنقل تقدّمك من هذا الجهاز إلى حسابك دون أن يُحذف شيء أو يُستبدل ما في حسابك.</Body>
      <Row><Toggle testID="tab-signup" title="حساب جديد" selected={modeIn === 'up'} onPress={() => setModeIn('up')} /><Toggle testID="tab-signin" title="لدي حساب" selected={modeIn === 'in'} onPress={() => setModeIn('in')} /></Row>
      {modeIn === 'up' && <Field testID="name" label="اسمك" value={name} onChangeText={setName} maxLength={80} />}
      <Field testID="email" label="البريد" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Field testID="password" label="كلمة المرور" value={pw} onChangeText={setPw} secureTextEntry placeholder="٨ أحرف على الأقل" />
      <Btn testID="auth-submit" kind="primary" title={modeIn === 'in' ? 'دخول' : 'إنشاء حساب'} disabled={busy || !email || pw.length < (modeIn === 'up' ? 8 : 1)}
        onPress={() => void run(() => (modeIn === 'in' ? st.signIn(email, pw) : st.signUp(email, pw, name)))} />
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

// ─────────────── Tajweed (locked until reviewed) ───────────────
function TajweedScreen({ back }: { back: () => void }) {
  const visible = learnerVisibleLessons();
  return <><Back onPress={back} />
    <Card title="التجويد">
      {visible.length === 0 ? <>
        <Notice>دروس التجويد قيد المراجعة من معلم مؤهل، وستُتاح هنا بعد اعتمادها. لا نعرض محتوى تعليميًا غير مراجَع.</Notice>
        {TAJWEED_LESSONS.map(l => <Row key={l.id}><Body>🔒 {l.titleAr}</Body><Pill label="قيد المراجعة" /></Row>)}
      </> : visible.map(l => <View key={l.id} style={{ gap: 6 }}><Title>{l.titleAr}</Title><Body>{l.introAr}</Body>
        {l.rules.map(r => <View key={r.id}><Body bold>{r.nameAr}</Body><Body>{r.definitionAr}</Body></View>)}
        <Muted>راجعه: {l.review.reviewer} ({l.review.qualification}) في {l.review.reviewedOn}</Muted></View>)}
      <Muted>لا يقيّم رفيق التجويد آليًا.</Muted>
    </Card></>;
}

// ─────────────── About / credits ───────────────
function AboutScreen({ back }: { back: () => void }) {
  const src = sourcesInfo();
  return <><Back onPress={back} />
    <Card title="عن رفيق">
      <Body>رفيق تطبيق من Tech Bokra لمساعدة المتعلم على حفظ القرآن ومراجعته يوميًا: استمع، احفظ، سمّع لنفسك، راجع.</Body>
      <Body bold>نص المصحف</Body>
      <Muted>رواية حفص، مصحف المدينة. {src.text?.origin} — {src.text?.package} ({src.text?.license}). بيانات الصفحات: {src.metadata?.package}. يُعرض النص دون تغيير، مع تحويل عرض موثّق لعلامات التنوين المفتوح فقط.</Muted>
      <Body bold>التلاوات</Body>
      <Muted>تُبث التلاوات آية آية من {AUDIO_HOST_CREDIT['quran-foundation']} و{AUDIO_HOST_CREDIT.everyayah}، وحقوقها لأصحابها. تُستخدم للاستماع الشخصي والتعليمي دون مقابل، ويُذكر القارئ والمصدر عند كل تشغيل.</Muted>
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
export function ImportOfferCard() {
  const st = useStore();
  const [err, setErr] = useState<string | null>(null);
  const o = st.importOffer;
  if (!o) return null;
  const parts = [o.surahsToAdd ? `${arNum(o.surahsToAdd)} سورة` : '', o.pagesToAdd ? `${arNum(o.pagesToAdd)} صفحة` : '', o.planWillBeAdded ? 'هدف الحفظ' : ''].filter(Boolean);
  const kept = o.surahsAlreadyInAccount + o.pagesAlreadyInAccount;
  return <Card title="تقدّم محفوظ على هذا الجهاز">
    {o.resume && <Notice>لم يكتمل نقلٌ سابق إلى هذا الحساب (ربما انقطع الاتصال). لم يُفقد شيء، ويمكنك إكماله الآن.</Notice>}
    <Body>على هذا الجهاز تقدّم سُجّل قبل الدخول: {parts.join(' و')}. هل تريد نقله إلى هذا الحساب{st.account.kind === 'account' && st.account.email ? ` (${isolate(st.account.email)})` : ''}؟</Body>
    {kept > 0 && <Muted>{arNum(kept)} عنصرًا موجودة في حسابك من قبل وستبقى كما هي دون استبدال.</Muted>}
    {o.accountHasPlan && <Muted>هدف الحفظ الموجود في حسابك يبقى كما هو.</Muted>}
    <Muted>بعد النقل يُحفظ هذا التقدّم في الحساب ويُفرَّغ وضع الضيف على الجهاز، فلا يُعرض لحساب آخر.</Muted>
    {err && <Notice tone="error">{err}</Notice>}
    <Row>
      <Btn testID="import-confirm" kind="primary" title={st.importing ? 'جارٍ النقل…' : o.resume ? 'إكمال النقل' : 'نقل إلى حسابي'} disabled={st.importing}
        onPress={async () => { setErr(null); try { await st.confirmImport(); } catch { setErr('لم يكتمل النقل. لم يتغيّر شيء في حسابك، ويمكنك المحاولة مجددًا.'); } }} />
      <Btn testID="import-decline" kind="ghost" title="احتفظ به على الجهاز فقط" disabled={st.importing} onPress={st.declineImport} />
    </Row>
  </Card>;
}


const dateAr = (d: string) => d.split('-').reverse().map(x => arNum(Number(x))).join('/');
/** v0.4.0: sessions saved offline. Pending ones sync by themselves; conflicts wait for the learner's decision. */
function SyncScreen({ back }: { back: () => void }) {
  const st = useStore();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, done: string) => { setBusy(true); setMsg(null); try { await f(); setMsg(done); } catch { setMsg('تعذّر الاتصال الآن. لم يتغيّر شيء.'); } finally { setBusy(false); } };
  return <>
    <Back onPress={back} />
    <Card title="المزامنة">
      <Body>{st.pendingSync ? `${arNum(st.pendingSync)} جلسة محفوظة على جهازك وستُرفع تلقائيًا عند الاتصال.` : 'لا توجد جلسات بانتظار الاتصال.'}</Body>
      {st.pendingSync > 0 && <Btn testID="sync-now" title="حاول الرفع الآن" disabled={busy} onPress={() => void run(st.syncNow, 'تمت المحاولة.')} />}
    </Card>
    {st.conflicts.map(x => <Card key={x.sessionId} title={`جلسة ${dateAr(x.date)}`}>
      <Body>{x.conflict || 'تعذّر حفظ هذه الجلسة كما هي.'}</Body>
      <Muted>لم يُحذف شيء. اختر ما تريد:</Muted>
      <Row>
        <Btn small kind="primary" title="احفظ ما زال ممكنًا" disabled={busy} onPress={() => void run(async () => {
          const r = await st.applyCompatible(x.sessionId);
          if (!r.applied) throw new Error('none');
        }, 'حُفظ ما زال ينطبق من هذه الجلسة.')} />
        <Btn small title="أعد المحاولة" disabled={busy} onPress={() => void run(() => st.retryConflict(x.sessionId), 'تمت المحاولة.')} />
        <Btn small kind="ghost" title="تجاهل هذه الجلسة" disabled={busy} onPress={() => void run(() => st.discardConflict(x.sessionId), 'حُذفت الجلسة من جهازك.')} />
      </Row>
    </Card>)}
    {msg && <Notice>{msg}</Notice>}
  </>;
}

/** v0.4.0: background listening and optional local reminders. */
function ListeningRemindersScreen({ back }: { back: () => void }) {
  const st = useStore();
  const r = st.prefs.reminder;
  const [msg, setMsg] = useState<string | null>(null);
  const setReminder = (p: Partial<typeof r>) => st.setPrefs({ reminder: { ...r, ...p } });
  return <>
    <Back onPress={back} />
    <Card title="الاستماع">
      <Row><Toggle testID="bg-play" title="متابعة التلاوة مع قفل الشاشة" selected={st.prefs.backgroundPlay} onPress={() => void st.setPrefs({ backgroundPlay: !st.prefs.backgroundPlay })} /></Row>
      <Muted>عند التشغيل تظهر أزرار التشغيل والإيقاف على شاشة القفل. التسجيل لا يعمل في الخلفية أبدًا.</Muted>
    </Card>
    <Card title="تذكير يومي (اختياري)">
      <Row><Toggle testID="reminder-toggle" title={r.enabled ? 'التذكير مفعّل' : 'التذكير متوقف'} selected={r.enabled} onPress={async () => {
        setMsg(null);
        if (r.enabled) { await setReminder({ enabled: false }); return; }
        const denied = 'لم يُسمح بالإشعارات. يمكنك السماح بها من إعدادات الهاتف ← التطبيقات ← رفيق ← الإشعارات، ثم المحاولة مجددًا.';
        try {
          const { requestReminderPermission } = await import('../reminders');
          const p = await requestReminderPermission();
          console.log(`[reminders] permission request → ${p}`);
          if (p === 'granted') await setReminder({ enabled: true });
          else setMsg(denied);
        } catch (e) {
          // Never fail silently: without permission the reminder stays off and the learner is told why.
          console.warn('[reminders] permission request failed', String(e));
          setMsg(denied);
        }
      }} /></Row>
      {r.enabled && <Row>
        <Muted>الوقت:</Muted>
        {[[6, 0], [12, 0], [17, 0], [20, 0], [21, 30]].map(([h, m]) => <Toggle key={`${h}${m}`} title={`${arNum(h)}:${m ? arNum(m) : '٠٠'}`} selected={r.hour === h && r.minute === m} onPress={() => void setReminder({ hour: h, minute: m })} />)}
      </Row>}
      <Muted>يصلك تذكير واحد في أيام الحفظ فقط، ولا يصل إن أتممت ورد اليوم. يعمل من هاتفك دون أي خادم.</Muted>
      {msg && <Notice tone="error">{msg}</Notice>}
    </Card>
  </>;
}


/** v0.4.0: delete the account. Identity verified by password; resumable; explains exactly what is removed. */
function DeleteAccountScreen({ back }: { back: () => void }) {
  const st = useStore();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<DeletionStep | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const resuming = !!st.pendingDeletion;
  const authGone = st.pendingDeletion?.step === 'local';
  const unsynced = st.pendingSync + st.conflicts.length;
  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      await st.deleteAccount(authGone ? undefined : pw, s => setStep(s));
      setMsg({ ok: true, t: 'حُذف حسابك وكل بياناته. يمكنك متابعة استخدام رفيق دون حساب.' });
    } catch (e) {
      const code = (e as { code?: string }).code;
      setMsg({ ok: false, t: code === 'wrong-password' ? 'كلمة المرور غير صحيحة. لم يُحذف شيء.'
        : code === 'wrong-account' || code === 'not-signed-in' ? 'سجّل الدخول إلى الحساب المراد حذفه ثم أكمل.'
        : 'توقّف الحذف قبل أن يكتمل (ربما انقطع الاتصال). ما حُذف لن يعود، ويمكنك الإكمال الآن أو لاحقًا من هذه الشاشة.' });
    } finally { setBusy(false); }
  };
  if (msg?.ok) return <><Back onPress={back} /><Card title="تم الحذف"><Body>{msg.t}</Body></Card></>;
  return <>
    <Back onPress={back} />
    <Card title={resuming ? 'إكمال حذف الحساب' : 'حذف الحساب نهائيًا'}>
      <Body>سيُحذف نهائيًا ولا يمكن التراجع:</Body>
      <Muted>• خطتك، وتقدّمك في الصفحات والسور، وسجل جلساتك وأيامك على خوادم رفيق.</Muted>
      <Muted>• الحساب نفسه (البريد وكلمة المرور).</Muted>
      <Muted>• ما على هذا الجهاز لهذا الحساب: النسخة المحفوظة دون اتصال، وتسجيلاتك أثناء الدخول به، وأي تقدّم نُقل إليه من وضع الضيف.</Muted>
      {unsynced > 0 && <Notice tone="error">لديك {arNum(unsynced)} جلسة لم تُرفع بعد، وستُحذف أيضًا.</Notice>}
      <Muted>تقدّمك في وضع الضيف (دون حساب) على هذا الجهاز لا يتأثر.</Muted>
    </Card>
    {step && busy && <Notice>جارٍ: {DELETION_STEP_AR[step]}…</Notice>}
    {!authGone && <Card title="تأكيد هويتك">
      <Field testID="delete-password" label="كلمة المرور" secureTextEntry value={pw} onChangeText={setPw} autoCapitalize="none" />
      {!resuming && <Field testID="delete-confirm" label="اكتب «احذف» للتأكيد" value={confirm} onChangeText={setConfirm} />}
    </Card>}
    {msg && <Notice tone="error">{msg.t}</Notice>}
    <Btn testID="delete-run" kind="primary" title={busy ? 'جارٍ الحذف…' : resuming ? 'أكمل الحذف' : 'احذف حسابي نهائيًا'}
      disabled={busy || (!authGone && !pw) || (!resuming && confirm.trim() !== 'احذف')} onPress={() => void run()} />
    <Muted>لا يستطيع أحد غيرك حذف حسابك من التطبيق. إن تعذّر عليك الدخول فاطلب الحذف من صفحة الدعم في موقع رفيق.</Muted>
  </>;
}
