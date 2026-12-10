// Authorization tests for the student-journey collections. Run on the emulator via `npm run verify`.
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let env;
before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Refusing to run without Firestore emulator');
  env = await initializeTestEnvironment({ projectId: 'demo-rafiq-student', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
beforeEach(async () => { await env.clearFirestore(); });
after(async () => { await env?.cleanup(); });

const A = 'student-a', B = 'student-b';
const db = (uid, claims) => uid ? env.authenticatedContext(uid, claims).firestore() : env.unauthenticatedContext().firestore();
const plan = (o = {}) => ({
  version: 1, unit: 'page', scope: { fromPage: 582, toPage: 604 }, direction: 'backward', newPagesPerDay: 1,
  studyDays: [0, 1, 2, 3, 4, 6], startDate: '2026-12-10', technique: 'default-placeholder',
  review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [1, 3, 7, 14, 30], cycleDays: 14, maxReviewPerDay: 10 },
  updatedAt: serverTimestamp(), ...o,
});
const page = (p, o = {}) => ({ page: p, stage: 0, memorizedAt: '2026-12-10', nextReview: '2026-12-11', lastReviewed: '2026-12-10', reviews: 0, lapses: 0, updatedAt: serverTimestamp(), ...o });
const session = (o = {}) => ({ date: '2026-12-10', kind: 'daily', newPages: [604], ratings: { 603: 'good' }, client: 'web', createdAt: serverTimestamp(), ...o });
const day = (o = {}) => ({ date: '2026-12-10', newDone: 1, reviewDone: 1, completed: true, updatedAt: serverTimestamp(), ...o });
const seed = async (fn) => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));

// ── plan ──
test('plan: owner can create, read and change a valid plan', async () => {
  const ref = doc(db(A), `users/${A}/plan/active`);
  await assertSucceeds(setDoc(ref, plan()));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(setDoc(ref, plan({ newPagesPerDay: 2, direction: 'forward', review: { recentDays: 3, farMethod: 'cycle', intervalsDays: [1, 2], cycleDays: 7, maxReviewPerDay: 5 } })));
});
test('plan: invalid shapes and values are rejected', async () => {
  const ref = doc(db(A), `users/${A}/plan/active`);
  for (const bad of [
    plan({ scope: { fromPage: 0, toPage: 10 } }), plan({ scope: { fromPage: 50, toPage: 10 } }), plan({ scope: { fromPage: 1, toPage: 605 } }),
    plan({ newPagesPerDay: 6 }), plan({ newPagesPerDay: 1.5 }), plan({ direction: 'sideways' }), plan({ studyDays: [] }),
    plan({ startDate: 'tomorrow' }), plan({ updatedAt: '2026-12-10' }), plan({ version: 2 }), plan({ unit: 'line' }),
    plan({ review: { recentDays: 5, farMethod: 'ai', intervalsDays: [1], cycleDays: 14, maxReviewPerDay: 10 } }),
    plan({ review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [], cycleDays: 14, maxReviewPerDay: 10 } }),
    plan({ review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [1], cycleDays: 14, maxReviewPerDay: 99 } }),
    { ...plan(), teacherApproved: true }, { ...plan(), role: 'teacher' },
  ]) await assertFails(setDoc(ref, bad));
  await assertFails(setDoc(doc(db(A), `users/${A}/plan/other`), plan()));
});
test('plan: no cross-user, unauthenticated, or delete access', async () => {
  await seed(f => setDoc(doc(f, `users/${A}/plan/active`), plan()));
  await assertFails(getDoc(doc(db(B), `users/${A}/plan/active`)));
  await assertFails(setDoc(doc(db(B), `users/${A}/plan/active`), plan()));
  await assertFails(getDoc(doc(db(null), `users/${A}/plan/active`)));
  await assertFails(deleteDoc(doc(db(A), `users/${A}/plan/active`)));
});

// ── pages ──
test('pages: owner memorizes a page and records one review per write', async () => {
  const ref = doc(db(A), `users/${A}/pages/604`);
  await assertSucceeds(setDoc(ref, page(604)));
  await assertSucceeds(setDoc(ref, page(604, { stage: 1, lastReviewed: '2026-12-11', nextReview: '2026-12-14', reviews: 1 })));
  await assertSucceeds(setDoc(ref, page(604, { stage: 0, lastReviewed: '2026-12-14', nextReview: '2026-12-15', reviews: 2, lapses: 1 })));
  await assertSucceeds(getDocs(collection(db(A), `users/${A}/pages`)));
});
test('pages: forged or inconsistent progress is rejected', async () => {
  const ref = n => doc(db(A), `users/${A}/pages/${n}`);
  await assertFails(setDoc(ref(605), page(605)));
  await assertFails(setDoc(ref(0), page(0)));
  await assertFails(setDoc(ref('abc'), page(1)));
  await assertFails(setDoc(ref(10), page(11)));
  await assertFails(setDoc(ref(10), page(10, { reviews: 5 })));               // cannot create with history
  await assertFails(setDoc(ref(10), page(10, { stage: 3 })));
  await assertFails(setDoc(ref(10), page(10, { nextReview: '2026-12-09' })));  // due before last review
  await assertFails(setDoc(ref(10), page(10, { memorizedAt: '2026-12-12' }))); // reviewed before memorized
  await assertFails(setDoc(ref(10), page(10, { memorizedAt: '10/12/2026' })));
  await assertFails(setDoc(ref(10), { ...page(10), grade: 'A' }));
  await assertFails(setDoc(ref(10), page(10, { updatedAt: '2026-12-10' })));
  await assertSucceeds(setDoc(ref(10), page(10)));
  await assertFails(setDoc(ref(10), page(10, { memorizedAt: '2026-12-01', reviews: 1, lastReviewed: '2026-12-11', nextReview: '2026-12-12' }))); // rewrite history
  await assertFails(setDoc(ref(10), page(10, { reviews: 0 })));                // no-op overwrite / reset counter
  await assertFails(setDoc(ref(10), page(10, { reviews: 3, lastReviewed: '2026-12-11', nextReview: '2026-12-12' }))); // skip counts
  await assertFails(setDoc(ref(10), page(10, { reviews: 1, lapses: 2, lastReviewed: '2026-12-11', nextReview: '2026-12-12' })));
  await assertFails(deleteDoc(ref(10)));
});
test('pages: no cross-user or unauthenticated access', async () => {
  await seed(f => setDoc(doc(f, `users/${A}/pages/604`), page(604)));
  await assertFails(getDoc(doc(db(B), `users/${A}/pages/604`)));
  await assertFails(getDocs(collection(db(B), `users/${A}/pages`)));
  await assertFails(setDoc(doc(db(B), `users/${A}/pages/603`), page(603)));
  await assertFails(getDocs(collection(db(null), `users/${A}/pages`)));
});

// ── sessions ──
test('sessions: owner appends immutable session records', async () => {
  const ref = doc(db(A), `users/${A}/sessions/s1`);
  await assertSucceeds(setDoc(ref, session()));
  await assertSucceeds(getDoc(ref));
  await assertFails(updateDoc(ref, { client: 'android' }));
  await assertFails(deleteDoc(ref));
  for (const bad of [session({ kind: 'exam' }), session({ client: 'bot' }), session({ newPages: [], ratings: {} }), session({ date: 'today' }),
    session({ createdAt: '2026-12-10' }), session({ newPages: [1, 2, 3, 4, 5, 6] }), { ...session(), score: 100 }])
    await assertFails(setDoc(doc(db(A), `users/${A}/sessions/bad${Math.random()}`), bad));
  await assertFails(setDoc(doc(db(B), `users/${A}/sessions/s2`), session()));
  await assertFails(getDoc(doc(db(B), `users/${A}/sessions/s1`)));
});

// ── days ──
test('days: owner writes daily summaries whose counters only grow', async () => {
  const ref = doc(db(A), `users/${A}/days/2026-12-10`);
  await assertSucceeds(setDoc(ref, day({ newDone: 1, reviewDone: 0, completed: false })));
  await assertSucceeds(setDoc(ref, day({ newDone: 1, reviewDone: 2, completed: true })));
  await assertFails(setDoc(ref, day({ newDone: 0, reviewDone: 2 })));
  await assertFails(setDoc(doc(db(A), `users/${A}/days/2026-12-11`), day()));   // id must equal date
  await assertFails(setDoc(doc(db(A), `users/${A}/days/yesterday`), day({ date: 'yesterday' })));
  await assertFails(setDoc(ref, { ...day(), bonus: 1 }));
  await assertFails(deleteDoc(ref));
  await assertFails(setDoc(doc(db(B), `users/${A}/days/2026-12-10`), day()));
});

// ── atomic session batch (what the apps actually send) ──
test('a full daily-session batch commits atomically, and one bad write rejects all', async () => {
  const f = db(A);
  await seed(x => setDoc(doc(x, `users/${A}/pages/603`), page(603, { memorizedAt: '2026-12-09', lastReviewed: '2026-12-09', nextReview: '2026-12-10' })));
  const ok = writeBatch(f);
  ok.set(doc(f, `users/${A}/pages/604`), page(604));
  ok.set(doc(f, `users/${A}/pages/603`), page(603, { memorizedAt: '2026-12-09', stage: 1, lastReviewed: '2026-12-10', nextReview: '2026-12-13', reviews: 1 }));
  ok.set(doc(f, `users/${A}/sessions/s1`), session());
  ok.set(doc(f, `users/${A}/days/2026-12-10`), day());
  await assertSucceeds(ok.commit());
  const bad = writeBatch(f);
  bad.set(doc(f, `users/${A}/pages/602`), page(602));
  bad.set(doc(f, `users/${A}/pages/601`), page(601, { stage: 5 }));
  await assertFails(bad.commit());
  await env.withSecurityRulesDisabled(async ctx => {
    const snap = await getDoc(doc(ctx.firestore(), `users/${A}/pages/602`));
    if (snap.exists()) throw new Error('partial batch was applied');
  });
});

// ── roles ──
test('admin reads any student journey data but can never write it; teacher has no access yet', async () => {
  await seed(async f => {
    await setDoc(doc(f, `users/${A}/plan/active`), plan());
    await setDoc(doc(f, `users/${A}/pages/604`), page(604));
    await setDoc(doc(f, `users/${A}/sessions/s1`), session());
    await setDoc(doc(f, `users/${A}/days/2026-12-10`), day());
  });
  const admin = db('admin-1', { admin: true });
  const teacher = db('teacher-1', { teacher: true });
  for (const p of ['plan', 'pages', 'sessions', 'days']) {
    await assertSucceeds(getDocs(collection(admin, `users/${A}/${p}`)));
    await assertFails(getDocs(collection(teacher, `users/${A}/${p}`)));
  }
  await assertFails(setDoc(doc(admin, `users/${A}/plan/active`), plan()));
  await assertFails(setDoc(doc(admin, `users/${A}/pages/603`), page(603)));
  await assertFails(setDoc(doc(admin, `users/${A}/sessions/s9`), session()));
  await assertFails(setDoc(doc(admin, `users/${A}/days/2026-12-11`), day({ date: '2026-12-11' })));
  await assertFails(setDoc(doc(teacher, `users/${A}/pages/603`), page(603)));
});
