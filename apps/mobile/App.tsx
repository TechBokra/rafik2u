import React, { useEffect, useRef, useState } from 'react';
import { AppState, Image, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { configureAudioRelease, DEFAULT_SURPRISE, localToday, memorizedSegments, SURPRISE_COUNT, SURPRISE_TITLE_AR, surpriseDue, type SurahAyahRange } from '@rafiq/core';
import * as Notifications from 'expo-notifications';
import { loadContentMeta, loadPauseMarks, loadQuran, type ContentMeta, type PauseMarksData, type QuranData } from '@rafiq/quran-text';
import contentMeta from '@rafiq/quran-text/content-meta';
import pauseMarks from '@rafiq/quran-text/pause-marks';
import quranData from '@rafiq/quran-text/data';
import { colors } from './src/theme';
import { StoreProvider, useStore } from './src/store';
import { PlayerProvider, usePlayer } from './src/audio';
import { TodayHome, SessionScreen } from './src/screens/today';
import { ExactWardScreen, ExactProgressScreen, ExactWardSwitchScreen } from './src/screens/exactWard';
import { MushafScreen } from './src/screens/mushaf';
import { ListenAllScreen } from './src/screens/listenAll';
import { ProgressScreen } from './src/screens/progress';
import { AccountScreen, ImportOfferCard, MoreScreen, type Sub } from './src/screens/more';
import { KhatmaCard, WeakCard } from './src/khatma';
import { QuizScreen } from './src/screens/quiz';
import { CoverageScreen } from './src/screens/coverage';
import { Onboarding } from './src/screens/goal';
import { Loading, Notice } from './src/ui';
import { HomeBanner, HomeTop, SurpriseCard, type HomeLink } from './src/home';

loadQuran(quranData as unknown as QuranData);
loadPauseMarks(pauseMarks as unknown as PauseMarksData);
loadContentMeta(contentMeta as unknown as ContentMeta);
// Release channel: 'production' only for a store release; it refuses audio sources without approved rights.
configureAudioRelease(process.env.EXPO_PUBLIC_RAFIQ_RELEASE === 'production' ? 'production' : 'internal');
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

type Tab = 'today' | 'mushaf' | 'listen' | 'hifz' | 'quiz' | 'progress' | 'more';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'اليوم', icon: '☀' }, { id: 'mushaf', label: 'المصحف', icon: '📖' },
  { id: 'hifz', label: 'الحفظ', icon: '✦' }, { id: 'quiz', label: 'اختبرني', icon: '?' }, { id: 'progress', label: 'التقدّم', icon: '📈' }, { id: 'more', label: 'المزيد', icon: '☰' },
];

const HOME_LINKS: HomeLink[] = [
  { id: 'mushaf', label: 'المصحف', icon: '📖', sub: '٦٠٤ صفحات' }, { id: 'listen', label: 'الاستماع', icon: '🎧', sub: 'السور كاملة' }, { id: 'hifz', label: 'الحفظ', icon: '✦', sub: 'محفوظي والتسميع' },
  { id: 'quiz', label: 'اختبرني', icon: '?', sub: 'اختبارات الحفظ' }, { id: 'progress', label: 'التقدّم', icon: '📈', sub: 'ما أنجزته' },
  { id: 'journey', label: 'رحلة جديدة', icon: '🧭', sub: 'تخصيص الحفظ' }, { id: 'more', label: 'المزيد', icon: '☰', sub: 'القارئ والإعدادات' },
];

function Shell() {
  const st = useStore();
  const player = usePlayer();
  const [tab, setTab] = useState<Tab>('today');
  const [inSession, setInSession] = useState(false);
  const [extraSession,setExtraSession]=useState(false);
  const scroll = useRef<ScrollView>(null);
  // RAFIQ-18 (Omar 0.5 review): with Android 15+ edge-to-edge the window no longer resizes for the keyboard, so the
  // keyboard covered the answer field. Give the content room under the keyboard and scroll the focused field into view.
  const scrollY = useRef(0);
  const [keyboardH, setKeyboardH] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e => {
      const kbTop = e.endCoordinates.screenY;
      setKeyboardH(e.endCoordinates.height);
      const input = TextInput.State.currentlyFocusedInput?.() as unknown as { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
      input?.measureInWindow?.((_x, y, _w, h) => {
        const overlap = y + h + 24 - kbTop;
        if (overlap > 0) requestAnimationFrame(() => scroll.current?.scrollTo({ y: scrollY.current + overlap, animated: true }));
      });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardH(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const [day, setDay] = useState(localToday);
  const lastDay = useRef(day);
  useEffect(() => {
    const refresh = () => setDay(localToday());
    const timer = setInterval(refresh, 30000);
    const sub = AppState.addEventListener('change', x => { if (x === 'active') refresh(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  useEffect(() => {
    if (day === lastDay.current) return;
    lastDay.current = day; setInSession(false); player.stop(); scroll.current?.scrollTo({ y: 0, animated: false });
    void st.reload();
  }, [day]);
  const [accountFirst, setAccountFirst] = useState(false);
  const [moreSub, setMoreSub] = useState<Sub>(null);
  const [refreshing, setRefreshing] = useState(false);
  const loaded = st.ready && (st.snap !== null || st.loadError !== null);
  useEffect(() => { if (loaded) void SplashScreen.hideAsync().catch(() => undefined); }, [loaded]);
  // RAFIQ-14 E: time from a tab press to the second frame after the new screen commits (logcat: "[nav]").
  const navT0 = useRef<{ to: string; t: number } | null>(null);
  const mark = (to: string) => { navT0.current = { to, t: Date.now() }; };
  useEffect(() => {
    const n = navT0.current; if (!n) return; navT0.current = null;
    requestAnimationFrame(() => requestAnimationFrame(() => console.log(`[nav] ${n.to} ${Date.now() - n.t} ms`)));
  }, [tab, inSession, moreSub]);
  const [quizPreset, setQuizPreset] = useState<readonly SurahAyahRange[] | null>(null);
  const [quizSurprise, setQuizSurprise] = useState(false);
  // Surprise quiz (owner, 2 Jan 2027): from its notification or the home card — three questions from what is memorized.
  const openSurprise = () => {
    const segs = memorizedSegments(st.snap, localToday());
    go('quiz');
    if (segs.length) { setQuizPreset(segs); setQuizSurprise(true); void st.setPrefs({ surpriseDoneOn: localToday() }); }
  };
  const surpriseRef = useRef(openSurprise); surpriseRef.current = openSurprise;
  useEffect(() => {
    if (!loaded) return;
    const handle = (r: Notifications.NotificationResponse | null) => { if (r?.notification.request.content.data?.open === 'surprise') surpriseRef.current(); };
    void Notifications.getLastNotificationResponseAsync().then(handle).catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, [loaded]);
  const go = (t: Tab) => { mark(t); setTab(t); setQuizPreset(null); setQuizSurprise(false); if (t !== 'today') setInSession(false); if (t === 'more') setMoreSub(null); };
  const openPage = (p: number) => { void st.setPrefs({ lastPage: p }); go('mushaf'); };

  const hasPlan = !!st.snap?.plan;
  const freeMode = st.prefs.onboarded || !!st.snap?.memorizedInventory || !!st.snap?.exactLedger;
  const freeStart = () => { void st.setPrefs({ onboarded: true }); go('hifz'); };
  let body: React.ReactNode;
  if (!loaded) body = <Loading label="جارٍ التحميل…" />;
  else if (st.loadError) body = <Notice tone="error">{st.loadError}</Notice>;
  else if (!hasPlan && !freeMode) body = accountFirst ? <AccountScreen back={() => setAccountFirst(false)} /> : <Onboarding haveAccount={st.canSync ? () => setAccountFirst(true) : undefined} freeStart={freeStart} />;
  else if (tab === 'mushaf') body = <MushafScreen />;
  else if (tab === 'listen') body = <ListenAllScreen />;
  else if (tab === 'progress' && (!hasPlan || st.snap?.exactLedger)) body = <ExactProgressScreen day={day} openInventory={()=>go('hifz')} />;
  else if (tab === 'progress') body = <ProgressScreen openPage={openPage} startReview={() => { go('today'); mark('session'); setExtraSession(false); setInSession(true); }} />;
  else if (tab === 'quiz') body = <QuizScreen key={st.uid+(quizPreset?.length?`-${quizPreset[0].surah}-${quizPreset[0].from}-${quizPreset.length}`:'')} preset={quizPreset} count={quizSurprise ? SURPRISE_COUNT : undefined} title={quizSurprise ? SURPRISE_TITLE_AR : undefined} inventory={()=>go('hifz')} />;
  else if (tab === 'hifz') body = <CoverageScreen key={st.uid} scrollToTop={()=>scroll.current?.scrollTo({y:0,animated:false})} goal={()=>{go('more');setMoreSub('goal');}} />;
  else if (tab === 'more') body = <MoreScreen sub={moreSub} setSub={setMoreSub} scrollToTop={()=>scroll.current?.scrollTo({y:0,animated:false})} />;
  else if (hasPlan && !st.snap?.memorizedInventory && !st.snap?.exactLedger) body=inSession?<SessionScreen initialExtra={extraSession} onSaved={()=>scroll.current?.scrollTo({y:0,animated:true})} close={()=>setInSession(false)}/>:<><TodayHome openProgress={()=>go('progress')} start={extra=>{mark(extra?'session-extra':'session');setExtraSession(!!extra);setInSession(true);}}/><ExactWardSwitchScreen/></>;
  else body = <ExactWardScreen key={st.uid+'-'+day} day={day} inventory={()=>go('hifz')} goal={()=>{go('more');setMoreSub('goal');}} testNow={s=>{go('quiz');setQuizPreset([s]);}} />;
  if (tab === 'today' && (hasPlan || freeMode) && !inSession) body = <>{(() => { const now = new Date(); return st.config.features.surpriseQuiz && surpriseDue(day, now.getHours() * 60 + now.getMinutes(), st.prefs.surpriseDoneOn, st.prefs.reminder?.surprise ?? DEFAULT_SURPRISE) && memorizedSegments(st.snap, day).length > 0 ? <SurpriseCard open={openSurprise} /> : null; })()}{st.config.announcement.active && !!st.config.announcement.text && <Notice tone={st.config.announcement.tone === 'warn' ? 'error' : 'info'}>{st.config.announcement.text}</Notice>}<HomeTop links={HOME_LINKS} resume={{ page: st.prefs.lastPage, openPage }} open={id => { if (id === 'journey') { go('more'); setMoreSub('journey'); } else go(id as Tab); }} /><KhatmaCard openPage={openPage} /><WeakCard test={w=>{go('quiz');setQuizPreset(w);}} />{body}</>;
  const showTabs = loaded && !st.loadError && (hasPlan || freeMode);
  // Screen transitions including completion of onboarding need a fresh scroll offset.
  const scrollKey = showTabs ? `${st.uid}-${tab}-${inSession}-${moreSub ?? ''}` : `${st.uid}-onboarding-${accountFirst}`;

  return <SafeAreaView style={st_.root} edges={['top', 'left', 'right']}>
    <StatusBar style="dark" />
    <View style={st_.header}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
        <Image source={require('./assets/icon.png')} style={{ width: 30, height: 30, borderRadius: 8 }} accessibilityIgnoresInvertColors />
        <Text accessibilityRole="header" style={st_.brand}>رفيق</Text>
      </View>
      <Text style={st_.badge}>{st.account.kind === 'account' ? '☁ متزامن' : 'على هذا الجهاز'} · تجريبي</Text>
    </View>
    {player.state.status !== 'idle' && player.state.status !== 'ended' && tab !== 'mushaf' && tab !== 'listen' && !inSession && <Pressable onPress={player.toggle} style={st_.mini}>
      <Text style={{ color: colors.green, fontWeight: '700' }}>{player.state.status === 'playing' ? '❚❚' : '▶'}  {player.label}</Text>
    </Pressable>}
    <ScrollView ref={scroll} key={scrollKey} style={{flex:1}} contentContainerStyle={[st_.content, keyboardH ? { paddingBottom: 36 + keyboardH } : null]} keyboardShouldPersistTaps="handled"
      onScroll={e => { scrollY.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={64}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await st.reload(); setRefreshing(false); }} />}>
      {loaded && !st.loadError && tab === 'today' && (hasPlan || freeMode) && !inSession && <HomeBanner day={day} hijriOffset={st.prefs.hijriOffset ?? 0} />}
      {loaded && !st.loadError && <ImportOfferCard />}
      {body}
    </ScrollView>
    {showTabs && <SafeAreaView edges={['bottom']} style={st_.tabs}>{TABS.map(t =>
      <Pressable key={t.id} testID={`nav-${t.id}`} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: tab === t.id }} onPress={() => go(t.id)} style={st_.tab}>
        <Text style={[st_.tabIcon, tab === t.id && { color: colors.green }]}>{t.icon}</Text>
        <Text style={[st_.tabText, tab === t.id && st_.selText]}>{t.label}</Text>
      </Pressable>)}</SafeAreaView>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><StoreProvider><PlayerProvider><Shell /></PlayerProvider></StoreProvider></SafeAreaProvider>;
}

const st_ = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.bg },
  brand: { color: colors.green, fontSize: 24, fontWeight: '700' },
  badge: { color: colors.muted, fontSize: 12 },
  mini: { marginHorizontal: 16, marginBottom: 4, padding: 10, borderRadius: 12, backgroundColor: colors.greenSoft, alignItems: 'flex-end' },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  tabs: { flexDirection: 'row-reverse', paddingHorizontal: 6, paddingTop: 6, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  tab: { flex: 1, paddingVertical: 6, alignItems: 'center', gap: 2, marginBottom: 6 },
  tabIcon: { fontSize: 18, color: colors.muted },
  tabText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  selText: { color: colors.green },
});
