// Owner-run deletion scripts against the auth + Firestore emulators (no hosted project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const run = (script, ...a) => execFileSync(process.execPath, [new URL(`../scripts/${script}`, import.meta.url).pathname, '--emulator', ...a], { encoding: 'utf8' });
const app = getApps().find(x => x.name === 'del-scripts') ?? initializeApp({ projectId: 'demo-rafiq' }, 'del-scripts');
const auth = getAuth(app), db = getFirestore(app);

test('delete-account: verified request by email removes every document and the auth user, nothing else', async () => {
  const email = `del${Date.now()}@example.invalid`;
  const { uid } = await auth.createUser({ email, password: 'demo-password-1' });
  const other = (await auth.createUser({ email: `keep${Date.now()}@example.invalid`, password: 'demo-password-1' })).uid;
  for (const u of [uid, other]) {
    await db.doc(`users/${u}`).set({ displayName: 'QA', createdAt: new Date() });
    await db.doc(`users/${u}/plan/active`).set({ x: 1 });
    await db.doc(`users/${u}/sessions/s1`).set({ x: 1 });
    await db.doc(`users/${u}/pages/604`).set({ x: 1 });
    await db.doc(`users/${u}/inventory/active`).set({ version: 1, bits: '1'.repeat(6236) });
  }
  const dry = run('delete-account.mjs', '--email', email, '--dry-run');
  assert.match(dry, /sessions=1/);
  assert.equal((await db.doc(`users/${uid}/plan/active`).get()).exists, true);     // dry run changes nothing
  run('delete-account.mjs', '--email', email);
  await assert.rejects(auth.getUser(uid));
  assert.equal((await db.doc(`users/${uid}`).get()).exists, false);
  assert.equal((await db.doc(`users/${uid}`).listCollections()).length, 0);
  assert.equal((await db.doc(`users/${other}/inventory/active`).get()).exists, true);
  assert.equal((await db.doc(`users/${other}/plan/active`).get()).exists, true);    // another account untouched
  await auth.getUser(other);
});

test('purge-deleted: removes tombstones only when the auth user is gone and the age threshold passed', async () => {
  const gone = `gone${Date.now()}`;
  const alive = (await auth.createUser({ email: `alive${Date.now()}@example.invalid`, password: 'demo-password-1' })).uid;
  await db.doc(`users/${gone}`).set({ deletionRequestedAt: new Date(Date.now() - 48 * 3600e3) });
  await db.doc(`users/${gone}/sessions/late`).set({ x: 1 });                       // leftover from a late write
  await db.doc(`users/${alive}`).set({ deletionRequestedAt: new Date(Date.now() - 48 * 3600e3) });  // deletion still running
  const recent = `recent${Date.now()}`;
  await db.doc(`users/${recent}`).set({ deletionRequestedAt: new Date() });
  const out = run('purge-deleted-accounts.mjs', '--min-age-hours', '24');
  assert.match(out, /purged=1/);
  assert.equal((await db.doc(`users/${gone}`).get()).exists, false);
  assert.equal((await db.doc(`users/${gone}/sessions/late`).get()).exists, false);
  assert.equal((await db.doc(`users/${alive}`).get()).exists, true);
  assert.equal((await db.doc(`users/${recent}`).get()).exists, true);
});

test('scripts refuse hosted production-like projects and missing confirmation', () => {
  const bad = (...a) => assert.throws(() => execFileSync(process.execPath, [new URL('../scripts/delete-account.mjs', import.meta.url).pathname, ...a], { stdio: 'pipe', env: { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: '', FIRESTORE_EMULATOR_HOST: '' } }));
  bad('--project', 'rafiq-prod', '--email', 'x@example.invalid', '--confirm');
  bad('--project', 'rafiq-dev-techbokra', '--email', 'x@example.invalid');          // no --confirm
});
