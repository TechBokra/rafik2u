import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  buildSessionWrites, chunk, inventoryPages, paths, planFromDoc, progressFromDocs, SERVER,
  type MemorizationPlan, type PageProgress, type SessionInput, type SessionWrites,
} from '@rafiq/core';

export interface DayDoc { date: string; newDone: number; reviewDone: number; completed: boolean }
export interface SessionDoc { id: string; date: string; newPages: number[]; ratings: Record<string, string>; client: string }
export interface StudentSnapshot {
  plan: MemorizationPlan | null;
  progress: Record<number, PageProgress>;
  days: DayDoc[];
  sessions: SessionDoc[];
}

export interface CommitResult { writes: SessionWrites | null; duplicate: boolean }
export interface StudentRepo {
  load(uid: string): Promise<StudentSnapshot>;
  savePlan(uid: string, plan: MemorizationPlan): Promise<void>;
  /** Idempotent: the same sessionId is written at most once (retries / double taps are safe). */
  commitSession(uid: string, snap: StudentSnapshot, today: string, input: SessionInput, sessionId: string): Promise<CommitResult>;
  /** Declare already-memorized pages (initial inventory). Returns how many were added. */
  addInventory(uid: string, snap: StudentSnapshot, pages: number[], today: string): Promise<number>;
}

/** Replace the SERVER marker with the SDK's serverTimestamp(). */
function materialize<T extends object>(o: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = v === SERVER ? serverTimestamp() : v;
  return out;
}

export function firestoreRepo(db: Firestore, client: 'web' = 'web'): StudentRepo {
  return {
    async load(uid) {
      const [planSnap, pagesSnap, daysSnap, sessSnap] = await Promise.all([
        getDoc(doc(db, paths.plan(uid))),
        getDocs(collection(db, paths.pages(uid))),
        getDocs(query(collection(db, paths.days(uid)), orderBy('date', 'desc'), limit(90))),
        getDocs(query(collection(db, paths.sessions(uid)), orderBy('createdAt', 'desc'), limit(20))),
      ]);
      return {
        plan: planFromDoc(planSnap.data()),
        progress: progressFromDocs(pagesSnap.docs.map(d => d.data())),
        days: daysSnap.docs.map(d => d.data() as DayDoc),
        sessions: sessSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<SessionDoc, 'id'>) })),
      };
    },
    async savePlan(uid, plan) {
      await setDoc(doc(db, paths.plan(uid)), { ...plan, updatedAt: serverTimestamp() });
    },
    async commitSession(uid, snap, today, input, sessionId) {
      if (!snap.plan) throw new Error('No plan');
      const plan = snap.plan;
      const touched = [...new Set([...input.memorized, ...Object.keys(input.ratings).map(Number)])];
      return runTransaction(db, async tx => {
        // 1. Idempotency: a retried submission finds its own session and stops.
        if ((await tx.get(doc(db, paths.sessions(uid), sessionId))).exists()) return { writes: null, duplicate: true };
        // 2. Fresh state for everything this session touches (protects against stale snapshots / other devices).
        const daySnap = await tx.get(doc(db, paths.day(uid, today)));
        const fresh: Record<number, PageProgress> = { ...snap.progress };
        for (const p of touched) {
          const ps = await tx.get(doc(db, paths.page(uid, p)));
          if (ps.exists()) Object.assign(fresh, progressFromDocs([ps.data()])); else delete fresh[p];
        }
        const prev = daySnap.exists() ? (daySnap.data() as DayDoc) : undefined;
        const w = buildSessionWrites(plan, fresh, today, input, client, sessionId, prev);
        for (const p of w.pages) tx.set(doc(db, paths.page(uid, p.page)), materialize(p));
        tx.set(doc(db, paths.sessions(uid), sessionId), materialize(w.session));
        tx.set(doc(db, paths.day(uid, today)), materialize(w.day));
        return { writes: w, duplicate: false };
      });
    },
    async addInventory(uid, snap, pages, today) {
      if (!snap.plan) throw new Error('No plan');
      // Re-read existing pages so a stale snapshot never turns a create into a forbidden overwrite.
      const existing = progressFromDocs((await getDocs(collection(db, paths.pages(uid)))).docs.map(d => d.data()));
      const docs = inventoryPages(snap.plan, pages, existing, today);
      for (const part of chunk(docs)) {
        const b = writeBatch(db);
        for (const x of part) b.set(doc(db, paths.page(uid, x.page)), { ...x, lastSessionId: null, updatedAt: serverTimestamp() });
        await b.commit();
      }
      return docs.length;
    },
  };
}

/** Offline demo repo (no network). Clearly labelled in the UI as demo data. */
export function memoryRepo(): StudentRepo {
  const store = new Map<string, StudentSnapshot>();
  const get = (uid: string) => store.get(uid) ?? { plan: null, progress: {}, days: [], sessions: [] };
  return {
    async load(uid) { return structuredClone(get(uid)); },
    async savePlan(uid, plan) { store.set(uid, { ...get(uid), plan }); },
    async commitSession(uid, snap, today, input, sessionId) {
      if (!snap.plan) throw new Error('No plan');
      const cur = get(uid);
      if (cur.sessions.some(x => x.id === sessionId)) return { writes: null, duplicate: true };
      const w = buildSessionWrites(snap.plan, cur.progress, today, input, 'web', sessionId, cur.days.find(d => d.date === today));
      const progress = { ...cur.progress };
      for (const p of w.pages) { const { updatedAt: _u, lastSessionId: _l, ...rest } = p; progress[p.page] = rest; }
      const day: DayDoc = { date: today, newDone: w.day.newDone, reviewDone: w.day.reviewDone, completed: w.day.completed };
      store.set(uid, {
        ...cur, progress,
        days: [day, ...cur.days.filter(d => d.date !== today)],
        sessions: [{ id: sessionId, date: today, newPages: w.session.newPages, ratings: w.session.ratings, client: 'web' }, ...cur.sessions],
      });
      return { writes: w, duplicate: false };
    },
    async addInventory(uid, snap, pages, today) {
      if (!snap.plan) throw new Error('No plan');
      const cur = get(uid);
      const docs = inventoryPages(snap.plan, pages, cur.progress, today);
      const progress = { ...cur.progress };
      for (const x of docs) progress[x.page] = x;
      store.set(uid, { ...cur, progress });
      return docs.length;
    },
  };
}

/** Admin-only reads (rules allow admin get/list; no writes). */
export async function listStudents(db: Firestore): Promise<{ uid: string; displayName: string }[]> {
  const s = await getDocs(query(collection(db, 'users'), limit(200)));
  return s.docs.map(d => ({ uid: d.id, displayName: String(d.data().displayName ?? '') }));
}
