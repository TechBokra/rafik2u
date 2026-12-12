import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { configureAudioRelease, localToday } from '@rafiq/core';
import { loadQuran, type QuranData } from '@rafiq/quran-text';
import quranData from '@rafiq/quran-text/data';
import { colors } from './src/theme';
import { StoreProvider, useStore } from './src/store';
import { PlayerProvider, usePlayer } from './src/audio';
import { TodayHome, SessionScreen } from './src/screens/today';
import { MushafScreen } from './src/screens/mushaf';
import { ProgressScreen } from './src/screens/progress';
import { AccountScreen, ImportOfferCard, MoreScreen, type Sub } from './src/screens/more';
import { Onboarding } from './src/screens/goal';
import { Loading, Notice } from './src/ui';

loadQuran(quranData as unknown as QuranData);
// Release channel: 'production' only for a store release; it refuses audio sources without approved rights.
configureAudioRelease(process.env.EXPO_PUBLIC_RAFIQ_RELEASE === 'production' ? 'production' : 'internal');
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

type Tab = 'today' | 'mushaf' | 'progress' | 'more';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'اليوم', icon: '☀' }, { id: 'mushaf', label: 'المصحف', icon: '📖' },
  { id: 'progress', label: 'التقدّم', icon: '📈' }, { id: 'more', label: 'المزيد', icon: '☰' },
];

function Shell() {
  const st = useStore();
  const player = usePlayer();
  const [tab, setTab] = useState<Tab>('today');
  const [inSession, setInSession] = useState(false);
  const [extraSession, setExtraSession] = useState(false);
  const scroll = useRef<ScrollView>(null);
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
  const [visited, setVisited] = useState<Tab[]>(['today']);
  // Leaving a tab resets its inner screen (session, More sub-screen), as before; hidden tabs show their main screen.
  const go = (t: Tab) => { mark(t); setTab(t); setVisited(v => (v.includes(t) ? v : [...v, t])); if (t !== 'today') setInSession(false); setMoreSub(null); };
  const openPage = (p: number) => { void st.setPrefs({ lastPage: p }); go('mushaf'); };

  const showTabs = loaded && !st.loadError && !!st.snap?.plan;
  const startSession = (extra: boolean) => { mark(extra ? 'session-extra' : 'session'); setExtraSession(extra); setInSession(true); };
  // RAFIQ-14 E: each tab's element is created only when that tab's own inputs change. React skips a child whose
  // element is identical, so a tab switch no longer re-renders the hidden tabs (they still update from the store).
  // Handlers go through a ref so the cached elements always call the latest version.
  const handlers = useRef({ openPage, startSession, go });
  handlers.current = { openPage, startSession, go };
  const mushafEl = useMemo(() => <MushafScreen />, []);
  const progressEl = useMemo(() => <ProgressScreen openPage={p => handlers.current.openPage(p)}
    startReview={() => { handlers.current.go('today'); handlers.current.startSession(false); }} />, []);
  const moreEl = useMemo(() => <MoreScreen sub={moreSub} setSub={setMoreSub} />, [moreSub]);
  const todayEl = useMemo(() => inSession
    ? <SessionScreen initialExtra={extraSession} onSaved={() => scroll.current?.scrollTo({ y: 0, animated: true })} close={() => setInSession(false)} />
    : <TodayHome openProgress={() => handlers.current.go('progress')} start={extra => handlers.current.startSession(!!extra)} />, [inSession, extraSession]);
  const screenFor = (t: Tab): React.ReactNode => (t === 'mushaf' ? mushafEl : t === 'progress' ? progressEl : t === 'more' ? moreEl : todayEl);
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await st.reload(); setRefreshing(false); }} />;

  // RAFIQ-14 E: every tab switch used to rebuild the whole screen (the ScrollView was keyed by tab).
  // Visited tabs now stay mounted and are only shown or hidden; each keeps its own scroll position.
  // A tab's ScrollView is still re-created on in-tab transitions (session start/end, More sub-screens,
  // account switch), which keeps the RAFIQ-13 fix for an inherited scroll offset.
  let content: React.ReactNode;
  if (!showTabs) {
    const body = !loaded ? <Loading label="جارٍ التحميل…" />
      : st.loadError ? <Notice tone="error">{st.loadError}</Notice>
      : accountFirst ? <AccountScreen back={() => setAccountFirst(false)} />
      : <Onboarding haveAccount={st.canSync ? () => setAccountFirst(true) : undefined} />;
    content = <ScrollView key={`${st.uid}-onboarding-${accountFirst}`} contentContainerStyle={st_.content} keyboardShouldPersistTaps="handled" refreshControl={refresh}>
      {loaded && !st.loadError && <ImportOfferCard />}
      {body}
    </ScrollView>;
  } else {
    content = TABS.filter(t => visited.includes(t.id)).map(({ id }) => {
      const active = id === tab;
      const inner = id === 'today' ? String(inSession) : id === 'more' ? moreSub ?? '' : '';
      return <ScrollView key={`${st.uid}-${id}-${inner}`} ref={id === 'today' ? scroll : undefined}
        style={active ? st_.fill : st_.hidden} contentContainerStyle={st_.content} keyboardShouldPersistTaps="handled"
        accessibilityElementsHidden={!active} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
        refreshControl={active ? refresh : undefined}>
        {active && <ImportOfferCard />}
        {screenFor(id)}
      </ScrollView>;
    });
  }

  return <SafeAreaView style={st_.root} edges={['top', 'left', 'right']}>
    <StatusBar style="dark" />
    <View style={st_.header}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
        <Image source={require('./assets/icon.png')} style={{ width: 30, height: 30, borderRadius: 8 }} accessibilityIgnoresInvertColors />
        <Text accessibilityRole="header" style={st_.brand}>رفيق</Text>
      </View>
      <Text style={st_.badge}>{st.account.kind === 'account' ? '☁ متزامن' : 'على هذا الجهاز'} · تجريبي</Text>
    </View>
    {player.state.status !== 'idle' && player.state.status !== 'ended' && tab !== 'mushaf' && !inSession && <Pressable onPress={player.toggle} style={st_.mini}>
      <Text style={{ color: colors.green, fontWeight: '700' }}>{player.state.status === 'playing' ? '❚❚' : '▶'}  {player.label}</Text>
    </Pressable>}
    {content}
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
  fill: { flex: 1 },
  hidden: { display: 'none' },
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
