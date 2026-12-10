import {
  collection, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  ayahIdOf, pageOfId, buildImport, buildSessionWrites, chunk, inventoryPages, paths, planFromDoc, progressFromDocs, surahsFromDocs, SERVER,
  type CommitResult, type DayDoc, type PageProgress, type ProgressState, type SessionDoc, type StudentRepo, type StudentSnapshot, type SurahProgress,
} from '@rafiq/core';

export type { CommitResult, DayDoc, SessionDoc, StudentRepo, StudentSnapshot } from '@rafiq/core';
export { localRepo, memoryKV, emptySnapshot } from '@rafiq/core';

/** Replace the SERVER marker with the SDK's serverTimestamp(). */
function materialize<T extends object>(o: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = v === SERVER ? serverTimestamp() : v;
  return out;
}

export interface CloudRepo extends StudentRepo {
  /** Guest → account: create-only merge of local progress. Returns counts of documents created. */
  importLocal(uid: string, local: ProgressState, today: string): Promise<{ plan: boolean; pages: number; surahs: number }>;
  loadServer(uid: string): Promise<StudentSnapshot>;
}

export function firestoreRepo(db: Firestore, client: 'web' = 'web'): CloudRepo {
  async function loadFrom(uid: string, server: boolean): Promise<StudentSnapshot> {
      const [planSnap, pagesSnap, surahSnap, daysSnap, sessSnap] = await Promise.all([
        (server ? getDocFromServer : getDoc)(doc(db, paths.plan(uid))),
        (server ? getDocsFromServer : getDocs)(collection(db, paths.pages(uid))),
        (server ? getDocsFromServer : getDocs)(collection(db, paths.surahs(uid))),
        (server ? getDocsFromServer : getDocs)(query(collection(db, paths.days(uid)), orderBy('date', 'desc'), limit(90))),
        (server ? getDocsFromServer : getDocs)(query(collection(db, paths.sessions(uid)), orderBy('createdAt', 'desc'), limit(20))),
      ]);
      return {
        plan: planFromDoc(planSnap.data()),
        progress: progressFromDocs(pagesSnap.docs.map(d => d.data())),
        surahs: surahsFromDocs(surahSnap.docs.map(d => d.data())),
        days: daysSnap.docs.map(d => d.data() as DayDoc),
        sessions: sessSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<SessionDoc, 'id'>) })),
      };
    }
  return {
    async load(uid) { return loadFrom(uid, false); },
    /** Server-only read (fails when offline instead of answering from the local cache) — used by the offline outbox. */
    async loadServer(uid) { return loadFrom(uid, true); },
    async savePlan(uid, plan) {
      await setDoc(doc(db, paths.plan(uid)), { ...plan, updatedAt: serverTimestamp() });
    },
    async commitSession(uid, snap, today, input, sessionId): Promise<CommitResult> {
      if (!snap.plan) throw new Error('No plan');
      const plan = snap.plan;
      const touchedSurahs = [...new Set([...(input.ayahs ?? []).map(x => x.surah), ...Object.keys(input.surahRatings ?? {}).map(Number)])];
      return runTransaction(db, async tx => {
        // 1. Idempotency: a retried submission finds its own session and stops.
        if ((await tx.get(doc(db, paths.sessions(uid), sessionId))).exists()) return { writes: null, duplicate: true };
        // 2. Fresh state for everything this session can touch (protects against stale snapshots / other devices).
        const daySnap = await tx.get(doc(db, paths.day(uid, today)));
        const fresh: Record<number, PageProgress> = { ...snap.progress };
        const touchedPages = new Set([...input.memorized, ...Object.keys(input.ratings).map(Number)]);
        // Ayah work can complete pages: read every page those segments touch.
        for (const x of input.ayahs ?? []) for (const pg of pagesOfSegment(x)) touchedPages.add(pg);
        for (const pg of touchedPages) {
          const ps = await tx.get(doc(db, paths.page(uid, pg)));
          if (ps.exists()) Object.assign(fresh, progressFromDocs([ps.data()])); else delete fresh[pg];
        }
        const freshSurahs: Record<number, SurahProgress> = { ...snap.surahs };
        for (const n of touchedSurahs) {
          const ss = await tx.get(doc(db, paths.surah(uid, n)));
          if (ss.exists()) Object.assign(freshSurahs, surahsFromDocs([ss.data()])); else delete freshSurahs[n];
        }
        const prev = daySnap.exists() ? (daySnap.data() as DayDoc) : undefined;
        const w = buildSessionWrites(plan, fresh, today, input, client, sessionId,
          prev ? { newDone: prev.newDone, reviewDone: prev.reviewDone, newAyahsDone: prev.newAyahsDone ?? 0 } : undefined, freshSurahs);
        for (const pg of w.pages) tx.set(doc(db, paths.page(uid, pg.page)), materialize(pg));
        for (const x of w.surahs) tx.set(doc(db, paths.surah(uid, x.surah)), materialize(x));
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
    async importLocal(uid, local, today) {
      const cloud = await this.load(uid);
      const im = buildImport(local, cloud, today);
      if (im.plan) await setDoc(doc(db, paths.plan(uid)), { ...im.plan, updatedAt: serverTimestamp() });
      const all: Array<[string, Record<string, unknown>]> = [
        ...im.pages.map(x => [paths.page(uid, x.page), materialize(x)] as [string, Record<string, unknown>]),
        ...im.surahs.map(x => [paths.surah(uid, x.surah), materialize(x)] as [string, Record<string, unknown>]),
      ];
      for (const part of chunk(all)) {
        const b = writeBatch(db);
        for (const [path, data] of part) b.set(doc(db, path), data);
        await b.commit();
      }
      return { plan: !!im.plan, pages: im.pages.length, surahs: im.surahs.length };
    },
  };
}

/** Pages touched by an ayah segment (used to read them fresh inside the transaction). */
function pagesOfSegment(x: { surah: number; from: number; to: number }): number[] {
  const out = new Set<number>();
  for (let a = x.from; a <= x.to; a++) out.add(pageOfId(ayahIdOf(x.surah, a)));
  return [...out];
}

/** Admin-only reads (rules allow admin get/list; no writes). */
export async function listStudents(db: Firestore): Promise<{ uid: string; displayName: string }[]> {
  const s = await getDocs(query(collection(db, 'users'), limit(200)));
  return s.docs.map(d => ({ uid: d.id, displayName: String(d.data().displayName ?? '') }));
}

/** Browser localStorage adapter for guest mode (private to this browser; never uploaded). */
export function browserKV() {
  return {
    async get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
    async set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* storage full or disabled: guest data stays in memory */ } },
    async remove(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };
}
