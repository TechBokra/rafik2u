/**
 * Storage-agnostic student repository contract + the guest (local-only) implementation.
 *
 * Guest mode keeps everything on the device (web: localStorage; Android: a private app file).
 * Nothing is sent anywhere until the learner creates an account or signs in; then `buildImport`
 * merges local progress into the cloud create-only (see studentData.ts).
 */
import { inventoryPages, type MemorizationPlan, type PageProgress, type SurahProgress } from './memorization';
import { mergeMemorizedInventory, parseMemorizedInventory, type MemorizedInventory } from './memorizedInventory';
import { applyExactSession, emptyExactLedger, parseExactLedger, parseExactReceipts, type ExactWardLedger, type ExactReceipt, type ExactSessionPolicy, type ExactSessionInput } from './exactWardLedger';
import type { AyahIdRange } from './ayahRanges';
import { buildSessionWrites, type SessionInput, type SessionWrites } from './studentData';

export interface DayDoc { date: string; newDone: number; reviewDone: number; newAyahsDone?: number; completed: boolean; lastSessionId?: string }
export interface SessionDoc { id: string; date: string; newPages: number[]; newAyahs?: { surah: number; from: number; to: number }[]; ratings: Record<string, string>; surahRatings?: Record<string, string>; client: string }
export interface StudentSnapshot {
  plan: MemorizationPlan | null;
  /** Explicit memorized coverage; absent for legacy snapshots. */
  memorizedInventory?: MemorizedInventory;
  /** Exact ward evidence; independent of declared coverage and legacy progress. */
  exactLedger?: ExactWardLedger;
  exactReceipts?: {id:string; date:string}[];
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
  /** Explicit coverage independent of plan (optional for legacy/test adapters). */
  declareMemorized?(uid: string, ranges: readonly AyahIdRange[]): Promise<number>;
  activateExactWard?(uid:string): Promise<void>;
  mergeExactWard?(uid:string,ledger:ExactWardLedger,receipts:ExactReceipt[]):Promise<void>;
  commitExactSession?(uid: string, today:string, policy:ExactSessionPolicy, input:ExactSessionInput, id:string): Promise<{duplicate:boolean;learned:number;reviewed:number}>;
}

/** Minimal async key-value storage (localStorage, a file, or memory). */
export interface KeyValue {
  get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void>;
  /** Optional cross-context lock (web tabs). It wraps the entire queued read-modify-write. */
  exclusive?<T>(key: string, op: () => Promise<T>): Promise<T>;
  /** False if this adapter cannot safely persist v2 inventory across independent browser tabs. */
  atomicInventory?: boolean;
}

export const GUEST_KEY = 'rafiq.guest.v1';
export const GUEST_STATE_VERSION = 1;
/** v2 is written only after an actual new inventory declaration. Old clients must refuse it. */
export const GUEST_INVENTORY_VERSION = 2;
export const GUEST_EXACT_WARD_VERSION = 3;

/**
 * Guest → account import journal (0.3.2), stored with the guest data so every step survives restarts:
 *   started   — the learner confirmed moving this data into account `to`; cloud writes may be partial.
 *               The data is claimed: it is never offered to any other account, and the import resumes for `to`.
 *   committed — every item is in account `to` (create-only). Finalizing archives and resets the guest space,
 *               but only if the guest data is still exactly what was imported (`hash`); if the learner kept
 *               practising as a guest meanwhile, nothing is reset and the newer work stays visible, offered
 *               to `to` only.
 *   partial   — (RAFIQ-14) the transferable items are in account `to`, but the device holds memorized content the
 *               account lacks (a conflict the create-only import cannot resolve). Nothing is archived or reset; the
 *               data stays claimed by `to` and visible on the device until the learner decides.
 */
export interface ImportJournal { to: string; phase: 'started' | 'committed' | 'partial'; hash: string; at: string }
interface Stored extends StudentSnapshot { v: number; importedTo?: string | null; importState?: ImportJournal | null }

/** Stable fingerprint of the learner data only (no journal), used for compare-and-swap. */
export function guestDataHash(x: Pick<StudentSnapshot, 'plan' | 'progress' | 'surahs' | 'days' | 'sessions' | 'memorizedInventory' | 'exactLedger' | 'exactReceipts'>): string {
  const fields: unknown[] = [x.plan ?? null, x.progress ?? {}, x.surahs ?? {}, x.days ?? [], x.sessions ?? []];
  // Preserve legacy import journal hashes. Any declaration changes the CAS fingerprint.
  if (x.memorizedInventory !== undefined) fields.push(parseMemorizedInventory(x.memorizedInventory));
  if (x.exactLedger !== undefined) fields.push(parseExactLedger(x.exactLedger), x.exactReceipts ?? []);
  const str = JSON.stringify(fields);
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = (Math.imul(h2, 31) + c) >>> 0; }
  return `${h1.toString(16)}-${h2.toString(16)}-${str.length}`;
}

/**
 * Stored guest data that exists but cannot be used safely: not JSON, a different version (e.g. written by a newer
 * app), or the wrong shape. RAFIQ-14 review: this used to become an empty snapshot, which the next save then
 * wrote over the real progress. It now stops the load; the stored data stays untouched.
 */
export class GuestDataError extends Error {
  constructor(readonly reason: 'unreadable' | 'version' | 'shape') { super(`Guest data is ${reason === 'version' ? 'from an incompatible version' : reason}`); this.name = 'GuestDataError'; }
}

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const recordsOf = (x: unknown, key: string) => isRecord(x) && Object.values(x).every(v => isRecord(v) && Number.isInteger(v[key]));

/** Parse stored guest data. No data → an empty snapshot; data that exists but is not usable → GuestDataError. */
export function parseGuest(raw: string | null): Stored {
  if (raw === null || raw === '') return { v: GUEST_STATE_VERSION, ...emptySnapshot() };
  let x: unknown;
  try { x = JSON.parse(raw); } catch { throw new GuestDataError('unreadable'); }
  if (!isRecord(x)) throw new GuestDataError('shape');
  if (x.v !== GUEST_STATE_VERSION && x.v !== GUEST_INVENTORY_VERSION && x.v !== GUEST_EXACT_WARD_VERSION) throw new GuestDataError('version');
  let inventory: MemorizedInventory | undefined, ledger: ExactWardLedger | undefined, receipts: Stored['exactReceipts'];
  try {
    if (x.v === GUEST_EXACT_WARD_VERSION) {
      if (x.memorizedInventory !== undefined) inventory = parseMemorizedInventory(x.memorizedInventory);
      ledger = parseExactLedger(x.exactLedger);
      receipts = parseExactReceipts(x.exactReceipts);
    } else if (x.exactLedger !== undefined || x.exactReceipts !== undefined) throw new Error('Exact ward requires guest v3');
    else if (x.v === GUEST_INVENTORY_VERSION) inventory = parseMemorizedInventory(x.memorizedInventory);
    else if (x.memorizedInventory !== undefined) throw new Error('Inventory requires guest v2');
  } catch { throw new GuestDataError('shape'); }
  const ok = (x.plan === null || x.plan === undefined || (isRecord(x.plan) && x.plan.version === 1))
    && (x.progress === undefined || recordsOf(x.progress, 'page'))
    && (x.surahs === undefined || recordsOf(x.surahs, 'surah'))
    && (x.days === undefined || Array.isArray(x.days))
    && (x.sessions === undefined || Array.isArray(x.sessions));
  if (!ok) throw new GuestDataError('shape');
  const j = x.importState as ImportJournal | undefined;
  const importState: ImportJournal | null = j && typeof j.to === 'string' ? j
    // 0.3.0 marker: everything up to then was imported into that account.
    : x.importedTo ? { to: String(x.importedTo), phase: 'committed', hash: '', at: '' } : null;
  return {
    v: x.v, ...(inventory ? { memorizedInventory: inventory } : {}), ...(ledger ? {exactLedger:ledger,exactReceipts:receipts} : {}), plan: (x.plan as MemorizationPlan | null) ?? null,
    progress: (x.progress as Stored['progress']) ?? {}, surahs: (x.surahs as Stored['surahs']) ?? {},
    days: (x.days as Stored['days']) ?? [], sessions: (x.sessions as Stored['sessions']) ?? [],
    importedTo: (x.importedTo as string | null) ?? null, importState,
  };
}

/**
 * One queue per storage and key, shared by every localRepo over the same KeyValue object, so read-modify-write
 * operations (commit, plan, journal, archive) never interleave and lose an update.
 */
const repoQueues = new WeakMap<KeyValue, Map<string, Promise<unknown>>>();
function serialized<T>(kv: KeyValue, key: string, op: () => Promise<T>): Promise<T> {
  let m = repoQueues.get(kv); if (!m) { m = new Map(); repoQueues.set(kv, m); }
  const prev = m.get(key) ?? Promise.resolve();
  const locked = () => kv.exclusive ? kv.exclusive(key, op) : op();
  const run = prev.then(locked, locked);
  const tail = run.then(() => undefined, () => undefined);
  m.set(key, tail);
  void tail.then(() => { if (m!.get(key) === tail) m!.delete(key); });
  return run;
}

export type LocalRepo = StudentRepo & {
  activateExactWard(uid:string): Promise<void>;
  /** Development transaction; not exposed to UI until cloud parity. */
  commitExactSession(uid: string, today:string, policy:ExactSessionPolicy, input:ExactSessionInput, id:string): Promise<{duplicate:boolean;learned:number;reviewed:number}>;
  /** Internal 15B.1 action: explicit declaration, independent of a plan. Not exposed in UI yet. */
  declareMemorized(uid: string, ranges: readonly AyahIdRange[]): Promise<number>;
  hasData(): Promise<boolean>; markImported(uid: string): Promise<void>; importedTo(): Promise<string | null>; clear(): Promise<void>;
  importState(): Promise<ImportJournal | null>;
  /** Writes the journal without touching the learner data (read-modify-write of the same record). */
  setImportState(j: ImportJournal | null): Promise<void>;
  /** Archive + reset only if the learner data still has `hash`. Returns 'reset' | 'changed' (nothing reset) | 'empty'. */
  archiveAndResetIf(hash: string, tag: string): Promise<'reset' | 'changed' | 'empty'>;
  /** Move the guest data to a local archive key (kept on the device, never offered again) and reset the guest space. */
  archiveAndReset(tag: string): Promise<string>;
};

export function localRepo(kv: KeyValue, client: 'web' | 'android' = 'web', key = GUEST_KEY): LocalRepo {
  const read = async () => {
    const state = parseGuest(await kv.get(key));
    if (kv.atomicInventory === false && (state.memorizedInventory !== undefined || state.exactLedger !== undefined)) throw new Error('Inventory storage requires cross-tab locking');
    return state;
  };
  const write = (s: Stored) => kv.set(key, JSON.stringify(s));
  const strip = ({ v: _v, importedTo: _i, importState: _j, ...rest }: Stored): StudentSnapshot => structuredCloneSafe(rest);
  const api: LocalRepo = {
    async load() { return strip(await read()); },
    async savePlan(_uid, plan) { const s = await read(); await write({ ...s, plan }); },
    async commitSession(_uid, _snap, today, input, sessionId) {
      const cur = await read();
      if (cur.exactLedger) throw new Error('Use exact ward session');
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
      if (cur.exactLedger) throw new Error('Use exact coverage');
      if (!cur.plan) throw new Error('No plan');
      const docs = inventoryPages(cur.plan, pages, cur.progress, today);
      const progress = { ...cur.progress };
      for (const x of docs) progress[x.page] = x;
      await write({ ...cur, progress });
      return docs.length;
    },
    async declareMemorized(_uid, ranges) {
      if (kv.atomicInventory === false) throw new Error('Inventory storage requires cross-tab locking');
      const cur = await read();
      const { inventory, added } = mergeMemorizedInventory(cur.memorizedInventory, ranges);
      if (added > 0) {
        await write({ ...cur, v: cur.exactLedger ? GUEST_EXACT_WARD_VERSION : GUEST_INVENTORY_VERSION, memorizedInventory: inventory });
        if ((await read()).memorizedInventory?.bits !== inventory.bits) throw new Error('Inventory write not persisted');
      }
      return added;
    },
    async activateExactWard() {
      if (kv.atomicInventory===false)throw new Error('Exact ward storage requires cross-tab locking');
      const cur=await read();
      if(!cur.exactLedger){
        await write({...cur,v:GUEST_EXACT_WARD_VERSION,exactLedger:emptyExactLedger(),exactReceipts:[]});
        if(!(await read()).exactLedger)throw new Error('Exact activation not persisted');
      }
    },
    async commitExactSession(_uid,today,policy,input,id) {
      if (kv.atomicInventory === false) throw new Error('Exact ward storage requires cross-tab locking');
      if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw new Error('Invalid session ID');
      const cur=await read(), receipts=cur.exactReceipts??[];
      if(receipts.some(x=>x.id===id))return {duplicate:true,learned:0,reviewed:0};
      const result=applyExactSession(cur,cur.exactLedger??emptyExactLedger(),today,policy,input);
      const next:Stored={...cur,v:GUEST_EXACT_WARD_VERSION,exactLedger:result.ledger,exactReceipts:[{id,date:today},...receipts].slice(0,200)};
      await write(next);
      const confirmed=await read();
      if(confirmed.exactLedger?.learned!==next.exactLedger?.learned || confirmed.exactLedger?.reviewed!==next.exactLedger?.reviewed || confirmed.exactReceipts?.[0]?.id!==id) throw new Error('Exact session not persisted');
      return {duplicate:false,learned:result.learned,reviewed:result.reviewed};
    },
    async hasData() { const s = await read(); return !!s.exactLedger || !!s.memorizedInventory || !!s.plan || Object.keys(s.progress).length > 0 || Object.keys(s.surahs).length > 0; },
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
  // RAFIQ-14 review: every operation is queued per storage and key, so concurrent read-modify-writes cannot interleave.
  const queued = {} as Record<string, (...a: unknown[]) => Promise<unknown>>;
  for (const [name, fn] of Object.entries(api)) queued[name] = (...a: unknown[]) => serialized(kv, key, () => (fn as (...x: unknown[]) => Promise<unknown>)(...a));
  return queued as unknown as LocalRepo;
}

/** In-memory KeyValue (tests, previews). */
export function memoryKV(): KeyValue {
  const m = new Map<string, string>();
  return { async get(k) { return m.get(k) ?? null; }, async set(k, v) { m.set(k, v); }, async remove(k) { m.delete(k); } };
}

function structuredCloneSafe<T>(x: T): T { return JSON.parse(JSON.stringify(x)); }
