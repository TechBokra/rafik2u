/**
 * LIVE end-to-end tests against the development project (rafiq-dev-techbokra). Synthetic accounts only.
 * Uses the exact repository code shipped in the web portal (packages/web-shared/src/studentRepo.ts).
 *
 * E2E_PHASE:
 *   web             two web clients: sync, stale snapshot, retry/duplicate, inventory, live rules
 *   android-check   (after the Android emulator flow) verify the Android session is visible from web,
 *                   then change the plan from web so the second Android flow can observe it
 *   android-check-2 verify the second Android session (made after the web change)
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { createUserWithEmailAndPassword, deleteUser, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { disableNetwork, doc, enableNetwork, getDoc, getFirestore, serverTimestamp, setDoc, terminate, updateDoc } from 'firebase/firestore';
import { accountDeletion, memoryKV as kvMem, outboxRepo, addDaysToIsoDate, createLearnerSession, defaultPlan, localToday, newSessionId, buildDailyTasks, localRepo, memoryKV } from '@rafiq/core';
import { firestoreRepo } from '@rafiq/web-repo';
import { firebaseDeletionBackend } from '@rafiq/web-deletion';

const cfg = JSON.parse(readFileSync(new URL('../config/firebase-dev.json', import.meta.url), 'utf8'));
if (!/^rafiq-dev[a-z0-9-]*$/.test(cfg.projectId) || cfg.projectId.includes('prod')) throw new Error('Refusing: not a dev project');
const PHASE = process.env.E2E_PHASE ?? 'web';
const today = localToday();
const results: Record<string, unknown> = { project: cfg.projectId, phase: PHASE, date: today, checks: [] as string[] };
const ok = (name: string) => (results.checks as string[]).push(`✔ ${name}`);
const apps: FirebaseApp[] = [];

async function client(name: string, email: string, password: string, create = false) {
  const app = initializeApp(cfg.web, `${name}-${Date.now()}`);
  apps.push(app);
  const auth = getAuth(app);
  const cred = create ? await createUserWithEmailAndPassword(auth, email, password) : await signInWithEmailAndPassword(auth, email, password);
  const db = getFirestore(app);
  return { app, auth, db, uid: cred.user.uid, repo: firestoreRepo(db) };
}
const rand = () => Math.random().toString(36).slice(2, 10);
const code = (e: unknown) => (e as { code?: string })?.code ?? (e as Error)?.message;

afterAll(async () => {
  writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify(results, null, 2));
  for (const a of apps) { try { await terminate(getFirestore(a)); await deleteApp(a); } catch { /* ignore */ } }
});

describe.runIf(PHASE === 'web')('live: web ↔ web sync, concurrency and rules', () => {
  const email = `rafiq.e2e.${Date.now()}.${rand()}@example.com`;
  const password = `E2e-${rand()}${rand()}`;
  let A: Awaited<ReturnType<typeof client>>, B: Awaited<ReturnType<typeof client>>;
  beforeAll(async () => {
    A = await client('deviceA', email, password, true);
    B = await client('deviceB', email, password);
    results.account = { email, uid: A.uid };
    await setDoc(doc(A.db, 'users', A.uid), { displayName: 'QA e2e (synthetic)', createdAt: serverTimestamp() });
  });
  afterAll(async () => { try { if (A?.auth.currentUser) await deleteUser(A.auth.currentUser); results.cleanup = 'auth user deleted'; } catch (e) { results.cleanup = `auth delete failed: ${code(e)}`; } });

  it('device A creates a plan; device B sees it', async () => {
    const plan = defaultPlan(today, { studyDays: [0, 1, 2, 3, 4, 5, 6], scope: { fromPage: 600, toPage: 604 }, direction: 'backward', newPagesPerDay: 1 });
    await A.repo.savePlan(A.uid, plan);
    const snapB = await B.repo.load(B.uid);
    expect(snapB.plan?.scope).toEqual({ fromPage: 600, toPage: 604 });
    ok('plan created on device A is read on device B');
  });

  it('daily target is respected live: after completing, no extra new page', async () => {
    const snap = await A.repo.load(A.uid);
    const t = buildDailyTasks(snap.plan!, snap.progress, today);
    expect(t.newPages).toEqual([604]);
    const sid = newSessionId();
    const r = await A.repo.commitSession(A.uid, snap, today, { memorized: [604], ratings: {} }, sid);
    expect(r.duplicate).toBe(false);
    expect(r.writes!.day.completed).toBe(true);
    const after = await B.repo.load(B.uid);
    expect(after.progress[604]?.origin).toBe('new');
    expect(buildDailyTasks(after.plan!, after.progress, today).newPages).toEqual([]);
    ok('session saved on A (page 604) is visible on B; no extra mandatory page generated');

    // Retry with the same id (e.g. network timeout on A): recognised as duplicate, nothing double-counted.
    const again = await A.repo.commitSession(A.uid, snap, today, { memorized: [604], ratings: {} }, sid);
    expect(again.duplicate).toBe(true);
    const day = (await getDoc(doc(A.db, `users/${A.uid}/days/${today}`))).data();
    expect(day?.newDone).toBe(1);
    ok('retry with the same session id is a no-op (duplicate=true, newDone stays 1)');
  });

  it('a stale snapshot on device B cannot double-memorize', async () => {
    // B builds from a snapshot taken BEFORE A's session (empty progress) and tries to save page 604 again.
    const stale = { ...(await B.repo.load(B.uid)), progress: {} };
    await expect(B.repo.commitSession(B.uid, stale, today, { memorized: [604], ratings: {} }, newSessionId())).rejects.toThrow();
    const day = (await getDoc(doc(B.db, `users/${B.uid}/days/${today}`))).data();
    expect(day?.newDone).toBe(1);
    ok('stale snapshot on B is rejected by the transaction (fresh read), counters unchanged');
  });

  it('initial inventory is written and synced, without flooding today', async () => {
    const snap = await B.repo.load(B.uid);
    const n = await B.repo.addInventory(B.uid, snap, [582, 583, 584, 604], today);
    expect(n).toBe(3);   // 604 already memorized → skipped
    const s2 = await A.repo.load(A.uid);
    expect([582, 583, 584].every(p => s2.progress[p]?.origin === 'inventory')).toBe(true);
    expect(buildDailyTasks(s2.plan!, s2.progress, today).farReview).toEqual([]);
    ok('inventory (3 pages) from B synced to A; scheduled from tomorrow, nothing added to today');
  });

  it('live rules reject forged and cross-user writes', async () => {
    const forged = { page: 1, stage: 5, memorizedAt: today, nextReview: '2099-01-01', lastReviewed: today, reviews: 0, lapses: 0, origin: 'new', lastSessionId: null, updatedAt: serverTimestamp() };
    await expect(setDoc(doc(A.db, `users/${A.uid}/pages/1`), forged)).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(A.db, `users/${A.uid}/sessions/${newSessionId()}`), { date: today, kind: 'daily', newPages: [], ratings: { 1: 'good' }, client: 'web', assessment: 'self', createdAt: serverTimestamp() })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(A.db, 'users', A.uid), { role: 'teacher' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(getDoc(doc(A.db, 'users/some-other-user/pages/1'))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(A.db, `users/${A.uid}/sessions/${newSessionId()}`), { date: today, kind: 'daily', newPages: [600], ratings: {}, client: 'web', assessment: 'teacher', createdAt: serverTimestamp() })).rejects.toMatchObject({ code: 'permission-denied' });
    ok('live rules deny: forged page, orphan session, self-assigned role, cross-user read, student-written teacher assessment');
  });
});

describe.runIf(PHASE === 'web')('live: ayah-based targets and guest → account import', () => {
  const email = `rafiq.e2e.ayah.${Date.now()}.${rand()}@example.com`;
  const password = `E2e-${rand()}${rand()}`;
  let A: Awaited<ReturnType<typeof client>>, B: Awaited<ReturnType<typeof client>>;
  beforeAll(async () => {
    // 1. A guest on this device memorizes An-Nas 1–4 (local only, no network).
    const guest = localRepo(memoryKV());
    const gplan = defaultPlan(today, { unit: 'ayah', newAyahsPerDay: 4, studyDays: [0, 1, 2, 3, 4, 5, 6] });
    await guest.savePlan('guest', gplan);
    await guest.commitSession('guest', await guest.load('guest'), today, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 4 }] }, newSessionId());
    // 2. The guest creates an account; the local progress is imported create-only.
    A = await client('ayahA', email, password, true);
    B = await client('ayahB', email, password);
    await setDoc(doc(A.db, 'users', A.uid), { displayName: 'QA e2e ayah (synthetic)', createdAt: serverTimestamp() });
    const r = await A.repo.importLocal(A.uid, await guest.load('guest'), today);
    results.ayahImport = r;
  });
  afterAll(async () => { try { if (A?.auth.currentUser) await deleteUser(A.auth.currentUser); } catch { /* */ } });

  it('guest progress is imported into the new account and visible on another device', async () => {
    const s = await B.repo.load(B.uid);
    expect(s.plan?.unit).toBe('ayah');
    expect(s.surahs[114]?.done).toBe(4);
    ok('guest → account import: plan (ayah mode) + An-Nas 1–4 created in the cloud and read on device B');
  });
  it('a second import never overwrites the cloud', async () => {
    const r = await A.repo.importLocal(A.uid, { plan: defaultPlan(today), progress: {}, surahs: { 114: { surah: 114, done: 1, startedOn: today, updatedOn: today, todayStart: 0, completedOn: null } } }, today);
    expect(r).toEqual({ plan: false, pages: 0, surahs: 0 });
    expect((await B.repo.load(B.uid)).surahs[114].done).toBe(4);
    ok('re-import is a no-op: cloud plan and surah progress unchanged');
  });
  it('ayah session on B continues the surah; A sees it; daily target holds', async () => {
    const s = await B.repo.load(B.uid);
    const t = buildDailyTasks(s.plan!, s.progress, today, s.surahs);
    expect(t.newAyahs).toEqual([]); // imported work counts toward today? no: import keeps todayStart, so 4/4 done today
    const plan5 = { ...s.plan!, newAyahsPerDay: 8 };
    await B.repo.savePlan(B.uid, plan5);
    const s2 = await B.repo.load(B.uid);
    const t2 = buildDailyTasks(s2.plan!, s2.progress, today, s2.surahs);
    expect(t2.newAyahs[0]).toEqual({ surah: 114, from: 5, to: 6 });
    const w = await B.repo.commitSession(B.uid, s2, today, { memorized: [], ratings: {}, ayahs: t2.newAyahs }, newSessionId());
    expect(w.duplicate).toBe(false);
    const sa = await A.repo.load(A.uid);
    expect(sa.surahs[114]).toMatchObject({ done: 6, completedOn: today });
    expect(sa.surahs[113]?.done).toBe(2);
    expect(buildDailyTasks(sa.plan!, sa.progress, today, sa.surahs).newAyahs).toEqual([]);
    ok('ayah session on B (An-Nas 5–6 + Al-Falaq 1–2) seen on A; An-Nas completed; no extra ayahs today');
  });
});

describe.runIf(PHASE === 'web')('live 0.3.1: shared device — explicit import, account isolation, ayah-level revision', () => {
  const mk = () => ({ email: `rafiq.e2e.iso.${Date.now()}.${rand()}@example.com`, password: `E2e-${rand()}${rand()}` });
  const X = mk(), Y = mk();
  let cx: Awaited<ReturnType<typeof client>>, cy: Awaited<ReturnType<typeof client>>;
  const yesterday = addDaysToIsoDate(today, -1);
  const guest = localRepo(memoryKV(), 'web');
  beforeAll(async () => {
    // One shared device: yesterday a guest memorized all of An-Nas (6 ayahs; page 604 not complete) without an account.
    await guest.savePlan('guest', defaultPlan(yesterday, { unit: 'ayah', newAyahsPerDay: 6, studyDays: [0, 1, 2, 3, 4, 5, 6] }));
    await guest.commitSession('guest', await guest.load('guest'), yesterday, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 6 }] }, newSessionId());
    cx = await client('isoX', X.email, X.password, true);
    cy = await client('isoY', Y.email, Y.password, true);
  });
  afterAll(async () => { for (const c of [cx, cy]) { try { if (c?.auth.currentUser) await deleteUser(c.auth.currentUser); } catch { /* */ } } });

  it('signing in offers the guest progress but writes nothing until confirmed', async () => {
    const s = createLearnerSession({ guest, cloud: cx.repo, today: () => today });
    await s.init();
    await s.setOwner({ kind: 'account', uid: cx.uid });
    expect(s.state.importOffer).toMatchObject({ uid: cx.uid, surahsToAdd: 1, planWillBeAdded: true });
    const before = await cx.repo.load(cx.uid);
    expect(before.plan).toBeNull();
    expect(before.surahs).toEqual({});
    await s.confirmImport();
    const after = await cx.repo.load(cx.uid);
    expect(after.surahs[114]?.done).toBe(6);
    expect(await guest.hasData()).toBe(false);
    results.isolationImport = s.state.lastImport;
    ok('0.3.1 import: offered on sign-in, nothing written before confirmation, created on confirm, guest space archived');
  });
  it('a second account on the same device is offered nothing and sees none of the first account', async () => {
    const s = createLearnerSession({ guest, cloud: cy.repo, today: () => today });
    await s.init();
    await s.setOwner({ kind: 'account', uid: cy.uid });
    expect(s.state.importOffer).toBeNull();
    expect(s.snap?.plan).toBeNull();
    expect(s.snap?.surahs).toEqual({});
    await expect(getDoc(doc(cy.db, `users/${cx.uid}/surahs/114`))).rejects.toMatchObject({ code: 'permission-denied' });
    ok('0.3.1 shared device: account Y gets no offer, no data from X; cross-account read denied by live rules');
  });
  it('ayah-level revision: the completed short surah is due and its review is accepted by the live rules', async () => {
    const s = await cx.repo.load(cx.uid);
    const t = buildDailyTasks(s.plan!, s.progress, today, s.surahs);
    expect(t.surahReview).toMatchObject([{ surah: 114, from: 1, to: 6, near: true }]);
    const w = await cx.repo.commitSession(cx.uid, s, today, { memorized: [], ratings: {}, surahRatings: { 114: 'good' } }, newSessionId());
    expect(w.duplicate).toBe(false);
    const s2 = await cx.repo.load(cx.uid);
    expect(s2.surahs[114]).toMatchObject({ done: 6, review: { rCount: 1, rLast: today } });
    expect(buildDailyTasks(s2.plan!, s2.progress, today, s2.surahs).surahReview).toEqual([]);
    // A forged schedule (skipping ahead) is refused.
    await expect(updateDoc(doc(cx.db, `users/${cx.uid}/surahs/114`), { review: { rStage: 6, rNext: '2099-01-01', rLast: today, rCount: 9, rLapses: 0 } })).rejects.toMatchObject({ code: 'permission-denied' });
    ok('0.3.1 ayah revision live: An-Nas (page 604 incomplete) reviewed by surah; schedule saved; forged schedule denied');
  });
});

describe.runIf(PHASE === 'web' || PHASE === 'outbox' || PHASE === 'branch')('live v0.4.0: offline sessions with an account (real Firestore, network disabled)', () => {
  const email = `rafiq.e2e.offline.${Date.now()}.${rand()}@example.com`, password = `E2e-${rand()}${rand()}`;
  const email2 = `rafiq.e2e.offline2.${Date.now()}.${rand()}@example.com`;
  let A: Awaited<ReturnType<typeof client>>, C: Awaited<ReturnType<typeof client>>;
  const deviceKV = kvMem();
  const yesterday = addDaysToIsoDate(today, -1);
  beforeAll(async () => {
    A = await client('offline', email, password, true);
    await setDoc(doc(A.db, 'users', A.uid), { displayName: 'QA e2e offline (synthetic)', createdAt: serverTimestamp() });
    await A.repo.savePlan(A.uid, defaultPlan(addDaysToIsoDate(today, -7), { unit: 'ayah', newAyahsPerDay: 3, studyDays: [0, 1, 2, 3, 4, 5, 6] }));
    C = await client('offline2', email2, password, true);
    await setDoc(doc(C.db, 'users', C.uid), { displayName: 'QA e2e offline 2 (synthetic)', createdAt: serverTimestamp() });
    await C.repo.savePlan(C.uid, defaultPlan(addDaysToIsoDate(today, -7), { unit: 'ayah', newAyahsPerDay: 3, studyDays: [0, 1, 2, 3, 4, 5, 6] }));
  });
  afterAll(async () => {
    for (const c of [A, C]) { try { await enableNetwork(c.db); if (c?.auth.currentUser) await deleteUser(c.auth.currentUser); } catch { /* */ } }
  });

  it('offline across two days: sessions are stored on the device, then replayed with their original dates and accepted by the live rules', async () => {
    const ob = outboxRepo(A.repo, deviceKV, { timeoutMs: 8000 });
    await ob.load(A.uid);                                    // online: caches the account state on the device
    await disableNetwork(A.db);
    const ids: string[] = [];
    for (const d of [yesterday, today]) {
      const snap = await ob.load(A.uid);
      const seg = buildDailyTasks(snap.plan!, snap.progress, d, snap.surahs).newAyahs[0];
      const id = newSessionId(); ids.push(id);
      const r = await ob.commitSession(A.uid, snap, d, { memorized: [], ratings: {}, ayahs: [seg] }, id);
      expect(r.queued).toBe(true);
    }
    expect((await ob.items(A.uid)).map(x => x.status)).toEqual(['pending', 'pending']);
    expect((await ob.load(A.uid)).surahs[114]?.done).toBe(6);  // progress visible while offline
    await enableNetwork(A.db);
    const rep = await ob.flush(A.uid);
    expect(rep.committed).toEqual(ids);
    expect(await ob.items(A.uid)).toEqual([]);
    const fresh = await A.repo.load(A.uid);
    expect(fresh.sessions.filter(s => ids.includes(s.id)).map(s => s.date).sort()).toEqual([yesterday, today].sort());
    expect(fresh.surahs[114]).toMatchObject({ done: 6 });
    results.offlineOutbox = rep;
    ok('v0.4.0 offline: 2 sessions over 2 days stored durably, replayed in order with original dates, accepted by live rules');
  });
  it('a replay conflict is kept on the device, never dropped', async () => {
    const ob = outboxRepo(C.repo, kvMem(), { timeoutMs: 8000 });
    const stale = await ob.load(C.uid);
    const seg = buildDailyTasks(stale.plan!, stale.progress, today, stale.surahs).newAyahs[0];
    // Another device saves today's ayahs first …
    await C.repo.commitSession(C.uid, await C.repo.load(C.uid), today, { memorized: [], ratings: {}, ayahs: [seg] }, newSessionId());
    // … while this device, offline, did the same from its stale view.
    await disableNetwork(C.db);
    expect((await ob.commitSession(C.uid, stale, today, { memorized: [], ratings: {}, ayahs: [seg] }, newSessionId())).queued).toBe(true);
    await enableNetwork(C.db);
    for (let i = 0; i < 3; i++) await ob.flush(C.uid);
    const items = await ob.items(C.uid);
    expect(items).toHaveLength(1);
    expect(items[0].status).toBe('conflict');
    ok('v0.4.0 offline: a conflicting replay is kept as a conflict (repeated syncs never drop it)');
  });
});

describe.runIf(PHASE === 'web' || PHASE === 'deletion' || PHASE === 'branch')('live: account deletion (real auth + Firestore, deployed rules)', () => {
  const email = `rafiq.e2e.delete.${Date.now()}.${rand()}@example.com`, password = `E2e-${rand()}${rand()}`;
  let A: Awaited<ReturnType<typeof client>>, A2: Awaited<ReturnType<typeof client>>, X: Awaited<ReturnType<typeof client>>;
  beforeAll(async () => {
    A = await client('del', email, password, true);
    await setDoc(doc(A.db, 'users', A.uid), { displayName: 'QA e2e delete (synthetic)', createdAt: serverTimestamp() });
    await A.repo.savePlan(A.uid, defaultPlan(addDaysToIsoDate(today, -3), { unit: 'ayah', newAyahsPerDay: 3, studyDays: [0, 1, 2, 3, 4, 5, 6] }));
    const s = await A.repo.load(A.uid);
    await A.repo.commitSession(A.uid, s, today, { memorized: [], ratings: {}, ayahs: [buildDailyTasks(s.plan!, s.progress, today, s.surahs).newAyahs[0]] }, newSessionId());
    A2 = await client('del-2nd-device', email, password);                 // the same account on a second device
    X = await client('del-other', `rafiq.e2e.keep.${Date.now()}.${rand()}@example.com`, password, true);
    await X.repo.savePlan(X.uid, defaultPlan(today, {}));
  });
  afterAll(async () => { try { if (X?.auth.currentUser) await deleteUser(X.auth.currentUser); } catch { /* */ } });

  it('wrong password deletes nothing; another account cannot be targeted', async () => {
    const cleaned: string[] = [];
    const del = accountDeletion(firebaseDeletionBackend(A.auth, A.db), kvMem(), async u => { cleaned.push(u); });
    await expect(del.run(A.uid, 'wrong-password-1')).rejects.toMatchObject({ code: 'wrong-password' });
    await expect(del.run(X.uid, password)).rejects.toMatchObject({ code: 'wrong-account' });
    expect((await A.repo.load(A.uid)).sessions.length).toBe(1);
    expect(cleaned).toEqual([]);
    ok('deletion: wrong password and cross-account attempts change nothing');
  });

  it('verified deletion removes every document and the auth user; a second device is frozen out', async () => {
    const steps: string[] = []; const cleaned: string[] = [];
    const del = accountDeletion(firebaseDeletionBackend(A.auth, A.db), kvMem(), async u => { cleaned.push(u); });
    // Interrupt after the tombstone, then resume (as after an app restart).
    const backend = firebaseDeletionBackend(A.auth, A.db);
    const interrupted = accountDeletion({ ...backend, deleteDocs: async () => { throw new Error('network'); } }, kvMem(), async () => undefined);
    await expect(interrupted.run(A.uid, password)).rejects.toMatchObject({ step: 'data' });
    // The account is now frozen: the second device can no longer write.
    const s2 = await A2.repo.load(A2.uid);
    expect(code(await A2.repo.savePlan(A2.uid, { ...s2.plan!, newAyahsPerDay: 4 }).catch(e => e))).toBe('permission-denied');
    const j = await del.run(A.uid, password, st => steps.push(st));
    expect(j.step).toBe('done');
    expect(steps).toContain('auth');
    expect(cleaned).toEqual([A.uid]);
    await expect(signInWithEmailAndPassword(getAuth(initializeApp(cfg.web, `del-check-${Date.now()}`)), email, password)).rejects.toMatchObject({ code: expect.stringMatching(/invalid-credential|user-not-found/) });
    // The other account is untouched.
    expect((await X.repo.load(X.uid)).plan).not.toBeNull();
    results.deletion = { steps };
    ok('deletion: tombstone froze the second device; resumed after interruption; all data + auth user deleted; other account intact');
  });
});

describe.runIf(PHASE === 'android-check' || PHASE === 'android-check-2')('live: Android ↔ web sync (v0.3)', () => {
  const email = process.env.E2E_EMAIL!, password = process.env.E2E_PASSWORD!;
  let W: Awaited<ReturnType<typeof client>>;
  beforeAll(async () => { W = await client('web', email, password); results.account = { email, uid: W.uid }; });

  it.runIf(PHASE === 'android-check')('guest progress made in the Android app was imported; web raises the target', async () => {
    const s = await W.repo.load(W.uid);
    expect(s.plan?.unit).toBe('ayah');
    expect(s.surahs[114]?.done).toBe(5);
    ok('Android guest session (An-Nas 1–5) imported into the new account and read from web');
    await W.repo.savePlan(W.uid, { ...s.plan!, newAyahsPerDay: 8 });
    ok('web raised the daily target to 8 ayahs');
  });

  it.runIf(PHASE === 'android-check-2')('the Android app continued the surah after the web change', async () => {
    const s = await W.repo.load(W.uid);
    expect(s.surahs[114]).toMatchObject({ done: 6, completedOn: today });
    expect(s.surahs[113]?.done).toBe(2);
    expect(s.sessions.filter(x => x.client === 'android').length).toBe(2);
    const day = (await getDoc(doc(W.db, `users/${W.uid}/days/${today}`))).data();
    expect(day?.newAyahsDone).toBe(3);
    ok('web → Android: app offered An-Nas 6 then Al-Falaq 1–2; both saved (client=android); An-Nas complete');
    try { await deleteUser(W.auth.currentUser!); results.cleanup = 'auth user deleted'; } catch (e) { results.cleanup = `auth delete failed: ${code(e)}`; }
  });
});
