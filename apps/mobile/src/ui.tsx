import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, radius, spacing } from './theme';

const AR = '٠١٢٣٤٥٦٧٨٩';
export const arNum = (n: number | string) => String(n).replace(/[0-9]/g, d => AR[Number(d)]);

export function Card({ title, aside, children }: { title?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return <View style={s.card}>
    {(title || aside) && <View style={s.cardHead}>{title ? <Text style={s.cardTitle}>{title}</Text> : <View />}{aside}</View>}
    {children}
  </View>;
}
export function Btn({ title, onPress, kind = 'default', disabled, small, testID }: { title: string; onPress: () => void; kind?: 'default' | 'primary' | 'ghost' | 'good' | 'hard' | 'forgot'; disabled?: boolean; small?: boolean; testID?: string }) {
  const bg = { default: colors.paper, primary: colors.green, ghost: 'transparent', good: colors.green, hard: colors.warnSoft, forgot: colors.dangerSoft }[kind];
  const fg = { default: colors.ink, primary: '#fff', ghost: colors.green, good: '#fff', hard: colors.warn, forgot: colors.danger }[kind];
  return <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, borderColor: kind === 'primary' || kind === 'good' ? colors.green : colors.line, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }]}>
    <Text style={[s.btnText, small && { fontSize: 13 }, { color: fg }]}>{title}</Text>
  </Pressable>;
}
export function Toggle({ title, selected, onPress, tone = 'good', testID }: { title: string; selected: boolean; onPress: () => void; tone?: 'good' | 'hard' | 'forgot'; testID?: string }) {
  return <Btn small testID={testID} title={title} onPress={onPress} kind={selected ? tone : 'default'} />;
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: 6 }}>
    <Text style={s.label}>{label}</Text>
    <TextInput placeholderTextColor={colors.muted} style={s.input} {...props} />
  </View>;
}
export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return <View style={s.stepper}>
    <Text style={[s.label, { flex: 1 }]}>{label}</Text>
    <Btn small title="−" onPress={() => onChange(Math.max(min, value - 1))} disabled={value <= min} />
    <Text style={s.stepValue}>{arNum(value)}</Text>
    <Btn small title="+" onPress={() => onChange(Math.min(max, value + 1))} disabled={value >= max} />
  </View>;
}
export function Stat({ value, label }: { value: string; label: string }) {
  return <View style={s.stat}><Text style={s.statV}>{value}</Text><Text style={s.muted}>{label}</Text></View>;
}
export const Muted = ({ children, testID }: { children: React.ReactNode; testID?: string }) => <Text testID={testID} style={s.muted}>{children}</Text>;
export const Body = ({ children, bold, testID }: { children: React.ReactNode; bold?: boolean; testID?: string }) => <Text testID={testID} style={[s.body, bold && { fontWeight: '700' }]}>{children}</Text>;
export const Notice = ({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'ok' | 'error' }) =>
  <View style={[s.notice, tone === 'ok' && { backgroundColor: colors.greenSoft, borderColor: '#c9dccf' }, tone === 'error' && { backgroundColor: colors.dangerSoft, borderColor: '#e7b8b8' }]}>
    <Text style={[s.body, tone === 'error' && { color: colors.danger }, tone === 'ok' && { color: colors.green, fontWeight: '600' }]}>{children}</Text>
  </View>;
export const Loading = ({ label }: { label: string }) => <View style={{ padding: 30, alignItems: 'center', gap: 10 }}><ActivityIndicator color={colors.green} /><Muted>{label}</Muted></View>;
export const Row = ({ children }: { children: React.ReactNode }) => <View style={s.row}>{children}</View>;

export const s = StyleSheet.create({
  card: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, gap: 10 },
  cardHead: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '700', textAlign: 'right' },
  btn: { borderWidth: 1, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 12, minHeight: 40 },
  btnText: { fontSize: 15, fontWeight: '700' },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, padding: 12, color: colors.ink, textAlign: 'right', backgroundColor: '#fff', fontSize: 16 },
  stepper: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  stepValue: { minWidth: 36, textAlign: 'center', fontSize: 18, fontWeight: '700', color: colors.green },
  stat: { flexGrow: 1, flexBasis: '45%', padding: 14, borderRadius: radius.md, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, gap: 2 },
  statV: { fontSize: 24, fontWeight: '700', color: colors.green, textAlign: 'right' },
  muted: { color: colors.muted, fontSize: 13, textAlign: 'right' },
  body: { color: colors.ink, fontSize: 15, textAlign: 'right', lineHeight: 22 },
  notice: { padding: 12, borderRadius: radius.md, backgroundColor: '#fbf6e8', borderWidth: 1, borderColor: '#ecd9a8' },
  row: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
});

// ───────────── Phase 5 additions ─────────────
export function ProgressBar({ value, color = colors.green }: { value: number; color?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }} style={{ height: 8, borderRadius: 99, backgroundColor: colors.greenSoft, overflow: 'hidden' }}>
    <View style={{ width: `${v * 100}%`, height: '100%', backgroundColor: color, borderRadius: 99, alignSelf: 'flex-end' }} />
  </View>;
}
export function Pill({ label, tone = 'muted' }: { label: string; tone?: 'muted' | 'green' | 'gold' }) {
  const bg = { muted: '#EEF0EE', green: colors.greenSoft, gold: '#F6EBCF' }[tone];
  const fg = { muted: colors.muted, green: colors.green, gold: colors.goldDeep }[tone];
  return <View style={{ backgroundColor: bg, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-end' }}><Text style={{ color: fg, fontSize: 12, fontWeight: '700' }}>{label}</Text></View>;
}
export function Title({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return <View style={{ gap: 2 }}><Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 22, fontWeight: '700', textAlign: 'right' }}>{children}</Text>{sub ? <Muted>{sub}</Muted> : null}</View>;
}
/** Back link for sub-screens. */
export function Back({ onPress, label = 'رجوع' }: { onPress: () => void; label?: string }) {
  return <Pressable testID="back" accessibilityRole="button" onPress={onPress} style={{ alignSelf: 'flex-end', paddingVertical: 6 }}><Text style={{ color: colors.green, fontWeight: '700', fontSize: 15 }}>→ {label}</Text></Pressable>;
}
/** Step indicator for the session flow (Listen → Memorize → Recite → Done). */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return <View style={{ flexDirection: 'row-reverse', gap: 6 }}>{steps.map((t, i) =>
    <View key={t} style={{ flex: 1, gap: 4 }}>
      <View style={{ height: 5, borderRadius: 99, backgroundColor: i <= current ? colors.green : colors.line }} />
      <Text style={{ fontSize: 12, textAlign: 'center', color: i === current ? colors.green : colors.muted, fontWeight: i === current ? '700' : '400' }}>{t}</Text>
    </View>)}</View>;
}
