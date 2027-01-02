import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut as fbSignOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  availableReciters, canPlayAudio, createLearnerSession, DEFAULT_RECITER_ID, guardedRepo, localRepo, localToday, setAudioListenerAllowed,
  type ImportPreview, type LearnerState, type StudentRepo, type StudentSnapshot, type MushafListenOptions, type AppConfig, APP_CONFIG_PATH, DEFAULT_APP_CONFIG, parseAppConfig,
  accountDeletion, type ReauthInput, type DeletionStep,
} from '@rafiq/core';
import { browserKV, firebaseDeletionBackend, firestoreRepo, getFirebaseClients, GOOGLE_ERRORS_AR, signInGoogle } from '@rafiq/web-shared';

/**
 * Learner state for the web portal — same model as the Android app:
 *  - guest (no account): progress in this browser's localStorage only;
 *  - account: progress in Firestore, synced with Android. Guest progress is moved into an account only
 *    after explicit confirmation (create-only), then archived so no other account is offered it.
 *  All data ownership/stale-load handling lives in packages/core/src/learnerSession.ts.
 */
export interface Prefs { onboarded: boolean; reciterId: string; repeatEach: number; repeatRange: number; lastPage: number; rate: number;
  /** Mushaf (Omar 0.7): «ضع علامة» page, highlighted ayah ids, reading mode. */ bookmark: number | null; highlights: number[]; mushafMode: 'page' | 'continuous';
  /** Hijri adjustment (Mahyay): -1, 0 or +1 day. */ hijriOffset: number;
  /** Listening inside the Mushaf (Mahyay). */ mushafListen?: MushafListenOptions;
  /** Day the surprise quiz was last taken. */ surpriseDoneOn?: string }
const DEFAULT_PREFS: Prefs = { onboarded: false, reciterId: DEFAULT_RECITER_ID, repeatEach: 3, repeatRange: 1, lastPage: 582, rate: 1, bookmark: null, highlights: [], mushafMode: 'page', hijriOffset: 0 };
const PREFS_KEY = 'rafiq.prefs.v1';
export type Account = { kind: 'guest' } | { kind: 'account'; uid: string; email: string | null; displayName: string | null };

interface Store {
  /** Admin-managed settings (announcement, feature switches); defaults when offline or in guest demo mode. */ config: AppConfig;
  ready: boolean; account: Account; canSync: boolean; repo: StudentRepo; uid: string;
  snap: StudentSnapshot | null;
  /** True while the shown data still belongs to the previous source (guest ↔ account switch). Saving waits. */
  stale: boolean; loadError: string | null; reload(): Promise<void>;
  prefs: Prefs; setPrefs(p: Partial<Prefs>): void;
  lastImport: { pages: number; surahs: number; plan: boolean; inventoryAyahs?: number } | null;
  importOffer: ImportPreview | null; importing: boolean; confirmImport(): Promise<void>; declineImport(): void;
  /** Quran audio playback allowed on this build for this user (dev portal: tester/admin claim only). */
  canListen: boolean;
  /** Owner key for data kept only in this tab (e.g. recordings): 'guest' or 'u:<uid>'. */
  ownerKey: string;
  signIn(email: string, password: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  saveName(name: string): Promise<void>;
  signOut(): Promise<void>;
  /** 0.7: delete the signed-in account (password or Google verification), its cloud data and this browser's copies. Resumable. */
  deleteAccount(verify: ReauthInput, onStep?: (s: DeletionStep) => void): Promise<void>;
  accountProviders(): string[];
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
  const [ls, setLs] = useState<LearnerState | null>(null);
  const [canListen, setCanListen] = useState(canPlayAudio() || availableReciters().length > 0);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  useEffect(() => { if (db) getDoc(doc(db, APP_CONFIG_PATH)).then(d => setConfig(parseAppConfig(d.data())), () => undefined); }, [db]);
  const session = useMemo(() => createLearnerSession({ guest: guestRepo, cloud, today: localToday, onChange: setLs }), [cloud]);
  const repo: StudentRepo = useMemo(() => guardedRepo(session), [session]);
  const uid = account.kind === 'account' ? account.uid : 'guest';
  const [started, setStarted] = useState(false);
  useEffect(() => { void session.init().finally(() => setStarted(true)); }, [session]);
  const accUid = account.kind === 'account' ? account.uid : null;
  useEffect(() => {
    if (!started) return;
    void session.setOwner(accUid && cloud ? { kind: 'account', uid: accUid } : { kind: 'guest' });
  }, [started, session, cloud, accUid]);
  const snap: StudentSnapshot | null = ls ? session.snap : null;
  const ownerUid = ls ? (ls.owner.kind === 'account' ? ls.owner.uid : 'guest') : null;
  const loadError = ls?.loadError ? 'تعذّر تحميل تقدّمك. تحقق من الاتصال ثم أعد المحاولة.' : null;
  const reload = useCallback(async () => { await session.reload(); }, [session]);
  useEffect(() => {
    if (!auth || !db) return;
    return onIdTokenChanged(auth, async u => {
      if (!u) { setAudioListenerAllowed(false); setCanListen(canPlayAudio() || availableReciters().length > 0); setAccount({ kind: 'guest' }); setAuthReady(true); return; }
      let allowed = false;
      try { const c = (await u.getIdTokenResult()).claims; allowed = c.tester === true || c.admin === true; } catch { /* deny */ }
      let name = u.displayName;
      try { name = ((await getDoc(doc(db, 'users', u.uid))).data()?.displayName as string) ?? name; } catch { /* no profile yet */ }
      if (auth.currentUser?.uid !== u.uid) return;
      setAudioListenerAllowed(allowed); setCanListen(canPlayAudio() || availableReciters().length > 0);
      setAccount({ kind: 'account', uid: u.uid, email: u.email, displayName: name });
      setAuthReady(true);
    });
  }, [auth, db]);

  const need = () => { if (!auth || !db) throw new Error('unavailable'); return { auth, db }; };
  const value: Store = {
    config, ready: authReady && started, account, canSync: !!auth, repo, uid, snap, stale: !snap || ownerUid !== uid, loadError, reload, prefs,
    lastImport: ls?.lastImport ?? null,
    importOffer: ls?.importOffer && ls.importOffer.uid === uid ? ls.importOffer : null, importing: !!ls?.importing,
    async confirmImport() { await session.confirmImport(); }, declineImport() { session.declineImport(); },
    canListen,
    ownerKey: ownerUid === null ? 'none' : ownerUid === 'guest' ? 'guest' : `u:${ownerUid}`,
    setPrefs: p => setPrefsState(prev => { const next = { ...prev, ...p }; try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* */ } return next; }),
    async signIn(email, password) { await signInWithEmailAndPassword(need().auth, email.trim(), password); },
    async signInWithGoogle() { const { auth: a, db: d } = need(); await signInGoogle(a, d); },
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
    async deleteAccount(verify, onStep) {
      const { auth: a, db: d } = need();
      const uid = a.currentUser?.uid;
      if (!uid) throw new Error('not signed in');
      const cleanup = async (u: string) => {
        for (const k of Object.keys(localStorage)) if (k.startsWith(`rafiq.guest.v1.archive.${u}`) || k.startsWith(`rafiq.guest.v1.archive.legacy-${u}`) || k === 'rafiq.exam.last.v1.' + u || k === 'rafiq.khatma.v1.' + u) localStorage.removeItem(k);
      };
      await accountDeletion(firebaseDeletionBackend(a, d), browserKV(), cleanup).run(uid, verify, onStep);
      try { await fbSignOut(a); } catch { /* the user no longer exists */ }
      setAccount({ kind: 'guest' });
    },
    accountProviders() { return (auth?.currentUser?.providerData ?? []).map(p => p.providerId); },
    async signOut() { if (auth) await fbSignOut(auth); setAccount({ kind: 'guest' }); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useStore() { const c = useContext(Ctx); if (!c) throw new Error('useStore outside StoreProvider'); return c; }

export function errorAr(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    ...GOOGLE_ERRORS_AR,
    'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.', 'auth/wrong-password': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/user-not-found': 'البريد أو كلمة المرور غير صحيحة.', 'auth/email-already-in-use': 'هذا البريد مسجّل مسبقًا. جرّب تسجيل الدخول.',
    'auth/weak-password': 'كلمة المرور ضعيفة (٨ أحرف على الأقل).', 'auth/invalid-email': 'صيغة البريد غير صحيحة.',
    'auth/network-request-failed': 'تعذّر الاتصال بالشبكة.', 'permission-denied': 'تعذّر حفظ هذه العملية.', unavailable: 'الخدمة غير متاحة حاليًا.',
  };
  return map[code] ?? 'لم تكتمل العملية. حاول مرة أخرى.';
}
