#!/usr/bin/env node
/**
 * Grant or revoke the admin or tester custom claim (teacher is archived and grants no access).
 * tester (0.3.2): allows Quran audio playback on the public dev web portal while audio rights are unapproved.
 * This is the ONLY supported way to
 * give elevated roles; the apps and Firestore rules never let users assign them.
 *
 *   Emulator:  npm run grant-role -- --emulator --uid <UID> --role teacher
 *   Dev:       npm run grant-role -- --project rafiq-dev-<id> --uid <UID> --role admin --confirm
 *   Tester:    npm run grant-role -- --project rafiq-dev-<id> --uid <UID> --role tester --confirm
 *   Revoke:    add --revoke
 *
 * Dev usage relies on Application Default Credentials of an approved operator
 * (gcloud auth application-default login). No key files are read or written here.
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const args = process.argv.slice(2);
const flag = n => args.includes(`--${n}`);
const opt = n => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };

const uid = opt('uid');
const role = opt('role');
const revoke = flag('revoke');
const emulator = flag('emulator');
const project = emulator ? 'demo-rafiq' : opt('project');

function fail(msg) { console.error(`grant-role: ${msg}`); process.exit(2); }
if (!uid) fail('--uid is required');
if (!['teacher', 'admin', 'tester'].includes(role)) fail('--role must be admin or tester (teacher is archived)');
if (!project) fail('pass --emulator or --project rafiq-dev-<id>');
if (emulator) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST.split(':')[0];
  if (!['127.0.0.1', 'localhost'].includes(host)) fail('emulator host must be local');
} else {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) fail('FIREBASE_AUTH_EMULATOR_HOST is set; refusing to mix emulator and project modes');
  if (!/^rafiq-dev[a-z0-9-]*$/.test(project) || project.includes('prod')) fail(`"${project}" is not an allowed development project`);
  if (!flag('confirm')) fail('add --confirm to change claims on a hosted development project');
}

initializeApp({ projectId: project });
const auth = getAuth();
const user = await auth.getUser(uid);
const claims = { ...(user.customClaims ?? {}) };
if (revoke) delete claims[role]; else claims[role] = true;
await auth.setCustomUserClaims(uid, claims);
console.log(`grant-role: ${revoke ? 'revoked' : 'granted'} ${role} for ${uid} on ${project}. The user must sign in again (or refresh the ID token).`);
