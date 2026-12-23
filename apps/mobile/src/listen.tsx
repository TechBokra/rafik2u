import React from 'react';
import { View } from 'react-native';
import { attributionAr, buildPlaylist, reciterById } from '@rafiq/core';
import { usePlayer } from './audio';
import { useStore } from './store';
import { surahName } from './quran';
import { arNum, Btn, Muted, Notice, Row } from './ui';

const REPEATS = [1, 3, 5, 7, 10];

/** Listen to a passage with the chosen reciter; repetition per ayah and of the whole passage. */
export function ListenControls({ surah, from, to, compact }: { surah: number; from: number; to: number; compact?: boolean }) {
  const p = usePlayer();
  const st = useStore();
  const r = reciterById(st.prefs.reciterId);
  const label = `${surahName(surah)} ${arNum(from)}${to > from ? `–${arNum(to)}` : ''}`;
  const mine = p.label === label && p.state.items.length > 0;
  const status = mine ? p.state.status : 'idle';
  const start = () => p.play(buildPlaylist(r, { surah, from, to, repeatEach: st.prefs.repeatEach, repeatRange: st.prefs.repeatRange }), label);
  const it = mine ? p.item : null;
  return <View style={{ gap: 8 }}>
    <Row>
      {status === 'idle' || status === 'ended'
        ? <Btn testID="listen-play" kind="primary" small title="▶ استمع" onPress={start} />
        : <Btn testID="listen-toggle" small kind={status === 'playing' ? 'default' : 'primary'} title={status === 'playing' ? '❚❚ إيقاف مؤقت' : status === 'loading' ? '… جارٍ التحميل' : '▶ متابعة'} onPress={p.toggle} />}
      {mine && status !== 'idle' && <Btn small kind="ghost" title="■ إيقاف" onPress={p.stop} />}
    </Row>
    {!compact && <Row>
      <Muted>تكرار كل آية:</Muted>
      {REPEATS.map(n => <Btn key={n} small testID={`repeat-${n}`} kind={st.prefs.repeatEach === n ? 'primary' : 'default'} title={`${arNum(n)}×`} onPress={() => void st.setPrefs({ repeatEach: n })} />)}
    </Row>}
    {!compact && <Row>
      <Muted>سرعة التلاوة:</Muted>
      {[0.75, 1, 1.25].map(n => <Btn key={n} small testID={`rate-${n}`} kind={(st.prefs.rate ?? 1) === n ? 'primary' : 'default'} title={n === 1 ? 'عادية' : n < 1 ? 'أبطأ' : 'أسرع'} onPress={() => void st.setPrefs({ rate: n })} />)}
    </Row>}
    {!compact && <Row>
      <Muted>تكرار المقطع كاملًا:</Muted>
      {[1, 2, 3].map(n => <Btn key={n} small kind={st.prefs.repeatRange === n ? 'primary' : 'default'} title={`${arNum(n)}×`} onPress={() => void st.setPrefs({ repeatRange: n })} />)}
    </Row>}
    {it && (status === 'playing' || status === 'loading') && <Muted>
      {it.kind === 'basmala' ? 'البسملة' : `الآية ${arNum(it.ayah)}`}{st.prefs.repeatEach > 1 && it.kind === 'ayah' ? ` — التكرار ${arNum(it.rep)} من ${arNum(st.prefs.repeatEach)}` : ''}
    </Muted>}
    {mine && p.errorText && <>
      <Notice tone="error">{p.errorText}</Notice>
      <Btn testID="listen-retry" small title="إعادة المحاولة" onPress={p.retry} />
    </>}
    <Muted>{attributionAr(r)}</Muted>
  </View>;
}
