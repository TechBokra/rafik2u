import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import {
  buildDailyTasks, buildExtraMemorizationTasks, effectiveSurahDone, localToday, newSessionId, RATING_LABELS_AR, SURAH_AYAH_COUNTS, summarize,
  type AyahSegment, type Rating,
} from '@rafiq/core';
import { getPage, pageLabel } from '@rafiq/quran-text';
import { colors } from '../theme';
import { authErrorAr, useStore } from '../store';
import { usePlayer } from '../audio';
import { ListenControls } from '../listen';
import { RecordPanel } from '../recorder';
import { Passage, surahName } from '../quran';
import { arNum, Back, Body, Btn, Card, Muted, Notice, Pill, ProgressBar, Row, Stat, Steps, Title, Toggle } from '../ui';

/** A page shown as one passage per surah on it (ayah ranges). */
export function pageSegments(page: number): AyahSegment[] {
  const out: AyahSegment[] = [];
  for (const a of getPage(page)) {
    const last = out[out.length - 1];
    if (last && last.surah === a.surah) last.to = a.ayah; else out.push({ surah: a.surah, from: a.ayah, to: a.ayah });
  }
  return out;
}
const segLabel = (x: AyahSegment) => `${surahName(x.surah)} ${arNum(x.from)}${x.to > x.from ? `–${arNum(x.to)}` : ''}`;

// ─────────────── Home: today's journey ───────────────
export function TodayHome({ start, openProgress }: { start: (extra?: boolean) => void; openProgress: () => void }) {
  const st = useStore();
  const snap = st.snap!;
  const plan = snap.plan!;
  const today = localToday();
  const t = useMemo(() => buildDailyTasks(plan, snap.progress, today, snap.surahs), [plan, snap, today]);
  const sum = useMemo(() => summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today, snap.surahs), [plan, snap, today]);
  const ayahMode = plan.unit === 'ayah';
  const reviewCount = t.recentReview.length + t.farReview.length + t.surahReview.length;
  const newCount = ayahMode ? t.newAyahs.reduce((n, x) => n + x.to - x.from + 1, 0) : t.newPages.length;
  const doneToday = snap.days.find(d => d.date === today)?.completed;
  const extra = buildExtraMemorizationTasks(plan, snap.progress, today, snap.surahs);
  const canExtra = extra.newAyahs.length > 0 || extra.newPages.length > 0;
  const name = st.account.kind === 'account' ? st.account.displayName : null;
  const cur = t.currentSurah;
  const curDone = cur ? effectiveSurahDone(cur, snap.surahs, snap.progress) : 0;

  return <>
    <View style={{ borderRadius: 22, padding: 20, gap: 10, backgroundColor: colors.green }}>
      <Text style={{ color: '#F1F2E9', fontSize: 15, textAlign: 'right' }}>السلام عليكم{name ? `، ${name}` : ''}</Text>
      <Text style={{ color: colors.gold, fontSize: 26, fontWeight: '700', textAlign: 'right' }}>رحلتك اليوم</Text>
      <View style={{ flexDirection: 'row-reverse', gap: 6, flexWrap: 'wrap' }}>
        {['استمع', 'احفظ', 'سمّع لنفسك', 'راجع'].map((x, i) => <View key={x} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
          <Text style={{ color: '#F1F2E9', fontSize: 14, fontWeight: '700' }}>{arNum(i + 1)}. {x}</Text>{i < 3 && <Text style={{ color: colors.gold }}>←</Text>}
        </View>)}
      </View>
      <Text style={{ color: '#F1F2E9', fontSize: 15, textAlign: 'right', lineHeight: 24 }}>
        {!t.started ? `تبدأ رحلتك يوم ${plan.startDate}.`
          : !t.isStudyDay ? 'اليوم يوم راحة في جدولك. يمكنك الاستماع والقراءة متى شئت.'
          : doneToday && newCount === 0 && reviewCount === 0 ? 'أتممت ورد اليوم. بارك الله فيك ✓'
          : `${ayahMode ? `جديد: ${arNum(newCount)} آيات` : `جديد: ${arNum(newCount)} صفحة`} · مراجعة: ${arNum(reviewCount)}`}
      </Text>
      {t.isStudyDay && (newCount > 0 || reviewCount > 0) && <Btn testID="start-today" kind="default" title={doneToday === false || (t.newAyahsDoneToday + t.newDoneToday + t.reviewDoneToday) > 0 ? 'أكمل ورد اليوم' : 'ابدأ ورد اليوم'} onPress={() => start()} />}
      {canExtra && <Btn testID="start-extra" kind="default" title="حفظ إضافي اختياري" onPress={() => start(true)} />}
    </View>

    {t.newAyahs.length > 0 && <Card title={t.newAyahsDoneToday > 0 ? 'المتبقي من ورد اليوم' : 'الحفظ الجديد اليوم'}><Body>{t.newAyahs.map(segLabel).join('، ')}</Body><Muted>حفظت اليوم {arNum(t.newAyahsDoneToday)} من هدف {arNum(t.newAyahTarget)} آية.</Muted></Card>}
    {t.surahReview.length > 0 && <Card title="ربط ومراجعة ما حفظته"><Body>{t.surahReview.map(x => x.segments.map(segLabel).join('، ')).join(' · ')}</Body></Card>}
    {ayahMode && cur && <Card title={`سورة ${surahName(cur)}`} aside={<Pill tone="green" label="تحفظها الآن" />}>
      <ProgressBar value={curDone / SURAH_AYAH_COUNTS[cur - 1]} />
      <Muted>حفظت {arNum(curDone)} من {arNum(SURAH_AYAH_COUNTS[cur - 1])} آية{t.nextSurah ? ` · بعدها: سورة ${surahName(t.nextSurah)}` : ''}</Muted>
    </Card>}
    {t.surahsCompletedToday.length > 0 && <Notice tone="ok">ما شاء الله! أتممت اليوم: {t.surahsCompletedToday.map(n => `سورة ${surahName(n)}`).join('، ')}.{cur ? ` السورة التالية: ${surahName(cur)}.` : ''}</Notice>}
    {ayahMode && !cur && <Notice tone="ok">ما شاء الله! أتممت كل سور هدفك. اختر هدفًا جديدًا من «المزيد ← هدف الحفظ».</Notice>}

    <Btn testID="home-open-progress" title="عرض التقدّم والمراجعة" onPress={openProgress} />
    <View style={{ flexDirection: 'row-reverse', gap: 10 }}>
      <Stat value={`${arNum(sum.percent)}٪`} label={ayahMode ? `من الهدف (${arNum(sum.surahsDone)}/${arNum(sum.surahsTotal)} سورة)` : `من الهدف (${arNum(sum.goalDone)}/${arNum(sum.goalTotal)} صفحة)`} />
      <Stat value={arNum(sum.streak)} label="أيام متتالية" />
    </View>
    {st.account.kind === 'guest' && st.canSync && <Notice>تقدّمك محفوظ على هذا الجهاز. أنشئ حسابًا من «المزيد» لحفظه في السحابة ومتابعته على الويب.</Notice>}
  </>;
}

// ─────────────── Guided session ───────────────
type Unit = { kind: 'ayahs'; seg: AyahSegment } | { kind: 'page'; page: number };
const STEPS = ['استمع', 'احفظ', 'سمّع', 'أكّد'];

export function SessionScreen({ close, initialExtra = false, onSaved }: { close: () => void; initialExtra?: boolean; onSaved?: () => void }) {
  const st = useStore();
  const player = usePlayer();
  const snap = st.snap!;
  const plan = snap.plan!;
  const today = localToday();
  const t = useMemo(() => buildDailyTasks(plan, snap.progress, today, snap.surahs), [plan, snap, today]);
  const [extraMode, setExtraMode] = useState(initialExtra);
  const extra = buildExtraMemorizationTasks(plan, snap.progress, today, snap.surahs);
  const offered = extraMode ? extra : t;
  const units: Unit[] = plan.unit === 'ayah'
    ? offered.newAyahs.map(seg => ({ kind: 'ayahs' as const, seg }))
    : offered.newPages.map(page => ({ kind: 'page' as const, page }));
  const reviews = useMemo(() => [...t.recentReview.map(p => ({ p, near: true })), ...t.farReview.map(p => ({ p, near: false }))], [t]);
  const [step, setStep] = useState(0);
  const [upTo, setUpTo] = useState<number | null>(null);
  const [ratings, setRatings] = useState<Record<number, Rating>>({});
  const [surahRatings, setSurahRatings] = useState<Record<number, Rating>>({});
  const surahReviews = t.surahReview;
  const reviewTotal = reviews.length + surahReviews.length;
  const ratedCount = Object.keys(ratings).length + Object.keys(surahRatings).length;
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [showWarmup, setShowWarmup] = useState(false);
  const unit = units[0];

  async function commit(input: Parameters<typeof st.repo.commitSession>[3]) {
    if (busy || st.stale) return false;
    const sid = pendingId ?? newSessionId();
    setPendingId(sid); setBusy(true); setMsg(null);
    try {
      const r = await st.repo.commitSession(st.uid, snap, today, input, sid);
      setPendingId(null);
      const saved = input.ayahs?.[0];
      const left = saved && unit?.kind === 'ayahs' && saved.to < unit.seg.to ? { ...unit.seg, from: saved.to + 1 } : null;
      setMsg({ ok: true, t: r.duplicate ? 'هذا محفوظ مسبقًا ولم يُكرَّر.' : r.writes!.day.completed ? 'أحسنت! أتممت ورد اليوم ✓'
        : saved ? `أحسنت! حُفظ: ${segLabel(saved)}.${left ? ` المتبقي من ورد اليوم: ${segLabel(left)}.` : ''}` : 'أحسنت! حُفظ تقدّمك.' });
      await st.reload();
      onSaved?.();
      return true;
    } catch (e) {
      const m = (e as Error)?.message ?? '';
      if (/not due|not a new page|not today|Nothing to save/.test(m)) { setPendingId(null); setMsg({ ok: false, t: 'تغيّر ورد اليوم (ربما من جهاز آخر). حدّثناه لك.' }); await st.reload(); }
      else setMsg({ ok: false, t: `${authErrorAr(e)} يمكنك إعادة المحاولة بأمان دون تكرار.` });
      return false;
    } finally { setBusy(false); }
  }

  const segsOf = (u: Unit): AyahSegment[] => (u.kind === 'ayahs' ? [u.seg] : pageSegments(u.page));
  const title = (u: Unit) => (u.kind === 'ayahs' ? segLabel(u.seg) : `صفحة ${arNum(u.page)} — ${pageLabel(u.page)}`);
  const recTag = (u: Unit) => (u.kind === 'ayahs' ? `${u.seg.surah}-${u.seg.from}-${u.seg.to}` : `p${u.page}`);

  return <>
    <Back onPress={() => { player.stop(); close(); }} label="الرئيسية" />
    {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}

    {t.warmup && <Card title="ربط: ما حفظته من السورة" aside={<Btn small kind="ghost" title={showWarmup ? 'إخفاء' : 'عرض'} onPress={() => setShowWarmup(v => !v)} />}>
      <Muted>اختياري: استمع وتلُ ما حفظته قبل البدء بالجديد.</Muted>
      {showWarmup && <><ListenControls surah={t.warmup.surah} from={t.warmup.from} to={t.warmup.to} compact />
        <Passage surah={t.warmup.surah} from={t.warmup.from} to={t.warmup.to} size={22} playing={player.item} /></>}
    </Card>}

    {unit ? <Card title={`${extraMode ? 'حفظ إضافي' : t.newAyahsDoneToday > 0 && unit.kind === 'ayahs' ? 'المتبقي من ورد اليوم' : 'الجديد'}: ${title(unit)}`}>
      <Steps steps={STEPS} current={step} />
      {step === 0 && <>
        <Body>استمع إلى المقطع وتابع النص. كرّر الاستماع حتى تألف الآيات.</Body>
        {segsOf(unit).map(x => <View key={`${x.surah}:${x.from}`} style={{ gap: 8 }}>
          <ListenControls surah={x.surah} from={x.from} to={x.to} />
          <Passage surah={x.surah} from={x.from} to={x.to} playing={player.item} />
        </View>)}
        <Btn testID="step-next" kind="primary" title="التالي: احفظ" onPress={() => setStep(1)} />
      </>}
      {step === 1 && <>
        <Body>اقرأ الآيات وكرّرها آية آية حتى تحفظها. يمكنك الاستماع مرة أخرى.</Body>
        {segsOf(unit).map(x => <View key={`${x.surah}:${x.from}`} style={{ gap: 8 }}>
          <ListenControls surah={x.surah} from={x.from} to={x.to} compact />
          <Passage surah={x.surah} from={x.from} to={x.to} playing={player.item} />
        </View>)}
        <Row><Btn small title="→ رجوع" onPress={() => setStep(0)} /><Btn testID="step-next" kind="primary" title="التالي: سمّع لنفسك" onPress={() => { player.stop(); setStep(2); }} /></Row>
      </>}
      {step === 2 && <>
        <Body>أُخفي النص. تلُ من حفظك وسجّل تلاوتك إن أردت، ثم استمع إليها وقارنها بتلاوة الشيخ.</Body>
        <RecordPanel tag={recTag(unit)} beforeRecord={() => player.stop()} />
        {segsOf(unit).map(x => <Passage key={`${x.surah}:${x.from}`} surah={x.surah} from={x.from} to={x.to} hidden />)}
        <Row><Btn small title="→ رجوع للنص" onPress={() => setStep(1)} /><Btn testID="step-next" kind="primary" title="التالي" onPress={() => setStep(3)} /></Row>
      </>}
      {step === 3 && <>
        <Body>هل حفظت المقطع؟ هذا تقييمك الذاتي، وليس تقييم معلم.</Body>
        {unit.kind === 'ayahs' && unit.seg.to > unit.seg.from && <Row>
          <Body bold>حفظت حتى الآية:</Body>
          {Array.from({ length: unit.seg.to - unit.seg.from + 1 }, (_, i) => unit.seg.from + i).map(a =>
            <Toggle key={a} testID={`confirm-up-to-${a}`} title={arNum(a)} selected={(upTo ?? unit.seg.to) === a} onPress={() => setUpTo(a)} />)}
        </Row>}
        {unit.kind === 'ayahs' && unit.seg.to > unit.seg.from && <Muted>إن لم تحفظ المقطع كله، اختر آخر آية حفظتها؛ تبقى الآيات بعدها في ورد اليوم.</Muted>}
        {unit.kind === 'ayahs' && (upTo ?? unit.seg.to) < unit.seg.to && <Notice>سيُحفظ: {segLabel({ ...unit.seg, to: upTo! })}. ويبقى في ورد اليوم: {segLabel({ ...unit.seg, from: upTo! + 1 })}.</Notice>}
        <Btn testID="confirm-memorized" kind="primary" disabled={busy}
          title={busy ? 'جارٍ الحفظ…' : unit.kind === 'ayahs' ? `نعم، حفظت ${segLabel({ ...unit.seg, to: upTo ?? unit.seg.to })} ✓` : 'نعم، حفظته ✓'} onPress={async () => {
          const ok = await commit(unit.kind === 'ayahs'
            ? { extra: extraMode, memorized: [], ratings: {}, ayahs: [{ ...unit.seg, to: upTo ?? unit.seg.to }] }
            : { extra: extraMode, memorized: [unit.page], ratings: {} });
          if (ok) { setStep(0); setUpTo(null); setExtraMode(false); player.stop(); }
        }} />
        <Btn small kind="ghost" title="ليس بعد — أعد الاستماع" onPress={() => setStep(0)} />
      </>}
    </Card> : (t.newAyahTarget + t.newTarget > 0 && <Notice tone="ok">أتممت الحفظ الجديد لهذا اليوم ✓</Notice>)}

    {reviewTotal > 0 && <Card title="المراجعة" aside={<Pill label="تقييم ذاتي" />}>
      <Muted>استمع أو تلُ كل صفحة أو مقطع من حفظك، ثم قيّم نفسك بصدق: هذا يحدد موعد مراجعتها القادم.</Muted>
      {reviews.map(({ p, near }) => <View key={p} style={{ gap: 8, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line }}>
        <Row><Body bold>صفحة {arNum(p)}</Body><Pill tone={near ? 'gold' : 'muted'} label={near ? 'ربط قريب' : 'مراجعة'} /></Row>
        <Muted>{pageLabel(p)}</Muted>
        {pageSegments(p).map(x => <ListenControls key={`${x.surah}:${x.from}`} surah={x.surah} from={x.from} to={x.to} compact />)}
        <Row>{(['good', 'hard', 'forgot'] as Rating[]).map(r => <Toggle key={r} testID={`rate-${p}-${r}`} tone={r} title={RATING_LABELS_AR[r]} selected={ratings[p] === r} onPress={() => setRatings(x => ({ ...x, [p]: r }))} />)}</Row>
      </View>)}
      {/* 0.3.1: ayahs memorized in ayah mode (short surahs, partial pages) are reviewed by surah until their page is complete. */}
      {surahReviews.map(x => <View key={`s${x.surah}`} style={{ gap: 8, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line }}>
        <Row><Body bold>{x.segments.map(segLabel).join('، ')}</Body><Pill tone={x.near ? 'gold' : 'muted'} label={x.near ? 'ربط قريب' : 'مراجعة'} /></Row>
        {x.segments.map(g => <ListenControls key={`${g.from}`} surah={g.surah} from={g.from} to={g.to} compact />)}
        <Row>{(['good', 'hard', 'forgot'] as Rating[]).map(r => <Toggle key={r} testID={`rate-s${x.surah}-${r}`} tone={r} title={RATING_LABELS_AR[r]} selected={surahRatings[x.surah] === r} onPress={() => setSurahRatings(v => ({ ...v, [x.surah]: r }))} />)}</Row>
      </View>)}
      <Btn testID="save-review" kind="primary" disabled={busy || ratedCount === 0} title={busy ? 'جارٍ الحفظ…' : `حفظ المراجعة (${arNum(ratedCount)}/${arNum(reviewTotal)})`}
        onPress={async () => { if (await commit({ memorized: [], ratings, surahRatings })) { setRatings({}); setSurahRatings({}); } }} />
      <Muted>يمكنك حفظ ما راجعته الآن وإكمال الباقي لاحقًا.</Muted>
    </Card>}

    {!unit && reviewTotal === 0 && <Card title="انتهى ورد اليوم">
      <Body>بارك الله فيك. استمع إلى ما حفظته متى شئت من «المصحف».</Body>
      {(extra.newAyahs.length > 0 || extra.newPages.length > 0) && <Btn testID="continue-extra" kind="primary" title="حفظ إضافي اختياري" onPress={() => { setExtraMode(true); setStep(0); setUpTo(null); onSaved?.(); }} />}
      <Btn title="العودة للرئيسية" onPress={close} />
    </Card>}
  </>;
}
