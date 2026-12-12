import { getAuth, connectAuthEmulator } from '@react-native-firebase/auth';
import { getFirestore, connectFirestoreEmulator } from '@react-native-firebase/firestore';

export type Mode = 'preview' | 'emulator' | 'dev';
export const mode = (process.env.EXPO_PUBLIC_RAFIQ_FIREBASE_MODE || 'preview') as Mode;
/** Emulator only in debug builds; the dev project build may be a release build. */
export const firebaseEnabled = mode === 'dev' || (mode === 'emulator' && __DEV__);

let connected = false;
export function clients() {
  if (!firebaseEnabled) throw new Error('Firebase is not enabled in this build.');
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

export const MODE_LABEL: Record<Mode, string> = {
  preview: 'وضع العرض — بيانات تجريبية على الجهاز فقط',
  emulator: 'محاكي Firebase محلي — بيانات وهمية',
  dev: 'مشروع التطوير rafiq-dev-techbokra — بيانات اختبار فقط',
};
