import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut as fbSignOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  canPlayAudio, createLearnerSession, DEFAULT_RECITER_ID, guardedRepo, localRepo, localToday, setAudioListenerAllowed,
  type ImportPreview, type LearnerState, type StudentRepo, type StudentSnapshot, outboxRepo, type OutboxItem, SNAPCACHE_PREFIX, accountDeletion, type DeletionJournal, type DeletionStep,
} from '@rafiq/core';
import { browserKV, firebaseDeletionBackend, firestoreRepo, getFirebaseClients } from '@rafiq/web-shared';
import { cleanupAccountInBrowser } from './localCleanup';

/**
 * Learner state for the web portal — same model as the Android app:
 *  - guest (no account): progress in this browser's localStorage only;
 *  - account: progress in Firestore, synced with Android. Guest progress is moved into an account only
 *    after explicit confirmation (create-only), then archived so no other account is offered it.
 *  All data ownership/stale-load handling lives in packages/core/src/learnerSession.ts.
 */
export interface Prefs { onboarded: boolean; reciterId: string; repeatEach: number; repeatRange: number; lastPage: number }
const DEFAULT_PREFS: Prefs = { onboarded: false, reciterId: DEFAULT_RECITER_ID, repeatEach: 3, repeatRange: 1, lastPage: 582 };
const PREFS_KEY = 'rafiq.prefs.v1';
export type Account = { kind: 'guest' } | { kind: 'account'; uid: string; email: string | null; displayName: string | null };

interface Store {
  deleteAccount(password: string | undefined, onStep?: (s: DeletionStep) => void): Promise<void>;
  pendingDeletion: DeletionJournal | null; deletedElsewhere: boolean;
  pendingSync: number; conflicts: OutboxItem[]; syncNow(): Promise<void>;
  retryConflict(id: string): Promise<void>; applyCompatible(id: string): Promise<{ applied: boolean; dropped: string[] }>; discardConflict(id: string): Promise<void>;
  ready: boolean; account: Account; canSync: boolean; repo: StudentRepo; uid: string;
  snap: StudentSnapshot | null;
  /** True while the shown data still belongs to the previous source (guest ↔ account switch). Saving waits. */
  stale: boolean; loadError: string | null; reload(): Promise<void>;
  prefs: Prefs; setPrefs(p: Partial<Prefs>): void;
  lastImport: { pages: number; surahs: number; plan: boolean } | null;
  importOffer: ImportPreview | null; importing: boolean; confirmImport(): Promise<void>; declineImport(): void;
  /** Quran audio playback allowed on this build for this user (dev portal: tester/admin claim only). */
  canListen: boolean;
  /** Owner key for data kept only in this tab (e.g. recordings): 'guest' or 'u:<uid>'. */
  ownerKey: string;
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
  const [outbox, setOutbox] = useState<{ uid: string; items: OutboxItem[] }>({ uid: '', items: [] });
  const deletion = useMemo(() => accountDeletion(auth && db ? firebaseDeletionBackend(auth, db) : { currentUid: () => null } as never, kv, cleanupAccountInBrowser), [auth, db]);
  const [pendingDeletion, setPendingDeletion] = useState<DeletionJournal | null>(null);
  const [deletedElsewhere, setDeletedElsewhere] = useState(false);
  useEffect(() => { void deletion.pending().then(p => setPendingDeletion(p[0] ?? null)); }, [deletion]);
  // v0.4.0: durable per-account outbox in this browser (offline sessions are never lost).
  const cloud = useMemo(() => (db ? outboxRepo(firestoreRepo(db), kv, { client: 'web', onChange: (uid, items) => setOutbox({ uid, items }) }) : null), [db]);
  const [account, setAccount] = useState<Account>({ kind: 'guest' });
  const [authReady, setAuthReady] = useState(!auth);
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);
  const [ls, setLs] = useState<LearnerState | null>(null);
  const [canListen, setCanListen] = useState(canPlayAudio());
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
      if (!u) { setAudioListenerAllowed(false); setCanListen(canPlayAudio()); setAccount({ kind: 'guest' }); setAuthReady(true); return; }
      try { const c = (await u.getIdTokenResult()).claims; setAudioListenerAllowed(c.tester === true || c.admin === true); } catch { setAudioListenerAllowed(false); }
      setCanListen(canPlayAudio());
      let name = u.displayName;
      try {
        const prof = (await getDoc(doc(db, 'users', u.uid))).data();
        if (prof && 'deletionRequestedAt' in prof && !(await deletion.journal(u.uid))) {
          await cleanupAccountInBrowser(u.uid); setDeletedElsewhere(true); await fbSignOut(auth); return;
        }
        name = (prof?.displayName as string) ?? name;
      } catch { /* no profile yet */ }
      setAccount({ kind: 'account', uid: u.uid, email: u.email, displayName: name });
      setAuthReady(true);
    });
  }, [auth, db]);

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
    const on = () => void syncNow();
    window.addEventListener('online', on);
    document.addEventListener('visibilitychange', on);
    return () => { window.removeEventListener('online', on); document.removeEventListener('visibilitychange', on); };
  }, [activeUid, syncNow]);
  const mine = outbox.uid === activeUid ? outbox.items : [];
  const need = () => { if (!auth || !db) throw new Error('unavailable'); return { auth, db }; };
  const deleteAccount = useCallback(async (password: string | undefined, onStep?: (s: DeletionStep) => void) => {
    const uid = pendingDeletion?.uid ?? (account.kind === 'account' ? account.uid : null);
    if (!uid) throw new Error('not signed in');
    try {
      const j = await deletion.run(uid, password, onStep);
      if (j.step === 'done') { await deletion.clear(uid); setPendingDeletion(null); setAccount({ kind: 'guest' }); }
    } finally { const p = await deletion.pending(); setPendingDeletion(p[0] ?? null); }
  }, [deletion, pendingDeletion, account]);

  const value: Store = {
    deleteAccount, pendingDeletion, deletedElsewhere,
    pendingSync: mine.filter(x => x.status === 'pending').length, conflicts: mine.filter(x => x.status === 'conflict'), syncNow,
    async retryConflict(id) { if (cloud && activeUid) { await cloud.retry(activeUid, id); await syncNow(); } },
    async applyCompatible(id) { if (!cloud || !activeUid) return { applied: false, dropped: [] }; const r = await cloud.applyCompatible(activeUid, id); await syncNow(); return { applied: r.applied, dropped: r.dropped }; },
    async discardConflict(id) { if (cloud && activeUid) { await cloud.discard(activeUid, id); await syncNow(); } },
    ready: authReady && started, account, canSync: !!auth, repo, uid, snap, stale: !snap || ownerUid !== uid, loadError, reload, prefs,
    lastImport: ls?.lastImport ?? null,
    importOffer: ls?.importOffer && ls.importOffer.uid === uid ? ls.importOffer : null, importing: !!ls?.importing,
    async confirmImport() { await session.confirmImport(); }, declineImport() { session.declineImport(); },
    canListen,
    ownerKey: ownerUid === null ? 'none' : ownerUid === 'guest' ? 'guest' : `u:${ownerUid}`,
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
    async signOut() {
      // Remove this account's offline copy unless sessions are still waiting to sync (those stay, for this account only).
      if (cloud && activeUid && !(await cloud.items(activeUid)).length) await kv.remove(`${SNAPCACHE_PREFIX}${activeUid}`).catch(() => undefined);
      if (auth) await fbSignOut(auth); setAccount({ kind: 'guest' }); },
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
