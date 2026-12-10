import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut as fbSignOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { DEFAULT_RECITER_ID, localRepo, localToday, type StudentRepo, type StudentSnapshot } from '@rafiq/core';
import { browserKV, firestoreRepo, getFirebaseClients } from '@rafiq/web-shared';

/**
 * Learner state for the web portal — same model as the Android app:
 *  - guest (no account): progress in this browser's localStorage only;
 *  - account: progress in Firestore, synced with Android; on first sign-in the guest progress is
 *    merged create-only (nothing in the account is overwritten).
 */
export interface Prefs { onboarded: boolean; reciterId: string; repeatEach: number; repeatRange: number; lastPage: number }
const DEFAULT_PREFS: Prefs = { onboarded: false, reciterId: DEFAULT_RECITER_ID, repeatEach: 3, repeatRange: 1, lastPage: 582 };
const PREFS_KEY = 'rafiq.prefs.v1';
export type Account = { kind: 'guest' } | { kind: 'account'; uid: string; email: string | null; displayName: string | null };

interface Store {
  ready: boolean; account: Account; canSync: boolean; repo: StudentRepo; uid: string;
  snap: StudentSnapshot | null;
  /** True while the shown data still belongs to the previous source (guest ↔ account switch). Saving waits. */
  stale: boolean; loadError: string | null; reload(): Promise<void>;
  prefs: Prefs; setPrefs(p: Partial<Prefs>): void;
  lastImport: { pages: number; surahs: number; plan: boolean } | null;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  saveName(name: string): Promise<void>;
  signOut(): Promise<void>;
}
const Ctx = createContext<Store | null>(null);
const kv = browserKV();
const guestRepo = localRepo(kv, 'web');

function readPrefs(): Prefs {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }; } catch { return DEFAULT_PREFS; }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const clients = useMemo(() => getFirebaseClients(), []);
  const { auth, db } = clients;
  const cloud = useMemo(() => (db ? firestoreRepo(db) : null), [db]);
  const [account, setAccount] = useState<Account>({ kind: 'guest' });
  const [authReady, setAuthReady] = useState(!auth);
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);
  const [snap, setSnap] = useState<StudentSnapshot | null>(null);
  const [snapUid, setSnapUid] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastImport, setLastImport] = useState<Store['lastImport']>(null);
  const repo: StudentRepo = account.kind === 'account' && cloud ? cloud : guestRepo;
  const uid = account.kind === 'account' ? account.uid : 'guest';

  useEffect(() => {
    if (!auth || !db) return;
    return onIdTokenChanged(auth, async u => {
      if (!u) { setAccount({ kind: 'guest' }); setAuthReady(true); return; }
      let name = u.displayName;
      try { name = ((await getDoc(doc(db, 'users', u.uid))).data()?.displayName as string) ?? name; } catch { /* no profile yet */ }
      setAccount({ kind: 'account', uid: u.uid, email: u.email, displayName: name });
      setAuthReady(true);
    });
  }, [auth, db]);

  const reload = useCallback(async () => {
    try { setLoadError(null); const x = await repo.load(uid); setSnap(x); setSnapUid(uid); }
    catch { setLoadError('تعذّر تحميل تقدّمك. تحقق من الاتصال ثم أعد المحاولة.'); }
  }, [repo, uid]);
  // Keep showing the current data while the new source loads, so open screens (e.g. the account screen
  // right after sign-up) are not unmounted and the learner is not bounced back to a menu.
  // On switching to an account, merge the guest's local progress FIRST (create-only; the cloud is never
  // overwritten), then load. Loading before the import would briefly show an empty account (no plan) and
  // send the learner to onboarding.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (account.kind === 'account' && cloud) {
        try {
          if (await guestRepo.hasData() && (await guestRepo.importedTo()) !== account.uid) {
            const r = await cloud.importLocal(account.uid, await guestRepo.load('guest'), localToday());
            await guestRepo.markImported(account.uid);
            if (!cancelled) setLastImport(r);
          }
        } catch { /* local copy kept; retried on next sign-in */ }
      }
      if (!cancelled) await reload();
    })();
    return () => { cancelled = true; };
  }, [reload]);


  const need = () => { if (!auth || !db) throw new Error('unavailable'); return { auth, db }; };
  const value: Store = {
    ready: authReady, account, canSync: !!auth, repo, uid, snap, stale: snapUid !== uid, loadError, reload, prefs, lastImport,
    setPrefs: p => setPrefsState(prev => { const next = { ...prev, ...p }; try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* */ } return next; }),
    async signIn(email, password) { await signInWithEmailAndPassword(need().auth, email.trim(), password); },
    async signUp(email, password, name) {
      const { auth: a, db: d } = need();
      const cred = await createUserWithEmailAndPassword(a, email.trim(), password);
      await setDoc(doc(d, 'users', cred.user.uid), { displayName: name.trim() || 'قارئ', createdAt: serverTimestamp() });
      setAccount({ kind: 'account', uid: cred.user.uid, email: cred.user.email, displayName: name.trim() || 'قارئ' });
    },
    async resetPassword(email) { await sendPasswordResetEmail(need().auth, email.trim()); },
    async saveName(name) {
      if (account.kind !== 'account') return;
      const ref = doc(need().db, 'users', account.uid);
      if ((await getDoc(ref)).exists()) await updateDoc(ref, { displayName: name.trim() });
      else await setDoc(ref, { displayName: name.trim(), createdAt: serverTimestamp() });
      setAccount({ ...account, displayName: name.trim() });
    },
    async signOut() { if (auth) await fbSignOut(auth); setLastImport(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useStore() { const c = useContext(Ctx); if (!c) throw new Error('useStore outside StoreProvider'); return c; }

export function errorAr(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.', 'auth/wrong-password': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/user-not-found': 'البريد أو كلمة المرور غير صحيحة.', 'auth/email-already-in-use': 'هذا البريد مسجّل مسبقًا. جرّب تسجيل الدخول.',
    'auth/weak-password': 'كلمة المرور ضعيفة (٨ أحرف على الأقل).', 'auth/invalid-email': 'صيغة البريد غير صحيحة.',
    'auth/network-request-failed': 'تعذّر الاتصال بالشبكة.', 'permission-denied': 'تعذّر حفظ هذه العملية.', unavailable: 'الخدمة غير متاحة حاليًا.',
  };
  return map[code] ?? 'لم تكتمل العملية. حاول مرة أخرى.';
}
