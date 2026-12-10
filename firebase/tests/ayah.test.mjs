// Authorization + consistency tests for ayah-mode progress (users/{uid}/surahs) and the guest → account import.
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let env;
before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Refusing to run without Firestore emulator');
  env = await initializeTestEnvironment({ projectId: 'demo-rafiq-ayah', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
beforeEach(async () => { await env.clearFirestore(); });
after(async () => { await env?.cleanup(); });

const A = 'student-a', B = 'student-b';
const D = '2026-12-10', D2 = '2026-12-11';
const S1 = 'saaaaaaaaaaaaaaaaaaaa', S2 = 'sbbbbbbbbbbbbbbbbbbbb', S3 = 'scccccccccccccccccccc';
const db = (uid, claims) => uid ? env.authenticatedContext(uid, claims).firestore() : env.unauthenticatedContext().firestore();
const p = (path, f = db(A)) => doc(f, path);
const seed = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));
const ts = serverTimestamp;

const plan = (o = {}) => ({
  version: 1, unit: 'ayah', scope: { fromPage: 582, toPage: 604 }, direction: 'backward', newPagesPerDay: 1, newAyahsPerDay: 5,
  studyDays: [0, 1, 2, 3, 4, 5, 6], startDate: D, technique: 'default-placeholder',
  review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [1, 3, 7, 14, 30], cycleDays: 14, maxReviewPerDay: 10 },
  updatedAt: ts(), ...o,
});
const surah = (n, o = {}) => ({ surah: n, done: 5, startedOn: D, updatedOn: D, todayStart: 0, completedOn: null, lastSessionId: S1, updatedAt: ts(), ...o });
const session = (o = {}) => ({ date: D, kind: 'daily', newPages: [], newAyahs: [{ surah: 114, from: 1, to: 5 }], ratings: {}, client: 'android', assessment: 'self', createdAt: ts(), ...o });
const day = (o = {}) => ({ date: D, newDone: 0, reviewDone: 0, newAyahsDone: 5, completed: true, lastSessionId: S1, updatedAt: ts(), ...o });
const page = (n, o = {}) => ({ page: n, stage: 0, memorizedAt: D, nextReview: D2, lastReviewed: D, reviews: 0, lapses: 0, origin: 'new', lastSessionId: S1, updatedAt: ts(), ...o });

/** What the apps send in ayah mode: session + day + surah docs (+ completed pages) in one commit. */
function commit(f, { sid = S1, date = D, s = {}, dayDoc = {}, surahs = [[114, surah(114)]], pages = [] } = {}) {
  const b = writeBatch(f);
  b.set(p(`users/${A}/sessions/${sid}`, f), session({ date, ...s }));
  b.set(p(`users/${A}/days/${date}`, f), day({ date, lastSessionId: sid, ...dayDoc }));
  for (const [n, data] of surahs) b.set(p(`users/${A}/surahs/${n}`, f), { ...data, lastSessionId: sid });
  for (const [n, data] of pages) b.set(p(`users/${A}/pages/${n}`, f), { ...data, lastSessionId: sid });
  return b.commit();
}

test('plan: ayah unit with a 1–20 ayah target; page plans without the field still valid', async () => {
  const ref = p(`users/${A}/plan/active`);
  await assertSucceeds(setDoc(ref, plan()));
  const { newAyahsPerDay: _n, ...pagePlan } = plan({ unit: 'page' });
  await assertSucceeds(setDoc(ref, pagePlan));
  for (const bad of [plan({ newAyahsPerDay: 0 }), plan({ newAyahsPerDay: 21 }), plan({ newAyahsPerDay: 2.5 }), plan({ unit: 'word' })]) await assertFails(setDoc(ref, bad));
  const { newAyahsPerDay: _m, ...ayahWithout } = plan();
  await assertFails(setDoc(ref, ayahWithout));
});

test('ayah session: consistent commit (session + day + surah) succeeds; counters must match', async () => {
  await assertSucceeds(commit(db(A)));
  let s;
  await env.withSecurityRulesDisabled(async c => { s = (await getDoc(doc(c.firestore(), `users/${A}/surahs/114`))).data(); });
  if (s?.done !== 5) throw new Error('surah not written');
});

test('ayah session: inconsistent commits are rejected', async () => {
  const f = db(A);
  await assertFails(commit(f, { dayDoc: { newDone: 1 } }));                                        // page counter mismatch
  await assertFails(commit(f, { surahs: [] }));                                                     // segment without surah doc
  await assertFails(commit(f, { surahs: [[114, surah(114, { done: 4 })]] }));                       // done ≠ segment end
  await assertFails(commit(f, { s: { newAyahs: [{ surah: 114, from: 2, to: 5 }] } }));              // skipped ayah 1 (todayStart 0)
  await assertFails(commit(f, { s: { newAyahs: [{ surah: 2, from: 1, to: 25 }] }, dayDoc: { newAyahsDone: 25 }, surahs: [[2, surah(2, { done: 25 })]] })); // > 20 ayahs
  await assertFails(commit(f, { surahs: [[114, surah(114, { done: 7 })]], s: { newAyahs: [{ surah: 114, from: 1, to: 7 }] }, dayDoc: { newAyahsDone: 7 } })); // beyond 6 ayahs
  await assertFails(commit(f, { surahs: [[114, surah(114, { done: 6, completedOn: null })]], s: { newAyahs: [{ surah: 114, from: 1, to: 6 }] }, dayDoc: { newAyahsDone: 6 } })); // complete but not marked
  await assertFails(commit(f, { s: { newAyahs: [{ surah: 114, from: 1, to: 5, extra: 1 }] } }));
  await assertFails(commit(f, { s: { newAyahs: [{ surah: 114, from: 1, to: 5 }, { surah: 113, from: 1, to: 1 }, { surah: 112, from: 1, to: 1 }, { surah: 111, from: 1, to: 1 }] } }));
  // A surah doc alone, or with a session that does not list it, is refused.
  await assertFails(setDoc(p(`users/${A}/surahs/114`), surah(114)));
  await assertFails(setDoc(p(`users/${A}/surahs/115`), surah(115)));
});

test('ayah session: same-day continuation, next-day continuation, completion', async () => {
  await assertSucceeds(commit(db(A), { surahs: [[114, surah(114, { done: 3 })]], s: { newAyahs: [{ surah: 114, from: 1, to: 3 }] }, dayDoc: { newAyahsDone: 3, completed: false } }));
  // Same day: must continue at 4, keep todayStart 0, counters add up.
  await assertFails(commit(db(A), { sid: S2, surahs: [[114, surah(114, { done: 5, todayStart: 3 })]], s: { newAyahs: [{ surah: 114, from: 4, to: 5 }] }, dayDoc: { newDone: 0, newAyahsDone: 5 } }));
  await assertFails(commit(db(A), { sid: S2, surahs: [[114, surah(114, { done: 5 })]], s: { newAyahs: [{ surah: 114, from: 5, to: 5 }] }, dayDoc: { newAyahsDone: 4 } }));
  await assertSucceeds(commit(db(A), { sid: S2, surahs: [[114, surah(114, { done: 5 })]], s: { newAyahs: [{ surah: 114, from: 4, to: 5 }] }, dayDoc: { newAyahsDone: 5 } }));
  // Next day: todayStart = 5, finishes An-Nas (6) and starts Al-Falaq; completion requires completedOn.
  await assertSucceeds(commit(db(A), {
    sid: S3, date: D2,
    surahs: [[114, surah(114, { done: 6, todayStart: 5, updatedOn: D2, completedOn: D2 })], [113, surah(113, { done: 2, startedOn: D2, updatedOn: D2, todayStart: 0 })]],
    s: { newAyahs: [{ surah: 114, from: 6, to: 6 }, { surah: 113, from: 1, to: 2 }] }, dayDoc: { newAyahsDone: 3 },
  }));
  // A day document cannot be written without its session.
  await assertFails(setDoc(p(`users/${A}/days/${D2}`), day({ date: D2, newAyahsDone: 1, lastSessionId: S3 })));
  // A completed surah cannot be changed again.
  await assertFails(updateDoc(p(`users/${A}/surahs/114`), { done: 6 }));
});

test('ayah session: a completed page is created as a new page in the same commit', async () => {
  await assertSucceeds(commit(db(A), {
    surahs: [[114, surah(114, { done: 6, completedOn: D })], [113, surah(113, { done: 5, completedOn: D })], [112, surah(112, { done: 4, completedOn: D })]],
    s: { newPages: [604], newAyahs: [{ surah: 114, from: 1, to: 6 }, { surah: 113, from: 1, to: 5 }, { surah: 112, from: 1, to: 4 }] },
    dayDoc: { newDone: 1, newAyahsDone: 15 }, pages: [[604, page(604)]],
  }));
});

test('guest import: create-only pages and surahs with history; no overwrite, no future dates', async () => {
  const imp = page(603, { stage: 2, reviews: 2, memorizedAt: '2026-12-01', lastReviewed: '2026-12-08', nextReview: '2026-12-15', lastSessionId: 'import' });
  await assertSucceeds(setDoc(p(`users/${A}/pages/603`), imp));
  await assertSucceeds(setDoc(p(`users/${A}/surahs/113`), surah(113, { done: 3, startedOn: '2026-12-01', updatedOn: '2026-12-05', lastSessionId: 'import' })));
  // Existing documents are never overwritten by an import.
  await assertFails(setDoc(p(`users/${A}/pages/603`), { ...imp, stage: 4 }));
  await assertFails(setDoc(p(`users/${A}/surahs/113`), surah(113, { done: 4, lastSessionId: 'import' })));
  // Future dates, bad shapes, other users.
  await assertFails(setDoc(p(`users/${A}/pages/602`), page(602, { memorizedAt: '2030-01-01', lastReviewed: '2030-01-02', nextReview: '2030-01-05', lastSessionId: 'import' })));
  await assertFails(setDoc(p(`users/${A}/surahs/112`), surah(112, { updatedOn: '2030-01-01', lastSessionId: 'import' })));
  await assertFails(setDoc(p(`users/${A}/pages/601`), page(601, { stage: 12, lastSessionId: 'import' })));
  await assertFails(setDoc(p(`users/${B}/pages/601`), page(601, { lastSessionId: 'import' })));
  // Imported pages then follow the normal review rules (one review per session).
  await assertFails(updateDoc(p(`users/${A}/pages/603`), { stage: 3, reviews: 3, lastReviewed: D, nextReview: '2026-12-20', lastSessionId: 'import', updatedAt: ts() }));
});

test('ayah data: owner and admin (read-only) only; teacher claim and other users denied', async () => {
  await seed(f => setDoc(doc(f, `users/${A}/surahs/114`), { ...surah(114), updatedAt: new Date() }));
  await assertSucceeds(getDoc(p(`users/${A}/surahs/114`)));
  await assertSucceeds(getDoc(p(`users/${A}/surahs/114`, db('adm', { admin: true }))));
  await assertFails(setDoc(p(`users/${A}/surahs/113`, db('adm', { admin: true })), surah(113, { lastSessionId: 'import' })));
  await assertFails(getDoc(p(`users/${A}/surahs/114`, db('t', { teacher: true }))));
  await assertFails(getDoc(p(`users/${A}/surahs/114`, db(B))));
  await assertFails(getDoc(p(`users/${A}/surahs/114`, db(null))));
});

test('ayah-level revision: a surah unit review must match the session rating and keep memorization fields', async () => {
  const base = surah(114, { done: 6, completedOn: '2026-12-01', startedOn: '2026-12-01', updatedOn: '2026-12-01', lastSessionId: S1 });
  await seed(f => setDoc(doc(f, `users/${A}/surahs/114`), { ...base, updatedAt: new Date() }));
  const rev = (o = {}) => ({ ...base, review: { rStage: 1, rNext: '2026-12-13', rLast: D, rCount: 1, rLapses: 0, ...o } });
  const reviewCommit = (sid, review, rating = 'good', dayO = {}) => {
    const f = db(A), b = writeBatch(f);
    b.set(p(`users/${A}/sessions/${sid}`, f), session({ newAyahs: [], surahRatings: { 114: rating } }));
    b.set(p(`users/${A}/days/${D}`, f), day({ newAyahsDone: 0, reviewDone: 1, lastSessionId: sid, ...dayO }));
    b.set(p(`users/${A}/surahs/114`, f), { ...review, lastSessionId: sid, updatedAt: ts() });
    return b.commit();
  };
  await assertFails(reviewCommit(S2, rev({ rStage: 0, rLapses: 1 }), 'good'));          // 'good' cannot add a lapse
  await assertFails(reviewCommit(S2, rev({ rStage: 1 }), 'forgot'));                      // 'forgot' must reset stage + lapse
  await assertFails(reviewCommit(S2, { ...rev(), done: 5, completedOn: null }));          // memorization fields frozen
  await assertFails(reviewCommit(S2, rev({ rCount: 2 })));                                 // exactly one more review
  await assertFails(reviewCommit(S2, rev(), 'good', { reviewDone: 0 }));                  // day counter must include it
  await assertSucceeds(reviewCommit(S2, rev()));
  // Same day again (rLast not after the previous review) is refused.
  await assertFails(reviewCommit(S3, rev({ rCount: 2 }), 'good', { reviewDone: 2 }));
  // A review update without any session rating for the surah is refused.
  await assertFails(updateDoc(p(`users/${A}/surahs/114`), { review: { rStage: 2, rNext: '2026-12-30', rLast: '2026-12-11', rCount: 2, rLapses: 0 }, updatedAt: ts() }));
});

test('ayah-level revision: memorizing more ayahs must keep the stored review schedule', async () => {
  const r = { rStage: 1, rNext: '2026-12-05', rLast: '2026-12-02', rCount: 1, rLapses: 0 };
  await seed(f => setDoc(doc(f, `users/${A}/surahs/114`), { ...surah(114, { done: 3, startedOn: '2026-12-01', updatedOn: '2026-12-01', review: r }), updatedAt: new Date() }));
  const s = { newAyahs: [{ surah: 114, from: 4, to: 5 }] };
  await assertFails(commit(db(A), { s, dayDoc: { newAyahsDone: 2 }, surahs: [[114, surah(114, { done: 5, startedOn: '2026-12-01', todayStart: 3, review: { ...r, rStage: 4 } })]] }));
  await assertFails(commit(db(A), { s, dayDoc: { newAyahsDone: 2 }, surahs: [[114, surah(114, { done: 5, startedOn: '2026-12-01', todayStart: 3 })]] })); // dropped
  await assertSucceeds(commit(db(A), { s, dayDoc: { newAyahsDone: 2 }, surahs: [[114, surah(114, { done: 5, startedOn: '2026-12-01', todayStart: 3, review: r })]] }));
});
