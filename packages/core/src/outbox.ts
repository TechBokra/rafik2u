/**
 * Offline memorization and revision for signed-in learners (v0.4.0).
 *
 * Guarantees:
 *  - DURABLE FIRST: a session is written to the device's per-account outbox before any network attempt, so a
 *    crash, a closed app or days without a connection cannot lose it.
 *  - Sessions replay in order, with their ORIGINAL date (the record stays honest), through the normal
 *    idempotent, transactional commit. A session that already reached the server is recognised (duplicate).
 *  - Nothing is ever discarded automatically. A session that the server state no longer accepts (e.g. the same
 *    page was reviewed on another device meanwhile) becomes a CONFLICT and stays stored until the learner
 *    explicitly resolves it: retry, save the parts that still apply, or discard it.
 *  - Per account: the outbox key includes the uid; another account on the same device never sees or replays it.
 *  - While items are pending, the learner sees their progress applied on top of the last known server state.
 */
import type { SessionInput } from './studentData';
import { buildSessionWrites } from './studentData';
import { buildDailyTasks } from './memorization';
import type { CommitResult, KeyValue, StudentSnapshot } from './repo';
import { localRepo, memoryKV } from './repo';
import type { CloudRepo } from './learnerSession';

export interface OutboxItem {
  sessionId: string;
  date: string;
  input: SessionInput;
  createdAt: string;
  status: 'pending' | 'conflict';
  attempts: number;
  /** Why the server state no longer accepts this session (for the learner, in plain words). */
  conflict?: string;
}
export interface QueuedResult extends CommitResult { queued?: boolean }
export type FlushReport = { committed: string[]; conflicts: string[]; offline: boolean };

export const OUTBOX_PREFIX = 'rafiq.outbox.v1.';
export const SNAPCACHE_PREFIX = 'rafiq.snapcache.v1.';

const NETWORK = /offline|network|unavailable|timed? ?out|deadline|failed to fetch|ECONN|ENOTFOUND/i;
export function isNetworkError(e: unknown): boolean {
  const code = String((e as { code?: string })?.code ?? '');
  if (/unavailable|deadline-exceeded|network-request-failed|timeout/.test(code)) return true;
  if (/permission-denied|invalid-argument|failed-precondition|aborted/.test(code)) return false;
  return NETWORK.test(String((e as Error)?.message ?? e));
}
export class OutboxTimeoutError extends Error { code = 'deadline-exceeded'; constructor() { super('request timed out'); } }
const withTimeout = <T>(p: Promise<T>, ms: number) => new Promise<T>((res, rej) => {
  const t = setTimeout(() => rej(new OutboxTimeoutError()), ms);
  p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
});

export interface OutboxOptions { client?: 'web' | 'android'; timeoutMs?: number; now?: () => string; onChange?: (uid: string, items: OutboxItem[]) => void }

export function outboxRepo(cloud: CloudRepo, kv: KeyValue, opts: OutboxOptions = {}) {
  const timeout = opts.timeoutMs ?? 20000;
  const now = opts.now ?? (() => new Date().toISOString());
  const key = (uid: string) => `${OUTBOX_PREFIX}${uid}`;
  const cacheKey = (uid: string) => `${SNAPCACHE_PREFIX}${uid}`;
  const read = async (uid: string): Promise<OutboxItem[]> => { try { return JSON.parse((await kv.get(key(uid))) ?? '[]'); } catch { return []; } };
  const write = async (uid: string, items: OutboxItem[]) => {
    if (items.length) await kv.set(key(uid), JSON.stringify(items)); else await kv.remove(key(uid));
    opts.onChange?.(uid, items);
  };
  const locks = new Map<string, Promise<unknown>>();
  const serial = <T>(uid: string, f: () => Promise<T>): Promise<T> => {
    const prev = locks.get(uid) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(f);
    locks.set(uid, next.catch(() => undefined));
    return next;
  };

  /**
   * Server state, or the last cached copy when offline. Uses the repo's server-only read when it has one:
   * Firestore's normal reads silently answer from the local cache while offline, which must not be mistaken
   * for a confirmed server state (found by the live test, v0.4.0).
   */
  async function serverState(uid: string): Promise<{ snap: StudentSnapshot; fresh: boolean }> {
    try {
      const snap = await withTimeout((cloud.loadServer ?? cloud.load).call(cloud, uid), timeout);
      await kv.set(cacheKey(uid), JSON.stringify(snap)).catch(() => undefined);
      return { snap, fresh: true };
    } catch (e) {
      const raw = isNetworkError(e) ? await kv.get(cacheKey(uid)) : null;
      if (!raw) throw e;
      return { snap: JSON.parse(raw) as StudentSnapshot, fresh: false };
    }
  }
  /** Apply pending items on top of a snapshot with the same engine (what the learner should see). */
  async function project(snap: StudentSnapshot, items: OutboxItem[]): Promise<StudentSnapshot> {
    const pending = items.filter(x => x.status === 'pending' && !snap.sessions.some(s => s.id === x.sessionId));
    if (!pending.length) return snap;
    const mkv = memoryKV();
    await mkv.set('p', JSON.stringify({ v: 1, ...snap }));
    const local = localRepo(mkv, opts.client ?? 'web', 'p');
    for (const x of pending) {
      try { await local.commitSession('p', await local.load('p'), x.date, x.input, x.sessionId); } catch { /* shown as conflict after the next sync */ }
    }
    return local.load('p');
  }

  async function flushLocked(uid: string): Promise<FlushReport> {
    const report: FlushReport = { committed: [], conflicts: [], offline: false };
    let items = await read(uid);
    for (const item of [...items]) {
      if (item.status !== 'pending') continue;
      try {
        const { snap, fresh } = await serverState(uid);
        if (!fresh) { report.offline = true; break; }
        await withTimeout(cloud.commitSession(uid, snap, item.date, item.input, item.sessionId), timeout);
        items = items.filter(x => x.sessionId !== item.sessionId);         // confirmed by the server (or duplicate)
        report.committed.push(item.sessionId);
      } catch (e) {
        if (isNetworkError(e)) {
          items = items.map(x => x.sessionId === item.sessionId ? { ...x, attempts: x.attempts + 1 } : x);
          report.offline = true; break;                                     // keep order: stop at the first offline failure
        }
        items = items.map(x => x.sessionId === item.sessionId ? { ...x, status: 'conflict' as const, attempts: x.attempts + 1, conflict: conflictAr(e) } : x);
        report.conflicts.push(item.sessionId);
      }
      await write(uid, items);
    }
    return report;
  }

  const api = {
    ...cloud,
    async load(uid: string): Promise<StudentSnapshot> {
      const [{ snap }, items] = await Promise.all([serverState(uid), read(uid)]);
      return project(snap, items);
    },
    /**
     * Validates against the learner's current view (immediate feedback for invalid input), stores the session
     * durably, then tries to sync. Offline → { queued: true }; the learner's progress shows it already.
     */
    async commitSession(uid: string, snap: StudentSnapshot, today: string, input: SessionInput, sessionId: string): Promise<QueuedResult> {
      if (!snap.plan) throw new Error('No plan');
      const writes = buildSessionWrites(snap.plan, snap.progress, today, input, opts.client ?? 'web', sessionId, undefined, snap.surahs); // throws on invalid input
      return serial(uid, async () => {
        const items = await read(uid);
        if (!items.some(x => x.sessionId === sessionId)) {
          items.push({ sessionId, date: today, input, createdAt: now(), status: 'pending', attempts: 0 });
          await write(uid, items);                                         // durable before any network attempt
        }
        const r = await flushLocked(uid);
        if (r.committed.includes(sessionId)) return { writes, duplicate: false };
        if (r.conflicts.includes(sessionId)) {
          const it = (await read(uid)).find(x => x.sessionId === sessionId);
          throw new OutboxConflictError(it?.conflict ?? '');
        }
        return { writes, duplicate: false, queued: true };
      });
    },
    flush: (uid: string) => serial(uid, () => flushLocked(uid)),
    items: read,
    /** Retry a conflicted session as-is (e.g. after the other device's change was undone). */
    retry: (uid: string, sessionId: string) => serial(uid, async () => {
      const items = (await read(uid)).map(x => x.sessionId === sessionId ? { ...x, status: 'pending' as const, conflict: undefined } : x);
      await write(uid, items);
      return flushLocked(uid);
    }),
    /**
     * Keep only the parts of a conflicted session that the current server state still accepts (by the
     * learner's explicit choice). Returns what was dropped; if nothing applies the item stays as a conflict.
     */
    applyCompatible: (uid: string, sessionId: string) => serial(uid, async () => {
      const items = await read(uid);
      const it = items.find(x => x.sessionId === sessionId);
      if (!it) return { applied: false, dropped: [] as string[] };
      const { snap, fresh } = await serverState(uid);
      if (!fresh || !snap.plan) return { applied: false, dropped: [], offline: true };
      const { input, dropped } = compatibleInput(snap, it.date, it.input);
      if (!hasWork(input)) return { applied: false, dropped };
      await write(uid, items.map(x => x.sessionId === sessionId ? { ...x, input, status: 'pending' as const, conflict: undefined } : x));
      const r = await flushLocked(uid);
      return { applied: r.committed.includes(sessionId), dropped };
    }),
    /** Explicit learner decision: remove a session that was never saved. */
    discard: (uid: string, sessionId: string) => serial(uid, async () => {
      await write(uid, (await read(uid)).filter(x => x.sessionId !== sessionId));
    }),
  };
  return api;
}
export type OutboxRepo = ReturnType<typeof outboxRepo>;

export class OutboxConflictError extends Error {
  code = 'outbox-conflict';
  constructor(public reasonAr: string) { super(`session conflicts with the current server state: ${reasonAr}`); }
}

function conflictAr(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/not due|not a new page|not today|Nothing to save|are not today/.test(m)) return 'تغيّر وردك من جهاز آخر بعد هذه الجلسة، فبعض ما فيها لم يعد مستحقًا.';
  if (/permission|denied/i.test(m)) return 'رفض الخادم حفظ هذه الجلسة كما هي.';
  return 'تعذّر حفظ هذه الجلسة كما هي.';
}
const hasWork = (i: SessionInput) => i.memorized.length + Object.keys(i.ratings).length + (i.ayahs?.length ?? 0) + Object.keys(i.surahRatings ?? {}).length > 0;

/** The subset of a session that the given state accepts for its date (pure; used for explicit resolution). */
export function compatibleInput(snap: StudentSnapshot, date: string, input: SessionInput): { input: SessionInput; dropped: string[] } {
  const t = buildDailyTasks(snap.plan!, snap.progress, date, snap.surahs);
  const dueP = new Set([...t.recentReview, ...t.farReview]);
  const dueS = new Set(t.surahReview.map(x => x.surah));
  const dropped: string[] = [];
  const ratings = Object.fromEntries(Object.entries(input.ratings).filter(([p]) => dueP.has(Number(p)) || (dropped.push(`page ${p}`), false)));
  const surahRatings = Object.fromEntries(Object.entries(input.surahRatings ?? {}).filter(([n]) => dueS.has(Number(n)) || (dropped.push(`surah review ${n}`), false)));
  const memorized = input.memorized.filter(p => t.newPages.includes(p) || (dropped.push(`new page ${p}`), false));
  const ayahs = (input.ayahs ?? []).flatMap(x => {
    const o = t.newAyahs.find(y => y.surah === x.surah);
    if (!o || x.from !== o.from) { dropped.push(`ayahs ${x.surah}:${x.from}-${x.to}`); return []; }
    return [{ ...x, to: Math.min(x.to, o.to) }];
  });
  return { input: { memorized, ratings, ayahs, surahRatings }, dropped };
}
