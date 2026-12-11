import { Directory, File, Paths } from 'expo-file-system';
import { atomicFileKV, type FileOps } from '@rafiq/core';

/**
 * Private, app-only key-value storage (one JSON file per key in the app's document directory).
 * Used for guest progress and preferences. Nothing here is uploaded unless the learner signs in
 * and the progress import runs (recordings are never uploaded).
 *
 * RAFIQ-14: writes go through the crash-safe protocol in @rafiq/core (temp → backup → replace), and reads
 * recover from an interrupted write. Existing `<key>.json` files are read unchanged.
 */
const dir = () => { const d = new Directory(Paths.document, 'rafiq'); if (!d.exists) d.create({ intermediates: true }); return d; };
const file = (name: string) => new File(dir(), name);

const expoFiles: FileOps = {
  exists: name => file(name).exists,
  read: name => file(name).text(),
  async write(name, value) { const f = file(name); if (f.exists) f.delete(); f.create(); f.write(value); },
  async move(from, to) { await file(from).move(file(to)); },
  remove: name => { const f = file(name); if (f.exists) f.delete(); },
};

export const fileKV = atomicFileKV(expoFiles);
