import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  buildDailyTasks, defaultPlan, goalPagesInOrder, localToday, RATING_LABELS_AR, summarize, validatePlan, WEEKDAYS_AR,
  type MemorizationPlan, type Rating,
} from '@rafiq/core';
import { getAyah, getPage, juzOfAyahId, pageLabel, surahs, firstPageOfSurah, TOTAL_PAGES } from '@rafiq/quran-text';
import { colors } from './theme';
import { arNum, Body, Btn, Card, Field, Muted, Notice, Row, s, Stat, Stepper, Toggle } from './ui';
import { authErrorAr, useAuth } from './auth';
import type { StudentSnapshot } from './repo';

// ─────────────── Today ───────────────
export function TodayScreen({ snap, reload, openPage }: { snap: StudentSnapshot; reload: () => Promise<void>; openPage: (p: number) => void }) {
  const a = useAuth();
  const today = localToday();
  const plan = snap.plan!;
  const tasks = useMemo(() => buildDailyTasks(plan, snap.progress, today), [plan, snap, today]);
  const sum = useMemo(() => summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today), [plan, snap, today]);
  const [memorized, setMemorized] = useState<number[]>([]);
  const [ratings, setRatings] = useState<Record<number, Rating>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const reviews = [...tasks.recentReview.map(p => ({ p, kind: 'قريبة' })), ...tasks.farReview.map(p => ({ p, kind: 'بعيدة' }))];
  const total = tasks.newPages.length + reviews.length;
  const chosen = memorized.length + Object.keys(ratings).length;
  const doneToday = snap.days.find(d => d.date === today)?.completed;
  async function save() {
    if (!a.user) return;
    setBusy(true); setMsg(null);
    try {
      const w = await a.repo.commitSession(a.user.uid, snap, today, { memorized, ratings });
      setMemorized([]); setRatings({});
      setMsg({ ok: true, t: w.day.completed ? 'أحسنت! أتممت ورد اليوم وحُفظ التقدم.' : 'حُفظ ما أنجزته، وبقي جزء من ورد اليوم.' });
      await reload();
    } catch (e) { setMsg({ ok: false, t: authErrorAr(e) }); }
    finally { setBusy(false); }
  }
  return <>
    <View style={{ borderRadius: 20, padding: 22, gap: 8, backgroundColor: colors.green }}>
      <Text style={{ color: '#F1F2E9', fontSize: 15, textAlign: 'right' }}>السلام عليكم{a.user?.displayName ? `، ${a.user.displayName}` : ''}</Text>
      <Text style={{ color: colors.gold, fontSize: 28, fontWeight: '700', textAlign: 'right' }}>وِرد اليوم</Text>
      <Text style={{ color: '#F1F2E9', fontSize: 15, textAlign: 'right' }}>{tasks.isStudyDay ? `حفظ جديد: ${arNum(tasks.newPages.length)} · مراجعة: ${arNum(reviews.length)}` : 'اليوم ليس من أيام الحفظ في خطتك.'}</Text>
    </View>
    <View style={[s.row, { gap: 10 }]}>
      <Stat value={`${arNum(sum.goalDone)}/${arNum(sum.goalTotal)}`} label="صفحات الهدف" />
      <Stat value={arNum(sum.streak)} label="أيام متتالية" />
    </View>
    {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
    {doneToday && total === 0 && <Notice tone="ok">✓ أتممت ورد اليوم. بارك الله فيك.</Notice>}
    {tasks.isStudyDay && tasks.newPages.length > 0 && <Card title="الحفظ الجديد">
      {tasks.newPages.map(p => <View key={p} style={{ gap: 8, paddingVertical: 6 }}>
        <Body bold>صفحة {arNum(p)}</Body><Muted>{arNum(pageLabel(p))}</Muted>
        <Row>
          <Btn small title="افتح في المصحف" onPress={() => openPage(p)} />
          <Toggle title={memorized.includes(p) ? '✓ حفظتها' : 'حفظتها'} selected={memorized.includes(p)} onPress={() => setMemorized(m => m.includes(p) ? m.filter(x => x !== p) : [...m, p])} />
        </Row>
      </View>)}
    </Card>}
    {tasks.isStudyDay && reviews.length > 0 && <Card title="المراجعة" aside={<Muted>تقييم ذاتي</Muted>}>
      {reviews.map(({ p, kind }) => <View key={p} style={{ gap: 8, paddingVertical: 6, borderTopWidth: 1, borderColor: colors.line }}>
        <Body bold>صفحة {arNum(p)} · مراجعة {kind}</Body><Muted>{arNum(pageLabel(p))}</Muted>
        <Row>
          <Btn small kind="ghost" title="المصحف" onPress={() => openPage(p)} />
          {(['good', 'hard', 'forgot'] as Rating[]).map(r => <Toggle key={r} tone={r} title={RATING_LABELS_AR[r]} selected={ratings[p] === r} onPress={() => setRatings(x => ({ ...x, [p]: r }))} />)}
        </Row>
      </View>)}
    </Card>}
    {tasks.isStudyDay && total > 0 && <>
      <Btn kind="primary" title={busy ? 'جارٍ الحفظ…' : `حفظ الجلسة (${arNum(chosen)}/${arNum(total)})`} disabled={busy || chosen === 0} onPress={() => void save()} />
      <Muted>يمكنك حفظ ما أنجزته الآن وإكمال الباقي لاحقًا اليوم.</Muted>
    </>}
    {tasks.isStudyDay && total === 0 && tasks.remainingInGoal === 0 && <Notice tone="ok">ما شاء الله! أتممت نطاق الهدف. عدّل خطتك لهدف جديد.</Notice>}
  </>;
}

// ─────────────── Mushaf ───────────────
export function MushafScreen({ page, setPage }: { page: number; setPage: (p: number) => void }) {
  const [pickSurah, setPickSurah] = useState(false);
  const ayahs = useMemo(() => getPage(page), [page]);
  const basmala = getAyah(1, 1).text;
  const go = (p: number) => setPage(Math.min(TOTAL_PAGES, Math.max(1, p)));
  return <>
    <Card title={`صفحة ${arNum(page)}`} aside={<Muted>الجزء {arNum(juzOfAyahId(ayahs[0].id))}</Muted>}>
      <Row>
        <Btn small title="→ السابقة" disabled={page <= 1} onPress={() => go(page - 1)} />
        <Btn small title="السور" onPress={() => setPickSurah(v => !v)} />
        <Btn small title="التالية ←" disabled={page >= TOTAL_PAGES} onPress={() => go(page + 1)} />
      </Row>
      {pickSurah && <View style={{ maxHeight: 320 }}>
        {surahs().map(x => <Pressable key={x.n} onPress={() => { go(firstPageOfSurah(x.n)); setPickSurah(false); }} style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.line }}>
          <Body>{arNum(x.n)}. {x.name} <Text style={{ color: colors.muted }}>({arNum(x.ayahs)} آية)</Text></Body>
        </Pressable>)}
      </View>}
    </Card>
    <View style={{ backgroundColor: '#fffdf6', borderRadius: 16, borderWidth: 1, borderColor: '#e8dcb5', padding: 16 }}>
      <Text style={{ writingDirection: 'rtl', textAlign: 'center', fontSize: 24, lineHeight: 50, color: '#1e2a24' }}>
        {ayahs.map(a => <React.Fragment key={a.id}>
          {a.ayah === 1 && <Text>{'\n'}<Text style={{ color: colors.green, fontWeight: '700', fontSize: 20 }}>سورة {surahs()[a.surah - 1].name}</Text>{'\n'}{a.surah !== 1 && a.surah !== 9 ? <Text style={{ color: colors.green }}>{basmala}{'\n'}</Text> : null}</Text>}
          <Text>{a.text}</Text><Text style={{ color: colors.goldDeep, fontSize: 16 }}> ﴿{arNum(a.ayah)}﴾ </Text>
        </React.Fragment>)}
      </Text>
    </View>
    <Muted>رواية حفص، مصحف المدينة (٦٠٤ صفحات). نص مجمع الملك فهد عبر موسوعة القرآن الكريم، مُتحقق منه آليًا ومثبت ببصمة. يحتاج مراجعة معلم مؤهل قبل الاعتماد التعليمي.</Muted>
  </>;
}

// ─────────────── Plan ───────────────
const PRESETS: [string, Partial<MemorizationPlan>][] = [
  ['جزء عمّ', { scope: { fromPage: 582, toPage: 604 }, direction: 'backward' }],
  ['جزء تبارك', { scope: { fromPage: 562, toPage: 581 }, direction: 'forward' }],
  ['البقرة', { scope: { fromPage: 2, toPage: 49 }, direction: 'forward' }],
  ['القرآن كاملًا', { scope: { fromPage: 1, toPage: 604 }, direction: 'forward' }],
];
export function PlanScreen({ initial, onSave }: { initial: MemorizationPlan | null; onSave: (p: MemorizationPlan) => Promise<void> }) {
  const [plan, setPlan] = useState<MemorizationPlan>(initial ?? defaultPlan(localToday()));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<MemorizationPlan>) => setPlan(x => ({ ...x, ...p }));
  const setR = (p: Partial<MemorizationPlan['review']>) => setPlan(x => ({ ...x, review: { ...x.review, ...p } }));
  const errors = validatePlan(plan);
  return <Card title={initial ? 'خطة الحفظ والمراجعة' : 'لنبدأ: خطة الحفظ'}>
    <Notice>الطرق والقيم هنا قابلة للتعديل بالكامل ومؤقتة حتى جلسة اكتشاف المنتج مع عمر ومراجعة المعلمين.</Notice>
    <Row>{PRESETS.map(([t, p]) => <Btn key={t} small title={t} onPress={() => set(p)} />)}</Row>
    <Muted>النطاق: صفحات {arNum(plan.scope.fromPage)}–{arNum(plan.scope.toPage)} ({plan.direction === 'backward' ? 'من الآخر إلى الأول' : 'من الأول إلى الآخر'})</Muted>
    <Stepper label="من الصفحة" value={plan.scope.fromPage} min={1} max={plan.scope.toPage} onChange={v => set({ scope: { ...plan.scope, fromPage: v } })} />
    <Stepper label="إلى الصفحة" value={plan.scope.toPage} min={plan.scope.fromPage} max={604} onChange={v => set({ scope: { ...plan.scope, toPage: v } })} />
    <Row><Toggle title="من الأول" selected={plan.direction === 'forward'} onPress={() => set({ direction: 'forward' })} /><Toggle title="من الآخر" selected={plan.direction === 'backward'} onPress={() => set({ direction: 'backward' })} /></Row>
    <Stepper label="صفحات جديدة يوميًا" value={plan.newPagesPerDay} min={0} max={5} onChange={v => set({ newPagesPerDay: v })} />
    <Stepper label="مراجعة قريبة (أيام)" value={plan.review.recentDays} min={0} max={30} onChange={v => setR({ recentDays: v })} />
    <Row><Toggle title="مراجعة متباعدة" selected={plan.review.farMethod === 'spaced'} onPress={() => setR({ farMethod: 'spaced' })} /><Toggle title="دورة ثابتة" selected={plan.review.farMethod === 'cycle'} onPress={() => setR({ farMethod: 'cycle' })} /></Row>
    {plan.review.farMethod === 'cycle'
      ? <Stepper label="طول الدورة (أيام)" value={plan.review.cycleDays} min={1} max={60} onChange={v => setR({ cycleDays: v })} />
      : <Muted>فواصل المراجعة: {plan.review.intervalsDays.map(arNum).join('، ')} يومًا (تُعدّل من الويب حاليًا)</Muted>}
    <Stepper label="أقصى مراجعة بعيدة يوميًا" value={plan.review.maxReviewPerDay} min={1} max={40} onChange={v => setR({ maxReviewPerDay: v })} />
    <Body bold>أيام الحفظ</Body>
    <Row>{WEEKDAYS_AR.map((d, i) => <Toggle key={i} title={d} selected={plan.studyDays.includes(i)} onPress={() => set({ studyDays: plan.studyDays.includes(i) ? plan.studyDays.filter(x => x !== i) : [...plan.studyDays, i].sort() })} />)}</Row>
    {errors.map(e => <Notice key={e} tone="error">{e}</Notice>)}
    {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
    <Btn kind="primary" title={initial ? 'حفظ الخطة' : 'ابدأ الخطة'} disabled={busy || errors.length > 0} onPress={async () => {
      setBusy(true); setMsg(null);
      try { await onSave(plan); setMsg({ ok: true, t: 'تم حفظ الخطة.' }); } catch (e) { setMsg({ ok: false, t: authErrorAr(e) }); } finally { setBusy(false); }
    }} />
  </Card>;
}

// ─────────────── Progress ───────────────
export function ProgressScreen({ snap, openPage }: { snap: StudentSnapshot; openPage: (p: number) => void }) {
  const today = localToday();
  if (!snap.plan) return <Notice>لا توجد خطة بعد.</Notice>;
  const sum = summarize(snap.plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today);
  const pages = [...goalPagesInOrder(snap.plan)].sort((a, b) => a - b);
  const shade = ['#d8eadd', '#b7d8c1', '#8fc2a0', '#3f8a5f'];
  return <>
    <View style={[s.row, { gap: 10 }]}>
      <Stat value={`${arNum(sum.percent)}٪`} label="من الهدف" />
      <Stat value={arNum(sum.memorized)} label="صفحات محفوظة" />
      <Stat value={arNum(sum.dueToday)} label="مراجعات اليوم" />
      <Stat value={arNum(sum.lapses)} label="مرات النسيان" />
    </View>
    <Card title="خريطة الصفحات">
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>{pages.map(p => {
        const x = snap.progress[p];
        return <Pressable key={p} onPress={() => openPage(p)} style={{ width: 44, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: x ? shade[Math.min(3, x.stage)] : '#eef0ec', borderWidth: x && x.nextReview <= today ? 2 : 0, borderColor: colors.goldDeep }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: x && x.stage >= 2 ? '#fff' : colors.muted }}>{arNum(p)}</Text>
        </Pressable>;
      })}</View>
      <Muted>الأغمق = إتقان أعلى · الإطار الذهبي = مستحقة للمراجعة</Muted>
    </Card>
    <Card title="آخر الجلسات">
      {snap.sessions.length === 0 ? <Muted>لا جلسات بعد.</Muted> : snap.sessions.slice(0, 10).map(x => <View key={x.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.line }}>
        <Body>{x.date} · {x.client === 'android' ? 'أندرويد' : 'ويب'}</Body>
        <Muted>حفظ: {x.newPages.map(arNum).join('، ') || '—'} · مراجعة: {Object.entries(x.ratings).map(([p, r]) => `${arNum(p)} (${RATING_LABELS_AR[r as Rating] ?? r})`).join('، ') || '—'}</Muted>
      </View>)}
    </Card>
  </>;
}

// ─────────────── Sign in ───────────────
export function AuthScreen() {
  const a = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState('');
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok?: string) => { setBusy(true); setMsg(null); try { await fn(); if (ok) setMsg(ok); } catch (e) { setMsg(authErrorAr(e)); } finally { setBusy(false); } };
  return <Card title="الدخول إلى رفيق">
    <Row><Toggle title="دخول" selected={mode === 'in'} onPress={() => setMode('in')} /><Toggle title="حساب اختبار جديد" selected={mode === 'up'} onPress={() => setMode('up')} /></Row>
    {mode === 'up' && <Field label="الاسم (وهمي)" value={name} onChangeText={setName} maxLength={80} />}
    <Field label="البريد" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="tester@example.com" />
    <Field label="كلمة المرور" value={pw} onChangeText={setPw} secureTextEntry placeholder="٨ أحرف على الأقل" />
    <Btn kind="primary" title={mode === 'in' ? 'دخول' : 'إنشاء حساب اختبار'} disabled={busy || !email || pw.length < (mode === 'up' ? 8 : 1) || (mode === 'up' && !name.trim())}
      onPress={() => void run(() => mode === 'in' ? a.signIn(email, pw) : a.signUp(email, pw, name))} />
    {mode === 'in' && <Btn kind="ghost" title="نسيت كلمة المرور" disabled={busy || !email} onPress={() => void run(() => a.resetPassword(email), 'أُرسل رابط الاستعادة إن كان الحساب موجودًا.')} />}
    {msg && <Notice tone="error">{msg}</Notice>}
    <Muted>الحسابات الجديدة تكون «طالب». صلاحيات المعلم والمشرف تُمنح من الخادم فقط.</Muted>
  </Card>;
}
