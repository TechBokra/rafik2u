import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { fullSurahListeningAllowed, isHafs, MP3QURAN_RECITERS_API, parseMp3QuranReciters, searchReciters, surahFileUrl, type ListenReciter } from '@rafiq/core';
import { surahs } from '@rafiq/quran-text';
import { colors } from '../theme';
import { fileKV } from '../kv';
import { usePlayer } from '../audio';
import { arNum, Btn, Card, Field, Muted, Notice, Row, Toggle } from '../ui';

const KEY = 'mp3quran-reciters-v1', WEEK = 7 * 864e5;
async function loadCatalogue(): Promise<ListenReciter[]> {
  try { const c = JSON.parse((await fileKV.get(KEY)) ?? 'null'); if (c && Date.now() - c.at < WEEK) return c.list; } catch { /* no cache */ }
  const list = parseMp3QuranReciters(await (await fetch(MP3QURAN_RECITERS_API)).json());
  await fileKV.set(KEY, JSON.stringify({ at: Date.now(), list })).catch(() => undefined);
  return list;
}
const row = { flexDirection: 'row-reverse' as const, alignItems: 'center' as const, gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.line };

/** «الاستماع» (Omar 0.7): whole surahs, any reciter in MP3Quran's catalogue, search by name. */
export function ListenAllScreen() {
  const p = usePlayer();
  const [list, setList] = useState<ListenReciter[] | null>(null), [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState(''), [rid, setRid] = useState<number | null>(null), [mid, setMid] = useState<number | null>(null), [limit, setLimit] = useState(30);
  const load = () => { setErr(null); loadCatalogue().then(setList).catch(() => setErr('تعذّر تحميل قائمة القرّاء. تأكد من الاتصال ثم أعد المحاولة.')); };
  useEffect(() => { if (fullSurahListeningAllowed()) load(); }, []);
  const found = useMemo(() => list ? searchReciters(list, q) : [], [list, q]);
  const r = list?.find(x => x.id === rid) ?? null;
  const ms = r ? [...r.moshaf].sort((a, b) => Number(isHafs(b)) - Number(isHafs(a))) : [];
  const m = ms.find(x => x.id === mid) ?? ms[0] ?? null;
  if (!fullSurahListeningAllowed()) return <Card title="الاستماع"><Notice>الاستماع للسور كاملة غير متاح في هذا الإصدار بعد.</Notice></Card>;
  return <Card title="الاستماع" aside={list ? <Muted>{arNum(list.length)} قارئًا</Muted> : undefined}>
    {p.state.status !== 'idle' && <Row><Btn small title={(p.state.status === 'playing' ? '❚❚ ' : '▶ ') + p.label} onPress={p.toggle} /><Btn small kind="ghost" title="■" onPress={p.stop} /></Row>}
    {p.errorText && <Notice tone="error">{p.errorText}</Notice>}
    {err && <><Notice tone="error">{err}</Notice><Btn small title="إعادة المحاولة" onPress={load} /></>}
    {!list && !err && <Muted>جارٍ تحميل القرّاء…</Muted>}
    {list && !r && <>
      <Field testID="listen-search" label="ابحث عن قارئ" value={q} onChangeText={t => { setQ(t); setLimit(30); }} placeholder="مثال: المنشاوي" />
      {found.slice(0, limit).map(x => <Pressable key={x.id} testID={'listen-reciter-' + x.id} onPress={() => { setRid(x.id); setMid(null); }} style={row}>
        <Text style={{ fontSize: 18 }}>🎙</Text><Text style={{ flex: 1, textAlign: 'right', color: colors.ink, fontWeight: '700', fontSize: 16 }}>{x.name}</Text><Muted>{arNum(x.moshaf.length)} رواية</Muted>
      </Pressable>)}
      {found.length > limit && <Btn small kind="ghost" title="عرض المزيد" onPress={() => setLimit(n => n + 30)} />}
      {found.length === 0 && <Muted>لا يوجد قارئ بهذا الاسم.</Muted>}
    </>}
    {r && m && <>
      <Row><Btn small kind="ghost" title="→ كل القرّاء" onPress={() => setRid(null)} /><Text style={{ color: colors.ink, fontWeight: '700', fontSize: 16 }}>{r.name}</Text></Row>
      {ms.length > 1 && <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>{ms.map(x => <Toggle key={x.id} title={x.name} selected={x.id === m.id} onPress={() => setMid(x.id)} />)}</View>}
      {m.surahs.map(s => <Pressable key={s} testID={'listen-surah-' + s} onPress={() => p.play([{ surah: s, ayah: 1, url: surahFileUrl(m, s), kind: 'ayah', rep: 1, round: 1 }], `${surahs()[s - 1].name} — ${r.name}`)} style={row}>
        <Text style={{ width: 34, textAlign: 'center', color: colors.goldDeep, fontWeight: '700' }}>{arNum(s)}</Text>
        <Text style={{ flex: 1, textAlign: 'right', color: colors.ink, fontWeight: '700', fontSize: 16 }}>{surahs()[s - 1].name}</Text><Text style={{ color: colors.green }}>▶</Text>
      </Pressable>)}
    </>}
    <Muted>التلاوات من MP3Quran (mp3quran.net)، وتُشغَّل من موقعه مباشرة.</Muted>
  </Card>;
}
