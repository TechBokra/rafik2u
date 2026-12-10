import React, { useState } from 'react';
import { doc, getDoc, setDoc } from '@react-native-firebase/firestore';
import { ROLE_LABELS_AR } from '@rafiq/core';
import { sourcesInfo } from '@rafiq/quran-text';
import { clients, firebaseEnabled, mode, MODE_LABEL } from './firebase';
import { authErrorAr, useAuth } from './auth';
import { AudioSpike } from './AudioSpike';
import { Body, Btn, Card, Field, Muted, Notice } from './ui';

export function SettingsScreen() {
  const a = useAuth();
  const [name, setName] = useState(a.user?.displayName ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [check, setCheck] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const src = sourcesInfo();

  /** On-device security checks used by the real-device acceptance checklist: each MUST be rejected. */
  async function expectDenied(label: string, action: () => Promise<unknown>) {
    setBusy(true);
    try { await action(); setCheck(`✗ خطأ أمني: نجحت عملية «${label}» وكان يجب رفضها. أبلغ الفريق فورًا.`); }
    catch (e) {
      const code = (e as { code?: string })?.code ?? '';
      setCheck(code.includes('permission-denied') ? `✓ رُفضت عملية «${label}» كما هو متوقع.` : `تعذّر الاختبار (${code || 'خطأ اتصال'}).`);
    } finally { setBusy(false); }
  }
  return <>
    <Card title="ملفي">
      <Body>الحساب: {a.user?.email ?? 'شخصية تجريبية'}</Body>
      <Body>الصلاحيات: {a.user?.roles.map(r => ROLE_LABELS_AR[r]).join('، ')}</Body>
      <Field label="الاسم الظاهر" value={name} onChangeText={setName} maxLength={80} />
      <Btn title="حفظ الاسم" disabled={!name.trim()} onPress={async () => { try { await a.saveName(name); setMsg({ ok: true, t: 'تم حفظ الاسم.' }); } catch (e) { setMsg({ ok: false, t: authErrorAr(e) }); } }} />
      {msg && <Notice tone={msg.ok ? 'ok' : 'error'}>{msg.t}</Notice>}
      <Btn kind="ghost" title="تسجيل الخروج" onPress={() => void a.signOut()} />
    </Card>
    {firebaseEnabled && a.user && !a.user.demo && <Card title="فحوص الأمان على الجهاز">
      <Muted>كل فحص هنا يجب أن يُرفض. أي نتيجة ✗ تعني خللًا أمنيًا يجب الإبلاغ عنه.</Muted>
      <Btn small disabled={busy} title="محاولة منح نفسي صلاحية معلم" onPress={() => void expectDenied('منح صلاحية معلم', () => setDoc(doc(clients().db, 'users', a.user!.uid), { role: 'teacher' }, { merge: true }))} />
      <Btn small disabled={busy} title="قراءة ملف مستخدم آخر" onPress={() => void expectDenied('قراءة ملف مستخدم آخر', () => getDoc(doc(clients().db, 'users', 'some-other-user')))} />
      <Btn small disabled={busy} title="تزوير تقدم صفحة (مرحلة ٥ مباشرة)" onPress={() => void expectDenied('تزوير التقدم', () => setDoc(doc(clients().db, `users/${a.user!.uid}/pages/1`), { page: 1, stage: 5, memorizedAt: '2026-01-01', nextReview: '2026-02-01', lastReviewed: '2026-01-01', reviews: 0, lapses: 0, updatedAt: new Date() }))} />
      {check && <Notice tone={check.startsWith('✓') ? 'ok' : 'error'}>{check}</Notice>}
    </Card>}
    <Card title="اختبار الصوت (تقني فقط)"><AudioSpike /></Card>
    <Card title="عن هذه النسخة">
      <Muted>{MODE_LABEL[mode]}</Muted>
      <Muted>نص المصحف: {src.text?.origin} — {src.text?.package} ({src.text?.license}). بيانات الصفحات: {src.metadata?.package}.</Muted>
      <Muted>خط المصحف: Amiri Quran © The Amiri Quran Project Authors — رخصة SIL Open Font License 1.1.</Muted>
      <Muted>لا يوجد تقييم آلي للتلاوة. التقييم في المراجعة ذاتي من الطالب وليس تقييم معلم.</Muted>
    </Card>
  </>;
}
