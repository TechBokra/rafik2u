/** Account deletion: remove everything this device holds for the deleted account (Android). Ported from v0.4 for 0.7. */
import { GUEST_KEY } from '@rafiq/core';
import { fileKV, removeKeysWithPrefix } from './kv';
import { deleteOwnerRecordings } from './recorder';

const safe = (uid: string) => uid.replace(/[^a-zA-Z0-9_-]/g, '_');
export async function cleanupAccountOnDevice(uid: string): Promise<void> {
  await removeKeysWithPrefix(`${GUEST_KEY}.archive.${safe(uid)}.`);        // guest progress archived after moving it into this account
  await removeKeysWithPrefix(`${GUEST_KEY}.archive.legacy-${safe(uid)}.`); // same, from 0.3.1
  await fileKV.remove('rafiq.exam.last.v1.' + safe(uid));                  // exam results and missed ayahs
  await fileKV.remove('rafiq.khatma.v1.' + safe(uid));                     // khatma progress
  await removeKeysWithPrefix('rafiq.snapshot.' + safe(uid));               // any offline copy keyed by this account
  deleteOwnerRecordings(`u_${uid}`);                                       // recordings made while signed in to this account
}
