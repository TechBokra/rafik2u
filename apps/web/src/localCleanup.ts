/** Account deletion — remove everything this browser holds for the deleted account. */
import { GUEST_KEY, OUTBOX_PREFIX, SNAPCACHE_PREFIX } from '@rafiq/core';
import { clearTakesFor } from './media';

export async function cleanupAccountInBrowser(uid: string): Promise<void> {
  const prefixes = [`${OUTBOX_PREFIX}${uid}`, `${SNAPCACHE_PREFIX}${uid}`, `${GUEST_KEY}.archive.${uid}.`, `${GUEST_KEY}.archive.legacy-${uid}.`];
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && prefixes.some(p => k === p || k.startsWith(p))) localStorage.removeItem(k);
    }
  } catch { /* storage unavailable: nothing stored */ }
  clearTakesFor(`u:${uid}`);
}
