#!/usr/bin/env node
/**
 * Owner-run account deletion for VERIFIED requests that cannot use the in-app flow (e.g. a learner who lost
 * access and wrote from the registered email address). Same end state as the in-app flow: all account
 * documents, the users document and the auth user are deleted.
 *
 * Identity verification is the operator's responsibility BEFORE running this (see docs/ACCOUNT-DELETION.md):
 * the request must come from the account's registered email and be confirmed by reply.
 *
 *   npm run delete-account -- --emulator --email someone@example.com
 *   npm run delete-account -- --project rafiq-dev-<id> --email someone@example.com --confirm [--dry-run]
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { setup } from './_guard.mjs';

const { opt, flag, fail, project } = setup('delete-account', process.argv.slice(2));
const email = opt('email'), uidArg = opt('uid');
if (!email && !uidArg) fail('pass --email (preferred) or --uid');
initializeApp({ projectId: project });
const auth = getAuth(), db = getFirestore();

let uid = uidArg;
if (email) {
  try { uid = (await auth.getUserByEmail(email)).uid; }
  catch { uid = uidArg; if (!uid) fail(`no auth user with that email on ${project}`); }
}
const userRef = db.doc(`users/${uid}`);
const count = async () => (await db.collection(`users/${uid}/sessions`).count().get()).data().count;
console.log(`delete-account: ${project} uid=${uid} sessions=${await count()}`);
if (flag('dry-run')) process.exit(0);
// 1) tombstone (freezes client writes), 2) recursive delete of every subcollection, 3) auth user, 4) users doc.
await userRef.set({ deletionRequestedAt: new Date() });
for (const c of await userRef.listCollections()) await db.recursiveDelete(c);
try { await auth.deleteUser(uid); } catch (e) { if (e?.code !== 'auth/user-not-found') throw e; }
await userRef.delete();
console.log(`delete-account: deleted all data and the auth user for ${uid}. Reply to the requester to confirm.`);
