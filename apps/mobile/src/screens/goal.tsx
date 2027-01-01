import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  availableReciters, buildPlaylist, CATCH_UP_AR, defaultPlan, localToday, planFinishFromLedger, reciterById, validatePlan, WEEKDAYS_AR,
  type CatchUp, type MemorizationPlan,
} from '@rafiq/core';
import { juzPages, pagesCoveredBySurahs, surahs } from '@rafiq/quran-text';
import { authErrorAr, useStore } from '../store';
import { usePlayer } from '../audio';
import { arNum, Back, Body, Btn, Card, Muted, Notice, Pill, Row, Stepper, Title, Toggle } from '../ui';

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
  const [juz, setJuz] = useState(false);
  const f = validatePlan(plan).length ? null : planFinishFromLedger(plan, st.snap?.exactLedger ?? null, localToday());
  const unitWord = plan.unit === 'ayah' ? 'آية' : 'صفحة';
  return <View style={{ gap: 8 }}>
    <Btn small testID="goal-juz" kind={juz ? 'primary' : 'ghost'} title="جزء محدد…" onPress={() => setJuz(v => !v)} />
    {juz && <Row>{Array.from({ length: 30 }, (_, i) => i + 1).map(j => <Toggle key={j} testID={`juz-${j}`} title={arNum(j)}
      selected={plan.scope.fromPage === juzPages(j).fromPage && plan.scope.toPage === juzPages(j).toPage}
      onPress={() => set({ unit: 'page', scope: juzPages(j), direction: 'forward', newPagesPerDay: Math.max(1, plan.newPagesPerDay) })} />)}</Row>}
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

// ─────────────── First launch (no account needed) ───────────────
export function Onboarding({ haveAccount, freeStart, renew, done }: { haveAccount?: () => void; freeStart?: () => void; renew?: boolean; done?: () => void }) {
  const st = useStore();
  const player = usePlayer();
  // renew = «تخصيص رحلة جديدة» from More: the same questions, then a last confirmation (Omar, 0.7 review).
  const [step, setStep] = useState(renew ? 1 : 0);
  const [plan, setPlan] = useState<MemorizationPlan>(() => defaultPlan(localToday(), { ...GOALS[0].plan, newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6] }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<MemorizationPlan>) => setPlan(x => ({ ...x, ...p }));
  const finish = async () => {
    setBusy(true); setErr(null);
    try { player.stop(); await st.repo.savePlan(st.uid, { ...plan, startDate: localToday() }); await st.setPrefs({ onboarded: true, lastPage: plan.scope.fromPage }); await st.reload(); done?.(); }
    catch (e) { setErr(authErrorAr(e)); } finally { setBusy(false); }
  };
  return <Card>
    {step === 0 && <>
      <Title sub="رفيقك اليومي في حفظ القرآن ومراجعته">أهلًا بك في رفيق</Title>
      <Body>كل يوم: تستمع إلى آيات قليلة بصوت قارئ متقن، تحفظها، تسمّعها لنفسك وتسجّل تلاوتك إن شئت، ثم تراجع ما حفظته في وقته.</Body>
      <Muted>يمكنك البدء دون حساب، سواء بخطة حفظ أو دونها؛ تقدّمك يبقى على جهازك، ويمكنك حفظه في السحابة لاحقًا.</Muted>
      <Btn testID="ob-next" kind="primary" title="لنبدأ تخصيص رحلتك" onPress={() => setStep(1)} />
      {freeStart && <Btn testID="ob-free" small kind="ghost" title="تخطٍّ الآن (المصحف والمراجعة فقط)" onPress={freeStart} />}
      {haveAccount && <Btn testID="ob-have-account" kind="ghost" title="لدي حساب بالفعل" onPress={haveAccount} />}
    </>}
    {step === 1 && <>
      <Title sub="يمكنك تغييره في أي وقت">ماذا تريد أن تحفظ؟</Title>
      {GOALS.map(g => <Btn key={g.id} testID={`goal-${g.id}`} kind={goalOf(plan)?.id === g.id ? 'primary' : 'default'} title={`${g.label} — ${g.sub}`}
        onPress={() => set({ ...g.plan, newPagesPerDay: 1 })} />)}
      <Row><Btn small title="→ رجوع" onPress={() => renew ? done?.() : setStep(0)} /><Btn testID="ob-next" kind="primary" title="التالي" onPress={() => setStep(2)} /></Row>
    </>}
    {step === 2 && <>
      <Title sub="ابدأ بقليل تداوم عليه">كم تحفظ كل يوم؟</Title>
      <AmountPicker plan={plan} set={set} />
      <Body bold>أيام الحفظ ({arNum(plan.studyDays.length)} من ٧)</Body>
      <DaysPicker plan={plan} set={set} />
      <Btn small kind="ghost" title="كل أيام الأسبوع" onPress={() => set({ studyDays: [0, 1, 2, 3, 4, 5, 6] })} />
      <PlanChoices plan={plan} set={set} />
      {validatePlan(plan).map(e => <Notice key={e} tone="error">{e}</Notice>)}
      <Row><Btn small title="→ رجوع" onPress={() => setStep(1)} /><Btn testID="ob-next" kind="primary" title="التالي" disabled={validatePlan(plan).length > 0} onPress={() => setStep(3)} /></Row>
    </>}
    {step === 3 && <>
      <Title sub="القراء المصريون أولًا · اضغط للاستماع">اختر القارئ</Title>
      <ReciterList />
      {err && <Notice tone="error">{err}</Notice>}
      <Row><Btn small title="→ رجوع" onPress={() => setStep(2)} />{renew
        ? <Btn testID="ob-next" kind="primary" title="التالي" onPress={() => setStep(4)} />
        : <Btn testID="ob-finish" kind="primary" disabled={busy} title={busy ? '…' : 'ابدأ الخطة'} onPress={() => void finish()} />}</Row>
    </>}
    {step === 4 && <>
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
      {GOALS.map(g => <Btn key={g.id} small kind={goalOf(plan)?.id === g.id ? 'primary' : 'default'} title={`${g.label} — ${g.sub}`} onPress={() => set(g.plan)} />)}
      <Row><Toggle title="بالآيات" selected={plan.unit === 'ayah'} onPress={() => set({ unit: 'ayah' })} /><Toggle title="بالصفحات" selected={plan.unit === 'page'} onPress={() => set({ unit: 'page' })} /></Row>
      <AmountPicker plan={plan} set={set} />
      <Body bold>أيام الحفظ</Body>
      <DaysPicker plan={plan} set={set} />
      <PlanChoices plan={plan} set={set} />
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
      {errors.map(e => <Notice key={e} tone="error">{e}</Notice>)}
      {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
      <Btn testID="save-plan" kind="primary" title="حفظ" disabled={busy || errors.length > 0} onPress={async () => {
        setBusy(true); setMsg(null);
        try { await st.repo.savePlan(st.uid, plan); await st.reload(); setMsg({ ok: true, t: 'تم الحفظ. تقدّمك السابق محفوظ كما هو.' }); }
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
