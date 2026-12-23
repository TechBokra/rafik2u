import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { attributionAr, buildPlaylist, passagePlaylist, reciterById, SURAH_AYAH_COUNTS } from '@rafiq/core';
import { firstPageOfSurah, getAyah, getPage, juzOfAyahId, surahs, toDisplayText, TOTAL_PAGES, withPauseMarks } from '@rafiq/quran-text';
import { colors } from '../theme';
import { useStore } from '../store';
import { usePlayer } from '../audio';
import { QURAN_FONT, surahName } from '../quran';
import { arNum, Body, Btn, Card, Field, Muted, Notice, Row } from '../ui';

/** Read and listen. Tap an ayah to play from it; the playing ayah is highlighted. */
export function MushafScreen() {
  const st = useStore();
  const p = usePlayer();
  const page = st.prefs.lastPage;
  const setPage = (n: number) => void st.setPrefs({ lastPage: Math.min(TOTAL_PAGES, Math.max(1, n)) });
  const [pick, setPick] = useState(false), [passage, setPassage] = useState(false);
  const ayahs = useMemo(() => getPage(page), [page]);
  const r = reciterById(st.prefs.reciterId);
  const label = (s: number, a: number, b: number) => `${surahName(s)} ${arNum(a)}–${arNum(b)}`;
  const playFrom = (surah: number, ayah: number, toEndOfSurah = false) => {
    const lastOnPage = Math.max(...ayahs.filter(x => x.surah === surah).map(x => x.ayah));
    const to = toEndOfSurah ? SURAH_AYAH_COUNTS[surah - 1] : lastOnPage;
    p.play(buildPlaylist(r, { surah, from: ayah, to, repeatEach: 1 }), label(surah, ayah, to));
  };
  const playing = p.item && p.state.status === 'playing' ? p.item : null;
  const firstSurah = ayahs[0].surah;

  return <>
    <Card title={`صفحة ${arNum(page)} · سورة ${surahName(firstSurah)}`} aside={<Muted>الجزء {arNum(juzOfAyahId(ayahs[0].id))}</Muted>}>
      <Row>
        <Btn small title="→ السابقة" disabled={page <= 1} onPress={() => setPage(page - 1)} />
        <Btn small testID="pick-surah" title="السور" onPress={() => setPick(v => !v)} />
        <Btn small title="التالية ←" disabled={page >= TOTAL_PAGES} onPress={() => setPage(page + 1)} />
      </Row>
      <Row>
        <Btn small testID="play-page" kind="primary" title="▶ استمع للصفحة" onPress={() => playFrom(ayahs[0].surah, ayahs[0].ayah)} />
        <Btn small title="▶ السورة كاملة" onPress={() => playFrom(firstSurah, 1, true)} />
        {p.state.status !== 'idle' && <Btn small title={p.state.status === 'playing' ? '❚❚' : '▶'} onPress={p.toggle} />}
        {p.state.status !== 'idle' && <Btn small kind="ghost" title="■" onPress={p.stop} />}
      </Row>
      {p.errorText && <><Notice tone="error">{p.errorText}</Notice><Btn small title="إعادة المحاولة" onPress={p.retry} /></>}
      {playing && <Muted>يُتلى الآن: {playing.kind === 'basmala' ? 'البسملة' : `${surahName(playing.surah)} — الآية ${arNum(playing.ayah)}`}</Muted>}
      <Btn small testID="passage-open" kind="ghost" title={passage ? 'إخفاء اختيار المقطع' : '▶ استمع لمقطع تختاره (من آية إلى آية)'} onPress={() => setPassage(v => !v)} />
      {passage && <PassagePicker start={{ surah: ayahs[0].surah, ayah: ayahs[0].ayah }} end={{ surah: ayahs[ayahs.length - 1].surah, ayah: ayahs[ayahs.length - 1].ayah }} />}
      {pick && <View>{surahs().map(x => <Pressable key={x.n} onPress={() => { setPage(firstPageOfSurah(x.n)); setPick(false); }} style={{ paddingVertical: 9, borderBottomWidth: 1, borderColor: colors.line }}>
        <Body>{arNum(x.n)}. {x.name} <Text style={{ color: colors.muted }}>({arNum(x.ayahs)} آية)</Text></Body>
      </Pressable>)}</View>}
    </Card>
    <View style={{ backgroundColor: '#FFFDF6', borderRadius: 16, borderWidth: 1, borderColor: '#E8DCB5', padding: 16 }}>
      <Text style={{ writingDirection: 'rtl', textAlign: 'center', fontSize: 24, lineHeight: 52, color: '#1E2A24', fontFamily: QURAN_FONT }}>
        {ayahs.map(a => {
          const on = playing && playing.kind === 'ayah' && playing.surah === a.surah && playing.ayah === a.ayah;
          return <React.Fragment key={a.id}>
            {a.ayah === 1 && <Text>{'\n'}<Text style={{ color: colors.green, fontSize: 20 }}>سورة {surahName(a.surah)}</Text>{'\n'}{a.surah !== 1 && a.surah !== 9 ? <Text style={{ color: colors.green }}>{toDisplayText(getAyah(1, 1).text)}{'\n'}</Text> : null}</Text>}
            <Text testID={`ayah-${a.surah}-${a.ayah}`} onPress={() => playFrom(a.surah, a.ayah)} style={on ? { backgroundColor: '#F6EBCF', color: colors.green } : undefined}>{toDisplayText(withPauseMarks(a))}</Text>
            <Text style={{ color: colors.goldDeep, fontSize: 16, fontFamily: undefined }}> ﴿{arNum(a.ayah)}﴾ </Text>
          </React.Fragment>;
        })}
      </Text>
    </View>
    <Muted>اضغط على أي آية للاستماع منها. {attributionAr(r)}</Muted>
    <Muted>رواية حفص، مصحف المدينة، ترقيم صفحات طبعة مجمع الملك فهد ١٤٢١هـ (٦٠٤ صفحات). النص مُتحقق منه آليًا ويُعرض كما هو. المصادر والتراخيص في «المزيد ← عن رفيق».</Muted>
  </>;
}

const toInt = (t: string) => Number(t.trim().replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
/** 0.7 (Omar): the learner chooses the passage by numbers, and it may span two or more surahs. */
function PassagePicker({ start, end }: { start: { surah: number; ayah: number }; end: { surah: number; ayah: number } }) {
  const st = useStore(), p = usePlayer();
  const [v, setV] = useState({ fs: String(start.surah), fa: String(start.ayah), ts: String(end.surah), ta: String(end.ayah) });
  const fs = toInt(v.fs), fa = toInt(v.fa), ts = toInt(v.ts), ta = toInt(v.ta);
  const okS = (n: number) => Number.isInteger(n) && n >= 1 && n <= 114;
  const okA = (s: number, a: number) => okS(s) && Number.isInteger(a) && a >= 1 && a <= SURAH_AYAH_COUNTS[s - 1];
  const valid = okA(fs, fa) && okA(ts, ta) && fs * 1000 + fa <= ts * 1000 + ta;
  const name = (n: number) => okS(n) ? surahName(n) : '—';
  return <View style={{ gap: 8 }}>
    <Row><Field label={'من سورة رقم (' + name(fs) + ')'} testID="passage-fs" keyboardType="number-pad" value={v.fs} onChangeText={t => setV({ ...v, fs: t })} />
      <Field label="الآية" testID="passage-fa" keyboardType="number-pad" value={v.fa} onChangeText={t => setV({ ...v, fa: t })} /></Row>
    <Row><Field label={'إلى سورة رقم (' + name(ts) + ')'} testID="passage-ts" keyboardType="number-pad" value={v.ts} onChangeText={t => setV({ ...v, ts: t })} />
      <Field label="الآية" testID="passage-ta" keyboardType="number-pad" value={v.ta} onChangeText={t => setV({ ...v, ta: t })} /></Row>
    {!valid && <Muted>تأكد أن رقم السورة بين ١ و١١٤، ورقم الآية داخل السورة، وأن البداية قبل النهاية.</Muted>}
    <Btn testID="passage-play" kind="primary" title={valid ? `▶ استمع: ${name(fs)} ${arNum(fa)} ← ${name(ts)} ${arNum(ta)}` : '▶ استمع'} disabled={!valid}
      onPress={() => p.play(passagePlaylist(reciterById(st.prefs.reciterId), { surah: fs, ayah: fa }, { surah: ts, ayah: ta }, { repeatEach: st.prefs.repeatEach, repeatRange: st.prefs.repeatRange }), `${name(fs)} ${arNum(fa)} – ${name(ts)} ${arNum(ta)}`)} />
    <Muted>يتكرر كل آية {arNum(st.prefs.repeatEach)} مرات والمقطع كله {arNum(st.prefs.repeatRange)} مرات (من إعدادات الاستماع).</Muted>
  </View>;
}
