import { Directory, File, Paths } from 'expo-file-system';
import type { KeyValue } from '@rafiq/core';

/**
 * Private, app-only key-value storage (one JSON file per key in the app's document directory).
 * Used for guest progress and preferences. Nothing here is uploaded unless the learner signs in
 * and the progress import runs (recordings are never uploaded).
 */
const dir = () => { const d = new Directory(Paths.document, 'rafiq'); if (!d.exists) d.create({ intermediates: true }); return d; };
const fileFor = (key: string) => new File(dir(), `${key.replace(/[^a-z0-9._-]/gi, '_')}.json`);

export const fileKV: KeyValue = {
  async get(key) { try { const f = fileFor(key); return f.exists ? await f.text() : null; } catch { return null; } },
  async set(key, value) {
    // Write to a temp file then move it over the old one, so a crash mid-write never corrupts progress.
    const tmp = new File(dir(), `${key.replace(/[^a-z0-9._-]/gi, '_')}.tmp`);
    if (tmp.exists) tmp.delete();
    tmp.create(); tmp.write(value);
    const f = fileFor(key);
    if (f.exists) f.delete();
    await tmp.move(f);
  },
  async remove(key) { try { const f = fileFor(key); if (f.exists) f.delete(); } catch { /* best effort */ } },
};

/** Remove every key starting with `prefix` (used by account deletion for archives and per-account copies). */
export async function removeKeysWithPrefix(prefix: string): Promise<number> {
  const safe = prefix.replace(/[^a-z0-9._-]/gi, '_');
  let n = 0;
  for (const it of dir().list()) {
    if (it instanceof File && it.name.startsWith(safe) && it.name.endsWith('.json')) { try { it.delete(); n++; } catch { /* retried next run */ } }
  }
  return n;
}
