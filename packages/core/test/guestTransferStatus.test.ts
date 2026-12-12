import { describe, expect, it } from 'vitest';
import { buildImport, createLearnerSession, defaultPlan, localRepo, memoryKV, newSessionId, type CloudRepo, type MemorizationPlan } from '../src';

// RAFIQ-14 C (Omar test 12: "the transfer option isn't there, or I can't find it").
// Every outcome of the guest-progress check must be visible to the screen; nothing is transferred silently.
const D = '2026-12-11';
const plan = (o: Partial<MemorizationPlan> = {}) => defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6], ...o });

function cloudOf(opts: { failLoad?: boolean } = {}) {
  const accounts = new Map<string, ReturnType<typeof localRepo>>();
  const acc = (uid: string) => { if (!accounts.has(uid)) accounts.set(uid, localRepo(memoryKV(), 'web', `cloud.${uid}`)); return accounts.get(uid)!; };
  const calls = { imports: 0 };
  const cloud: CloudRepo = {
    async load(uid) { if (opts.failLoad) throw new Error('offline'); return acc(uid).load(uid); },
    savePlan: (uid, p) => acc(uid).savePlan(uid, p),
    commitSession: (uid, s, t, i, id) => acc(uid).commitSession(uid, s, t, i, id),
    addInventory: (uid, s, p, t) => acc(uid).addInventory(uid, s, p, t),
    async importLocal(uid, local, today) {
      calls.imports++;
      const im = buildImport(local, await acc(uid).load(uid), today);
      if (im.plan) await acc(uid).savePlan(uid, im.plan);
      for (const x of im.surahs) {
        const s = await acc(uid).load(uid);
        await acc(uid).commitSession(uid, s, today, { memorized: [], ratings: {}, ayahs: [{ surah: x.surah, from: 1, to: x.done }] }, newSessionId());
      }
      return { plan: !!im.plan, pages: im.pages.length, surahs: im.surahs.length };
    },
  };
  return { cloud, acc, calls };
}
async function guestWith(to = 3) {
  const g = localRepo(memoryKV(), 'android');
  await g.savePlan('guest', plan());
  await g.commitSession('guest', await g.load('guest'), D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to }] }, newSessionId());
  return g;
}

describe('guest transfer status (RAFIQ-14 C)', () => {
  it('guest progress → an explicit offer; nothing moves before consent', async () => {
    const guest = await guestWith(); const { cloud, calls } = cloudOf();
    const s = createLearnerSession({ guest, cloud, today: () => D }); await s.init();
    await s.setOwner({ kind: 'account', uid: 'G' });
    expect(s.state.guestStatus).toEqual({ kind: 'offer', uid: 'G' });
    expect(s.state.importOffer).toMatchObject({ surahsToAdd: 1 });
    expect(calls.imports).toBe(0);
  });

  it('account already holds the same progress → "already in account", not silence', async () => {
    const guest = await guestWith(); const { cloud, acc } = cloudOf();
    await acc('G').savePlan('G', plan());
    await acc('G').commitSession('G', await acc('G').load('G'), D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 3 }] }, newSessionId());
    const s = createLearnerSession({ guest, cloud, today: () => D }); await s.init();
    await s.setOwner({ kind: 'account', uid: 'G' });
    expect(s.state.importOffer).toBeNull();
    expect(s.state.guestStatus).toEqual({ kind: 'already-in-account', uid: 'G', hash: expect.any(String) });
  });

  it('a failed check (offline) is reported and can be retried', async () => {
    const guest = await guestWith(); const c = cloudOf({ failLoad: true });
    const s = createLearnerSession({ guest, cloud: c.cloud, today: () => D }); await s.init();
    await s.setOwner({ kind: 'account', uid: 'G' }).catch(() => undefined);
    expect(s.state.guestStatus).toEqual({ kind: 'check-failed', uid: 'G' });
  });

  it('declining keeps the progress on the device and the offer can be brought back', async () => {
    const guest = await guestWith(); const { cloud } = cloudOf();
    const s = createLearnerSession({ guest, cloud, today: () => D }); await s.init();
    await s.setOwner({ kind: 'account', uid: 'G' });
    s.declineImport();
    expect(s.state.guestStatus).toEqual({ kind: 'declined', uid: 'G' });
    expect(await guest.hasData()).toBe(true);
    await s.checkGuestProgress();
    expect(s.state.guestStatus).toEqual({ kind: 'offer', uid: 'G' });
  });

  it('transfer completes once: no duplicate progress, guest space emptied, status cleared', async () => {
    const guest = await guestWith(); const { cloud, acc } = cloudOf();
    const s = createLearnerSession({ guest, cloud, today: () => D }); await s.init();
    await s.setOwner({ kind: 'account', uid: 'G' });
    expect(await s.confirmImport()).toMatchObject({ surahs: 1 });
    expect((await acc('G').load('G')).surahs[114].done).toBe(3);
    expect(s.state.guestStatus).toBeNull();
    await s.checkGuestProgress();                               // nothing left to offer
    expect(s.state.importOffer).toBeNull();
    expect(await guest.hasData()).toBe(false);
  });

  it('progress claimed by an interrupted transfer to another account is never offered to this one', async () => {
    const guest = await guestWith(); const { cloud } = cloudOf();
    await guest.setImportState({ to: 'OTHER', phase: 'started', hash: 'x', at: D });
    const s = createLearnerSession({ guest, cloud, today: () => D }); await s.init();
    await s.setOwner({ kind: 'account', uid: 'G' });
    expect(s.state.importOffer).toBeNull();
    expect(s.state.guestStatus).toEqual({ kind: 'claimed-by-other', uid: 'G' });
  });

  it('switching account clears the previous account status (no cross-account leakage)', async () => {
    const guest = await guestWith(); const { cloud } = cloudOf();
    const s = createLearnerSession({ guest, cloud, today: () => D }); await s.init();
    await s.setOwner({ kind: 'account', uid: 'G' });
    await s.setOwner({ kind: 'account', uid: 'H' });
    expect(s.state.guestStatus?.uid).toBe('H');
    expect(s.state.importOffer?.uid).toBe('H');
  });
});
