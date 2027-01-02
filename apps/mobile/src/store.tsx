import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithCredential, GoogleAuthProvider, signOut as fbSignOut,
} from '@react-native-firebase/auth';
import { doc, getDoc, runTransaction, serverTimestamp, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import {
  createLearnerSession, DEFAULT_RECITER_ID, DEFAULT_REMINDER, type ReminderPrefs, guardedRepo, localRepo, localToday,
  type GuestStatus, type ImportPreview, type LearnerState, type StudentRepo, type StudentSnapshot,
  accountDeletion, type ReauthInput, type DeletionStep,
  type MushafListenOptions, type AppConfig, APP_CONFIG_PATH, DEFAULT_APP_CONFIG, parseAppConfig,
} from '@rafiq/core';
import { clients, firebaseEnabled, mode } from './firebase';
import { fileKV } from './kv';
import { firestoreRepo } from './repo';
import { setRecordingOwner } from './recorder';
import { firebaseDeletionBackend } from './accountDeletion';
import { cleanupAccountOnDevice } from './localCleanup';
import { syncReminders } from './reminders';

export interface Prefs { onboarded: boolean; reciterId: string; repeatEach: number; repeatRange: number; lastPage: number; continuous: boolean; backgroundPlay: boolean; reminder: ReminderPrefs; rate: number;
  /** Mushaf (Omar 0.7): «ضع علامة» page, highlighted ayah ids, reading mode. */ bookmark: number | null; highlights: number[]; mushafMode: 'page' | 'continuous';
  /** Hijri adjustment (Mahyay): -1, 0 or +1 day. */ hijriOffset: number;
  /** Listening inside the Mushaf (Mahyay). */ mushafListen?: MushafListenOptions;
  /** Day the surprise quiz was last taken. */ surpriseDoneOn?: string }
const DEFAULT_PREFS: Prefs = { onboarded: false, reciterId: DEFAULT_RECITER_ID, repeatEach: 3, repeatRange: 1, lastPage: 582, continuous: false, backgroundPlay: true, reminder: DEFAULT_REMINDER, rate: 1, bookmark: null, highlights: [], mushafMode: 'page', hijriOffset: 0 };
const PREFS_KEY = 'rafiq.prefs.v1';
const googleClientId = process.env.EXPO_PUBLIC_RAFIQ_GOOGLE_WEB_CLIENT_ID;
export const googleEnabled = mode === 'dev' && process.env.EXPO_PUBLIC_RAFIQ_GOOGLE_TEST === '1' && !!googleClientId;

export type Account = { kind: 'guest' } | { kind: 'account'; uid: string; email: string | null; displayName: string | null };
export interface ImportResult { pages: number; surahs: number; plan: boolean; inventoryAyahs?: number }

interface Store {
  /** Admin-managed settings (announcement, feature switches); defaults when offline. */ config: AppConfig;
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
  /** Guest progress on this device that can be moved into the signed-in account — only on explicit confirmation. */
  importOffer: ImportPreview | null;
  importing: boolean;
  confirmImport(): Promise<void>;
  declineImport(): void;
  /** RAFIQ-14: what happened to this device's guest progress for the signed-in account (never silent). */
  guestStatus: GuestStatus | null;
  checkGuestProgress(): Promise<void>;
  /** Explicit learner choice after a conflict / "already in account": archive the device's guest copy. */
  archiveGuestCopy(confirmed: { uid: string; hash: string }): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  /** 'cancelled' when the learner closes the Google account picker: nothing changes (guest data untouched). */
  signInGoogle(): Promise<'signed-in' | 'cancelled'>;
  signUp(email: string, password: string, name: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  saveName(name: string): Promise<void>;
  signOut(): Promise<void>;
  /** 0.7: delete the signed-in account (verified by password or Google), its cloud data and this device's copies. Resumable. */
  deleteAccount(verify: ReauthInput, onStep?: (s: DeletionStep) => void): Promise<void>;
  /** Sign-in methods of the signed-in account ('password', 'google.com'). */
  accountProviders(): string[];
}
const Ctx = createContext<Store | null>(null);

const guestRepo = localRepo(fileKV, 'android');

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<Account>({ kind: 'guest' });
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  useEffect(() => { if (firebaseEnabled) getDoc(doc(clients().db, APP_CONFIG_PATH)).then(d => setConfig(parseAppConfig(d.data())), () => undefined); }, []);
  const [prefs, setPrefsState] = useState<Prefs | null>(null);
  const cloud = useMemo(() => (firebaseEnabled ? firestoreRepo() : null), []);
  // One controller owns which data is shown and where saves go (see packages/core/src/learnerSession.ts).
  const [ls, setLs] = useState<LearnerState | null>(null);
  const session = useMemo(() => createLearnerSession({ guest: guestRepo, cloud, today: localToday, onChange: setLs }), [cloud]);
  const repo: StudentRepo = useMemo(() => guardedRepo(session), [session]);
  const uid = account.kind === 'account' ? account.uid : 'guest';
  const [started, setStarted] = useState(false);
  useEffect(() => { void session.init().finally(() => setStarted(true)); }, [session]);
  useEffect(() => {
    if (!started) return;
    void session.setOwner(account.kind === 'account' && cloud ? { kind: 'account', uid: account.uid } : { kind: 'guest' });
  }, [started, session, cloud, account.kind, account.kind === 'account' ? account.uid : null]);
  useEffect(() => { if (ls) setRecordingOwner(ls.owner.kind === 'account' ? `u_${ls.owner.uid}` : 'guest'); }, [ls?.owner]);
  const snap: StudentSnapshot | null = ls ? session.snap : null;
  const ownerUid = ls ? (ls.owner.kind === 'account' ? ls.owner.uid : 'guest') : null;
  const loadError = ls?.loadError ? 'تعذّر تحميل تقدّمك. تحقق من الاتصال ثم اسحب للتحديث.' : null;
  const reload = useCallback(async () => { await session.reload(); }, [session]);

  useEffect(() => {
    void fileKV.get(PREFS_KEY).then(raw => {
      try { setPrefsState({ ...DEFAULT_PREFS, ...(raw ? JSON.parse(raw) : {}) }); } catch { setPrefsState(DEFAULT_PREFS); }
    }, () => setPrefsState(DEFAULT_PREFS));   // unreadable preferences fall back to defaults; progress is separate
  }, []);

  useEffect(() => {
    if (!firebaseEnabled) return;
    return onIdTokenChanged(clients().auth, async u => {
      if (!u) { setAccount({ kind: 'guest' }); setAuthReady(true); return; }
      let name = u.displayName;
      try { name = ((await getDoc(doc(clients().db, 'users', u.uid))).data()?.displayName as string) ?? name; } catch { /* no profile yet */ }
      if (clients().auth.currentUser?.uid !== u.uid) return;
      setAccount({ kind: 'account', uid: u.uid, email: u.email, displayName: name });
      setAuthReady(true);
    });
  }, []);


  // Local reminders: rebuilt when the owner, plan or reminder preference changes (off unless the learner enabled them).
  useEffect(() => {
    if (!prefs || !started) return;
    const r = prefs.reminder ?? DEFAULT_REMINDER;
    void syncReminders(snap ?? null, { ...r, ...(r.inspire ? { inspire: { ...r.inspire, enabled: r.inspire.enabled && config.features.inspire } } : {}), ...(r.surprise ? { surprise: { ...r.surprise, enabled: r.surprise.enabled && config.features.surpriseQuiz } } : {}) }, localToday());
  }, [started, ownerUid, snap?.plan?.startDate, snap?.plan?.studyDays?.join(','), JSON.stringify(prefs?.reminder ?? null), !!snap?.memorizedInventory, !!snap?.exactLedger, config.features.inspire, config.features.surpriseQuiz]);

  const setPrefs = useCallback(async (p: Partial<Prefs>) => {
    setPrefsState(prev => {
      const next = { ...(prev ?? DEFAULT_PREFS), ...p };
      void fileKV.set(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const value: Store = {
    ready: authReady && prefs !== null && started,
    config, account, canSync: firebaseEnabled, repo, uid, snap, stale: !snap || ownerUid !== uid, loadError, reload,
    prefs: prefs ?? DEFAULT_PREFS, setPrefs, lastImport: ls?.lastImport ?? null,
    importOffer: ls?.importOffer && ls.importOffer.uid === uid ? ls.importOffer : null, importing: !!ls?.importing,
    async confirmImport() { await session.confirmImport(); },
    declineImport() { session.declineImport(); },
    guestStatus: ls?.guestStatus && ls.guestStatus.uid === uid ? ls.guestStatus : null,
    async checkGuestProgress() { await session.checkGuestProgress(); },
    async archiveGuestCopy(confirmed) { await session.archiveGuestCopy(confirmed); },
    async signIn(email, password) { await signInWithEmailAndPassword(clients().auth, email.trim(), password); },
    async signInGoogle() {
      if (!googleEnabled || !googleClientId) throw new Error('Google sign-in unavailable');
      const { auth, db } = clients();
      if (auth.currentUser) throw new Error('Sign out first');
      GoogleSignin.configure({ webClientId: googleClientId });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await GoogleSignin.signIn();
      if (result.type !== 'success') return 'cancelled';
      const token = result.data.idToken;
      if (!token) throw new Error('Missing Google identity token');
      const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(token));
      const uid = cred.user.uid;
      const ref = doc(db, 'users', uid);
      await runTransaction(db, async tx => {
        if (auth.currentUser?.uid !== uid) throw new Error('Account changed');
        const snapshot = await tx.get(ref);
        if (!snapshot.exists()) tx.set(ref, { displayName: (cred.user.displayName || 'متعلم').slice(0, 80), createdAt: serverTimestamp() });
      });
      return 'signed-in';
    },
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
    async deleteAccount(verify, onStep) {
      if (!firebaseEnabled) throw new Error('no accounts in this build');
      const uid = clients().auth.currentUser?.uid;
      if (!uid) throw new Error('not signed in');
      await accountDeletion(firebaseDeletionBackend(googleEnabled ? googleClientId : undefined), fileKV, cleanupAccountOnDevice).run(uid, verify, onStep);
      if (googleEnabled) { try { await GoogleSignin.signOut(); } catch { /* already signed out */ } }
      try { await fbSignOut(clients().auth); } catch { /* the user no longer exists */ }
      setAccount({ kind: 'guest' });
    },
    accountProviders() { return firebaseEnabled ? (clients().auth.currentUser?.providerData ?? []).map(p => p.providerId) : []; },
    async signOut() { if (firebaseEnabled) await fbSignOut(clients().auth); if (googleEnabled) { try { await GoogleSignin.signOut(); } catch { /* Firebase session already ended */ } } setAccount({ kind: 'guest' }); },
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
