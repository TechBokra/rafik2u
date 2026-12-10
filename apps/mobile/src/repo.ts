import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, writeBatch,
} from '@react-native-firebase/firestore';
import {
  buildSessionWrites, chunk, inventoryPages, paths, planFromDoc, progressFromDocs, SERVER,
  type MemorizationPlan, type PageProgress, type SessionInput, type SessionWrites,
} from '@rafiq/core';
import { clients } from './firebase';

/** Same shape as the web repo (packages/web-shared/src/studentRepo.ts) so data syncs 1:1. */
export interface DayDoc { date: string; newDone: number; reviewDone: number; completed: boolean }
export interface SessionDoc { id: string; date: string; newPages: number[]; ratings: Record<string, string>; client: string }
export interface StudentSnapshot { plan: MemorizationPlan | null; progress: Record<number, PageProgress>; days: DayDoc[]; sessions: SessionDoc[] }
export interface CommitResult { writes: SessionWrites | null; duplicate: boolean }
export interface StudentRepo {
  load(uid: string): Promise<StudentSnapshot>;
  savePlan(uid: string, plan: MemorizationPlan): Promise<void>;
  /** Idempotent by sessionId — identical contract to the web repo. */
  commitSession(uid: string, snap: StudentSnapshot, today: string, input: SessionInput, sessionId: string): Promise<CommitResult>;
  addInventory(uid: string, snap: StudentSnapshot, pages: number[], today: string): Promise<number>;
}

function materialize<T extends object>(o: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = v === SERVER ? serverTimestamp() : v;
  return out;
}

export function firestoreRepo(): StudentRepo {
  return {
    async load(uid) {
      const { db } = clients();
      const [planSnap, pagesSnap, daysSnap, sessSnap] = await Promise.all([
        getDoc(doc(db, paths.plan(uid))),
        getDocs(collection(db, paths.pages(uid))),
        getDocs(query(collection(db, paths.days(uid)), orderBy('date', 'desc'), limit(90))),
        getDocs(query(collection(db, paths.sessions(uid)), orderBy('createdAt', 'desc'), limit(20))),
      ]);
      return {
        plan: planFromDoc(planSnap.data() as Record<string, unknown> | undefined),
        progress: progressFromDocs(pagesSnap.docs.map(d => d.data() as Record<string, unknown>)),
        days: daysSnap.docs.map(d => d.data() as DayDoc),
        sessions: sessSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<SessionDoc, 'id'>) })),
      };
    },
    async savePlan(uid, plan) {
      const { db } = clients();
      await setDoc(doc(db, paths.plan(uid)), { ...plan, updatedAt: serverTimestamp() });
    },
    async commitSession(uid, snap, today, input, sessionId) {
      if (!snap.plan) throw new Error('No plan');
      const plan = snap.plan;
      const { db } = clients();
      const touched = [...new Set([...input.memorized, ...Object.keys(input.ratings).map(Number)])];
      return runTransaction(db, async tx => {
        if ((await tx.get(doc(db, paths.sessions(uid), sessionId))).exists()) return { writes: null, duplicate: true };
        const daySnap = await tx.get(doc(db, paths.day(uid, today)));
        const fresh: Record<number, PageProgress> = { ...snap.progress };
        for (const p of touched) {
          const ps = await tx.get(doc(db, paths.page(uid, p)));
          if (ps.exists()) Object.assign(fresh, progressFromDocs([ps.data() as Record<string, unknown>])); else delete fresh[p];
        }
        const prev = daySnap.exists() ? (daySnap.data() as DayDoc) : undefined;
        const w = buildSessionWrites(plan, fresh, today, input, 'android', sessionId, prev);
        for (const p of w.pages) tx.set(doc(db, paths.page(uid, p.page)), materialize(p));
        tx.set(doc(db, paths.sessions(uid), sessionId), materialize(w.session));
        tx.set(doc(db, paths.day(uid, today)), materialize(w.day));
        return { writes: w, duplicate: false };
      });
    },
    async addInventory(uid, snap, pages, today) {
      if (!snap.plan) throw new Error('No plan');
      const { db } = clients();
      const existing = progressFromDocs((await getDocs(collection(db, paths.pages(uid)))).docs.map(d => d.data() as Record<string, unknown>));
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

/** Offline preview build: data lives in memory on the device and is labelled as demo. */
export function memoryRepo(): StudentRepo {
  let state: StudentSnapshot = { plan: null, progress: {}, days: [], sessions: [] };
  const clone = (s: StudentSnapshot): StudentSnapshot => JSON.parse(JSON.stringify(s));
  return {
    async load() { return clone(state); },
    async savePlan(_uid, plan) { state = { ...state, plan }; },
    async commitSession(_uid, snap, today, input, sessionId) {
      if (!snap.plan) throw new Error('No plan');
      if (state.sessions.some(x => x.id === sessionId)) return { writes: null, duplicate: true };
      const w = buildSessionWrites(snap.plan, state.progress, today, input, 'android', sessionId, state.days.find(d => d.date === today));
      const progress = { ...state.progress };
      for (const p of w.pages) { const { updatedAt: _u, lastSessionId: _l, ...rest } = p; progress[p.page] = rest; }
      state = {
        ...state, progress,
        days: [{ date: today, newDone: w.day.newDone, reviewDone: w.day.reviewDone, completed: w.day.completed }, ...state.days.filter(d => d.date !== today)],
        sessions: [{ id: sessionId, date: today, newPages: w.session.newPages, ratings: w.session.ratings, client: 'android' }, ...state.sessions],
      };
      return { writes: w, duplicate: false };
    },
    async addInventory(_uid, snap, pages, today) {
      if (!snap.plan) throw new Error('No plan');
      const docs = inventoryPages(snap.plan, pages, state.progress, today);
      const progress = { ...state.progress };
      for (const x of docs) progress[x.page] = x;
      state = { ...state, progress };
      return docs.length;
    },
  };
}
