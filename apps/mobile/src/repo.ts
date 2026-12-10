import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, writeBatch,
} from '@react-native-firebase/firestore';
import {
  buildSessionWrites, paths, planFromDoc, progressFromDocs, SERVER,
  type MemorizationPlan, type PageProgress, type SessionInput, type SessionWrites,
} from '@rafiq/core';
import { clients } from './firebase';

/** Same shape as the web repo (packages/web-shared/src/studentRepo.ts) so data syncs 1:1. */
export interface DayDoc { date: string; newDone: number; reviewDone: number; completed: boolean }
export interface SessionDoc { id: string; date: string; newPages: number[]; ratings: Record<string, string>; client: string }
export interface StudentSnapshot { plan: MemorizationPlan | null; progress: Record<number, PageProgress>; days: DayDoc[]; sessions: SessionDoc[] }
export interface StudentRepo {
  load(uid: string): Promise<StudentSnapshot>;
  savePlan(uid: string, plan: MemorizationPlan): Promise<void>;
  commitSession(uid: string, snap: StudentSnapshot, today: string, input: SessionInput): Promise<SessionWrites>;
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
    async commitSession(uid, snap, today, input) {
      if (!snap.plan) throw new Error('No plan');
      const { db } = clients();
      const w = buildSessionWrites(snap.plan, snap.progress, today, input, 'android', snap.days.find(d => d.date === today));
      const b = writeBatch(db);
      for (const p of w.pages) b.set(doc(db, paths.page(uid, p.page)), materialize(p));
      b.set(doc(collection(db, paths.sessions(uid))), materialize(w.session));
      b.set(doc(db, paths.day(uid, today)), materialize(w.day));
      await b.commit();
      return w;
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
    async commitSession(_uid, snap, today, input) {
      if (!snap.plan) throw new Error('No plan');
      const w = buildSessionWrites(snap.plan, state.progress, today, input, 'android', state.days.find(d => d.date === today));
      const progress = { ...state.progress };
      for (const p of w.pages) { const { updatedAt: _u, ...rest } = p; progress[p.page] = rest; }
      state = {
        ...state, progress,
        days: [{ date: today, newDone: w.day.newDone, reviewDone: w.day.reviewDone, completed: w.day.completed }, ...state.days.filter(d => d.date !== today)],
        sessions: [{ id: `demo-${Date.now()}`, date: today, newPages: w.session.newPages, ratings: w.session.ratings, client: 'android' }, ...state.sessions],
      };
      return w;
    },
  };
}
