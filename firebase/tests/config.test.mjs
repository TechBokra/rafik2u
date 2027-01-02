// App settings from the web admin dashboard (0.7.2): public read, admin-only writes with a fixed shape.
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, getDocs, collection, serverTimestamp, setDoc } from 'firebase/firestore';

let env;
before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Refusing to run without Firestore emulator');
  env = await initializeTestEnvironment({ projectId: 'demo-rafiq-config', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
beforeEach(async () => { await env.clearFirestore(); });
after(async () => { await env?.cleanup(); });
const db = (uid, claims) => uid ? env.authenticatedContext(uid, claims).firestore() : env.unauthenticatedContext().firestore();
const cfg = (uid, o = {}) => ({ announcement: { active: true, text: 'تحديث جديد', tone: 'info' }, features: { surpriseQuiz: true, inspire: true, liveText: false }, updatedAt: serverTimestamp(), updatedBy: uid, ...o });

test('anyone can read the app settings; nobody lists or deletes them', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'config/app'), { announcement: { active: false, text: '', tone: 'info' } }));
  await assertSucceeds(getDoc(doc(db(null), 'config/app')));
  await assertSucceeds(getDoc(doc(db('u1'), 'config/app')));
  await assertFails(getDoc(doc(db('u1'), 'config/other')));
  await assertFails(getDocs(collection(db('admin', { admin: true }), 'config')));
  await assertFails(deleteDoc(doc(db('admin', { admin: true }), 'config/app')));
});
test('only an admin writes, with the exact shape', async () => {
  const admin = db('admin', { admin: true });
  await assertSucceeds(setDoc(doc(admin, 'config/app'), cfg('admin')));
  await assertFails(setDoc(doc(db('u1'), 'config/app'), cfg('u1')));
  await assertFails(setDoc(doc(db(null), 'config/app'), cfg('x')));
  await assertFails(setDoc(doc(db('t', { tester: true }), 'config/app'), cfg('t')));
  for (const bad of [
    cfg('admin', { updatedBy: 'someone' }), cfg('admin', { extra: 1 }), cfg('admin', { updatedAt: new Date(0) }),
    cfg('admin', { announcement: { active: 'yes', text: '', tone: 'info' } }), cfg('admin', { announcement: { active: true, text: 'x'.repeat(401), tone: 'info' } }),
    cfg('admin', { announcement: { active: true, text: '', tone: 'red' } }), cfg('admin', { features: { surpriseQuiz: true, inspire: true } }),
    cfg('admin', { features: { surpriseQuiz: true, inspire: true, liveText: false, ads: true } }), cfg('admin', { features: { surpriseQuiz: 1, inspire: true, liveText: false } }),
  ]) await assertFails(setDoc(doc(admin, 'config/app'), bad));
  await assertFails(setDoc(doc(admin, 'config/other'), cfg('admin')));
});
