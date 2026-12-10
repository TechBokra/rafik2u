/** Account deletion — remove everything this device holds for the deleted account (Android). */
import { GUEST_KEY, OUTBOX_PREFIX, SNAPCACHE_PREFIX } from '@rafiq/core';
import { fileKV, removeKeysWithPrefix } from './kv';
import { deleteOwnerRecordings } from './recorder';
import { clearReminders } from './reminders';

export async function cleanupAccountOnDevice(uid: string): Promise<void> {
  await fileKV.remove(`${OUTBOX_PREFIX}${uid}`);          // sessions never synced (the learner confirmed deleting them)
  await fileKV.remove(`${SNAPCACHE_PREFIX}${uid}`);       // offline copy of the account
  await removeKeysWithPrefix(`${GUEST_KEY}.archive.${uid}.`);        // guest progress archived after moving it into this account
  await removeKeysWithPrefix(`${GUEST_KEY}.archive.legacy-${uid}.`); // same, from 0.3.1
  deleteOwnerRecordings(`u_${uid}`);                      // recordings made while signed in to this account
  await clearReminders();                                 // rebuilt for the guest afterwards (off unless enabled)
}
