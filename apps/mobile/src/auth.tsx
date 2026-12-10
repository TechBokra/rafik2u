import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut as fbSignOut,
} from '@react-native-firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { rolesFromClaims } from '@rafiq/core';
import type { Role } from '@rafiq/shared-types';
import { clients, firebaseEnabled } from './firebase';
import { firestoreRepo, memoryRepo, type StudentRepo } from './repo';

export interface MobileUser { uid: string; email: string | null; displayName: string | null; roles: Role[]; demo: boolean }
interface AuthCtx {
  ready: boolean;
  user: MobileUser | null;
  repo: StudentRepo;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  saveName(name: string): Promise<void>;
  startDemo(): void;
  signOut(): Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MobileUser | null>(null);
  const [ready, setReady] = useState(!firebaseEnabled);
  const repo = useMemo(() => (firebaseEnabled ? firestoreRepo() : memoryRepo()), []);
  useEffect(() => {
    if (!firebaseEnabled) return;
    return onIdTokenChanged(clients().auth, async u => {
      if (!u) { setUser(null); setReady(true); return; }
      // Roles come only from verified ID-token claims set by the trusted backend script.
      const token = await u.getIdTokenResult();
      let name = u.displayName;
      try { name = ((await getDoc(doc(clients().db, 'users', u.uid))).data()?.displayName as string) ?? name; } catch { /* no profile yet */ }
      setUser({ uid: u.uid, email: u.email, displayName: name, roles: rolesFromClaims(token.claims as Record<string, unknown>), demo: false });
      setReady(true);
    });
  }, []);
  const value: AuthCtx = {
    ready, user, repo,
    async signIn(email, password) { await signInWithEmailAndPassword(clients().auth, email.trim(), password); },
    async signUp(email, password, name) {
      const cred = await createUserWithEmailAndPassword(clients().auth, email.trim(), password);
      await setDoc(doc(clients().db, 'users', cred.user.uid), { displayName: name.trim(), createdAt: serverTimestamp() });
      setUser(u => (u ? { ...u, displayName: name.trim() } : u));
    },
    async resetPassword(email) { await sendPasswordResetEmail(clients().auth, email.trim()); },
    async saveName(name) {
      if (!user) return;
      if (user.demo) { setUser({ ...user, displayName: name }); return; }
      const ref = doc(clients().db, 'users', user.uid);
      const snap = await getDoc(ref);
      if (snap.exists()) await updateDoc(ref, { displayName: name.trim() });
      else await setDoc(ref, { displayName: name.trim(), createdAt: serverTimestamp() });
      setUser({ ...user, displayName: name.trim() });
    },
    startDemo() { if (!firebaseEnabled) setUser({ uid: 'demo-student', email: null, displayName: 'طالب تجريبي', roles: ['student'], demo: true }); },
    async signOut() { if (user?.demo || !firebaseEnabled) { setUser(null); return; } await fbSignOut(clients().auth); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

export function authErrorAr(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/wrong-password': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/user-not-found': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/email-already-in-use': 'هذا البريد مسجّل مسبقًا.',
    'auth/weak-password': 'كلمة المرور ضعيفة (٨ أحرف على الأقل).',
    'auth/invalid-email': 'صيغة البريد غير صحيحة.',
    'auth/network-request-failed': 'تعذّر الاتصال بالشبكة.',
    'firestore/permission-denied': 'رفضت قواعد الأمان هذه العملية.',
    'firestore/unavailable': 'الخدمة غير متاحة حاليًا. تحقق من الاتصال.',
  };
  return map[code] ?? 'لم تكتمل العملية. حاول مرة أخرى.';
}
