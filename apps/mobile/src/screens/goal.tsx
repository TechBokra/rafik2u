import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  availableReciters, buildPlaylist, CATCH_UP_AR, defaultPlan, localToday, planFinishFromLedger, reciterById, validatePlan, WEEKDAYS_AR,
  PLAN_GOALS_AR, SCOPE_KIND_AR, scopeChoicePlan, scopeChoiceRanges, scopeChoiceValid, choiceOfPlan, pagesInChoice, reviseRoundDays, cleanPlan,
  type CatchUp, type MemorizationPlan, type PlanGoal, type ScopeChoice,
} from '@rafiq/core';
import { colors } from '../theme';
import { pagesCoveredBySurahs, surahs } from '@rafiq/quran-text';
import { authErrorAr, useStore } from '../store';
import { usePlayer } from '../audio';
import { arNum, Back, Body, Btn, Card, Field, Muted, Notice, Pill, Row, Stepper, Title, Toggle } from '../ui';

export interface Goal { id: string; label: string; sub: string; plan: Partial<MemorizationPlan> }
export const GOALS: Goal[] = [
  { id: 'amma', label: 'جزء عمّ', sub: 'من سورة الناس إلى النبأ', plan: { unit: 'ayah', scope: { fromPage: 582, toPage: 604 }, direction: 'backward' } },
  { id: 'tabarak', label: 'جزء تبارك', sub: 'من الملك إلى المرسلات', plan: { unit: 'ayah', scope: { fromPage: 562, toPage: 581 }, direction: 'forward' } },
  { id: 'baqarah', label: 'سورة البقرة', sub: '٢٨٦ آية', plan: { unit: 'ayah', scope: { fromPage: 2, toPage: 49 }, direction: 'forward' } },
  { id: 'all', label: 'القرآن كاملًا', sub: 'صفحة بصفحة من البداية', plan: { unit: 'page', scope: { fromPage: 1, toPage: 604 }, direction: 'forward' } },
];
export const goalOf = (p: MemorizationPlan) => GOALS.find(g => g.plan.scope!.fromPage === p.scope.fromPage && g.plan.scope!.toPage === p.scope.toPage && g.plan.direction === p.direction);

function AmountPicker({ plan, set }: { plan: MemorizationPlan; set: (p: Partial<MemorizationPlan>) => void }) {
  return plan.unit === 'ayah'
    ? <Row><Muted>كل يوم:</Muted>{[3, 5, 7, 10].map(n => <Toggle key={n} testID={`amount-${n}`} title={`${arNum(n)} آيات`} selected={plan.newAyahsPerDay === n} onPress={() => set({ newAyahsPerDay: n })} />)}</Row>
    : <Row><Muted>كل يوم:</Muted>{[1, 2].map(n => <Toggle key={n} testID={`amount-p${n}`} title={n === 1 ? 'صفحة' : 'صفحتان'} selected={plan.newPagesPerDay === n} onPress={() => set({ newPagesPerDay: n })} />)}</Row>;
}
function DaysPicker({ plan, set }: { plan: MemorizationPlan; set: (p: Partial<MemorizationPlan>) => void }) {
  return <Row>{WEEKDAYS_AR.map((d, i) => <Toggle key={i} testID={`day-${i}`} title={d} selected={plan.studyDays.includes(i)} onPress={() => set({ studyDays: plan.studyDays.includes(i) ? plan.studyDays.filter(x => x !== i) : [...plan.studyDays, i].sort() })} />)}</Row>;
}

/** Omar 0.7 (from Mahyay's plan screen): a specific juz, the daily amount, what happens after a missed day, and the expected finish. */
export function PlanChoices({ plan, set }: { plan: MemorizationPlan; set: (p: Partial<MemorizationPlan>) => void }) {
  const st = useStore();
  const f = validatePlan(plan).length ? null : planFinishFromLedger(plan, st.snap?.exactLedger ?? null, localToday());
  const unitWord = plan.unit === 'ayah' ? 'آية' : 'صفحة';
  return <View style={{ gap: 8 }}>
    {plan.unit === 'ayah'
      ? <Stepper label="آيات جديدة كل يوم" value={plan.newAyahsPerDay} min={1} max={20} onChange={v => set({ newAyahsPerDay: v })} />
      : <Stepper label="صفحات جديدة كل يوم" value={Math.max(1, plan.newPagesPerDay)} min={1} max={5} onChange={v => set({ newPagesPerDay: v })} />}
    <Body bold>إذا فاتك يوم</Body>
    {(['extend', 'spread', 'rest'] as CatchUp[]).map(c => <View key={c} style={{ gap: 2 }}>
      <Toggle testID={`catchup-${c}`} title={CATCH_UP_AR[c].title} selected={(plan.catchUp ?? 'extend') === c} onPress={() => set({ catchUp: c })} />
      <Muted>{CATCH_UP_AR[c].sub}</Muted></View>)}
    {f && <Notice>{f.total - f.done > 0
      ? <>موعد الإتمام المتوقع: {f.gregorian} — {f.hijri}. المتبقي {arNum(f.total - f.done)} {unitWord}{f.debt ? ` (فاتك ${arNum(f.debt)})` : ''}.</>
      : <>أتممت هذا الهدف. اختر هدفًا جديدًا.</>}</Notice>}
  </View>;
}

/** Scope as in Mahyay: 'Amma, Tabarak, chosen juz, chosen surahs, or the whole Quran (owner, 2 Jan 2027). */
export function ScopePicker({ value, onChange, direction = true, idp = 'scope' }: { value: ScopeChoice; onChange: (c: ScopeChoice) => void; direction?: boolean; idp?: string }) {
  const [q, setQ] = useState('');
  const flip = (xs: number[], n: number) => xs.includes(n) ? xs.filter(x => x !== n) : [...xs, n].sort((a, b) => a - b);
  const list = surahs().filter(x => !q.trim() || x.name.includes(q.trim()) || String(x.n) === q.trim());
  return <View style={{ gap: 8 }}>
    <Row>{(['amma', 'tabarak', 'juzs', 'surahs', 'all'] as const).map(k => <Toggle key={k} testID={`${idp}-${k}`} title={SCOPE_KIND_AR[k]} selected={value.kind === k} onPress={() => onChange({ ...value, kind: k, direction: undefined })} />)}</Row>
    {value.kind === 'juzs' && <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>{Array.from({ length: 30 }, (_, i) => i + 1).map(j => {
      const on = value.juzs.includes(j);
      return <Pressable key={j} testID={`${idp}-juz-${j}`} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`الجزء ${arNum(j)}`} onPress={() => onChange({ ...value, juzs: flip(value.juzs, j) })}
        style={{ width: 46, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: on ? colors.green : colors.line, backgroundColor: on ? colors.green : colors.paper, alignItems: 'center' }}>
        <Text style={{ color: on ? '#fff' : colors.ink, fontWeight: '700' }}>{arNum(j)}</Text></Pressable>; })}</View>}
    {value.kind === 'surahs' && <>
      <Field label="ابحث عن سورة" testID={`${idp}-search`} value={q} onChangeText={setQ} placeholder="مثل: الكهف" />
      <View style={{ gap: 4 }}>{list.slice(0, q.trim() ? 20 : 114).map(x => <Toggle key={x.n} testID={`${idp}-surah-${x.n}`} title={`${value.surahs.includes(x.n) ? '✓ ' : ''}${arNum(x.n)}. ${x.name}`} selected={value.surahs.includes(x.n)} onPress={() => onChange({ ...value, surahs: flip(value.surahs, x.n) })} />)}</View>
      {value.surahs.length > 0 && <Muted>اخترت {arNum(value.surahs.length)} سورة.</Muted>}
    </>}
    {direction && (value.kind === 'juzs' || value.kind === 'surahs') && <Row><Muted>الترتيب:</Muted>
      <Toggle title="من الأول" selected={(value.direction ?? 'forward') === 'forward'} onPress={() => onChange({ ...value, direction: 'forward' })} />
      <Toggle title="من الآخر" selected={value.direction === 'backward'} onPress={() => onChange({ ...value, direction: 'backward' })} /></Row>}
  </View>;
}
/** The plan questions for a goal: scope, daily amount, days, and (memorize) the missed-day rule and finish; (revise) the round length. */
export function PlanFields({ plan, set, choice, setChoice }: { plan: MemorizationPlan; set: (p: Partial<MemorizationPlan>) => void; choice?: ScopeChoice; setChoice?: (c: ScopeChoice) => void }) {
  const [own, setOwn] = useState<ScopeChoice>(() => choiceOfPlan(plan));
  const c = choice ?? own;
  const onScope = (x: ScopeChoice) => { setOwn(x); setChoice?.(x); if (scopeChoiceValid(x)) set({ ...scopeChoicePlan(x, plan.mode === 'revise' ? 'revise' : 'start'), ...(plan.mode !== 'revise' && x.kind !== 'amma' && x.kind !== 'tabarak' && x.kind !== 'surahs' ? { newPagesPerDay: Math.max(1, plan.newPagesPerDay) } : {}) }); };
  if (plan.mode === 'revise') {
    const pages = pagesInChoice(c), per = plan.revisePagesPerDay ?? 20;
    return <View style={{ gap: 8 }}>
      <ScopePicker value={c} onChange={onScope} direction={false} />
      <Row><Muted>كل يوم:</Muted>{[5, 10, 20, 40].map(n => <Toggle key={n} testID={`revise-${n}`} title={n === 20 ? 'جزء (٢٠ صفحة)' : n === 40 ? 'جزءان' : `${arNum(n)} صفحات`} selected={per === n} onPress={() => set({ revisePagesPerDay: n })} />)}</Row>
      <Body bold>أيام التعهّد ({arNum(plan.studyDays.length)} من ٧)</Body>
      <DaysPicker plan={plan} set={set} />
      {scopeChoiceValid(c) && <Notice><Text testID="revise-round">تراجع {arNum(pages)} صفحة، فتتمّ الدورة كل {arNum(reviseRoundDays(pages, per, plan.studyDays.length))} يومًا تقريبًا، ثم تبدأ من جديد.</Text></Notice>}
      {validatePlan(plan).map(e => <Notice key={e} tone="error">{e}</Notice>)}
    </View>;
  }
  return <View style={{ gap: 8 }}>
    <ScopePicker value={c} onChange={onScope} />
    {!scopeChoiceValid(c) && <Muted>اختر جزءًا أو سورة على الأقل.</Muted>}
    <AmountPicker plan={plan} set={set} />
    <Body bold>أيام الحفظ ({arNum(plan.studyDays.length)} من ٧)</Body>
    <DaysPicker plan={plan} set={set} />
    <PlanChoices plan={plan} set={set} />
    {validatePlan(plan).map(e => <Notice key={e} tone="error">{e}</Notice>)}
  </View>;
}

// ─────────────── First launch (no account needed) ───────────────
export function Onboarding({ haveAccount, freeStart, renew, done }: { haveAccount?: () => void; freeStart?: () => void; renew?: boolean; done?: () => void }) {
  const st = useStore();
  const player = usePlayer();
  // Owner, 2 Jan 2027: the three goals are on the first screen. renew = «تخصيص رحلة جديدة» (ends with a confirmation).
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<PlanGoal>('start');
  const [plan, setPlan] = useState<MemorizationPlan>(() => defaultPlan(localToday(), { ...GOALS[0].plan, newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6], mode: 'memorize' }));
  const [choice, setChoice] = useState<ScopeChoice>({ kind: 'amma', juzs: [], surahs: [] });
  const [known, setKnown] = useState<ScopeChoice>({ kind: 'amma', juzs: [], surahs: [] });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<MemorizationPlan>) => setPlan(x => ({ ...x, ...p }));
  const pick = (g: PlanGoal) => {
    setGoal(g);
    const c: ScopeChoice = g === 'revise' ? { kind: 'all', juzs: [], surahs: [] } : g === 'continue' ? { kind: 'tabarak', juzs: [], surahs: [] } : { kind: 'amma', juzs: [], surahs: [] };
    setChoice(c); setKnown({ kind: g === 'revise' ? 'all' : 'amma', juzs: [], surahs: [] });
    setPlan(x => ({ ...x, ...scopeChoicePlan(c, g), ...(g === 'revise' ? { revisePagesPerDay: 20 } : {}) }));
    setStep(1);
  };
  const ready = validatePlan(plan).length === 0 && scopeChoiceValid(choice) && (goal !== 'continue' || scopeChoiceValid(known));
  const finish = async () => {
    setBusy(true); setErr(null);
    try {
      player.stop();
      const declared = goal === 'continue' ? scopeChoiceRanges(known) : goal === 'revise' ? scopeChoiceRanges(choice) : [];
      if (declared.length && st.repo.declareMemorized) await st.repo.declareMemorized(st.uid, declared);
      if (goal !== 'start' && st.repo.activateExactWard) await st.repo.activateExactWard(st.uid);
      await st.repo.savePlan(st.uid, cleanPlan({ ...plan, startDate: localToday() }));
      await st.setPrefs({ onboarded: true, lastPage: plan.scope.fromPage }); await st.reload(); done?.();
    } catch (e) { setErr(authErrorAr(e)); } finally { setBusy(false); }
  };
  return <Card>
    {step === 0 && <>
      {renew ? <Title>تخصيص رحلة جديدة</Title> : <>
        <Title sub="رفيقك اليومي في حفظ القرآن ومراجعته">أهلًا بك في رفيق</Title>
        <Body>كل يوم: تستمع إلى آيات قليلة بصوت قارئ متقن، تحفظها، تسمّعها لنفسك وتختبر حفظك، ثم تراجع ما حفظته في وقته.</Body>
        <Muted>يمكنك البدء دون حساب؛ تقدّمك يبقى على جهازك، ويمكنك حفظه في السحابة لاحقًا.</Muted></>}
      <Body bold>ما هدفك؟</Body>
      {(Object.keys(PLAN_GOALS_AR) as PlanGoal[]).map(g => <Pressable key={g} testID={`goal-${g}`} accessibilityRole="button" accessibilityLabel={PLAN_GOALS_AR[g].title} onPress={() => pick(g)}
        style={({ pressed }) => ({ borderWidth: 1, borderColor: colors.line, backgroundColor: pressed ? colors.greenSoft : colors.paper, borderRadius: 16, padding: 14, gap: 4, alignItems: 'center' })}>
        <Text style={{ fontSize: 26 }}>{PLAN_GOALS_AR[g].icon}</Text>
        <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 16 }}>{PLAN_GOALS_AR[g].title}</Text>
        <Text style={{ color: colors.muted, fontSize: 13, textAlign: 'center' }}>{PLAN_GOALS_AR[g].sub}</Text>
      </Pressable>)}
      {renew && <Btn small title="→ رجوع" onPress={() => done?.()} />}
      {freeStart && <Btn testID="ob-free" small kind="ghost" title="تخطٍّ الآن (المصحف والمراجعة فقط)" onPress={freeStart} />}
      {haveAccount && <Btn testID="ob-have-account" kind="ghost" title="لدي حساب بالفعل" onPress={haveAccount} />}
    </>}
    {step === 1 && <>
      {goal === 'continue' && <>
        <Title sub="يدخل في مراجعتك من اليوم، ويمكنك تعديله من «محفوظي»">ما الذي تحفظه الآن؟</Title>
        <ScopePicker value={known} onChange={setKnown} direction={false} idp="known" />
      </>}
      <Title sub={goal === 'revise' ? 'تعهّد بلا حفظ جديد: مقدار ثابت كل يوم يدور على ما اخترت' : 'ابدأ بقليل تداوم عليه'}>{goal === 'revise' ? 'ما الذي تتعهّده؟' : goal === 'continue' ? 'ماذا تحفظ بعده؟' : 'ماذا تريد أن تحفظ؟'}</Title>
      <PlanFields plan={plan} set={set} choice={choice} setChoice={setChoice} />
      <Row><Btn small title="→ رجوع" onPress={() => setStep(0)} /><Btn testID="ob-plan-next" kind="primary" title="التالي" disabled={!ready} onPress={() => setStep(2)} /></Row>
    </>}
    {step === 2 && <>
      <Title sub="القراء المصريون أولًا · اضغط للاستماع">اختر القارئ</Title>
      <ReciterList />
      {err && <Notice tone="error">{err}</Notice>}
      <Row><Btn small title="→ رجوع" onPress={() => setStep(1)} />{renew
        ? <Btn testID="ob-next" kind="primary" title="التالي" onPress={() => setStep(3)} />
        : <Btn testID="ob-finish" kind="primary" disabled={busy} title={busy ? '…' : goal === 'revise' ? 'ابدأ التعهّد' : 'ابدأ الخطة'} onPress={() => void finish()} />}</Row>
    </>}
    {step === 3 && <>
      <Title sub="تبدأ الخطة الجديدة من اليوم. ما حفظته من قبل يبقى في محفوظك ومراجعتك">هل أنت واثق من تغيير طريقة الحفظ؟</Title>
      {err && <Notice tone="error">{err}</Notice>}
      <Row><Btn testID="journey-cancel" title="لا، أبقِ رحلتي الحالية" onPress={() => done?.()} />
        <Btn testID="journey-confirm" kind="primary" disabled={busy} title={busy ? '…' : 'نعم، ابدأ الرحلة الجديدة'} onPress={() => void finish()} /></Row>
    </>}
  </Card>;
}

/** Reciter choice with a short sample (Al-Fatiha 1–2). */
export function ReciterList() {
  const st = useStore();
  const p = usePlayer();
  const list = availableReciters();
  if (!list.length) return <Muted>التلاوات غير متاحة في هذا الإصدار بعد.</Muted>;
  return <View style={{ gap: 8 }}>{list.map(r => {
    const sel = st.prefs.reciterId === r.id;
    return <View key={r.id} style={{ gap: 4 }}>
      <Row>
        <Btn testID={`reciter-${r.id}`} small kind={sel ? 'primary' : 'default'} title={`${sel ? '✓ ' : ''}${r.nameAr} — ${r.styleAr}`} onPress={() => void st.setPrefs({ reciterId: r.id })} />
        <Btn small kind="ghost" title="▶ عيّنة" onPress={() => { void st.setPrefs({ reciterId: r.id }); p.play(buildPlaylist(reciterById(r.id), { surah: 1, from: 1, to: 2 }), `sample-${r.id}`); }} />
        {r.country === 'EG' && <Pill tone="gold" label="مصر" />}
      </Row>
      {r.noteAr && <Muted>{r.noteAr}</Muted>}
    </View>;
  })}</View>;
}

// ─────────────── Goal editor (More) ───────────────
export function GoalEditor({ back }: { back: () => void }) {
  const st = useStore();
  const initial = st.snap?.plan ?? null;
  const [plan, setPlan] = useState<MemorizationPlan>(initial ?? defaultPlan(localToday()));
  const [adv, setAdv] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<MemorizationPlan>) => setPlan(x => ({ ...x, ...p }));
  const setR = (p: Partial<MemorizationPlan['review']>) => setPlan(x => ({ ...x, review: { ...x.review, ...p } }));
  const errors = validatePlan(plan);
  return <>
    <Back onPress={back} />
    <Card title="هدف الحفظ">
      {plan.mode !== 'revise' && <Row><Toggle title="بالآيات" selected={plan.unit === 'ayah'} onPress={() => set({ unit: 'ayah' })} /><Toggle title="بالصفحات" selected={plan.unit === 'page'} onPress={() => set({ unit: 'page' })} /></Row>}
      <PlanFields plan={plan} set={set} />
      <Btn small kind="ghost" title={adv ? 'إخفاء الإعدادات المتقدمة' : 'إعدادات متقدمة'} onPress={() => setAdv(v => !v)} />
      {adv && <>
        <Notice>هذه الإعدادات مؤقتة وقابلة للتغيير حتى تُعتمد طرق الحفظ مع المعلمين.</Notice>
        {st.snap?.exactLedger&&<Notice>الورد الموحد يستخدم فترات مراجعة تجريبية ١/٣/٧ أيام؛ وحدة السعة نحو ٢٠ آية، وإعدادات الربط والدورة تخص المحرك السابق.</Notice>}
        <Stepper label="من الصفحة" value={plan.scope.fromPage} min={1} max={plan.scope.toPage} onChange={v => set({ scope: { ...plan.scope, fromPage: v } })} />
        <Stepper label="إلى الصفحة" value={plan.scope.toPage} min={plan.scope.fromPage} max={604} onChange={v => set({ scope: { ...plan.scope, toPage: v } })} />
        <Row><Toggle title="من أول المصحف" selected={plan.direction === 'forward'} onPress={() => set({ direction: 'forward' })} /><Toggle title="من آخره" selected={plan.direction === 'backward'} onPress={() => set({ direction: 'backward' })} /></Row>
        {plan.unit === 'ayah' && <Stepper label="آيات جديدة يوميًا" value={plan.newAyahsPerDay} min={1} max={20} onChange={v => set({ newAyahsPerDay: v })} />}
        <Stepper label="أيام الربط (مراجعة الجديد)" value={plan.review.recentDays} min={0} max={30} onChange={v => setR({ recentDays: v })} />
        <Row><Toggle title="مراجعة متباعدة" selected={plan.review.farMethod === 'spaced'} onPress={() => setR({ farMethod: 'spaced' })} /><Toggle title="دورة ثابتة" selected={plan.review.farMethod === 'cycle'} onPress={() => setR({ farMethod: 'cycle' })} /></Row>
        {plan.review.farMethod === 'cycle' && <Stepper label="طول الدورة (أيام)" value={plan.review.cycleDays} min={1} max={60} onChange={v => setR({ cycleDays: v })} />}
        <Stepper label="أقصى مراجعة يوميًا (صفحات)" value={plan.review.maxReviewPerDay} min={1} max={40} onChange={v => setR({ maxReviewPerDay: v })} />
      </>}
      {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
      <Btn testID="save-plan" kind="primary" title="حفظ" disabled={busy || errors.length > 0} onPress={async () => {
        setBusy(true); setMsg(null);
        try { await st.repo.savePlan(st.uid, cleanPlan(plan)); await st.reload(); setMsg({ ok: true, t: 'تم الحفظ. تقدّمك السابق محفوظ كما هو.' }); }
        catch (e) { setMsg({ ok: false, t: authErrorAr(e) }); } finally { setBusy(false); }
      }} />
    </Card>
  </>;
}

// ─────────────── What I already know (inventory) ───────────────
export function InventoryScreen({ back }: { back: () => void }) {
  const st = useStore();
  const snap = st.snap!;
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const cover = useMemo(() => pagesCoveredBySurahs(sel), [sel]);
  const toAdd = cover.full.filter(p => !snap.progress[p]);
  const toggle = (n: number) => setSel(x => { const y = new Set(x); if (y.has(n)) y.delete(n); else y.add(n); return y; });
  const range = (x: number, y: number) => setSel(cur => new Set([...cur, ...Array.from({ length: y - x + 1 }, (_, i) => x + i)]));
  return <>
    <Back onPress={back} />
    <Card title="ما تحفظه من قبل" aside={<Pill label="تصريح ذاتي" />}>
      <Body>اختر السور التي تحفظها جيدًا. ستدخل في المراجعة تدريجيًا من الغد، ولن تُضاف إلى الحفظ الجديد.</Body>
      <Row><Btn small title="جزء عمّ" onPress={() => range(78, 114)} /><Btn small title="جزء تبارك" onPress={() => range(67, 77)} /><Btn small title="الفاتحة" onPress={() => toggle(1)} /><Btn small kind="ghost" title="مسح" onPress={() => setSel(new Set())} /></Row>
      <Row>{surahs().map(x => <Toggle key={x.n} title={`${arNum(x.n)} ${x.name}`} selected={sel.has(x.n)} onPress={() => toggle(x.n)} />)}</Row>
      {cover.partial.length > 0 && <Muted>صفحات مشتركة مع سور لم تخترها لن تُضاف: {cover.partial.map(arNum).join('، ')}</Muted>}
      {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
      <Btn testID="inventory-add" kind="primary" title={busy ? 'جارٍ الحفظ…' : `أضف (${arNum(toAdd.length)} صفحة)`} disabled={busy || toAdd.length === 0} onPress={async () => {
        setBusy(true); setMsg(null);
        try { const n = await st.repo.addInventory(st.uid, snap, toAdd, localToday()); setMsg({ ok: true, t: `أُضيفت ${arNum(n)} صفحة إلى محفوظاتك.` }); setSel(new Set()); await st.reload(); }
        catch (e) { setMsg({ ok: false, t: authErrorAr(e) }); } finally { setBusy(false); }
      }} />
    </Card>
  </>;
}
