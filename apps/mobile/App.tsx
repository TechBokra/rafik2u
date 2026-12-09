import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { colors } from './src/theme';
import { AudioSpike } from './src/AudioSpike';
import { FirebasePanel } from './src/FirebasePanel';

type Page = 'student' | 'teacher' | 'audio' | 'firebase';
const tabs: { id: Page; label: string }[] = [
  { id: 'student', label: 'الطالب' }, { id: 'teacher', label: 'المعلم' },
  { id: 'audio', label: 'الصوت' }, { id: 'firebase', label: 'الاتصال' },
];
function Welcome({ teacher }: { teacher: boolean }) {
  return <>
    <View style={styles.hero}>
      <Text style={styles.heroSmall}>{teacher ? 'مساحة المعلم' : 'رحلتك مع القرآن'}</Text>
      <Text style={styles.heroTitle}>{teacher ? 'حلقاتي' : 'وِرد اليوم'}</Text>
      <Text style={styles.heroSmall}>{teacher ? 'ستظهر الحلقات والتكليفات بعد تنفيذ الوحدة.' : 'ستظهر خطة الحفظ والمراجعة بعد نقل المحرك التعليمي.'}</Text>
    </View>
    {(teacher ? ['الحلقات والعضويات', 'تكليفات الحفظ والمراجعة', 'متابعة الطالب واعتماد المعلم'] : ['حفظ القرآن', 'المراجعة اليومية', 'تكليفات الحلقة']).map(label =>
      <View key={label} style={styles.card}><Text style={styles.cardTitle}>{label}</Text><Text style={styles.muted}>وظيفة مخططة — ليست متاحة بعد</Text></View>
    )}
  </>;
}
export default function App() {
  const [page, setPage] = useState<Page>('student');
  return <SafeAreaProvider>
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.brand}>رفيق</Text>
        <Text style={styles.subtitle}>نسخة تأسيسية تجريبية · لا تستخدم بيانات حقيقية</Text>
        {page === 'student' && <Welcome teacher={false} />}
        {page === 'teacher' && <Welcome teacher />}
        {page === 'audio' && <AudioSpike />}
        {page === 'firebase' && <FirebasePanel />}
      </ScrollView>
      <View style={styles.tabs}>{tabs.map(tab =>
        <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected: page === tab.id }} onPress={() => setPage(tab.id)} style={[styles.tab, page === tab.id && styles.selected]}>
          <Text style={[styles.tabText, page === tab.id && styles.selectedText]}>{tab.label}</Text>
        </Pressable>)}</View>
    </SafeAreaView>
  </SafeAreaProvider>;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 14, paddingBottom: 30 },
  brand: { color: colors.ink, fontSize: 32, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.muted, fontSize: 14, textAlign: 'right' },
  hero: { borderRadius: 20, padding: 24, gap: 10, backgroundColor: colors.green },
  heroTitle: { color: colors.gold, fontSize: 28, fontWeight: 'bold', textAlign: 'right' },
  heroSmall: { color: '#F1F2E9', fontSize: 16, textAlign: 'right' },
  card: { padding: 18, borderRadius: 16, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, gap: 8 },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '600', textAlign: 'right' },
  muted: { color: colors.muted, fontSize: 14, textAlign: 'right' },
  tabs: { flexDirection: 'row-reverse', padding: 10, gap: 6, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  tab: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  selected: { backgroundColor: colors.green },
  tabText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  selectedText: { color: '#FFFFFF' },
});
