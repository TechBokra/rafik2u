/**
 * Storage-agnostic student repository contract + the guest (local-only) implementation.
 *
 * Guest mode keeps everything on the device (web: localStorage; Android: a private app file).
 * Nothing is sent anywhere until the learner creates an account or signs in; then `buildImport`
 * merges local progress into the cloud create-only (see studentData.ts).
 */
import { inventoryPages, type MemorizationPlan, type PageProgress, type SurahProgress } from './memorization';
import { buildSessionWrites, type SessionInput, type SessionWrites } from './studentData';

export interface DayDoc { date: string; newDone: number; reviewDone: number; newAyahsDone?: number; completed: boolean; lastSessionId?: string }
export interface SessionDoc { id: string; date: string; newPages: number[]; newAyahs?: { surah: number; from: number; to: number }[]; ratings: Record<string, string>; surahRatings?: Record<string, string>; client: string }
export interface StudentSnapshot {
  plan: MemorizationPlan | null;
  progress: Record<number, PageProgress>;
  surahs: Record<number, SurahProgress>;
  days: DayDoc[];
  sessions: SessionDoc[];
}
export const emptySnapshot = (): StudentSnapshot => ({ plan: null, progress: {}, surahs: {}, days: [], sessions: [] });

export interface CommitResult { writes: SessionWrites | null; duplicate: boolean }
export interface StudentRepo {
  load(uid: string): Promise<StudentSnapshot>;
  savePlan(uid: string, plan: MemorizationPlan): Promise<void>;
  /** Idempotent: the same sessionId is written at most once (retries / double taps are safe). */
  commitSession(uid: string, snap: StudentSnapshot, today: string, input: SessionInput, sessionId: string): Promise<CommitResult>;
  /** Declare already-memorized pages (initial inventory). Returns how many were added. */
  addInventory(uid: string, snap: StudentSnapshot, pages: number[], today: string): Promise<number>;
}

/** Minimal async key-value storage (localStorage, a file, or memory). */
export interface KeyValue { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void> }

export const GUEST_KEY = 'rafiq.guest.v1';
export const GUEST_STATE_VERSION = 1;

/**
 * Guest → account import journal (0.3.2), stored with the guest data so every step survives restarts:
 *   started   — the learner confirmed moving this data into account `to`; cloud writes may be partial.
 *               The data is claimed: it is never offered to any other account, and the import resumes for `to`.
 *   committed — every item is in account `to` (create-only). Finalizing archives and resets the guest space,
 *               but only if the guest data is still exactly what was imported (`hash`); if the learner kept
 *               practising as a guest meanwhile, nothing is reset and the newer work stays visible, offered
 *               to `to` only.
 */
export interface ImportJournal { to: string; phase: 'started' | 'committed'; hash: string; at: string }
interface Stored extends StudentSnapshot { v: number; importedTo?: string | null; importState?: ImportJournal | null }

/** Stable fingerprint of the learner data only (no journal), used for compare-and-swap. */
export function guestDataHash(x: Pick<StudentSnapshot, 'plan' | 'progress' | 'surahs' | 'days' | 'sessions'>): string {
  const str = JSON.stringify([x.plan ?? null, x.progress ?? {}, x.surahs ?? {}, x.days ?? [], x.sessions ?? []]);
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = (Math.imul(h2, 31) + c) >>> 0; }
  return `${h1.toString(16)}-${h2.toString(16)}-${str.length}`;
}

/** Parse stored guest data defensively; anything unreadable becomes an empty snapshot (never throws). */
export function parseGuest(raw: string | null): Stored {
  try {
    const x = raw ? JSON.parse(raw) : null;
    if (!x || x.v !== GUEST_STATE_VERSION) return { v: GUEST_STATE_VERSION, ...emptySnapshot() };
    const importState: ImportJournal | null = x.importState && typeof x.importState.to === 'string' ? x.importState
      // 0.3.0 marker: everything up to then was imported into that account.
      : x.importedTo ? { to: String(x.importedTo), phase: 'committed', hash: '', at: '' } : null;
    return { v: GUEST_STATE_VERSION, plan: x.plan ?? null, progress: x.progress ?? {}, surahs: x.surahs ?? {}, days: x.days ?? [], sessions: x.sessions ?? [], importedTo: x.importedTo ?? null, importState };
  } catch { return { v: GUEST_STATE_VERSION, ...emptySnapshot() }; }
}

export function localRepo(kv: KeyValue, client: 'web' | 'android' = 'web', key = GUEST_KEY): StudentRepo & {
  hasData(): Promise<boolean>; markImported(uid: string): Promise<void>; importedTo(): Promise<string | null>; clear(): Promise<void>;
  importState(): Promise<ImportJournal | null>;
  /** Writes the journal without touching the learner data (read-modify-write of the same record). */
  setImportState(j: ImportJournal | null): Promise<void>;
  /** Archive + reset only if the learner data still has `hash`. Returns 'reset' | 'changed' (nothing reset) | 'empty'. */
  archiveAndResetIf(hash: string, tag: string): Promise<'reset' | 'changed' | 'empty'>;
  /** Move the guest data to a local archive key (kept on the device, never offered again) and reset the guest space. */
  archiveAndReset(tag: string): Promise<string>;
} {
  const read = async () => parseGuest(await kv.get(key));
  const write = (s: Stored) => kv.set(key, JSON.stringify(s));
  const strip = ({ v: _v, importedTo: _i, importState: _j, ...rest }: Stored): StudentSnapshot => structuredCloneSafe(rest);
  return {
    async load() { return strip(await read()); },
    async savePlan(_uid, plan) { const s = await read(); await write({ ...s, plan }); },
    async commitSession(_uid, _snap, today, input, sessionId) {
      const cur = await read();
      if (!cur.plan) throw new Error('No plan');
      if (cur.sessions.some(x => x.id === sessionId)) return { writes: null, duplicate: true };
      const prev = cur.days.find(d => d.date === today);
      const w = buildSessionWrites(cur.plan, cur.progress, today, input, client, sessionId,
        prev ? { newDone: prev.newDone, reviewDone: prev.reviewDone, newAyahsDone: prev.newAyahsDone ?? 0 } : undefined, cur.surahs);
      const progress = { ...cur.progress };
      for (const p of w.pages) { const { updatedAt: _u, lastSessionId: _l, ...rest } = p; progress[p.page] = rest; }
      const surahs = { ...cur.surahs };
      for (const x of w.surahs) { const { updatedAt: _u, lastSessionId: _l, ...rest } = x; surahs[x.surah] = rest; }
      const day: DayDoc = { date: today, newDone: w.day.newDone, reviewDone: w.day.reviewDone, newAyahsDone: w.day.newAyahsDone, completed: w.day.completed };
      await write({
        ...cur, progress, surahs,
        days: [day, ...cur.days.filter(d => d.date !== today)].slice(0, 400),
        sessions: [{ id: sessionId, date: today, newPages: w.session.newPages, newAyahs: w.session.newAyahs, ratings: w.session.ratings, surahRatings: w.session.surahRatings, client }, ...cur.sessions].slice(0, 200),
      });
      return { writes: w, duplicate: false };
    },
    async addInventory(_uid, _snap, pages, today) {
      const cur = await read();
      if (!cur.plan) throw new Error('No plan');
      const docs = inventoryPages(cur.plan, pages, cur.progress, today);
      const progress = { ...cur.progress };
      for (const x of docs) progress[x.page] = x;
      await write({ ...cur, progress });
      return docs.length;
    },
    async hasData() { const s = await read(); return !!s.plan || Object.keys(s.progress).length > 0 || Object.keys(s.surahs).length > 0; },
    async markImported(uid) { const s = await read(); await write({ ...s, importedTo: uid }); },
    async importedTo() { return (await read()).importState?.to ?? null; },
    async importState() { return (await read()).importState ?? null; },
    async setImportState(j) { const s = await read(); await write({ ...s, importState: j, importedTo: null }); },
    async archiveAndResetIf(hash, tag) {
      const raw = await kv.get(key);
      if (!raw) return 'empty';
      if (guestDataHash(parseGuest(raw)) !== hash) return 'changed';
      const archiveKey = `${key}.archive.${tag.replace(/[^a-zA-Z0-9_-]/g, '_')}.${Date.now()}`;
      await kv.set(archiveKey, raw);  // if this fails nothing was removed; the journal stays 'committed' and finalizing is retried
      await kv.remove(key);
      return 'reset';
    },
    async clear() { await kv.remove(key); },
    async archiveAndReset(tag) {
      const raw = await kv.get(key);
      const archiveKey = `${key}.archive.${tag.replace(/[^a-zA-Z0-9_-]/g, '_')}.${Date.now()}`;
      if (raw) await kv.set(archiveKey, raw);
      await kv.remove(key);
      return archiveKey;
    },
  };
}

/** In-memory KeyValue (tests, previews). */
export function memoryKV(): KeyValue {
  const m = new Map<string, string>();
  return { async get(k) { return m.get(k) ?? null; }, async set(k, v) { m.set(k, v); }, async remove(k) { m.delete(k); } };
}

function structuredCloneSafe<T>(x: T): T { return JSON.parse(JSON.stringify(x)); }
