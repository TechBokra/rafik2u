// Account deletion (v0.4.0): tombstone, write freeze, owner-only deletes, no cross-account or escalation paths.
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let env;
before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Refusing to run without Firestore emulator');
  env = await initializeTestEnvironment({ projectId: 'demo-rafiq-deletion', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
beforeEach(async () => { await env.clearFirestore(); });
after(async () => { await env?.cleanup(); });

const A = 'student-a', B = 'student-b', D = '2026-12-10';
const db = (uid, claims) => env.authenticatedContext(uid, claims).firestore();
const seed = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));
const plan = { version: 1, unit: 'page', scope: { fromPage: 582, toPage: 604 }, direction: 'backward', newPagesPerDay: 1, studyDays: [0, 1, 2, 3, 4, 6], startDate: D, technique: 'default-placeholder', review: { recentDays: 5, farMethod: 'spaced', intervalsDays: [1, 3, 7, 14, 30], cycleDays: 14, maxReviewPerDay: 10 } };
const paths = uid => [`users/${uid}/inventory/active`, `users/${uid}/plan/active`, `users/${uid}/pages/604`, `users/${uid}/surahs/114`, `users/${uid}/days/${D}`, `users/${uid}/sessions/saaaaaaaaaaaaaaaaaaaa`];
async function seedAccount(uid) {
  await seed(async f => {
    await setDoc(doc(f, `users/${uid}`), { displayName: 'QA', createdAt: new Date() });
    for (const p of paths(uid)) await setDoc(doc(f, p), { x: 1 });
  });
}
const tomb = () => ({ deletionRequestedAt: serverTimestamp() });

test('deletion: nothing can be deleted before the tombstone exists', async () => {
  await seedAccount(A);
  for (const p of paths(A)) await assertFails(deleteDoc(doc(db(A), p)));
  await assertFails(deleteDoc(doc(db(A), `users/${A}`)));
});

test('deletion: the owner marks the account (name removed) and may then delete every document', async () => {
  await seedAccount(A);
  await assertFails(setDoc(doc(db(A), `users/${A}`), { deletionRequestedAt: serverTimestamp(), displayName: 'QA' })); // must drop the name
  await assertFails(setDoc(doc(db(A), `users/${A}`), { deletionRequestedAt: new Date('2020-01-01') }));              // server time only
  await assertSucceeds(setDoc(doc(db(A), `users/${A}`), tomb()));
  for (const p of paths(A)) await assertSucceeds(deleteDoc(doc(db(A), p)));
  await assertFails(deleteDoc(doc(db(A), `users/${A}`)));                                                            // tombstone stays
});

test('deletion: an account without a users document can still be marked (create a tombstone)', async () => {
  await assertSucceeds(setDoc(doc(db(A), `users/${A}`), tomb()));
});

test('deletion: while marked, every write is refused (another device cannot recreate data)', async () => {
  await seedAccount(A);
  await assertSucceeds(setDoc(doc(db(A), `users/${A}`), tomb()));
  await assertFails(setDoc(doc(db(A), `users/${A}/plan/active`), { ...plan, updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db(A), `users/${A}/days/2026-12-11`), { date: '2026-12-11', newDone: 0, reviewDone: 0, completed: false, lastSessionId: null, updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db(A), `users/${A}/sessions/sbbbbbbbbbbbbbbbbbbbb`), { date: D }));
});

test('deletion: the tombstone can never be removed or replaced by the client', async () => {
  await assertSucceeds(setDoc(doc(db(A), `users/${A}`), tomb()));
  await assertFails(updateDoc(doc(db(A), `users/${A}`), { deletionRequestedAt: deleteField(), displayName: 'back' }));
  await assertFails(setDoc(doc(db(A), `users/${A}`), { displayName: 'QA', createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db(A), `users/${A}`), tomb()));                                                      // not re-stamped
  await assertFails(updateDoc(doc(db(A), `users/${A}`), { displayName: 'x' }));
});

test('deletion: no cross-account marking or deleting, and admin/tester claims grant nothing', async () => {
  await seedAccount(A); await seedAccount(B);
  await assertFails(setDoc(doc(db(B), `users/${A}`), tomb()));
  await assertSucceeds(setDoc(doc(db(A), `users/${A}`), tomb()));
  for (const p of paths(A)) await assertFails(deleteDoc(doc(db(B), p)));
  for (const claims of [{ admin: true }, { tester: true }]) {
    for (const p of paths(A)) await assertFails(deleteDoc(doc(db('someone-else', claims), p)));
    await assertFails(setDoc(doc(db('someone-else', claims), `users/${B}`), tomb()));
  }
  // B is untouched and still writable by B.
  await assertSucceeds(getDoc(doc(db(B), `users/${B}/plan/active`)));
});

test('deletion: deletes are idempotent — an interrupted run can resume (missing docs, repeated deletes)', async () => {
  await seedAccount(A);
  await assertSucceeds(setDoc(doc(db(A), `users/${A}`), tomb()));
  const fa = db(A);
  const b = writeBatch(fa);
  for (const p of paths(A).slice(0, 2)) b.delete(doc(fa, p));
  await assertSucceeds(b.commit());
  for (const p of paths(A)) await assertSucceeds(deleteDoc(doc(db(A), p)));   // resume: already-deleted ones are fine
});

test('deletion: normal accounts are unaffected (writes still need no tombstone)', async () => {
  await seedAccount(A);
  await assertSucceeds(updateDoc(doc(db(A), `users/${A}`), { displayName: 'New name' }));
  await assertSucceeds(setDoc(doc(db(A), `users/${A}/plan/active`), { ...plan, updatedAt: serverTimestamp() }));
});
