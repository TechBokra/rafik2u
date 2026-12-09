import React, { useEffect, useState } from 'react';
import { Button, Text, TextInput, View } from 'react-native';
import { getAuth, connectAuthEmulator, onIdTokenChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from '@react-native-firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, serverTimestamp } from '@react-native-firebase/firestore';
import { rolesFromClaims, ROLE_LABELS_AR } from '@rafiq/core';
import type { Role } from '@rafiq/shared-types';
import { colors } from './theme';

type Mode = 'preview' | 'emulator' | 'dev';
const mode = (process.env.EXPO_PUBLIC_RAFIQ_FIREBASE_MODE || 'preview') as Mode;
// Emulator connections are only allowed in debug builds; dev-project builds may be release builds.
const enabled = mode === 'dev' || (mode === 'emulator' && __DEV__);

let connected = false;
function clients() {
  if (!enabled) throw new Error('Firebase is not enabled in this build.');
  const auth = getAuth(), db = getFirestore();
  if (mode === 'emulator' && !connected) {
    const host = process.env.EXPO_PUBLIC_RAFIQ_EMULATOR_HOST || '10.0.2.2';
    if (!['10.0.2.2', '127.0.0.1', 'localhost'].includes(host)) throw new Error('Only a local emulator is allowed.');
    connectAuthEmulator(auth, 'http://' + host + ':9099');
    connectFirestoreEmulator(db, host, 8080);
    connected = true;
  }
  return { auth, db };
}

function ConnectedPanel() {
  const [uid, setUid] = useState<string | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('جاري الاتصال...');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      return onIdTokenChanged(clients().auth, async user => {
        setUid(user?.uid ?? null); setName(''); setPassword(''); setReady(true);
        // Roles come only from verified ID-token claims set by the trusted backend script.
        setRoles(user ? rolesFromClaims((await user.getIdTokenResult()).claims) : []);
        setMessage(user ? 'تم تسجيل الدخول.' : 'استخدم حساب اختبار وهميًا فقط.');
      });
    } catch { setMessage('إعداد Firebase غير متاح في هذه النسخة.'); }
  }, []);
  async function run(action: () => Promise<unknown>, success: string) {
    if (!ready || busy) return;
    setBusy(true);
    try { await action(); setMessage(success); }
    catch { setMessage('لم تكتمل العملية. تحقق من الاتصال والمدخلات والصلاحيات.'); }
    finally { setBusy(false); }
  }
  /** Security check: the action MUST be rejected by Firestore rules. */
  async function expectDenied(action: () => Promise<unknown>, label: string) {
    if (!ready || busy) return;
    setBusy(true);
    try { await action(); setMessage('✗ خطأ أمني: نجحت عملية «' + label + '» وكان يجب رفضها. أبلغ الفريق فورًا.'); }
    catch (e) {
      const code = (e as { code?: string })?.code ?? '';
      setMessage(code.includes('permission-denied') ? '✓ رُفضت عملية «' + label + '» كما هو متوقع.' : 'تعذّر الاختبار (' + (code || 'خطأ اتصال') + ').');
    } finally { setBusy(false); }
  }
  const input = { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 12, color: colors.ink, textAlign: 'right' as const };
  const title = mode === 'dev' ? 'Firebase — مشروع التطوير (بيانات اختبار فقط)' : 'Firebase Emulator — اختبار فقط';
  return <View style={{ gap: 12, padding: 16, backgroundColor: colors.paper, borderRadius: 16 }}>
    <Text style={{ color: colors.ink, fontSize: 18, fontWeight: 'bold', textAlign: 'right' }}>{title}</Text>
    <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, textAlign: 'right' }}>{message}</Text>
    {!uid ? <>
      <TextInput style={input} accessibilityLabel="بريد تجريبي" placeholder="tester@example.com" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={input} accessibilityLabel="كلمة مرور تجريبية" placeholder="كلمة مرور (٨ أحرف على الأقل)" secureTextEntry value={password} onChangeText={setPassword} />
      <Button title="إنشاء حساب اختبار" disabled={!ready || busy || !email || password.length < 8} onPress={() => void run(() => createUserWithEmailAndPassword(clients().auth, email.trim(), password), 'تم إنشاء الحساب.')} />
      <Button title="دخول" disabled={!ready || busy || !email || !password} onPress={() => void run(() => signInWithEmailAndPassword(clients().auth, email.trim(), password), 'تم الدخول.')} />
      <Button title="استعادة كلمة المرور" disabled={!ready || busy || !email} onPress={() => void run(() => sendPasswordResetEmail(clients().auth, email.trim()), 'أُرسل رابط الاستعادة إن كان الحساب موجودًا.')} />
    </> : <>
      <Text style={{ color: colors.ink, textAlign: 'right' }}>الصلاحيات: {roles.map(r => ROLE_LABELS_AR[r]).join('، ')}</Text>
      <TextInput style={input} accessibilityLabel="اسم تجريبي" placeholder="اسم تجريبي" value={name} onChangeText={setName} maxLength={80} />
      <Button title="حفظ الملف الشخصي" disabled={busy || !name.trim()} onPress={() => void run(async () => {
        const { auth, db } = clients();
        if (auth.currentUser?.uid !== uid) throw new Error('Session changed');
        const ref = doc(db, 'users', uid);
        const old = await getDoc(ref);
        await setDoc(ref, old.exists() ? { displayName: name.trim() } : { displayName: name.trim(), createdAt: serverTimestamp() }, { merge: true });
      }, 'تم حفظ الملف الشخصي.')} />
      <Button title="قراءة الملف" disabled={busy} onPress={() => void run(async () => {
        const { auth, db } = clients();
        if (auth.currentUser?.uid !== uid) throw new Error('Session changed');
        const snapshot = await getDoc(doc(db, 'users', uid));
        setName(snapshot.data()?.displayName ?? '');
      }, 'اكتملت قراءة الملف.')} />
      <Button title="اختبار العزل: محاولة منح نفسي صلاحية معلم" disabled={busy} onPress={() => void expectDenied(() => setDoc(doc(clients().db, 'users', uid), { role: 'teacher' }, { merge: true }), 'منح صلاحية معلم')} />
      <Button title="اختبار العزل: قراءة ملف مستخدم آخر" disabled={busy} onPress={() => void expectDenied(() => getDoc(doc(clients().db, 'users', 'some-other-user')), 'قراءة ملف مستخدم آخر')} />
      <Button title="خروج" disabled={busy} onPress={() => void run(() => signOut(clients().auth), 'تم تسجيل الخروج.')} />
    </>}
  </View>;
}

export function FirebasePanel() {
  if (enabled) return <ConnectedPanel />;
  return <View style={{ padding: 20, gap: 8, borderRadius: 16, backgroundColor: colors.paper }}>
    <Text style={{ fontWeight: 'bold', color: colors.ink, fontSize: 18, textAlign: 'right' }}>وضع العرض المحلي</Text>
    <Text style={{ color: colors.muted, textAlign: 'right' }}>هذه النسخة غير متصلة بـ Firebase. نسخة التطوير المتصلة تُوزَّع عبر Firebase App Distribution.</Text>
  </View>;
}
