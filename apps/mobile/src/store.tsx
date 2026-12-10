import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut as fbSignOut,
} from '@react-native-firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from '@react-native-firebase/firestore';
import {
  createLearnerSession, DEFAULT_REMINDER, DEFAULT_RECITER_ID, type ReminderPrefs, guardedRepo, localRepo, localToday,
  type ImportPreview, type LearnerState, type StudentRepo, type StudentSnapshot, outboxRepo, type OutboxItem, SNAPCACHE_PREFIX, accountDeletion, type DeletionJournal, type DeletionStep,
} from '@rafiq/core';
import { syncReminders } from './reminders';
import { clients, firebaseEnabled } from './firebase';
import { fileKV } from './kv';
import { firestoreRepo } from './repo';
import { firebaseDeletionBackend } from './accountDeletion';
import { cleanupAccountOnDevice } from './localCleanup';
import { setRecordingOwner } from './recorder';

export interface Prefs { onboarded: boolean; reciterId: string; repeatEach: number; repeatRange: number; lastPage: number; continuous: boolean; backgroundPlay: boolean; reminder: ReminderPrefs }
const DEFAULT_PREFS: Prefs = { onboarded: false, reciterId: DEFAULT_RECITER_ID, repeatEach: 3, repeatRange: 1, lastPage: 582, continuous: false, backgroundPlay: true, reminder: DEFAULT_REMINDER };
const PREFS_KEY = 'rafiq.prefs.v1';

export type Account = { kind: 'guest' } | { kind: 'account'; uid: string; email: string | null; displayName: string | null };
export interface ImportResult { pages: number; surahs: number; plan: boolean }

interface Store {
  /** v0.4.0 account deletion. Requires the account password (identity verification). Resumable. */
  deleteAccount(password: string | undefined, onStep?: (s: DeletionStep) => void): Promise<void>;
  /** An unfinished deletion recorded on this device (resume it), if any. */
  pendingDeletion: DeletionJournal | null;
  /** Shown once when this account was deleted from another device. */
  deletedElsewhere: boolean;
  /** v0.4.0 offline: sessions saved on this device and waiting to reach the account. */
  pendingSync: number;
  /** Sessions the account's current state no longer accepts; kept until the learner decides. */
  conflicts: OutboxItem[];
  syncNow(): Promise<void>;
  retryConflict(id: string): Promise<void>;
  applyCompatible(id: string): Promise<{ applied: boolean; dropped: string[] }>;
  discardConflict(id: string): Promise<void>;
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
  const [outbox, setOutbox] = useState<{ uid: string; items: OutboxItem[] }>({ uid: '', items: [] });
  const deletion = useMemo(() => accountDeletion(firebaseEnabled ? firebaseDeletionBackend() : { currentUid: () => null } as never, fileKV, cleanupAccountOnDevice), []);
  const [pendingDeletion, setPendingDeletion] = useState<DeletionJournal | null>(null);
  const [deletedElsewhere, setDeletedElsewhere] = useState(false);
  useEffect(() => { void deletion.pending().then(p => setPendingDeletion(p[0] ?? null)); }, [deletion]);
  // v0.4.0: the account repo is wrapped by the durable per-account outbox (offline sessions are never lost).
  const cloud = useMemo(() => (firebaseEnabled
    ? outboxRepo(firestoreRepo(), fileKV, { client: 'android', onChange: (uid, items) => setOutbox({ uid, items }) })
    : null), []);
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
    });
  }, []);

  useEffect(() => {
    if (!firebaseEnabled) return;
    return onIdTokenChanged(clients().auth, async u => {
      if (!u) { setAccount({ kind: 'guest' }); setAuthReady(true); return; }
      let name = u.displayName;
      try {
        const prof = (await getDoc(doc(clients().db, 'users', u.uid))).data();
        // Account deleted (or being deleted) from another device: remove this device's copies and sign out,
        // unless this device is itself running the deletion (its journal resumes it).
        if (prof && 'deletionRequestedAt' in prof && !(await deletion.journal(u.uid))) {
          await cleanupAccountOnDevice(u.uid); setDeletedElsewhere(true);
          await fbSignOut(clients().auth); return;
        }
        name = (prof?.displayName as string) ?? name;
      } catch { /* no profile yet */ }
      setAccount({ kind: 'account', uid: u.uid, email: u.email, displayName: name });
      setAuthReady(true);
    });
  }, []);


  const setPrefs = useCallback(async (p: Partial<Prefs>) => {
    setPrefsState(prev => {
      const next = { ...(prev ?? DEFAULT_PREFS), ...p };
      void fileKV.set(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // Sync pending sessions when the account is active, the connection returns, or the app comes back.
  const activeUid = ls?.owner.kind === 'account' ? ls.owner.uid : null;
  const syncNow = useCallback(async () => {
    if (!cloud || !activeUid) return;
    const r = await cloud.flush(activeUid).catch(() => null);
    setOutbox({ uid: activeUid, items: await cloud.items(activeUid) });
    if (r && (r.committed.length || r.conflicts.length)) await session.reload();
  }, [cloud, activeUid, session]);
  useEffect(() => {
    if (!activeUid) return;
    void syncNow();
    const net = NetInfo.addEventListener(st => { if (st.isConnected) void syncNow(); });
    const app = AppState.addEventListener('change', st => { if (st === 'active') void syncNow(); });
    return () => { net(); app.remove(); };
  }, [activeUid, syncNow]);
  const mine = outbox.uid === activeUid ? outbox.items : [];

  // Local reminders follow the current owner's plan and today's state (off unless the learner enabled them).
  useEffect(() => {
    if (!prefs) return;
    void syncReminders(snap, prefs.reminder ?? DEFAULT_REMINDER, localToday());
  }, [snap, prefs?.reminder?.enabled, prefs?.reminder?.hour, prefs?.reminder?.minute]);

  const deleteAccount = useCallback(async (password: string | undefined, onStep?: (s: DeletionStep) => void) => {
    const uid = pendingDeletion?.uid ?? (account.kind === 'account' ? account.uid : null);
    if (!uid) throw new Error('not signed in');
    try {
      const j = await deletion.run(uid, password, onStep);
      if (j.step === 'done') { await deletion.clear(uid); setPendingDeletion(null); setAccount({ kind: 'guest' }); }
    } finally {
      const p = await deletion.pending(); setPendingDeletion(p[0] ?? null);
    }
  }, [deletion, pendingDeletion, account]);

  const value: Store = {
    deleteAccount, pendingDeletion, deletedElsewhere,
    pendingSync: mine.filter(x => x.status === 'pending').length,
    conflicts: mine.filter(x => x.status === 'conflict'),
    syncNow,
    async retryConflict(id) { if (cloud && activeUid) { await cloud.retry(activeUid, id); await syncNow(); } },
    async applyCompatible(id) { if (!cloud || !activeUid) return { applied: false, dropped: [] }; const r = await cloud.applyCompatible(activeUid, id); await syncNow(); return { applied: r.applied, dropped: r.dropped }; },
    async discardConflict(id) { if (cloud && activeUid) { await cloud.discard(activeUid, id); await syncNow(); } },
    ready: authReady && prefs !== null && started,
    account, canSync: firebaseEnabled, repo, uid, snap, stale: !snap || ownerUid !== uid, loadError, reload,
    prefs: prefs ?? DEFAULT_PREFS, setPrefs, lastImport: ls?.lastImport ?? null,
    importOffer: ls?.importOffer && ls.importOffer.uid === uid ? ls.importOffer : null, importing: !!ls?.importing,
    async confirmImport() { await session.confirmImport(); },
    declineImport() { session.declineImport(); },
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
    async signOut() {
      // Remove this account's offline copy unless sessions are still waiting to sync (those stay, for this account only).
      if (cloud && activeUid && !(await cloud.items(activeUid)).length) await fileKV.remove(`${SNAPCACHE_PREFIX}${activeUid}`).catch(() => undefined);
      if (firebaseEnabled) await fbSignOut(clients().auth); setAccount({ kind: 'guest' });
    },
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
