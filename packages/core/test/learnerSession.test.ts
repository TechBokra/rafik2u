import { describe, expect, it } from 'vitest';
import {
  buildImport, createLearnerSession, guardedRepo, defaultPlan, localRepo, memoryKV, newSessionId, OwnerChangedError,
  type CloudRepo, type MemorizationPlan,
} from '../src';

const D = '2026-12-10';
const plan = (o: Partial<MemorizationPlan> = {}) => defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6], ...o });
const deferred = <T>() => { let res!: (v: T) => void; const p = new Promise<T>(r => { res = r; }); return { p, res }; };

/** In-memory "cloud": one repo per account, create-only import (same semantics as Firestore + rules). */
function fakeCloud() {
  const accounts = new Map<string, ReturnType<typeof localRepo>>();
  const acc = (uid: string) => { if (!accounts.has(uid)) accounts.set(uid, localRepo(memoryKV(), 'web', `cloud.${uid}`)); return accounts.get(uid)!; };
  const gate: { load?: Promise<void> } = {};
  const cloud: CloudRepo = {
    async load(uid) { if (gate.load) await gate.load; return acc(uid).load(uid); },
    savePlan: (uid, p) => acc(uid).savePlan(uid, p),
    commitSession: (uid, s, t, i, id) => acc(uid).commitSession(uid, s, t, i, id),
    addInventory: (uid, s, p, t) => acc(uid).addInventory(uid, s, p, t),
    async importLocal(uid, local, today) {
      // Create-only: compute what the Firestore batch would create, record it, and apply the plan if missing.
      const im = buildImport(local, await acc(uid).load(uid), today);
      if (im.plan) await acc(uid).savePlan(uid, im.plan);
      imported.set(uid, im);
      return { plan: !!im.plan, pages: im.pages.length, surahs: im.surahs.length };
    },
  };
  const imported = new Map<string, unknown>();
  return { cloud, acc, imported, gate };
}

async function guestWithProgress() {
  const guest = localRepo(memoryKV(), 'web');
  await guest.savePlan('guest', plan());
  await guest.commitSession('guest', await guest.load('guest'), D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 5 }] }, newSessionId());
  return guest;
}

describe('learner session: guest progress and account isolation', () => {
  it('signing in never imports automatically; it offers a preview and waits for confirmation', async () => {
    const guest = await guestWithProgress(); const { cloud, imported } = fakeCloud();
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init();
    await s.setOwner({ kind: 'account', uid: 'A' });
    expect(imported.size).toBe(0);
    expect(s.state.importOffer).toMatchObject({ uid: 'A', surahsToAdd: 1, planWillBeAdded: true, accountHasPlan: false });
    expect(await guest.hasData()).toBe(true);
  });

  it('after a confirmed import the guest space is archived: another account on the same device is offered nothing', async () => {
    const guest = await guestWithProgress(); const { cloud, imported } = fakeCloud();
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init();
    await s.setOwner({ kind: 'account', uid: 'A' });
    expect(await s.confirmImport()).toEqual({ plan: true, pages: 0, surahs: 1 });
    expect(imported.has('A')).toBe(true);
    expect(await guest.hasData()).toBe(false);                // archived + reset
    await s.setOwner({ kind: 'guest' });                      // sign out
    expect(s.snap?.plan).toBeNull();                          // clean guest, A's data not shown
    await s.setOwner({ kind: 'account', uid: 'B' });          // shared device, second person
    expect(s.state.importOffer).toBeNull();
    expect(imported.has('B')).toBe(false);
  });

  it('declining keeps the progress on the device only; nothing reaches the account', async () => {
    const guest = await guestWithProgress(); const { cloud, imported } = fakeCloud();
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    s.declineImport();
    expect(s.state.importOffer).toBeNull();
    expect(imported.size).toBe(0);
    expect(await guest.hasData()).toBe(true);
  });

  it('guest data auto-imported by 0.3.0 stays visible to the guest and is never offered to another account', async () => {
    const guest = await guestWithProgress(); await guest.markImported('A');
    const { cloud } = fakeCloud();
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init();
    expect(await guest.hasData()).toBe(true);                 // 0.3.2: not hidden in an archive
    expect(s.snap?.surahs[114]?.done).toBe(5);
    await s.setOwner({ kind: 'account', uid: 'B' });
    expect(s.state.importOffer).toBeNull();
  });
  it('a preview made for one account cannot be applied to another', async () => {
    const guest = await guestWithProgress(); const { cloud, imported } = fakeCloud();
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    await s.setOwner({ kind: 'account', uid: 'B' });           // switch before confirming
    // B gets its own fresh offer; A's offer is gone.
    expect(s.state.importOffer?.uid).toBe('B');
    await s.setOwner({ kind: 'guest' });
    await expect(s.confirmImport()).rejects.toBeInstanceOf(OwnerChangedError);
    expect(imported.size).toBe(0);
  });

  it('stale loads from a previous account are discarded (concurrent sign-in / switch)', async () => {
    const guest = localRepo(memoryKV(), 'web'); const { cloud, acc, gate } = fakeCloud();
    await acc('A').savePlan('A', plan({ newAyahsPerDay: 3 }));
    await acc('B').savePlan('B', plan({ newAyahsPerDay: 7 }));
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init();
    const slow = deferred<void>(); gate.load = slow.p;
    const signInA = s.setOwner({ kind: 'account', uid: 'A' });   // A's load is blocked
    gate.load = undefined;
    await s.setOwner({ kind: 'account', uid: 'B' });              // B loads immediately
    slow.res();
    await signInA;                                                 // A's late result arrives
    expect(s.state.owner).toEqual({ kind: 'account', uid: 'B' });
    expect(s.snap?.plan?.newAyahsPerDay).toBe(7);                  // never A's data
  });

  it('saves are refused while the screen data is not the current owner\'s', async () => {
    const guest = await guestWithProgress(); const { cloud, gate } = fakeCloud();
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init();
    const slow = deferred<void>(); gate.load = slow.p;
    const p = s.setOwner({ kind: 'account', uid: 'A' });
    // Data on screen is no longer valid (owner switched, account not loaded yet).
    expect(s.snap).toBeNull();
    await expect(s.commitSession({ memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 6, to: 6 }] }, newSessionId())).rejects.toBeInstanceOf(OwnerChangedError);
    await expect(s.savePlan(plan())).rejects.toBeInstanceOf(OwnerChangedError);
    slow.res(); await p;
  });

  it('sign-out returns to the device guest and hides the account data immediately', async () => {
    const guest = localRepo(memoryKV(), 'web'); const { cloud, acc } = fakeCloud();
    await acc('A').savePlan('A', plan());
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    expect(s.snap?.plan).not.toBeNull();
    const out = s.setOwner({ kind: 'guest' });
    expect(s.snap).toBeNull();                                     // cleared synchronously
    await out;
    expect(s.snap?.plan).toBeNull();
  });

  it('when the account already has progress, the preview says what is kept and nothing is overwritten', async () => {
    const guest = await guestWithProgress(); const { cloud, acc } = fakeCloud();
    await acc('A').savePlan('A', plan({ newAyahsPerDay: 3 }));
    await acc('A').commitSession('A', await acc('A').load('A'), D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 3 }] }, newSessionId());
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    // An-Nas exists in the account → kept; plan exists → kept; nothing new → no offer at all.
    expect(s.state.importOffer).toBeNull();
  });

  it('the screen repo facade refuses writes addressed to a previous owner', async () => {
    const guest = localRepo(memoryKV(), 'web'); const { cloud, acc } = fakeCloud();
    const s = createLearnerSession({ guest, cloud, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    const repo = guardedRepo(s);
    await s.setOwner({ kind: 'account', uid: 'B' });
    await expect(repo.savePlan('A', plan())).rejects.toBeInstanceOf(OwnerChangedError);   // a screen still holding A's uid
    expect((await acc('A').load('A')).plan).toBeNull();
    await repo.savePlan('B', plan());
    expect((await acc('B').load('B')).plan).not.toBeNull();
  });
});
