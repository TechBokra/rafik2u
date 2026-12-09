import React, { useEffect, useState } from 'react';
import { Button, Text, TextInput, View } from 'react-native';
import { getAuth, connectAuthEmulator, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from '@react-native-firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, serverTimestamp } from '@react-native-firebase/firestore';
import { colors } from './theme';

const enabled = process.env.EXPO_PUBLIC_RAFIQ_FIREBASE_MODE === 'emulator';
let connected = false;
function emulator() {
  if (!enabled || !__DEV__) throw new Error('Emulator is only available in a development build.');
  const host = process.env.EXPO_PUBLIC_RAFIQ_EMULATOR_HOST || '10.0.2.2';
  if (!['10.0.2.2', '127.0.0.1', 'localhost'].includes(host)) throw new Error('Only a local emulator is allowed.');
  const auth = getAuth(), db = getFirestore();
  if (!connected) {
    connectAuthEmulator(auth, 'http://' + host + ':9099');
    connectFirestoreEmulator(db, host, 8080);
    connected = true;
  }
  return { auth, db };
}
function EmulatorPanel() {
  const [uid, setUid] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('جاري الاتصال بالمحاكي المحلي...');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      return onAuthStateChanged(emulator().auth, user => {
        setUid(user?.uid ?? null); setName(''); setPassword(''); setReady(true);
        setMessage(user ? 'تم تسجيل الدخول إلى المحاكي.' : 'استخدم حسابًا وهميًا للاختبار.');
      });
    } catch { setMessage('إعداد المحاكي غير متاح. راجع التهيئة المحلية.'); }
  }, []);
  async function run(action: () => Promise<unknown>, success: string) {
    if (!ready || busy) return;
    setBusy(true);
    try { await action(); setMessage(success); }
    catch { setMessage('لم تكتمل العملية. تحقق من المحاكي والمدخلات والصلاحيات.'); }
    finally { setBusy(false); }
  }
  const input = { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 12, color: colors.ink };
  return <View style={{ gap: 12, padding: 16, backgroundColor: colors.paper, borderRadius: 16 }}>
    <Text style={{ color: colors.ink, fontSize: 18, fontWeight: 'bold' }}>Firebase Emulator — اختبار فقط</Text>
    <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, textAlign: 'right' }}>{message}</Text>
    {!uid ? <>
      <TextInput style={input} accessibilityLabel="بريد تجريبي" placeholder="test@example.invalid" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={input} accessibilityLabel="كلمة مرور تجريبية" placeholder="كلمة مرور وهمية" secureTextEntry value={password} onChangeText={setPassword} />
      <Button title="إنشاء حساب تجريبي" disabled={!ready || busy || !email || password.length < 8} onPress={() => void run(() => createUserWithEmailAndPassword(emulator().auth, email.trim(), password), 'تم إنشاء الحساب في المحاكي.')} />
      <Button title="دخول" disabled={!ready || busy || !email || !password} onPress={() => void run(() => signInWithEmailAndPassword(emulator().auth, email.trim(), password), 'تم الدخول.')} />
      <Button title="اختبار استعادة كلمة المرور" disabled={!ready || busy || !email} onPress={() => void run(() => sendPasswordResetEmail(emulator().auth, email.trim()), 'راجع رابط الاستعادة في محاكي Auth.')} />
    </> : <>
      <TextInput style={input} accessibilityLabel="اسم تجريبي" placeholder="اسم تجريبي" value={name} onChangeText={setName} maxLength={80} />
      <Button title="حفظ ملف شخصي" disabled={busy || !name.trim()} onPress={() => void run(async () => {
        const { auth, db } = emulator();
        if (auth.currentUser?.uid !== uid) throw new Error('Session changed');
        const ref = doc(db, 'users', uid);
        const old = await getDoc(ref);
        await setDoc(ref, old.exists() ? { displayName: name.trim() } : { displayName: name.trim(), createdAt: serverTimestamp() }, { merge: true });
      }, 'تم حفظ الملف الشخصي.')} />
      <Button title="قراءة الملف" disabled={busy} onPress={() => void run(async () => {
        const { auth, db } = emulator();
        if (auth.currentUser?.uid !== uid) throw new Error('Session changed');
        const snapshot = await getDoc(doc(db, 'users', uid));
        setName(snapshot.data()?.displayName ?? '');
      }, 'اكتملت قراءة الملف.')} />
      <Button title="خروج" disabled={busy} onPress={() => void run(() => signOut(emulator().auth), 'تم تسجيل الخروج.')} />
    </>}
  </View>;
}
export function FirebasePanel() {
  if (enabled && __DEV__) return <EmulatorPanel />;
  return <View style={{ padding: 20, gap: 8, borderRadius: 16, backgroundColor: colors.paper }}>
    <Text style={{ fontWeight: 'bold', color: colors.ink, fontSize: 18 }}>وضع العرض المحلي</Text>
    <Text style={{ color: colors.muted, textAlign: 'right' }}>لم يتم ربط Firebase حقيقي. يتوفر اختبار الحسابات عبر المحاكي المحلي عند إعداد نسخة تطوير Android.</Text>
  </View>;
}
