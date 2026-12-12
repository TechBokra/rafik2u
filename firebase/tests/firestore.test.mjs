import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let env;
before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Refusing to run without Firestore emulator');
  env = await initializeTestEnvironment({ projectId: 'demo-rafiq', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
beforeEach(async () => { await env.clearFirestore(); });
after(async () => { await env?.cleanup(); });
const db = uid => uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore();
const own = (uid = 'student-a') => doc(db(uid), 'users', uid);
const profile = () => ({ displayName: 'طالب تجريبي', createdAt: serverTimestamp() });
test('owner creates, reads and changes permitted profile fields', async () => {
  const ref = own();
  await assertSucceeds(setDoc(ref, profile()));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(updateDoc(ref, { displayName: 'اسم جديد' }));
});
test('unauthenticated access and cross-user access denied', async () => {
  await assertSucceeds(setDoc(own(), profile()));
  await assertFails(getDoc(doc(db(), 'users', 'student-a')));
  await assertFails(getDoc(doc(db('student-b'), 'users', 'student-a')));
  await assertFails(setDoc(doc(db('student-b'), 'users', 'student-a'), profile()));
  await assertFails(getDocs(collection(db('student-a'), 'users')));
});
test('cannot self-assign teacher/admin, forge creation time, or delete profile', async () => {
  const ref = own();
  await assertFails(setDoc(ref, { ...profile(), role: 'teacher' }));
  await assertFails(setDoc(ref, { ...profile(), createdAt: 'forged' }));
  await assertFails(setDoc(ref, { ...profile(), displayName: '' }));
  await assertSucceeds(setDoc(ref, profile()));
  await assertFails(updateDoc(ref, { role: 'admin' }));
  await assertFails(updateDoc(ref, { createdAt: serverTimestamp() }));
  await assertFails(deleteDoc(ref));
});
test('unimplemented circle, teacher, assessment and nested paths are denied', async () => {
  const firestore = db('student-a');
  for (const path of ['teacherProfiles/student-a','circles/c1','circles/c1/memberships/student-a','circles/c1/assessments/a1','users/student-a/recitationSessions/r1']) {
    await assertFails(setDoc(doc(firestore, path), { owner: 'student-a' }));
    await assertFails(getDoc(doc(firestore, path)));
  }
});
test('teacher claim grants nothing yet; admin claim is read-only on student profiles', async () => {
  const teacher = env.authenticatedContext('teacher-1', { teacher: true }).firestore();
  const admin = env.authenticatedContext('admin-1', { admin: true }).firestore();
  const adminTruthy = env.authenticatedContext('admin-2', { admin: 'true' }).firestore();
  await assertSucceeds(setDoc(own('student-a'), profile()));
  // Teacher module is still in design (RAFIQ-06): no access to student data.
  await assertFails(getDoc(doc(teacher, 'users', 'student-a')));
  await assertFails(getDocs(collection(teacher, 'users')));
  // Admin: read for test support only.
  await assertSucceeds(getDoc(doc(admin, 'users', 'student-a')));
  await assertSucceeds(getDocs(collection(admin, 'users')));
  await assertFails(updateDoc(doc(admin, 'users', 'student-a'), { displayName: 'x' }));
  await assertFails(setDoc(doc(admin, 'users', 'admin-x'), profile()));
  // A non-boolean claim is not an admin.
  await assertFails(getDoc(doc(adminTruthy, 'users', 'student-a')));
  for (const firestore of [teacher, admin]) await assertFails(setDoc(doc(firestore, 'circles', 'c1'), { name: 'x' }));
});
test('role-like fields are rejected under any name and via merge', async () => {
  const ref = own();
  for (const field of ['roles', 'isAdmin', 'teacher', 'admin', 'claims']) {
    await assertFails(setDoc(ref, { ...profile(), [field]: true }));
  }
  await assertSucceeds(setDoc(ref, profile()));
  await assertFails(setDoc(ref, { roles: ['admin'] }, { merge: true }));
  await assertFails(updateDoc(ref, { displayName: 'x'.repeat(81) }));
});
