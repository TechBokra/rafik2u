import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { loadQuran, type QuranData } from '@rafiq/quran-text';
import quranData from '@rafiq/quran-text/data';
import { colors } from './src/theme';
import { AuthProvider, useAuth } from './src/auth';
import { firebaseEnabled, mode, MODE_LABEL } from './src/firebase';
import type { StudentSnapshot } from './src/repo';
import { AuthScreen, InventoryScreen, MushafScreen, PlanScreen, ProgressScreen, TodayScreen } from './src/screens';
import { SettingsScreen } from './src/SettingsScreen';
import { Btn, Card, Loading, Muted, Notice } from './src/ui';

loadQuran(quranData as unknown as QuranData);

type Tab = 'today' | 'mushaf' | 'progress' | 'plan' | 'inventory' | 'more';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'اليوم' }, { id: 'mushaf', label: 'المصحف' }, { id: 'progress', label: 'تقدّمي' },
  { id: 'plan', label: 'خطتي' }, { id: 'more', label: 'المزيد' },
];

function Main() {
  const a = useAuth();
  const [tab, setTab] = useState<Tab>('today');
  const [page, setPage] = useState(582);
  const [snap, setSnap] = useState<StudentSnapshot | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const uid = a.user?.uid;
  const reload = useCallback(async () => {
    if (!uid) return;
    try { setErr(null); setSnap(await a.repo.load(uid)); } catch { setErr('تعذّر تحميل بياناتك. تحقق من الاتصال ثم اسحب للتحديث.'); }
  }, [uid, a.repo]);
  useEffect(() => { setSnap(null); void reload(); }, [reload]);
  const openPage = (p: number) => { setPage(p); setTab('mushaf'); };

  let body: React.ReactNode;
  if (!a.ready) body = <Loading label="جارٍ التحميل…" />;
  else if (!a.user) body = firebaseEnabled ? <AuthScreen /> : <Card title="وضع العرض">
    <Muted>هذه النسخة غير متصلة بالخادم. البيانات تبقى على الجهاز مؤقتًا وتُحذف عند الإغلاق.</Muted>
    <Btn kind="primary" title="ابدأ كطالب تجريبي" onPress={a.startDemo} />
  </Card>;
  else if (tab === 'mushaf') body = <MushafScreen page={page} setPage={setPage} />;
  else if (tab === 'more') body = <SettingsScreen />;
  else if (err) body = <Notice tone="error">{err}</Notice>;
  else if (!snap) body = <Loading label="جارٍ تحميل خطتك…" />;
  else if (tab === 'inventory' && snap.plan) body = <InventoryScreen snap={snap} reload={reload} done={() => setTab('today')} />;
  else if (!snap.plan || tab === 'plan') body = <>
    <PlanScreen initial={snap.plan} onSave={async p => { const first = !snap.plan; await a.repo.savePlan(uid!, p); await reload(); setTab(first ? 'inventory' : 'today'); }} />
    {snap.plan && <Btn title="محفوظاتي السابقة (قبل البدء)" onPress={() => setTab('inventory')} />}
  </>;
  else if (tab === 'progress') body = <ProgressScreen snap={snap} openPage={openPage} />;
  else body = <TodayScreen snap={snap} reload={reload} openPage={openPage} />;

  return <SafeAreaView style={st.root} edges={['top', 'left', 'right']}>
    <StatusBar style="dark" />
    <View style={st.envBar}><Text style={st.envText}>{MODE_LABEL[mode]} · لا تُدخل بيانات حقيقية</Text></View>
    {/* Keyed by tab: each tab opens at the top instead of inheriting the previous tab's scroll position. */}
    <ScrollView key={tab} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled"
      refreshControl={a.user ? <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await reload(); setRefreshing(false); }} /> : undefined}>
      <View style={st.header}>
        <Text accessibilityRole="header" style={st.brand}>رفيق</Text>
        {a.user && <Text style={st.user}>{a.user.displayName ?? a.user.email}{a.user.demo ? ' · تجريبي' : ''}</Text>}
      </View>
      {body}
    </ScrollView>
    {a.user && <SafeAreaView edges={['bottom']} style={st.tabs}>{TABS.map(t =>
      <Pressable key={t.id} testID={`nav-${t.id}`} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }} onPress={() => setTab(t.id)} style={[st.tab, tab === t.id && st.sel]}>
        <Text style={[st.tabText, tab === t.id && st.selText]}>{t.label}</Text>
      </Pressable>)}</SafeAreaView>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><AuthProvider><Main /></AuthProvider></SafeAreaProvider>;
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  envBar: { backgroundColor: colors.warnSoft, paddingVertical: 4, paddingHorizontal: 10 },
  envText: { color: colors.warn, fontSize: 11, textAlign: 'center' },
  content: { padding: 16, gap: 14, paddingBottom: 30 },
  header: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: colors.green, fontSize: 30, fontWeight: '700', textAlign: 'right' },
  user: { color: colors.muted, fontSize: 13 },
  tabs: { flexDirection: 'row-reverse', paddingHorizontal: 8, paddingTop: 8, gap: 4, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  tab: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginBottom: 8 },
  sel: { backgroundColor: colors.green },
  tabText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  selText: { color: '#FFFFFF' },
});
