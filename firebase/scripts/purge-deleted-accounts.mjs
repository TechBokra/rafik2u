#!/usr/bin/env node
/**
 * Removes deletion tombstones (users/{uid} = { deletionRequestedAt }) left behind by completed in-app
 * deletions — the client cannot delete the tombstone because it outlives the auth user by design.
 * A tombstone is removed only when the auth user no longer exists AND it is older than --min-age-hours
 * (default 24) AND the account has no remaining documents (otherwise they are deleted first and reported).
 *
 *   npm run purge-deleted -- --emulator
 *   npm run purge-deleted -- --project rafiq-dev-<id> --confirm [--dry-run] [--min-age-hours 24]
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { setup } from './_guard.mjs';

const { opt, flag, project } = setup('purge-deleted', process.argv.slice(2));
const minAgeMs = Number(opt('min-age-hours') ?? 24) * 3600e3;
initializeApp({ projectId: project });
const auth = getAuth(), db = getFirestore();
const snap = await db.collection('users').where('deletionRequestedAt', '!=', null).get();
let purged = 0, skipped = 0, leftovers = 0;
for (const d of snap.docs) {
  const at = d.get('deletionRequestedAt')?.toDate?.() ?? new Date(0);
  const exists = await auth.getUser(d.id).then(() => true, e => (e?.code === 'auth/user-not-found' ? false : Promise.reject(e)));
  if (exists || Date.now() - at.getTime() < minAgeMs) { skipped++; continue; }   // deletion still running, or too recent
  const cols = await d.ref.listCollections();
  if (cols.length) leftovers++;
  if (flag('dry-run')) { console.log(`would purge ${d.id}${cols.length ? ' (with leftover documents)' : ''}`); continue; }
  for (const c of cols) await db.recursiveDelete(c);
  await d.ref.delete(); purged++;
}
console.log(`purge-deleted: ${project} purged=${purged} skipped=${skipped} withLeftovers=${leftovers}`);
