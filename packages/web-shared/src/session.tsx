import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut as fbSignOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { rolesFromClaims } from '@rafiq/core';
import type { AuthIdentity, FirebaseMode, Role } from '@rafiq/shared-types';
import { getFirebaseClients } from './firebase';
import { GOOGLE_ERRORS_AR, signInGoogle } from './googleAuth';
import { browserKV, firestoreRepo, localRepo, type StudentRepo } from './studentRepo';
import type { Firestore } from 'firebase/firestore';

export interface Session {
  mode: FirebaseMode;
  warning?: string;
  projectId?: string;
  ready: boolean;
  user: AuthIdentity | null;
  /** True when the signed-in identity is a local, offline demo persona (not authenticated). */
  isDemoPersona: boolean;
  signIn(email: string, password: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  signUp(email: string, password: string, displayName: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  saveDisplayName(name: string): Promise<void>;
  /** Demo mode only: preview a UI as a fictional persona. Grants nothing on any backend. */
  previewAs(role: Role): void;
  signOut(): Promise<void>;
  /** Student-journey data access: Firestore in emulator/dev, in-memory in demo mode. */
  repo: StudentRepo;
  db?: Firestore;
}

const Ctx = createContext<Session | null>(null);

const DEMO_PERSONAS: Record<Role, AuthIdentity> = {
  student: { uid: 'demo-student', email: null, displayName: 'طالب تجريبي', roles: ['student'] },
  teacher: { uid: 'demo-teacher', email: null, displayName: 'معلم تجريبي', roles: ['student', 'teacher'] },
  admin: { uid: 'demo-admin', email: null, displayName: 'مشرف تجريبي', roles: ['student', 'admin'] },
};

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const clients = useMemo(() => getFirebaseClients(), []);
  const { env, auth, db } = clients;
  const [user, setUser] = useState<AuthIdentity | null>(null);
  const [ready, setReady] = useState(env.mode === 'demo');
  const [isDemoPersona, setDemoPersona] = useState(false);
  const repo = useMemo(() => (db ? firestoreRepo(db) : localRepo(browserKV())), [db]);

  useEffect(() => {
    if (!auth || !db) return;
    return onIdTokenChanged(auth, async fbUser => {
      if (!fbUser) { setUser(null); setReady(true); return; }
      // Roles come from verified ID-token claims only, never from Firestore documents.
      const token = await fbUser.getIdTokenResult();
      let displayName = fbUser.displayName;
      try {
        const snap = await getDoc(doc(db, 'users', fbUser.uid));
        displayName = (snap.data()?.displayName as string | undefined) ?? displayName;
      } catch { /* profile not created yet */ }
      if (auth.currentUser?.uid !== fbUser.uid) return;
      setUser({ uid: fbUser.uid, email: fbUser.email, displayName, roles: rolesFromClaims(token.claims) });
      setReady(true);
    });
  }, [auth, db]);

  const requireBackend = useCallback(() => {
    if (!auth || !db) throw new Error('غير متاح في وضع العرض. شغّل المحاكي أو اربط مشروع التطوير.');
    return { auth, db };
  }, [auth, db]);

  const value: Session = {
    mode: env.mode,
    warning: env.warning,
    projectId: env.config?.projectId,
    ready,
    user,
    isDemoPersona,
    repo,
    db,
    async signIn(email, password) {
      const { auth } = requireBackend();
      await signInWithEmailAndPassword(auth, email.trim(), password);
    },
    async signInWithGoogle() { const { auth, db } = requireBackend(); await signInGoogle(auth, db); },
    async signUp(email, password, displayName) {
      const { auth, db } = requireBackend();
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      // Only displayName + server createdAt are writable; rules reject any role field.
      await setDoc(doc(db, 'users', cred.user.uid), { displayName: displayName.trim(), createdAt: serverTimestamp() });
      setUser(u => (u ? { ...u, displayName: displayName.trim() } : u));
    },
    async resetPassword(email) {
      const { auth } = requireBackend();
      await sendPasswordResetEmail(auth, email.trim());
    },
    async saveDisplayName(name) {
      if (isDemoPersona) { setUser(u => (u ? { ...u, displayName: name } : u)); return; }
      const { auth, db } = requireBackend();
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('No session');
      const ref = doc(db, 'users', uid);
      const snap = await getDoc(ref);
      if (snap.exists()) await updateDoc(ref, { displayName: name.trim() });
      else await setDoc(ref, { displayName: name.trim(), createdAt: serverTimestamp() });
      setUser(u => (u ? { ...u, displayName: name.trim() } : u));
    },
    previewAs(role) {
      if (env.mode !== 'demo') return; // never available against a real backend
      setUser(DEMO_PERSONAS[role]);
      setDemoPersona(true);
    },
    async signOut() {
      if (isDemoPersona) { setUser(null); setDemoPersona(false); return; }
      if (auth) await fbSignOut(auth);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

export function authErrorAr(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    ...GOOGLE_ERRORS_AR,
    'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/email-already-in-use': 'هذا البريد مسجّل مسبقًا.',
    'auth/weak-password': 'كلمة المرور ضعيفة (٨ أحرف على الأقل).',
    'auth/invalid-email': 'صيغة البريد غير صحيحة.',
    'auth/network-request-failed': 'تعذّر الاتصال. تحقق من تشغيل المحاكي أو الشبكة.',
    'permission-denied': 'رفضت قواعد الأمان هذه العملية.',
  };
  return map[code] ?? ((err as Error)?.message || 'لم تكتمل العملية.');
}
