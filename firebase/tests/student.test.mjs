// Authorization + consistency tests for the student-journey collections (Phase 4 review contract).
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let env;
before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Refusing to run without Firestore emulator');
  env = await initializeTestEnvironment({ projectId: 'demo-rafiq-student', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
beforeEach(async () => { await env.clearFirestore(); });
after(async () => { await env?.cleanup(); });

const A = 'student-a', B = 'student-b';
const D = '2026-12-10';
const S1 = 'saaaaaaaaaaaaaaaaaaaa', S2 = 'sbbbbbbbbbbbbbbbbbbbb', S3 = 'scccccccccccccccccccc';
const db = (uid, claims) => uid ? env.authenticatedContext(uid, claims).firestore() : env.unauthenticatedContext().firestore();
const plan = (o = {}) => ({
  version: 1, unit: 'page', scope: { fromPage: 582, toPage: 604 }, direction: 'backward', newPagesPerDay: 1,
  studyDays: [0, 1, 2, 3, 4, 6], startDate: D, technique: 'default-placeholder',
  review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [1, 3, 7, 14, 30], cycleDays: 14, maxReviewPerDay: 10 },
  updatedAt: serverTimestamp(), ...o,
});
const newPage = (p, sid = S1, o = {}) => ({ page: p, stage: 0, memorizedAt: D, nextReview: '2026-12-11', lastReviewed: D, reviews: 0, lapses: 0, origin: 'new', lastSessionId: sid, updatedAt: serverTimestamp(), ...o });
const invPage = (p, o = {}) => ({ page: p, stage: 0, memorizedAt: D, nextReview: '2026-12-11', lastReviewed: D, reviews: 0, lapses: 0, origin: 'inventory', lastSessionId: null, updatedAt: serverTimestamp(), ...o });
const session = (o = {}) => ({ date: D, kind: 'daily', newPages: [604], ratings: {}, client: 'web', assessment: 'self', createdAt: serverTimestamp(), ...o });
const day = (o = {}) => ({ date: D, newDone: 1, reviewDone: 0, completed: true, lastSessionId: S1, updatedAt: serverTimestamp(), ...o });
const seed = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));
const p = (path, f = db(A)) => doc(f, path);

/** What the apps send: session + day + pages in one commit. */
function commit(f, { sid = S1, date = D, s = {}, dayDoc = {}, pages = [] } = {}) {
  const b = writeBatch(f);
  b.set(p(`users/${A}/sessions/${sid}`, f), session({ date, ...s }));
  b.set(p(`users/${A}/days/${date}`, f), day({ date, lastSessionId: sid, ...dayDoc }));
  for (const [n, data] of pages) b.set(p(`users/${A}/pages/${n}`, f), data);
  return b.commit();
}

// ── plan ──
test('plan: valid plans accepted; study days, intervals and ranges strictly validated', async () => {
  const ref = p(`users/${A}/plan/active`);
  await assertSucceeds(setDoc(ref, plan()));
  await assertSucceeds(setDoc(ref, plan({ review: { recentDays: 0, farMethod: 'cycle', intervalsDays: [1, 1, 2], cycleDays: 7, maxReviewPerDay: 5 } })));
  for (const catchUp of ['extend', 'spread', 'rest']) await assertSucceeds(setDoc(ref, plan({ catchUp })));   // 0.7.1 missed-day rule
  // 0.7.2 (owner, 2 Jan 2027): memorize / revise (تعهّد) plans over chosen juz or surahs.
  await assertSucceeds(setDoc(ref, plan({ mode: 'memorize', juzs: [2, 29, 30] })));
  await assertSucceeds(setDoc(ref, plan({ surahs: [18, 36, 67] })));
  await assertSucceeds(setDoc(ref, plan({ mode: 'revise', juzs: [1, 2, 3], revisePagesPerDay: 20 })));
  for (const bad of [
    plan({ studyDays: [7] }), plan({ studyDays: [-1] }), plan({ studyDays: [1, 1] }), plan({ studyDays: ['sun'] }), plan({ studyDays: [] }),
    plan({ review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [3, 1], cycleDays: 14, maxReviewPerDay: 10 } }),
    plan({ review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [0, 3], cycleDays: 14, maxReviewPerDay: 10 } }),
    plan({ review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [1, 400], cycleDays: 14, maxReviewPerDay: 10 } }),
    plan({ review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [1, 2.5], cycleDays: 14, maxReviewPerDay: 10 } }),
    plan({ review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], cycleDays: 14, maxReviewPerDay: 10 } }),
    plan({ review: { recentDays: 5, farMethod: 'ai', intervalsDays: [1], cycleDays: 14, maxReviewPerDay: 10 } }),
    plan({ scope: { fromPage: 0, toPage: 10 } }), plan({ scope: { fromPage: 50, toPage: 10 } }), plan({ newPagesPerDay: 6 }),
    plan({ startDate: 'tomorrow' }), plan({ updatedAt: D }), { ...plan(), role: 'teacher' }, plan({ catchUp: 'skip' }), plan({ catchUp: 1 }),
    plan({ mode: 'teach' }), plan({ mode: 'revise' }), plan({ mode: 'revise', revisePagesPerDay: 41 }), plan({ juzs: [0] }), plan({ juzs: [31] }), plan({ juzs: [2, 2] }), plan({ juzs: [] }),
    plan({ surahs: [115] }), plan({ surahs: ['1'] }), plan({ surahs: [1, 1] }), plan({ juzs: 'all' }),
  ]) await assertFails(setDoc(ref, bad));
  await assertFails(setDoc(p(`users/${A}/plan/other`), plan()));
  await assertFails(deleteDoc(ref));
});

// ── session commits ──
test('session: a consistent commit (session + day + new page) succeeds and is self-assessed', async () => {
  await assertSucceeds(commit(db(A), { pages: [[604, newPage(604)]] }));
  const s = await getDoc(p(`users/${A}/sessions/${S1}`));
  if (s.data().assessment !== 'self') throw new Error('not self');
});
test('session: inconsistent commits are rejected', async () => {
  const f = db(A);
  await assertFails(commit(f, { pages: [] }));                                              // new page listed but not written
  await assertFails(commit(f, { dayDoc: { newDone: 2 }, pages: [[604, newPage(604)]] }));   // day counter mismatch
  await assertFails(commit(f, { dayDoc: { lastSessionId: S2 }, pages: [[604, newPage(604)]] }));
  await assertFails(commit(f, { s: { assessment: 'teacher' }, pages: [[604, newPage(604)]] })); // students cannot write teacher assessment
  await assertFails(commit(f, { s: { newPages: [605] }, pages: [] }));
  await assertFails(commit(f, { s: { newPages: [604, 604] }, dayDoc: { newDone: 2 }, pages: [[604, newPage(604)]] }));
  await assertFails(commit(f, { s: { newPages: [], ratings: { 604: 'perfect' } }, dayDoc: { newDone: 0, reviewDone: 1 } }));
  await assertFails(commit(f, { sid: 'bad-id', pages: [[604, newPage(604, 'bad-id')]] }));
  await assertFails(commit(f, { s: { client: 'bot' }, pages: [[604, newPage(604)]] }));
  // Session alone, day alone, page alone
  await assertFails(setDoc(p(`users/${A}/sessions/${S1}`), session()));
  await assertFails(setDoc(p(`users/${A}/days/${D}`), day()));
  await assertFails(setDoc(p(`users/${A}/pages/604`), newPage(604)));
});
test('session: duplicate submission (retry with same id) cannot double-count', async () => {
  await assertSucceeds(commit(db(A), { pages: [[604, newPage(604)]] }));
  // Same session id again: session update is denied, so the whole commit fails atomically.
  await assertFails(commit(db(A), { dayDoc: { newDone: 2 }, pages: [[603, newPage(603)]] }));
  let dayData;
  await env.withSecurityRulesDisabled(async c => { dayData = (await getDoc(doc(c.firestore(), `users/${A}/days/${D}`))).data(); });
  if (dayData?.newDone !== 1) throw new Error(`double counted: ${JSON.stringify(dayData)}`);
  // The second session's page must not exist either (atomic rejection).
  let p603;
  await env.withSecurityRulesDisabled(async c => { p603 = (await getDoc(doc(c.firestore(), `users/${A}/pages/603`))).exists(); });
  if (p603) throw new Error('page 603 written by a rejected duplicate');
});
test('session: partial sessions accumulate the day counters correctly', async () => {
  await assertSucceeds(commit(db(A), { pages: [[604, newPage(604)]], dayDoc: { completed: false } }));
  await assertSucceeds(commit(db(A), { sid: S2, s: { newPages: [603] }, dayDoc: { newDone: 2, completed: true }, pages: [[603, newPage(603, S2)]] }));
  await assertFails(commit(db(A), { sid: S3, s: { newPages: [602] }, dayDoc: { newDone: 2 }, pages: [[602, newPage(602, S3)]] })); // counter not advanced
});
test('session: transactions from two devices — the stale one is rejected', async () => {
  await seed(f => setDoc(doc(f, `users/${A}/pages/600`), { ...invPage(600), memorizedAt: '2026-12-01', lastReviewed: '2026-12-01', nextReview: '2026-12-05', updatedAt: new Date() }));
  const review = (sid, f) => {
    const b = writeBatch(f);
    b.set(p(`users/${A}/sessions/${sid}`, f), session({ newPages: [], ratings: { 600: 'good' } }));
    b.set(p(`users/${A}/days/${D}`, f), day({ newDone: 0, reviewDone: 1, lastSessionId: sid }));
    b.set(p(`users/${A}/pages/600`, f), { ...invPage(600), memorizedAt: '2026-12-01', stage: 1, reviews: 1, lastReviewed: D, nextReview: '2026-12-13', lastSessionId: sid, updatedAt: serverTimestamp() });
    return b.commit();
  };
  await assertSucceeds(review(S1, db(A)));          // "web"
  await assertFails(review(S2, db(A)));             // "android" with a stale snapshot: reviews/lastReviewed no longer advance
});

// ── pages ──
test('pages: review transitions must match the session rating', async () => {
  await seed(f => setDoc(doc(f, `users/${A}/pages/600`), { ...invPage(600), memorizedAt: '2026-12-01', lastReviewed: '2026-12-01', nextReview: '2026-12-05', stage: 2, updatedAt: new Date() }));
  const review = (rating, data) => {
    const f = db(A); const b = writeBatch(f);
    b.set(p(`users/${A}/sessions/${S1}`, f), session({ newPages: [], ratings: { 600: rating } }));
    b.set(p(`users/${A}/days/${D}`, f), day({ newDone: 0, reviewDone: 1 }));
    b.set(p(`users/${A}/pages/600`, f), { ...invPage(600), memorizedAt: '2026-12-01', reviews: 1, lastReviewed: D, nextReview: '2026-12-13', lastSessionId: S1, updatedAt: serverTimestamp(), ...data });
    return b.commit();
  };
  await assertFails(review('forgot', { stage: 3, lapses: 0 }));  // forgot must reset and count a lapse
  await assertFails(review('good', { stage: 5, lapses: 0 }));    // cannot jump stages
  await assertFails(review('hard', { stage: 2, lapses: 1 }));    // hard does not add lapses
  await assertSucceeds(review('forgot', { stage: 0, lapses: 1 }));
});
test('pages: forged or inconsistent progress is rejected', async () => {
  const f = db(A);
  await assertFails(commit(f, { pages: [[604, newPage(604, S1, { stage: 3 })]] }));
  await assertFails(commit(f, { pages: [[604, newPage(604, S1, { reviews: 4 })]] }));
  await assertFails(commit(f, { pages: [[604, newPage(604, S1, { memorizedAt: '2026-12-09' })]] }));  // date ≠ session date
  await assertFails(commit(f, { pages: [[604, newPage(604, S1, { origin: 'teacher' })]] }));
  await assertFails(commit(f, { pages: [[604, { ...newPage(604), grade: 'A' }]] }));
  await assertFails(commit(f, { pages: [[604, newPage(604, S1, { nextReview: D })]] }));
  await assertFails(commit(f, { s: { newPages: [603] }, pages: [[603, newPage(603)], [604, newPage(604)]] })); // 604 not in session
  await assertFails(setDoc(p(`users/${A}/pages/605`), invPage(605)));
  await assertFails(setDoc(p(`users/${A}/pages/abc`), invPage(1)));
  await assertFails(setDoc(p(`users/${A}/pages/12`), invPage(13)));
});

// ── inventory ──
test('inventory: already-memorized pages can be declared, but not with history or a session link', async () => {
  const f = db(A);
  const b = writeBatch(f);
  for (const n of [582, 583, 584]) b.set(p(`users/${A}/pages/${n}`, f), invPage(n));
  await assertSucceeds(b.commit());
  await assertFails(setDoc(p(`users/${A}/pages/585`), invPage(585, { reviews: 3 })));
  await assertFails(setDoc(p(`users/${A}/pages/585`), invPage(585, { stage: 4 })));
  await assertFails(setDoc(p(`users/${A}/pages/585`), invPage(585, { lastSessionId: S1 })));
  await assertFails(setDoc(p(`users/${A}/pages/582`), invPage(582)));                // overwrite = update without a review
  await assertFails(setDoc(p(`users/${A}/pages/582`, db(B)), invPage(582)));
  await assertFails(deleteDoc(p(`users/${A}/pages/582`)));
});

// ── access ──
test('cross-user, unauthenticated, admin-write and teacher access are denied; admin can read', async () => {
  await seed(async f => {
    await setDoc(doc(f, `users/${A}/plan/active`), { ...plan(), updatedAt: new Date() });
    await setDoc(doc(f, `users/${A}/pages/604`), { ...newPage(604), updatedAt: new Date() });
    await setDoc(doc(f, `users/${A}/sessions/${S1}`), { ...session(), createdAt: new Date() });
    await setDoc(doc(f, `users/${A}/days/${D}`), { ...day(), updatedAt: new Date() });
  });
  const admin = db('admin-1', { admin: true }), teacher = db('teacher-1', { teacher: true });
  for (const c of ['plan', 'pages', 'sessions', 'days']) {
    await assertSucceeds(getDocs(collection(admin, `users/${A}/${c}`)));
    await assertFails(getDocs(collection(teacher, `users/${A}/${c}`)));
    await assertFails(getDocs(collection(db(B), `users/${A}/${c}`)));
    await assertFails(getDocs(collection(db(null), `users/${A}/${c}`)));
  }
  await assertFails(setDoc(p(`users/${A}/plan/active`, admin), plan()));
  await assertFails(updateDoc(p(`users/${A}/sessions/${S1}`), { client: 'android' }));
  await assertFails(deleteDoc(p(`users/${A}/sessions/${S1}`)));
});

// ── what the apps actually do: a transaction ──
test('app transaction path: read fresh state, then write session/day/pages atomically', async () => {
  const f = db(A);
  await assertSucceeds(runTransaction(f, async tx => {
    const s = await tx.get(p(`users/${A}/sessions/${S1}`, f));
    if (s.exists()) return;
    const dSnap = await tx.get(p(`users/${A}/days/${D}`, f));
    const prev = dSnap.exists() ? dSnap.data() : { newDone: 0, reviewDone: 0 };
    tx.set(p(`users/${A}/pages/604`, f), newPage(604));
    tx.set(p(`users/${A}/sessions/${S1}`, f), session());
    tx.set(p(`users/${A}/days/${D}`, f), day({ newDone: prev.newDone + 1 }));
  }));
});
