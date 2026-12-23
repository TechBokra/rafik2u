import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { effectiveSurahDone, goalPagesInOrder, goalSurahsInOrder, localToday, RATING_LABELS_AR, SURAH_AYAH_COUNTS, summarize, type Rating } from '@rafiq/core';
import { firstPageOfSurah } from '@rafiq/quran-text';
import { colors } from '../theme';
import { useStore } from '../store';
import { surahName } from '../quran';
import { arNum, Body, Btn, Card, Muted, Notice, Pill, ProgressBar, Row, Stat } from '../ui';

export function ProgressScreen({ openPage, startReview }: { openPage: (p: number) => void; startReview: () => void }) {
  const st = useStore();
  const snap = st.snap!;
  const plan = snap.plan!;
  const today = localToday();
  // 0.7: memoized, and the page map is capped (a whole-Quran plan drew 604 tiles on every visit, slow on low-end phones).
  const sum = useMemo(() => summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today, snap.surahs), [plan, snap.progress, snap.days, today, snap.surahs]);
  const [allPages, setAllPages] = useState(false);
  const pages = useMemo(() => [...goalPagesInOrder(plan)].sort((a, b) => a - b), [plan]);
  const inv = Object.values(snap.progress).filter(x => x.origin === 'inventory').length;
  const shade = ['#D8EADD', '#B7D8C1', '#8FC2A0', '#3F8A5F'];
  const ayahMode = plan.unit === 'ayah';
  return <>
    <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 22, fontWeight: '700', textAlign: 'right' }}>التقدّم والمراجعة</Text>
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10 }}>
      <Stat value={`${arNum(sum.percent)}٪`} label="من الهدف" />
      <Stat value={arNum(sum.streak)} label="أيام متتالية" />
      {/* RAFIQ-14 B: ayah learners saw «صفحات في المراجعة: ٠» although they had memorized ayahs. */}
      {ayahMode ? <Stat value={arNum(sum.ayahGoalDone)} label={`آية محفوظة من ${arNum(sum.ayahGoalTotal)}`} />
        : <Stat value={arNum(sum.memorized)} label="صفحات في المراجعة" />}
      <Stat value={arNum(sum.dueToday)} label="مراجعات اليوم" />
    </View>
    <Card title="المراجعة">
      {sum.dueToday > 0
        ? <><Body>لديك اليوم {arNum(sum.dueToday)} {ayahMode ? 'مقطع' : 'صفحة'} للمراجعة.</Body>
          <Btn testID="progress-start-review" kind="primary" title="ابدأ المراجعة" onPress={startReview} /></>
        : <Muted>{sum.ayahGoalDone + sum.memorized > 0 ? 'لا مراجعة مستحقة اليوم. تظهر مراجعة ما حفظته هنا وفي ورد اليوم عند موعدها.' : 'ستظهر هنا مراجعة ما تحفظه، من اليوم التالي لحفظه.'}</Muted>}
    </Card>
    <Notice>هذا تقدّم تسجّله أنت (تقييم ذاتي)، وليس تقييمًا من معلم.{inv ? ` منه ${arNum(inv)} صفحة كنت تحفظها قبل البدء.` : ''}</Notice>

    {plan.unit === 'ayah' ? <Card title="السور">
      {goalSurahsInOrder(plan).map(n => {
        const done = effectiveSurahDone(n, snap.surahs, snap.progress), total = SURAH_AYAH_COUNTS[n - 1];
        return <Pressable key={n} onPress={() => openPage(firstPageOfSurah(n))} style={{ gap: 4, paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.line }}>
          <Row><Body bold>{surahName(n)}</Body>{done === total ? <Pill tone="green" label="✓ محفوظة" /> : done > 0 ? <Pill tone="gold" label={`${arNum(done)}/${arNum(total)}`} /> : <Muted>{arNum(total)} آية</Muted>}</Row>
          {done > 0 && done < total && <ProgressBar value={done / total} />}
        </Pressable>;
      })}
    </Card> : <Card title="خريطة الصفحات">
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>{(allPages ? pages : pages.slice(0, 60)).map(p => {
        const x = snap.progress[p];
        return <Pressable key={p} onPress={() => openPage(p)} style={{ width: 44, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: x ? shade[Math.min(3, x.stage)] : '#EEF0EC', borderWidth: x && x.nextReview <= today ? 2 : 0, borderColor: colors.goldDeep }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: x && x.stage >= 2 ? '#fff' : colors.muted }}>{arNum(p)}</Text>
        </Pressable>;
      })}</View>
      {pages.length > 60 && <Btn small kind="ghost" title={allPages ? 'عرض أقل' : `عرض كل الصفحات (${arNum(pages.length)})`} onPress={() => setAllPages(v => !v)} />}
      <Muted>الأغمق = أكثر رسوخًا · الإطار الذهبي = حان وقت مراجعتها</Muted>
    </Card>}

    <Card title="آخر الأيام">
      {snap.sessions.length === 0 ? <Muted>لم تسجّل شيئًا بعد.</Muted> : snap.sessions.slice(0, 10).map(x => <View key={x.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.line }}>
        <Body>{x.date}</Body>
        <Muted>{[
          ...(x.newAyahs ?? []).map(a => `حفظ ${surahName(a.surah)} ${arNum(a.from)}–${arNum(a.to)}`),
          ...(x.newPages.length && !(x.newAyahs ?? []).length ? [`حفظ صفحة ${x.newPages.map(arNum).join('، ')}`] : []),
          ...(Object.keys(x.ratings).length ? [`مراجعة: ${Object.entries(x.ratings).map(([p, r]) => `${arNum(p)} (${RATING_LABELS_AR[r as Rating] ?? r})`).join('، ')}`] : []),
        ...(Object.keys(x.surahRatings ?? {}).length ? [`مراجعة سور: ${Object.entries(x.surahRatings ?? {}).map(([n, r]) => `${surahName(Number(n))} (${RATING_LABELS_AR[r as Rating] ?? r})`).join('، ')}`] : []),
        ].join(' · ') || '—'}</Muted>
      </View>)}
    </Card>
  </>;
}
