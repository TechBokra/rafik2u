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
import { doc, getDoc, getFirestore, serverTimestamp, setDoc, terminate, updateDoc } from 'firebase/firestore';
import { defaultPlan, localToday, newSessionId, buildDailyTasks, localRepo, memoryKV } from '@rafiq/core';
import { firestoreRepo } from '@rafiq/web-repo';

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

describe.runIf(PHASE === 'android-check' || PHASE === 'android-check-2')('live: Android ↔ web sync', () => {
  const email = process.env.E2E_EMAIL!, password = process.env.E2E_PASSWORD!;
  let W: Awaited<ReturnType<typeof client>>;
  beforeAll(async () => { W = await client('web', email, password); results.account = { email, uid: W.uid }; });

  it.runIf(PHASE === 'android-check')('the session made in the Android app is visible from web; web then changes the plan', async () => {
    const s = await W.repo.load(W.uid);
    expect(s.plan).not.toBeNull();
    expect(s.progress[604]?.origin).toBe('new');
    expect(s.sessions.some(x => x.client === 'android' && x.newPages.includes(604))).toBe(true);
    ok('Android session (page 604, client=android) read from web');
    await W.repo.savePlan(W.uid, { ...s.plan!, newPagesPerDay: 2 });
    ok('web raised the daily target to 2 pages');
  });

  it.runIf(PHASE === 'android-check-2')('the Android app picked up the web change and saved the next page', async () => {
    const s = await W.repo.load(W.uid);
    expect(s.progress[603]?.origin).toBe('new');
    expect(s.sessions.filter(x => x.client === 'android').length).toBeGreaterThanOrEqual(2);
    const day = (await getDoc(doc(W.db, `users/${W.uid}/days/${today}`))).data();
    expect(day?.newDone).toBe(2);
    expect(day?.completed).toBe(true);
    ok('web → Android: after the plan change, Android offered and saved page 603; day newDone=2, completed');
    try { await deleteUser(W.auth.currentUser!); results.cleanup = 'auth user deleted'; } catch (e) { results.cleanup = `auth delete failed: ${code(e)}`; }
  });
});
