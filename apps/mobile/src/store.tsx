import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut as fbSignOut,
} from '@react-native-firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { DEFAULT_RECITER_ID, localRepo, localToday, type StudentRepo, type StudentSnapshot } from '@rafiq/core';
import { clients, firebaseEnabled } from './firebase';
import { fileKV } from './kv';
import { firestoreRepo } from './repo';

export interface Prefs { onboarded: boolean; reciterId: string; repeatEach: number; repeatRange: number; lastPage: number; continuous: boolean }
const DEFAULT_PREFS: Prefs = { onboarded: false, reciterId: DEFAULT_RECITER_ID, repeatEach: 3, repeatRange: 1, lastPage: 582, continuous: false };
const PREFS_KEY = 'rafiq.prefs.v1';

export type Account = { kind: 'guest' } | { kind: 'account'; uid: string; email: string | null; displayName: string | null };
export interface ImportResult { pages: number; surahs: number; plan: boolean }

interface Store {
  ready: boolean;
  account: Account;
  /** Cloud sync is only possible in Firebase-connected builds. */
  canSync: boolean;
  repo: StudentRepo;
  uid: string;
  snap: StudentSnapshot | null;
  /** True while the shown data still belongs to the previous source (guest ↔ account switch). Saving waits. */
  stale: boolean;
  loadError: string | null;
  reload(): Promise<void>;
  prefs: Prefs;
  setPrefs(p: Partial<Prefs>): Promise<void>;
  lastImport: ImportResult | null;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  saveName(name: string): Promise<void>;
  signOut(): Promise<void>;
}
const Ctx = createContext<Store | null>(null);

const guestRepo = localRepo(fileKV, 'android');

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<Account>({ kind: 'guest' });
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [prefs, setPrefsState] = useState<Prefs | null>(null);
  const [snap, setSnap] = useState<StudentSnapshot | null>(null);
  const [snapUid, setSnapUid] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastImport, setLastImport] = useState<ImportResult | null>(null);
  const cloud = useMemo(() => (firebaseEnabled ? firestoreRepo() : null), []);
  const repo: StudentRepo = account.kind === 'account' && cloud ? cloud : guestRepo;
  const uid = account.kind === 'account' ? account.uid : 'guest';
  const importing = useRef(false);

  useEffect(() => {
    void fileKV.get(PREFS_KEY).then(raw => {
      try { setPrefsState({ ...DEFAULT_PREFS, ...(raw ? JSON.parse(raw) : {}) }); } catch { setPrefsState(DEFAULT_PREFS); }
    });
  }, []);

  useEffect(() => {
    if (!firebaseEnabled) return;
    return onIdTokenChanged(clients().auth, async u => {
      if (!u) { setAccount({ kind: 'guest' }); setAuthReady(true); return; }
      let name = u.displayName;
      try { name = ((await getDoc(doc(clients().db, 'users', u.uid))).data()?.displayName as string) ?? name; } catch { /* no profile yet */ }
      setAccount({ kind: 'account', uid: u.uid, email: u.email, displayName: name });
      setAuthReady(true);
    });
  }, []);

  // Guest → account: merge local progress once per account (create-only; the cloud is never overwritten).
  useEffect(() => {
    if (account.kind !== 'account' || !cloud || importing.current) return;
    importing.current = true;
    void (async () => {
      try {
        if (await guestRepo.hasData() && (await guestRepo.importedTo()) !== account.uid) {
          const local = await guestRepo.load('guest');
          const r = await cloud.importLocal(account.uid, local, localToday());
          await guestRepo.markImported(account.uid);
          setLastImport(r);
        }
      } catch { /* keep the local copy; the import is retried on the next sign-in */ }
      finally { importing.current = false; await reloadRef.current(); }
    })();
  }, [account, cloud]);

  const reload = useCallback(async () => {
    try { setLoadError(null); const x = await repo.load(uid); setSnap(x); setSnapUid(uid); }
    catch { setLoadError('تعذّر تحميل تقدّمك. تحقق من الاتصال ثم اسحب للتحديث.'); }
  }, [repo, uid]);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  // Keep showing the current data while the new source loads, so open screens (e.g. the account screen
  // right after sign-up) are not unmounted and the learner is not bounced back to a menu.
  useEffect(() => { void reload(); }, [reload]);

  const setPrefs = useCallback(async (p: Partial<Prefs>) => {
    setPrefsState(prev => {
      const next = { ...(prev ?? DEFAULT_PREFS), ...p };
      void fileKV.set(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const value: Store = {
    ready: authReady && prefs !== null,
    account, canSync: firebaseEnabled, repo, uid, snap, stale: snapUid !== uid, loadError, reload,
    prefs: prefs ?? DEFAULT_PREFS, setPrefs, lastImport,
    async signIn(email, password) { await signInWithEmailAndPassword(clients().auth, email.trim(), password); },
    async signUp(email, password, name) {
      const cred = await createUserWithEmailAndPassword(clients().auth, email.trim(), password);
      await setDoc(doc(clients().db, 'users', cred.user.uid), { displayName: name.trim() || 'قارئ', createdAt: serverTimestamp() });
      setAccount({ kind: 'account', uid: cred.user.uid, email: cred.user.email, displayName: name.trim() || 'قارئ' });
    },
    async resetPassword(email) { await sendPasswordResetEmail(clients().auth, email.trim()); },
    async saveName(name) {
      if (account.kind !== 'account') return;
      const ref = doc(clients().db, 'users', account.uid);
      const s = await getDoc(ref);
      if (s.exists()) await updateDoc(ref, { displayName: name.trim() });
      else await setDoc(ref, { displayName: name.trim(), createdAt: serverTimestamp() });
      setAccount({ ...account, displayName: name.trim() });
    },
    async signOut() { if (firebaseEnabled) await fbSignOut(clients().auth); setLastImport(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const c = useContext(Ctx);
  if (!c) throw new Error('useStore outside StoreProvider');
  return c;
}

export function authErrorAr(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/wrong-password': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/user-not-found': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/email-already-in-use': 'هذا البريد مسجّل مسبقًا. جرّب تسجيل الدخول.',
    'auth/weak-password': 'كلمة المرور ضعيفة (٨ أحرف على الأقل).',
    'auth/invalid-email': 'صيغة البريد غير صحيحة.',
    'auth/network-request-failed': 'تعذّر الاتصال بالشبكة.',
    'firestore/permission-denied': 'تعذّر حفظ هذه العملية.',
    'firestore/unavailable': 'الخدمة غير متاحة حاليًا. تحقق من الاتصال.',
  };
  return map[code] ?? 'لم تكتمل العملية. حاول مرة أخرى.';
}
