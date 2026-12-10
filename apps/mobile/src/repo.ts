import {
  collection, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, writeBatch,
} from '@react-native-firebase/firestore';
import {
  ayahIdOf, buildImport, buildSessionWrites, chunk, inventoryPages, pageOfId, paths, planFromDoc, progressFromDocs, surahsFromDocs, SERVER,
  type DayDoc, type PageProgress, type ProgressState, type SessionDoc, type StudentRepo, type StudentSnapshot, type SurahProgress,
} from '@rafiq/core';
import { clients } from './firebase';

export type { StudentSnapshot, StudentRepo } from '@rafiq/core';

function materialize<T extends object>(o: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = v === SERVER ? serverTimestamp() : v;
  return out;
}
const data = (d: { data(): unknown }) => d.data() as Record<string, unknown>;

export interface CloudRepo extends StudentRepo {
  importLocal(uid: string, local: ProgressState, today: string): Promise<{ plan: boolean; pages: number; surahs: number }>;
  loadServer(uid: string): Promise<StudentSnapshot>;
}

/** Same contract as the web repo (packages/web-shared/src/studentRepo.ts) so data syncs 1:1. */
export function firestoreRepo(): CloudRepo {
  async function loadFrom(uid: string, server: boolean): Promise<StudentSnapshot> {
      const { db } = clients();
      const [planSnap, pagesSnap, surahSnap, daysSnap, sessSnap] = await Promise.all([
        (server ? getDocFromServer : getDoc)(doc(db, paths.plan(uid))),
        (server ? getDocsFromServer : getDocs)(collection(db, paths.pages(uid))),
        (server ? getDocsFromServer : getDocs)(collection(db, paths.surahs(uid))),
        (server ? getDocsFromServer : getDocs)(query(collection(db, paths.days(uid)), orderBy('date', 'desc'), limit(90))),
        (server ? getDocsFromServer : getDocs)(query(collection(db, paths.sessions(uid)), orderBy('createdAt', 'desc'), limit(20))),
      ]);
      return {
        plan: planFromDoc(planSnap.data() as Record<string, unknown> | undefined),
        progress: progressFromDocs(pagesSnap.docs.map(data)),
        surahs: surahsFromDocs(surahSnap.docs.map(data)),
        days: daysSnap.docs.map(d => d.data() as DayDoc),
        sessions: sessSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<SessionDoc, 'id'>) })),
      };
    }
  return {
    async load(uid) { return loadFrom(uid, false); },
    /** Server-only read (fails when offline instead of answering from the local cache) — used by the offline outbox. */
    async loadServer(uid) { return loadFrom(uid, true); },
    async savePlan(uid, plan) {
      await setDoc(doc(clients().db, paths.plan(uid)), { ...plan, updatedAt: serverTimestamp() });
    },
    async commitSession(uid, snap, today, input, sessionId) {
      if (!snap.plan) throw new Error('No plan');
      const plan = snap.plan;
      const { db } = clients();
      const touchedPages = new Set([...input.memorized, ...Object.keys(input.ratings).map(Number)]);
      for (const x of input.ayahs ?? []) for (let a = x.from; a <= x.to; a++) touchedPages.add(pageOfId(ayahIdOf(x.surah, a)));
      const touchedSurahs = [...new Set([...(input.ayahs ?? []).map(x => x.surah), ...Object.keys(input.surahRatings ?? {}).map(Number)])];
      return runTransaction(db, async tx => {
        if ((await tx.get(doc(db, paths.sessions(uid), sessionId))).exists()) return { writes: null, duplicate: true };
        const daySnap = await tx.get(doc(db, paths.day(uid, today)));
        const fresh: Record<number, PageProgress> = { ...snap.progress };
        for (const p of touchedPages) {
          const ps = await tx.get(doc(db, paths.page(uid, p)));
          if (ps.exists()) Object.assign(fresh, progressFromDocs([data(ps)])); else delete fresh[p];
        }
        const freshSurahs: Record<number, SurahProgress> = { ...snap.surahs };
        for (const n of touchedSurahs) {
          const ss = await tx.get(doc(db, paths.surah(uid, n)));
          if (ss.exists()) Object.assign(freshSurahs, surahsFromDocs([data(ss)])); else delete freshSurahs[n];
        }
        const prev = daySnap.exists() ? (daySnap.data() as DayDoc) : undefined;
        const w = buildSessionWrites(plan, fresh, today, input, 'android', sessionId,
          prev ? { newDone: prev.newDone, reviewDone: prev.reviewDone, newAyahsDone: prev.newAyahsDone ?? 0 } : undefined, freshSurahs);
        for (const p of w.pages) tx.set(doc(db, paths.page(uid, p.page)), materialize(p));
        for (const x of w.surahs) tx.set(doc(db, paths.surah(uid, x.surah)), materialize(x));
        tx.set(doc(db, paths.sessions(uid), sessionId), materialize(w.session));
        tx.set(doc(db, paths.day(uid, today)), materialize(w.day));
        return { writes: w, duplicate: false };
      });
    },
    async addInventory(uid, snap, pages, today) {
      if (!snap.plan) throw new Error('No plan');
      const { db } = clients();
      const existing = progressFromDocs((await getDocs(collection(db, paths.pages(uid)))).docs.map(data));
      const docs = inventoryPages(snap.plan, pages, existing, today);
      for (const part of chunk(docs)) {
        const b = writeBatch(db);
        for (const x of part) b.set(doc(db, paths.page(uid, x.page)), { ...x, lastSessionId: null, updatedAt: serverTimestamp() });
        await b.commit();
      }
      return docs.length;
    },
    async importLocal(uid, local, today) {
      const { db } = clients();
      const cloud = await this.load(uid);
      const im = buildImport(local, cloud, today);
      if (im.plan) await setDoc(doc(db, paths.plan(uid)), { ...im.plan, updatedAt: serverTimestamp() });
      const all: Array<[string, Record<string, unknown>]> = [
        ...im.pages.map(x => [paths.page(uid, x.page), materialize(x)] as [string, Record<string, unknown>]),
        ...im.surahs.map(x => [paths.surah(uid, x.surah), materialize(x)] as [string, Record<string, unknown>]),
      ];
      for (const part of chunk(all)) {
        const b = writeBatch(db);
        for (const [path, d] of part) b.set(doc(db, path), d);
        await b.commit();
      }
      return { plan: !!im.plan, pages: im.pages.length, surahs: im.surahs.length };
    },
  };
}
