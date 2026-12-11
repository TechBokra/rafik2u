import { GoogleAuthProvider, signInWithPopup, type Auth } from 'firebase/auth';
import { doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';

/** Google proves identity; existing Firebase UID and server-granted claims are authoritative.
 * Never replace an existing profile, deletion tombstone, or learner progress. */
export async function signInGoogle(auth: Auth, db: Firestore): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const { user } = await signInWithPopup(auth, provider);
  const ref = doc(db, 'users', user.uid);
  const name = (user.displayName?.trim() || 'قارئ').slice(0, 80);
  await runTransaction(db, async tx => {
    if (auth.currentUser?.uid !== user.uid) throw new Error('account-changed');
    const snap = await tx.get(ref);
    if (!snap.exists()) tx.set(ref, { displayName: name, createdAt: serverTimestamp() });
  });
}
export const GOOGLE_ERRORS_AR: Record<string, string> = {
  'auth/popup-closed-by-user': 'تم إلغاء تسجيل الدخول.',
  'auth/cancelled-popup-request': 'تم إلغاء تسجيل الدخول.',
  'auth/popup-blocked': 'اسمح بالنوافذ المنبثقة ثم أعد المحاولة.',
  'auth/account-exists-with-different-credential': 'هذا البريد مرتبط بطريقة دخول أخرى. استخدم طريقة الدخول الأصلية.',
  'auth/unauthorized-domain': 'نطاق تسجيل الدخول غير معتمد. تواصل مع الدعم.',
  'auth/operation-not-allowed': 'تسجيل الدخول بجوجل غير متاح حاليًا.',
  'account-changed': 'تغيّر الحساب. أعد المحاولة.',
};
