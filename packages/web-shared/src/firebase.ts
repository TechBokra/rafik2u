import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { resolveFirebaseEnv, type ResolvedFirebaseEnv } from '@rafiq/core';

export interface FirebaseClients {
  env: ResolvedFirebaseEnv & { warning?: string };
  app?: FirebaseApp;
  auth?: Auth;
  db?: Firestore;
}

let cached: FirebaseClients | null = null;

/** Reads VITE_RAFIQ_* build variables. Demo mode makes no network calls. */
export function getFirebaseClients(): FirebaseClients {
  if (cached) return cached;
  const e = import.meta.env;
  const env = resolveFirebaseEnv({
    RAFIQ_FIREBASE_MODE: e.VITE_RAFIQ_FIREBASE_MODE,
    RAFIQ_EMULATOR_HOST: e.VITE_RAFIQ_EMULATOR_HOST,
    RAFIQ_FIREBASE_API_KEY: e.VITE_RAFIQ_FIREBASE_API_KEY,
    RAFIQ_FIREBASE_AUTH_DOMAIN: e.VITE_RAFIQ_FIREBASE_AUTH_DOMAIN,
    RAFIQ_FIREBASE_PROJECT_ID: e.VITE_RAFIQ_FIREBASE_PROJECT_ID,
    RAFIQ_FIREBASE_APP_ID: e.VITE_RAFIQ_FIREBASE_APP_ID,
    RAFIQ_FIREBASE_STORAGE_BUCKET: e.VITE_RAFIQ_FIREBASE_STORAGE_BUCKET,
    RAFIQ_FIREBASE_MESSAGING_SENDER_ID: e.VITE_RAFIQ_FIREBASE_MESSAGING_SENDER_ID,
  });
  if (env.mode === 'demo' || !env.config) {
    cached = { env };
    return cached;
  }
  const app = initializeApp(env.config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (env.mode === 'emulator' && env.emulatorHost) {
    connectAuthEmulator(auth, `http://${env.emulatorHost}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, env.emulatorHost, 8080);
  }
  cached = { env, app, auth, db };
  return cached;
}
