import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { effectiveSurahDone, goalPagesInOrder, goalSurahsInOrder, localToday, RATING_LABELS_AR, SURAH_AYAH_COUNTS, summarize, type Rating } from '@rafiq/core';
import { firstPageOfSurah } from '@rafiq/quran-text';
import { colors } from '../theme';
import { useStore } from '../store';
import { surahName } from '../quran';
import { arNum, Body, Card, Muted, Notice, Pill, ProgressBar, Row, Stat } from '../ui';

export function ProgressScreen({ openPage }: { openPage: (p: number) => void }) {
  const st = useStore();
  const snap = st.snap!;
  const plan = snap.plan!;
  const today = localToday();
  const sum = summarize(plan, snap.progress, snap.days.filter(d => d.completed).map(d => d.date), today, snap.surahs);
  const inv = Object.values(snap.progress).filter(x => x.origin === 'inventory').length;
  const shade = ['#D8EADD', '#B7D8C1', '#8FC2A0', '#3F8A5F'];
  return <>
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10 }}>
      <Stat value={`${arNum(sum.percent)}٪`} label="من الهدف" />
      <Stat value={arNum(sum.streak)} label="أيام متتالية" />
      <Stat value={arNum(sum.memorized)} label="صفحات في المراجعة" />
      <Stat value={arNum(sum.dueToday)} label="مراجعات اليوم" />
    </View>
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
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>{[...goalPagesInOrder(plan)].sort((a, b) => a - b).map(p => {
        const x = snap.progress[p];
        return <Pressable key={p} onPress={() => openPage(p)} style={{ width: 44, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: x ? shade[Math.min(3, x.stage)] : '#EEF0EC', borderWidth: x && x.nextReview <= today ? 2 : 0, borderColor: colors.goldDeep }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: x && x.stage >= 2 ? '#fff' : colors.muted }}>{arNum(p)}</Text>
        </Pressable>;
      })}</View>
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
