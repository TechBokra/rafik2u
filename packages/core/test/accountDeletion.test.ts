import { describe, expect, it } from 'vitest';
import { accountDeletion, DeletionError, memoryKV, type DeletionBackend } from '../src';

/** A fake server with the same semantics as the rules: deletes only after the tombstone; per-account docs. */
function fakeServer() {
  const docs = new Map<string, Set<string>>([['A', new Set(['plan/active', 'pages/604', 'surahs/114', 'days/2026-12-10', 'sessions/s1'])], ['B', new Set(['plan/active', 'pages/1'])]]);
  const tomb = new Set<string>(); const authUsers = new Set(['A', 'B']);
  const ctl = { signedIn: 'A' as string | null, password: 'pw', failDeleteAfter: -1, failAuth: 0, deleted: 0, googleCancels: false };
  const backend: DeletionBackend = {
    currentUid: () => ctl.signedIn,
    async reauthenticate(p) { if (p.kind === 'google') { if (ctl.googleCancels) throw new Error('cancelled by user'); return; } if (p.password !== ctl.password) throw new Error('auth/wrong-password'); },
    async writeTombstone(uid) { if (uid !== ctl.signedIn) throw new Error('permission-denied'); tomb.add(uid); },
    async listAccountDocs(uid) { return [...(docs.get(uid) ?? [])].map(d => `users/${uid}/${d}`); },
    async deleteDocs(paths) {
      for (const p of paths) {
        const [, uid, ...rest] = p.split('/');
        if (uid !== ctl.signedIn || !tomb.has(uid)) throw new Error('permission-denied');
        if (ctl.failDeleteAfter >= 0 && ctl.deleted >= ctl.failDeleteAfter) { ctl.failDeleteAfter = -1; throw new Error('network'); }
        docs.get(uid)!.delete(rest.join('/')); ctl.deleted++;
      }
    },
    async deleteAuthUser() { if (ctl.failAuth > 0) { ctl.failAuth--; throw new Error('auth/requires-recent-login'); } authUsers.delete(ctl.signedIn!); },
  };
  return { backend, docs, tomb, authUsers, ctl };
}

describe('account deletion (v0.4.0)', () => {
  it('verifies identity, tombstones, deletes every document, deletes the auth user, then cleans this device', async () => {
    const s = fakeServer(); const kv = memoryKV(); const cleaned: string[] = []; const steps: string[] = [];
    const del = accountDeletion(s.backend, kv, async uid => { cleaned.push(uid); });
    const j = await del.run('A', 'pw', st => steps.push(st));
    expect(j.step).toBe('done');
    expect(steps).toEqual(['tombstone', 'data', 'auth', 'local', 'done']);
    expect(s.docs.get('A')!.size).toBe(0);
    expect(s.authUsers.has('A')).toBe(false);
    expect(cleaned).toEqual(['A']);
    expect(s.docs.get('B')!.size).toBe(2);            // another account untouched
  });

  it('wrong password: nothing is deleted, and the learner can still cancel', async () => {
    const s = fakeServer(); const del = accountDeletion(s.backend, memoryKV(), async () => undefined);
    await expect(del.run('A', 'nope')).rejects.toMatchObject({ code: 'wrong-password', step: 'verify' });
    expect(s.tomb.size).toBe(0); expect(s.docs.get('A')!.size).toBe(5);
    expect(await del.cancel('A')).toBe(true);
  });

  it('refuses to delete an account other than the signed-in one', async () => {
    const s = fakeServer(); const del = accountDeletion(s.backend, memoryKV(), async () => undefined);
    await expect(del.run('B', 'pw')).rejects.toMatchObject({ code: 'wrong-account' });
    s.ctl.signedIn = null;
    await expect(del.run('A', 'pw')).rejects.toMatchObject({ code: 'not-signed-in' });
    expect(s.docs.get('B')!.size).toBe(2); expect(s.tomb.size).toBe(0);
  });

  it('interrupted mid-data (network): the journal resumes from the data step; already-deleted docs are fine', async () => {
    const s = fakeServer(); const kv = memoryKV();
    const del = accountDeletion(s.backend, kv, async () => undefined);
    s.ctl.failDeleteAfter = 2;
    await expect(del.run('A', 'pw')).rejects.toBeInstanceOf(DeletionError);
    expect((await del.journal('A'))!.step).toBe('data');
    expect(await del.cancel('A')).toBe(false);          // irreversible part started: no cancel
    const restarted = accountDeletion(s.backend, kv, async () => undefined);   // app restart
    expect((await restarted.pending()).map(x => x.uid)).toEqual(['A']);
    expect((await restarted.run('A', 'pw')).step).toBe('done');
    expect(s.docs.get('A')!.size).toBe(0); expect(s.authUsers.has('A')).toBe(false);
  });

  it('auth deletion needing a fresh login: data is gone, the step is retried with the password', async () => {
    const s = fakeServer(); const kv = memoryKV(); const del = accountDeletion(s.backend, kv, async () => undefined);
    s.ctl.failAuth = 1;
    await expect(del.run('A', 'pw')).rejects.toMatchObject({ step: 'auth' });
    expect(s.docs.get('A')!.size).toBe(0); expect(s.authUsers.has('A')).toBe(true);
    await expect(del.run('A')).rejects.toMatchObject({ code: 'needs-password' });
    expect((await del.run('A', 'pw')).step).toBe('done');
  });

  it('local cleanup failure after the account is gone is retried without needing the password', async () => {
    const s = fakeServer(); const kv = memoryKV(); let fail = true;
    const del = accountDeletion(s.backend, kv, async () => { if (fail) throw new Error('disk'); });
    await expect(del.run('A', 'pw')).rejects.toMatchObject({ step: 'local' });
    s.ctl.signedIn = null;                               // auth user gone: signed out
    fail = false;
    expect((await del.run('A')).step).toBe('done');
  });

  it('late documents from another device are caught by re-listing (and rules block new writes)', async () => {
    const s = fakeServer(); let added = false;
    const base = s.backend.deleteDocs;
    s.backend.deleteDocs = async p => { await base(p); if (!added) { added = true; s.docs.get('A')!.add('sessions/late'); } };
    const del = accountDeletion(s.backend, memoryKV(), async () => undefined);
    expect((await del.run('A', 'pw')).step).toBe('done');
    expect(s.docs.get('A')!.size).toBe(0);
  });
});

describe('account deletion with Google re-authentication (0.7)', () => {
  it('a cancelled Google picker deletes nothing; a completed one deletes everything', async () => {
    const s = fakeServer(); const del = accountDeletion(s.backend, memoryKV(), async () => undefined);
    s.ctl.googleCancels = true;
    await expect(del.run('A', { kind: 'google' })).rejects.toMatchObject({ code: 'cancelled', step: 'verify' });
    expect(s.docs.get('A')!.size).toBe(5); expect(s.tomb.has('A')).toBe(false);
    s.ctl.googleCancels = false;
    expect((await del.run('A', { kind: 'google' })).step).toBe('done');
    expect(s.docs.get('A')!.size).toBe(0); expect(s.authUsers.has('A')).toBe(false); expect(s.docs.get('B')!.size).toBe(2);
  });
});
