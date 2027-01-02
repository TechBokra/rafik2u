import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { attributionAr, availableReciters, mushafPlaylist, MUSHAF_LISTEN_DEFAULT, MUSHAF_REPEATS, neighbourAyahIndex, passagePlaylist, reciterById, SURAH_AYAH_COUNTS, type MushafListenOptions } from '@rafiq/core';
import { firstPageOfSurah, getAyah, getPage, juzOfAyahId, pageOfAyahId, QUARTER_AR, quarterOfId, quarterStartsIn, surahInfo, surahInfoCredit, surahs, tafsirCredit, tafsirOf, toDisplayText, TOTAL_PAGES, withPauseMarks } from '@rafiq/quran-text';
import { ensureTafsir } from '../tafsir';
import { SimilarCard } from '../similar';
import { colors } from '../theme';
import { useStore } from '../store';
import { usePlayer } from '../audio';
import { QURAN_FONT, surahName } from '../quran';
import { arNum, Body, Btn, Card, Field, Muted, Notice, Row, Toggle } from '../ui';

type Tab = 'surahs' | 'juz';
// Built on first use: module evaluation runs before App.tsx loads the Quran data (a module-level call crashed at startup).
let juzPagesCache: number[] | null = null;
const juzPages = (): number[] => { if (!juzPagesCache) { const out: number[] = []; for (let p = 1; p <= TOTAL_PAGES; p++) { const j = juzOfAyahId(getPage(p)[0].id); if (!out[j - 1]) out[j - 1] = p; } juzPagesCache = out; } return juzPagesCache; };
const SWIPE = 60;

/** Omar 0.7: index by surah and juz, page header with juz and hizb quarters, ornamental frame, bookmark, continuous text,
 *  swipe between pages, and an ayah panel (highlight, two tafsirs, look-alike ayahs, about the surah). Layout and colours are Rafiq's. */
export function MushafScreen() {
  const st = useStore();
  const p = usePlayer();
  const page = st.prefs.lastPage;
  const setPage = (n: number) => { setSel(null); void st.setPrefs({ lastPage: Math.min(TOTAL_PAGES, Math.max(1, n)) }); };
  const [index, setIndex] = useState<Tab | null>(null), [passage, setPassage] = useState(false), [sel, setSel] = useState<number | null>(null);
  const continuous = st.prefs.mushafMode === 'continuous';
  const ayahs = useMemo(() => getPage(page), [page]);
  const firstSurah = ayahs[0].surah;
  const shown = useMemo(() => continuous ? Array.from({ length: SURAH_AYAH_COUNTS[firstSurah - 1] }, (_, i) => getAyah(firstSurah, i + 1)) : ayahs, [continuous, firstSurah, ayahs]);
  const r = reciterById(st.prefs.reciterId);
  // Listening inside the Mushaf as in Mahyay (owner, 2 Jan 2027): «تلاوة» from an ayah onwards, or «تلقين» with repeats
  // and a silence to repeat; the page follows the ayah being recited.
  const lo: MushafListenOptions = { ...MUSHAF_LISTEN_DEFAULT, ...(st.prefs.mushafListen ?? {}) };
  const setLo = (x: Partial<MushafListenOptions>) => void st.setPrefs({ mushafListen: { ...lo, ...x } });
  const fromMushaf = p.label.startsWith('المصحف:');
  const [pickReciter, setPickReciter] = useState(false);
  const playFrom = (surah: number, ayah: number, whole = false) => {
    const pg = pageOfAyahId(getAyah(surah, ayah).id), pa = getPage(pg), last = pa[pa.length - 1];
    const to = whole ? { surah, ayah: SURAH_AYAH_COUNTS[surah - 1] } : lo.range === 'ayah' ? { surah, ayah } : lo.range === 'page' && !continuous ? { surah: last.surah, ayah: last.ayah } : lo.range === 'page' ? { surah, ayah: SURAH_AYAH_COUNTS[surah - 1] } : { surah: 114, ayah: 6 };
    p.play(mushafPlaylist(r, { surah, ayah }, to, lo), `المصحف: ${surahName(surah)} ${arNum(ayah)}`);
  };
  const now = fromMushaf && p.item?.kind === 'ayah' ? p.item : null;
  useEffect(() => {
    if (!now || index) return;
    const pg = pageOfAyahId(getAyah(now.surah, now.ayah).id);
    if (continuous ? now.surah !== firstSurah : pg !== page) void st.setPrefs({ lastPage: pg });
  }, [now?.surah, now?.ayah]);
  const playing = p.item && p.state.status === 'playing' ? p.item : null;
  const quarters = quarterStartsIn(ayahs[0].id, ayahs[ayahs.length - 1].id);
  const q0 = quarterOfId(ayahs[0].id);
  const highlights = new Set(st.prefs.highlights);
  const marked = st.prefs.bookmark === page;
  const swipe = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderRelease: (_e, g) => { if (g.dx > SWIPE) pageRef.current(1); else if (g.dx < -SWIPE) pageRef.current(-1); },
  })).current;
  const pageRef = useRef((d: number) => setPage(page + d)); pageRef.current = (d: number) => { if (!continuous) setPage(page + d); };
  const selAyah = sel ? shown.find(x => x.id === sel) ?? null : null;

  if (index) return <Card title="فهرس المصحف">
    <Row><Toggle testID="index-surahs" title="السور" selected={index === 'surahs'} onPress={() => setIndex('surahs')} /><Toggle testID="index-juz" title="الأجزاء" selected={index === 'juz'} onPress={() => setIndex('juz')} />
      <Btn small kind="ghost" title="إغلاق" onPress={() => setIndex(null)} /></Row>
    {st.prefs.bookmark && <Btn testID="index-bookmark" small title={`★ العلامة: صفحة ${arNum(st.prefs.bookmark)}`} onPress={() => { setPage(st.prefs.bookmark!); setIndex(null); }} />}
    {index === 'surahs' ? surahs().map(x => <Pressable key={x.n} testID={`index-surah-${x.n}`} onPress={() => { setPage(firstPageOfSurah(x.n)); setIndex(null); }} style={st_.indexRow}>
      <Text style={st_.indexNum}>{arNum(x.n)}</Text><Text style={st_.indexName}>{x.name} <Text style={{ color: colors.muted, fontWeight: '400', fontSize: 13 }}>· {arNum(x.ayahs)} آية</Text></Text><Text style={st_.indexPage}>ص {arNum(firstPageOfSurah(x.n))}</Text>
    </Pressable>) : juzPages().map((pg, i) => <Pressable key={i} testID={`index-juz-${i + 1}`} onPress={() => { setPage(pg); setIndex(null); }} style={st_.indexRow}>
      <Text style={st_.indexNum}>{arNum(i + 1)}</Text><Text style={st_.indexName}>الجزء {arNum(i + 1)} <Text style={{ color: colors.muted, fontWeight: '400', fontSize: 13 }}>· {surahName(getPage(pg)[0].surah)}</Text></Text><Text style={st_.indexPage}>ص {arNum(pg)}</Text>
    </Pressable>)}
  </Card>;

  return <>
    <Row>
      <Btn small title="→ السابقة" disabled={continuous || page <= 1} onPress={() => setPage(page - 1)} />
      <Btn small testID="pick-surah" title="الفهرس" onPress={() => setIndex('surahs')} />
      <Btn small testID="mushaf-bookmark" kind={marked ? 'primary' : 'default'} title={marked ? '★ العلامة هنا' : '☆ ضع علامة'} onPress={() => void st.setPrefs({ bookmark: marked ? null : page })} />
      <Btn small testID="mushaf-mode" title={continuous ? 'عرض الصفحات' : 'نص متصل'} onPress={() => { setSel(null); void st.setPrefs({ mushafMode: continuous ? 'page' : 'continuous' }); }} />
      <Btn small title="التالية ←" disabled={continuous || page >= TOTAL_PAGES} onPress={() => setPage(page + 1)} />
    </Row>
    <View {...swipe.panHandlers} style={st_.frameOuter}><View style={st_.frameInner}>
      <View style={st_.head}>
        <Text style={st_.headText}>سورة {surahName(firstSurah)}</Text>
        <Text style={st_.headText}>الجزء {arNum(juzOfAyahId(ayahs[0].id))}{q0 ? ` · الحزب ${arNum(q0.hizb)}` : ''}</Text>
      </View>
      {!continuous && quarters.map(x => <Text key={x.id} style={st_.quarter}>۞ {QUARTER_AR[x.quarter - 1]} {arNum(x.hizb)}</Text>)}
      <Text style={st_.quran}>
        {shown.map(a => {
          const on = playing && playing.kind === 'ayah' && playing.surah === a.surah && playing.ayah === a.ayah;
          const hl = highlights.has(a.id), picked = sel === a.id;
          return <React.Fragment key={a.id}>
            {a.ayah === 1 && <Text>{'\n'}<Text style={st_.surahTitle}>﴿ سورة {surahName(a.surah)} ﴾</Text>{'\n'}{a.surah !== 1 && a.surah !== 9 ? <Text style={{ color: colors.green }}>{toDisplayText(getAyah(1, 1).text)}{'\n'}</Text> : null}</Text>}
            <Text testID={`ayah-${a.surah}-${a.ayah}`} onPress={() => setSel(picked ? null : a.id)}
              style={[hl && { backgroundColor: '#FBEFC8' }, on && { backgroundColor: '#F6EBCF', color: colors.green }, picked && { backgroundColor: colors.greenSoft, color: colors.green }]}>{toDisplayText(withPauseMarks(a))}</Text>
            <Text style={{ color: colors.goldDeep, fontSize: 17, fontFamily: undefined }}> ﴿{arNum(a.ayah)}﴾ </Text>
          </React.Fragment>;
        })}
      </Text>
      <Text style={st_.pageNo}>{continuous ? `نص متصل · ${arNum(SURAH_AYAH_COUNTS[firstSurah - 1])} آية` : arNum(page)}</Text>
    </View></View>
    {selAyah && <AyahPanel a={selAyah} highlighted={highlights.has(selAyah.id)} close={() => setSel(null)}
      toggleHighlight={() => void st.setPrefs({ highlights: highlights.has(selAyah.id) ? st.prefs.highlights.filter(x => x !== selAyah.id) : [...st.prefs.highlights, selAyah.id].slice(-500) })}
      play={() => playFrom(selAyah.surah, selAyah.ayah)} />}
    {!selAyah && <Muted>اسحب يمينًا أو يسارًا للتنقل بين الصفحات. المس أي آية لتظليلها أو قراءة تفسيرها أو الاستماع منها.</Muted>}
    <Card title="الاستماع">
      <Row>
        <Btn small testID="play-page" kind="primary" title={continuous ? '▶ من أول السورة' : '▶ من أول الصفحة'} onPress={() => playFrom(shown[0].surah, shown[0].ayah)} />
        <Btn small title="▶ السورة كاملة" onPress={() => playFrom(firstSurah, 1, true)} />
        {!fromMushaf && p.state.status !== 'idle' && <Btn small title={p.state.status === 'playing' ? '❚❚' : '▶'} onPress={p.toggle} />}
      </Row>
      <Row><Toggle testID="listen-recite" title="تلاوة" selected={!lo.teach} onPress={() => setLo({ teach: false })} /><Toggle testID="listen-teach" title="تلقين" selected={lo.teach} onPress={() => setLo({ teach: true })} /></Row>
      <Row><Toggle testID="listen-range-continue" title="متصل" selected={lo.range === 'continue'} onPress={() => setLo({ range: 'continue' })} />
        <Toggle testID="listen-range-page" title={continuous ? 'السورة' : 'الصفحة'} selected={lo.range === 'page'} onPress={() => setLo({ range: 'page' })} />
        <Toggle testID="listen-range-ayah" title="آية واحدة" selected={lo.range === 'ayah'} onPress={() => setLo({ range: 'ayah' })} /></Row>
      {lo.teach && <><Row><Muted>تكرار كل آية:</Muted>{MUSHAF_REPEATS.map(n => <Toggle key={n} testID={`listen-repeat-${n}`} title={arNum(n)} selected={lo.repeat === n} onPress={() => setLo({ repeat: n })} />)}</Row>
        <Toggle testID="listen-pause" title={lo.pause ? '✓ سكتة لأردّد بعد كل آية' : 'سكتة لأردّد بعد كل آية'} selected={lo.pause} onPress={() => setLo({ pause: !lo.pause })} /></>}
      {fromMushaf && p.state.status !== 'idle' && p.state.status !== 'ended' && (() => { const it = p.state.items[p.state.index]; return <View testID="listen-now" style={{ backgroundColor: colors.greenSoft, borderRadius: 12, padding: 10, gap: 6 }}>
        <Body bold>{it?.kind === 'basmala' ? 'البسملة' : `سورة ${surahName(it?.surah ?? 1)} · الآية ${arNum(it?.ayah ?? 1)}`}{lo.teach && it?.kind === 'ayah' ? ` · التكرار ${arNum(it.rep)} من ${arNum(lo.repeat)}` : ''}{p.silence ? ' · ردّد الآن…' : ''}</Body>
        <Row><Btn small testID="listen-prev" title="⏮" disabled={neighbourAyahIndex(p.state.items, p.state.index, -1) < 0} onPress={() => p.jump(neighbourAyahIndex(p.state.items, p.state.index, -1))} />
          <Btn small testID="listen-toggle" kind="primary" title={p.state.status === 'playing' || p.state.status === 'loading' ? '❚❚' : '▶'} onPress={p.toggle} />
          <Btn small testID="listen-next" title="⏭" disabled={neighbourAyahIndex(p.state.items, p.state.index, 1) < 0} onPress={() => p.jump(neighbourAyahIndex(p.state.items, p.state.index, 1))} />
          <Btn small testID="listen-stop" kind="ghost" title="■" onPress={p.stop} /></Row>
      </View>; })()}
      {p.errorText && <><Notice tone="error">{p.errorText}</Notice><Btn small title="إعادة المحاولة" onPress={p.retry} /></>}
      <Row><Muted>القارئ: {r.nameAr} — {r.styleAr}</Muted><Btn small kind="ghost" testID="listen-reciter-toggle" title={pickReciter ? 'إخفاء القرّاء' : 'تغيير القارئ'} onPress={() => setPickReciter(v => !v)} /></Row>
      {pickReciter && <View style={{ gap: 6 }}>{availableReciters().map(x => <Toggle key={x.id} testID={`listen-reciter-${x.id}`} title={`${x.nameAr} — ${x.styleAr}`} selected={st.prefs.reciterId === x.id} onPress={() => { void st.setPrefs({ reciterId: x.id }); setPickReciter(false); }} />)}</View>}
      <Muted>أو المس آية ثم «استمع من هنا». تتبع الصفحة الآية المتلوّة.</Muted>
      <Btn small testID="passage-open" kind="ghost" title={passage ? 'إخفاء اختيار المقطع' : '▶ استمع لمقطع تختاره (من آية إلى آية)'} onPress={() => setPassage(v => !v)} />
      {passage && <PassagePicker start={{ surah: ayahs[0].surah, ayah: ayahs[0].ayah }} end={{ surah: ayahs[ayahs.length - 1].surah, ayah: ayahs[ayahs.length - 1].ayah }} />}
    </Card>
    <Muted>{attributionAr(r)}</Muted>
    <Muted>رواية حفص، مصحف المدينة، ترقيم صفحات طبعة مجمع الملك فهد ١٤٢١هـ (٦٠٤ صفحات). النص مُتحقق منه آليًا ويُعرض كما هو. المصادر والتراخيص في «المزيد ← عن رفيق».</Muted>
  </>;
}

/** Tapped ayah: listen, highlight, tafsir (al-Mukhtasar / al-Wajiz), look-alike ayahs, about the surah. */
function AyahPanel({ a, highlighted, toggleHighlight, play, close }: { a: { id: number; surah: number; ayah: number }; highlighted: boolean; toggleHighlight: () => void; play: () => void; close: () => void }) {
  const [view, setView] = useState<'none' | 'mukhtasar' | 'wajiz' | 'similar' | 'surah'>('none');
  const open = (v: typeof view) => { if (v === 'mukhtasar' || v === 'wajiz') ensureTafsir(v); setView(cur => cur === v ? 'none' : v); };
  const info = surahInfo(a.surah);
  return <Card title={`${surahName(a.surah)} — الآية ${arNum(a.ayah)}`} aside={<Btn small kind="ghost" title="✕" onPress={close} />}>
    <Row>
      <Btn small testID="ayah-play" title="▶ استمع من هنا" onPress={play} />
      <Btn small testID="ayah-highlight" kind={highlighted ? 'primary' : 'default'} title={highlighted ? 'إزالة التظليل' : 'ظلّل'} onPress={toggleHighlight} />
      <Btn small testID="ayah-tafsir" kind={view === 'mukhtasar' || view === 'wajiz' ? 'primary' : 'default'} title="التفسير" onPress={() => open(view === 'wajiz' ? 'wajiz' : 'mukhtasar')} />
      <Btn small testID="ayah-similar" kind={view === 'similar' ? 'primary' : 'default'} title="المتشابهات" onPress={() => open('similar')} />
      <Btn small testID="ayah-about" kind={view === 'surah' ? 'primary' : 'default'} title="عن السورة" onPress={() => open('surah')} />
    </Row>
    {(view === 'mukhtasar' || view === 'wajiz') && <>
      <Row><Toggle testID="tafsir-mukhtasar" title="المختصر" selected={view === 'mukhtasar'} onPress={() => open('mukhtasar')} /><Toggle testID="tafsir-wajiz" title="الوجيز للواحدي" selected={view === 'wajiz'} onPress={() => open('wajiz')} /></Row>
      <Body testID="tafsir-text">{tafsirOf(view, a.id).replace(/_﴿/g, '﴿').replace(/﴾_/g, '﴾') || (view === 'wajiz' ? 'لم يعلّق الواحدي على هذه الآية في «الوجيز».' : '—')}</Body>
      <Muted>{tafsirCredit(view)}</Muted>
    </>}
    {view === 'similar' && <SimilarCard surah={a.surah} from={a.ayah} to={a.ayah} />}
    {view === 'similar' && <Muted>إن لم تظهر بطاقة، فلا توجد متشابهات مسجّلة لهذه الآية.</Muted>}
    {view === 'surah' && info && <View style={{ gap: 4 }} testID="surah-about">
      <Body>ترتيبها في المصحف {arNum(info.s)}، وفي النزول {arNum(info.nuzul)} · {info.type} · من {info.cls}</Body>
      <Body>آياتها {arNum(SURAH_AYAH_COUNTS[a.surah - 1])}، وكلماتها {arNum(info.words)}، وحروفها {arNum(info.letters)} · تبدأ بـ{info.begin} · فيها سجدة: {info.sujud}</Body>
      <Body bold>مقصد السورة</Body><Body>{info.goal}</Body>
      <Muted>{surahInfoCredit()}</Muted>
    </View>}
  </Card>;
}

const st_ = StyleSheet.create({
  frameOuter: { borderWidth: 3, borderColor: '#C9A75A', borderRadius: 18, padding: 4, backgroundColor: '#FBF3DC' },
  frameInner: { borderWidth: 1, borderColor: '#C9A75A', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FFFDF6' },
  head: { flexDirection: 'row-reverse', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#E8DCB5', paddingBottom: 6, marginBottom: 4 },
  headText: { color: colors.goldDeep, fontSize: 13, fontWeight: '700' },
  quarter: { color: colors.goldDeep, fontSize: 13, textAlign: 'center' },
  quran: { writingDirection: 'rtl', textAlign: 'center', fontSize: 28, lineHeight: 60, color: '#1E2A24', fontFamily: QURAN_FONT },
  surahTitle: { color: colors.green, fontSize: 22 },
  pageNo: { textAlign: 'center', color: colors.goldDeep, fontSize: 14, marginTop: 4, borderTopWidth: 1, borderColor: '#E8DCB5', paddingTop: 4 },
  indexRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line },
  indexNum: { width: 34, textAlign: 'center', color: colors.goldDeep, fontWeight: '700' },
  indexName: { flex: 1, textAlign: 'right', color: colors.ink, fontSize: 16, fontWeight: '700' },
  indexPage: { color: colors.muted, fontSize: 13 },
});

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
