import type { KeyValue } from './repo';

/**
 * RAFIQ-14 D: crash-safe key-value storage over plain files (one file per key).
 *
 * The previous Android implementation deleted the old file and then moved the new one into place, so an app
 * kill between those two steps left no file at all and guest progress read as empty (a later save would then
 * overwrite it). Reads also turned every error into "no data".
 *
 * Write protocol (each step is a single file operation):
 *   1. write the new value to `<name>.tmp` and read it back;
 *   2. if `<name>.json` exists, move it to `<name>.bak`;
 *   3. move `<name>.tmp` to `<name>.json`;
 *   4. delete `<name>.bak`.
 * A write is acknowledged only after step 3, so every acknowledged value is in `.json`.
 *
 * Read recovery, in order: a valid `.json`; else a valid `.bak` (restored to `.json`); else a valid `.tmp`
 * (promoted). "Valid" means it parses as JSON — every Rafiq value is JSON, and a torn write does not parse.
 * If files exist but none is valid, the read throws instead of returning null, so the app reports a load
 * error rather than showing an empty guest space that the next save would overwrite.
 */
export interface FileOps {
  exists(name: string): boolean;
  read(name: string): Promise<string>;
  /** Create or replace `name` with `value`. */
  write(name: string, value: string): Promise<void>;
  /** Rename `from` to `to`; `to` does not exist when this is called. */
  move(from: string, to: string): Promise<void>;
  remove(name: string): void;
}

export class StorageCorruptError extends Error {
  constructor(readonly key: string) { super(`Stored data for ${key} is unreadable`); this.name = 'StorageCorruptError'; }
}

const isJson = (raw: string) => { try { JSON.parse(raw); return true; } catch { return false; } };

export function safeName(key: string): string { return key.replace(/[^a-z0-9._-]/gi, '_'); }

export function atomicFileKV(fs: FileOps, validate: (raw: string) => boolean = isJson): KeyValue & { recover(key: string): Promise<'ok' | 'restored-backup' | 'promoted-temp' | 'empty'> } {
  const names = (key: string) => { const b = safeName(key); return { main: `${b}.json`, bak: `${b}.bak`, tmp: `${b}.tmp` }; };
  const readValid = async (name: string): Promise<string | null> => {
    if (!fs.exists(name)) return null;
    try { const raw = await fs.read(name); return validate(raw) ? raw : null; } catch { return null; }
  };

  async function recover(key: string) {
    const n = names(key);
    if ((await readValid(n.main)) !== null) {
      // A completed write may have left the backup or a stale temp file behind.
      if (fs.exists(n.bak)) fs.remove(n.bak);
      return 'ok' as const;
    }
    for (const [from, outcome] of [[n.bak, 'restored-backup'], [n.tmp, 'promoted-temp']] as const) {
      if ((await readValid(from)) !== null) {
        if (fs.exists(n.main)) fs.remove(n.main);   // the unreadable one
        await fs.move(from, n.main);
        return outcome;
      }
    }
    if (fs.exists(n.main) || fs.exists(n.bak) || fs.exists(n.tmp)) throw new StorageCorruptError(key);
    return 'empty' as const;
  }

  return {
    recover,
    async get(key) {
      const n = names(key);
      const main = await readValid(n.main);
      if (main !== null) return main;
      const r = await recover(key);   // throws StorageCorruptError when nothing is recoverable
      return r === 'empty' ? null : fs.read(n.main);
    },
    async set(key, value) {
      const n = names(key);
      await recover(key).catch(() => undefined);   // never stack a new write on top of a half-finished one
      if (fs.exists(n.tmp)) fs.remove(n.tmp);
      await fs.write(n.tmp, value);
      if ((await fs.read(n.tmp)) !== value) throw new Error(`Write verification failed for ${key}`);
      if (fs.exists(n.bak)) fs.remove(n.bak);
      if (fs.exists(n.main)) await fs.move(n.main, n.bak);
      await fs.move(n.tmp, n.main);
      if (fs.exists(n.bak)) fs.remove(n.bak);
    },
    async remove(key) {
      const n = names(key);
      for (const x of [n.main, n.bak, n.tmp]) if (fs.exists(x)) fs.remove(x);
    },
  };
}
