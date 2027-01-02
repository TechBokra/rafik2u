/**
 * Account deletion (v0.4.0) — no server code, no paid services.
 *
 * Steps (journaled on the device so an interrupted run resumes from where it stopped):
 *   verify     — the learner re-enters their password (identity verification; also satisfies Firebase's
 *                "recent login" requirement for deleting the auth user).
 *   tombstone  — users/{uid} is replaced by { deletionRequestedAt } (the name is removed). From now on the
 *                security rules refuse every write under the account, so another signed-in device cannot
 *                recreate data, and only now do they allow the owner to delete documents.
 *   data       — every document in plan, pages, surahs, days, sessions, inventory is deleted (batched, idempotent).
 *   auth       — the Firebase Auth user is deleted.
 *   local      — this device's copies are removed: pending offline sessions, the offline snapshot, recordings
 *                made while signed in to this account, guest archives created by moving progress into it,
 *                reminders.
 * The tombstone (only a timestamp keyed by the uid) is removed later by the owner-run
 * firebase/scripts/purge-deleted-accounts.mjs once the auth user no longer exists.
 * Every step re-checks that the signed-in user is the account being deleted (no cross-account deletion).
 */
import type { KeyValue } from './repo';

export type DeletionStep = 'verify' | 'tombstone' | 'data' | 'auth' | 'local' | 'done';
export const DELETION_STEPS: DeletionStep[] = ['verify', 'tombstone', 'data', 'auth', 'local', 'done'];
export interface DeletionJournal { uid: string; step: DeletionStep; startedAt: string; attempts: number; lastError?: string }
export const DELETION_PREFIX = 'rafiq.deletion.v1.';

export interface DeletionBackend {
  /** uid of the user currently signed in on this device, or null. */
  currentUid(): string | null;
  /**
   * Re-authenticate the current user: with their password, or (0.7) with a fresh Google credential for Google
   * accounts. Throws on a wrong password; throws an error whose message contains 'cancelled' when the Google
   * picker is dismissed (nothing is deleted).
   */
  reauthenticate(input: ReauthInput): Promise<void>;
  /** Sign-in methods of the current user ('password', 'google.com'), to offer the right verification. */
  providers?(): string[];
  /** Write the tombstone (idempotent: an existing tombstone counts as done). */
  writeTombstone(uid: string): Promise<void>;
  /** Paths of every remaining document under the account's subcollections. */
  listAccountDocs(uid: string): Promise<string[]>;
  /** Delete the given documents (batched by the backend). Missing documents are not an error. */
  deleteDocs(paths: string[]): Promise<void>;
  /** Delete the signed-in auth user. May throw 'requires-recent-login'. */
  deleteAuthUser(): Promise<void>;
}
export type ReauthInput = { kind: 'password'; password: string } | { kind: 'google' };
export interface LocalCleanup { (uid: string): Promise<void> }

export class DeletionError extends Error {
  constructor(public code: 'wrong-account' | 'not-signed-in' | 'wrong-password' | 'needs-password' | 'cancelled' | 'failed', public step: DeletionStep, message: string) { super(message); }
}

export function accountDeletion(backend: DeletionBackend, kv: KeyValue, cleanupLocal: LocalCleanup, now: () => string = () => new Date().toISOString()) {
  const key = (uid: string) => `${DELETION_PREFIX}${uid}`;
  const read = async (uid: string): Promise<DeletionJournal | null> => { try { return JSON.parse((await kv.get(key(uid))) ?? 'null'); } catch { return null; } };
  const INDEX = `${DELETION_PREFIX}index`;
  const index = async (): Promise<string[]> => { try { return JSON.parse((await kv.get(INDEX)) ?? '[]'); } catch { return []; } };
  const save = async (j: DeletionJournal) => {
    await kv.set(key(j.uid), JSON.stringify(j));
    const ix = await index(); if (!ix.includes(j.uid)) await kv.set(INDEX, JSON.stringify([...ix, j.uid]));
  };
  const drop = async (uid: string) => { await kv.remove(key(uid)); const ix = (await index()).filter(u => u !== uid); await kv.set(INDEX, JSON.stringify(ix)); };
  const assertOwner = (uid: string, step: DeletionStep) => {
    const cur = backend.currentUid();
    if (!cur) throw new DeletionError('not-signed-in', step, 'sign in to the account being deleted');
    if (cur !== uid) throw new DeletionError('wrong-account', step, 'the signed-in account is not the one being deleted');
  };

  /** Run (or resume) the deletion of `uid`. Verification (password or Google) is required until the auth user is deleted. */
  async function run(uid: string, auth?: string | ReauthInput, onStep?: (s: DeletionStep) => void): Promise<DeletionJournal> {
    const verify: ReauthInput | undefined = typeof auth === 'string' ? { kind: 'password', password: auth } : auth;
    let j = (await read(uid)) ?? { uid, step: 'verify' as DeletionStep, startedAt: now(), attempts: 0 };
    j = { ...j, attempts: j.attempts + 1, lastError: undefined };
    await save(j);
    const advance = async (step: DeletionStep) => { j = { ...j, step }; await save(j); onStep?.(step); };
    try {
      if (j.step === 'verify' || j.step === 'tombstone' || j.step === 'data' || j.step === 'auth') {
        assertOwner(uid, j.step);
        // Identity verification on every run until the auth user is gone (also keeps the login "recent").
        if (!verify || (verify.kind === 'password' && !verify.password)) throw new DeletionError('needs-password', j.step, 'verification required');
        try { await backend.reauthenticate(verify); }
        catch (e) {
          const m = String((e as Error)?.message ?? e);
          if (verify.kind === 'google' && /cancel/i.test(m)) throw new DeletionError('cancelled', j.step, 'Google verification cancelled');
          throw new DeletionError('wrong-password', j.step, m);
        }
        if (j.step === 'verify') await advance('tombstone');
      }
      if (j.step === 'tombstone') { assertOwner(uid, 'tombstone'); await backend.writeTombstone(uid); await advance('data'); }
      if (j.step === 'data') {
        assertOwner(uid, 'data');
        for (let round = 0; round < 50; round++) {               // re-list until empty (covers late arrivals)
          const docs = await backend.listAccountDocs(uid);
          if (!docs.length) break;
          await backend.deleteDocs(docs);
        }
        if ((await backend.listAccountDocs(uid)).length) throw new DeletionError('failed', 'data', 'documents remain');
        await advance('auth');
      }
      if (j.step === 'auth') { assertOwner(uid, 'auth'); await backend.deleteAuthUser(); await advance('local'); }
      if (j.step === 'local') { await cleanupLocal(uid); await advance('done'); }
      return j;
    } catch (e) {
      const err = e instanceof DeletionError ? e : new DeletionError('failed', j.step, String((e as Error)?.message ?? e));
      j = { ...j, lastError: `${err.code}: ${err.message}` };
      await save(j);
      throw err;
    }
  }
  return {
    run,
    journal: read,
    /** All unfinished deletions recorded on this device (to resume at start-up or after sign-in). */
    async pending(uids?: string[]): Promise<DeletionJournal[]> {
      const out: DeletionJournal[] = [];
      for (const u of uids ?? await index()) { const j = await read(u); if (j && j.step !== 'done') out.push(j); }
      return out;
    },
    /** After 'done' the journal is kept only as a short receipt; this clears it. */
    clear: drop,
    /** Only before anything irreversible happened (still at 'verify'): the learner may cancel. */
    async cancel(uid: string): Promise<boolean> {
      const j = await read(uid);
      if (!j || j.step !== 'verify') return false;
      await drop(uid); return true;
    },
  };
}
export type AccountDeletion = ReturnType<typeof accountDeletion>;

export const DELETION_STEP_AR: Record<DeletionStep, string> = {
  verify: 'التحقق من هويتك', tombstone: 'إيقاف الحفظ في الحساب', data: 'حذف بيانات الحساب',
  auth: 'حذف الحساب نفسه', local: 'حذف النسخ المحفوظة على هذا الجهاز', done: 'اكتمل الحذف',
};
