import {
  collection, doc, getDoc, getDocs, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  mergeMemorizedInventory, parseMemorizedInventory, applyExactSession, emptyExactLedger, parseExactLedger, parseExactReceipts, mergeExactLedgers, mergeExactReceipts,
  ayahIdOf, cleanPlan, pageOfId, buildImport, buildSessionWrites, chunk, inventoryPages, paths, planFromDoc, progressFromDocs, surahsFromDocs, SERVER,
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
}

export function firestoreRepo(db: Firestore, client: 'web' = 'web'): CloudRepo {
  return {
    async load(uid) {
      const [planSnap, pagesSnap, surahSnap, daysSnap, sessSnap, inventorySnap, exactSnap] = await Promise.all([
        getDoc(doc(db, paths.plan(uid))),
        getDocs(collection(db, paths.pages(uid))),
        getDocs(collection(db, paths.surahs(uid))),
        getDocs(query(collection(db, paths.days(uid)), orderBy('date', 'desc'), limit(90))),
        getDocs(query(collection(db, paths.sessions(uid)), orderBy('createdAt', 'desc'), limit(20))),
        getDoc(doc(db, paths.memorizedInventory(uid))),
        getDoc(doc(db, paths.exactWard(uid))),
      ]);
      const inventory = inventorySnap.data();
      const memorizedInventory = inventory === undefined ? undefined : parseMemorizedInventory({ version: inventory.version, bits: inventory.bits });
      const exact = exactSnap.data();
      const exactLedger=exact===undefined?undefined:parseExactLedger({version:exact.version,learned:exact.learned,reviewed:exact.reviewed});
      const exactReceipts=exact===undefined?undefined:parseExactReceipts(exact.receipts);
      return {
        ...(exactLedger?{exactLedger,exactReceipts}:{}),
        ...(memorizedInventory ? { memorizedInventory } : {}),
        plan: planFromDoc(planSnap.data()),
        progress: progressFromDocs(pagesSnap.docs.map(d => d.data())),
        surahs: surahsFromDocs(surahSnap.docs.map(d => d.data())),
        days: daysSnap.docs.map(d => d.data() as DayDoc),
        sessions: sessSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<SessionDoc, 'id'>) })),
      };
    },
    async declareMemorized(uid, ranges) {
      
      const ref = doc(db, paths.memorizedInventory(uid));
      return runTransaction(db, async tx => {
        const current = (await tx.get(ref)).data();
        const existing = current === undefined ? undefined : parseMemorizedInventory({ version: current.version, bits: current.bits });
        const { inventory, added } = mergeMemorizedInventory(existing, ranges);
        if (added > 0) tx.set(ref, { ...inventory, updatedAt: serverTimestamp() });
        return added;
      });
    },
    async activateExactWard(uid) {
      const ref=doc(db,paths.exactWard(uid));
      await runTransaction(db,async tx=>{
        if(!(await tx.get(ref)).exists())tx.set(ref,{...emptyExactLedger(),receipts:[],updatedAt:serverTimestamp()});
      });
    },
    async mergeExactWard(uid,ledger,localReceipts) {
      const ref=doc(db,paths.exactWard(uid));
      await runTransaction(db,async tx=>{
        const raw=(await tx.get(ref)).data();
        const current=raw===undefined?emptyExactLedger():parseExactLedger({version:raw.version,learned:raw.learned,reviewed:raw.reviewed});
        const receipts=raw===undefined?[]:parseExactReceipts(raw.receipts);
        tx.set(ref,{...mergeExactLedgers(current,ledger),receipts:mergeExactReceipts(receipts,localReceipts),updatedAt:serverTimestamp()});
      });
    },
    async commitExactSession(uid,today,policy,input,id) {
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))throw new Error('Invalid session ID');
      // After activation rules freeze legacy page/surah records. Read those from the
      // server, then transactionally refresh the mutable inventory and ledger.
      const ref=doc(db,paths.exactWard(uid));
      if(!(await getDoc(ref)).exists())throw new Error('Exact ward is not activated');
      const [pages,surahs]=await Promise.all([getDocsFromServer(collection(db,paths.pages(uid))),getDocsFromServer(collection(db,paths.surahs(uid)))]);
      const progress=progressFromDocs(pages.docs.map(d=>d.data())),legacySurahs=surahsFromDocs(surahs.docs.map(d=>d.data()));
      return runTransaction(db,async tx=>{
        const raw=(await tx.get(ref)).data();
        if(raw===undefined)throw new Error('Exact ward is not activated');
        const ledger=parseExactLedger({version:raw.version,learned:raw.learned,reviewed:raw.reviewed});
        const receipts=parseExactReceipts(raw.receipts);
        if(receipts.some(x=>x.id===id))return {duplicate:true,learned:0,reviewed:0};
        const inv=(await tx.get(doc(db,paths.memorizedInventory(uid)))).data();
        const memorizedInventory=inv===undefined?undefined:parseMemorizedInventory({version:inv.version,bits:inv.bits});
        const result=applyExactSession({memorizedInventory,progress,surahs:legacySurahs},ledger,today,policy,input);
        tx.set(ref,{...result.ledger,receipts:[{id,date:today},...receipts].slice(0,200),updatedAt:serverTimestamp()});
        return {duplicate:false,learned:result.learned,reviewed:result.reviewed};
      });
    },
    async savePlan(uid, plan) {
      await setDoc(doc(db, paths.plan(uid)), { ...cleanPlan(plan), updatedAt: serverTimestamp() });
    },
    async commitSession(uid, snap, today, input, sessionId): Promise<CommitResult> {
      if (!snap.plan) throw new Error('No plan');
      const touchedSurahs = [...new Set([...(input.ayahs ?? []).map(x => x.surah), ...Object.keys(input.surahRatings ?? {}).map(Number)])];
      return runTransaction(db, async tx => {
        // 1. Idempotency: a retried submission finds its own session and stops.
        if ((await tx.get(doc(db, paths.sessions(uid), sessionId))).exists()) return { writes: null, duplicate: true };
        // 2. Fresh state for everything this session can touch (protects against stale snapshots / other devices).
        const daySnap = await tx.get(doc(db, paths.day(uid, today)));
        const plan = planFromDoc((await tx.get(doc(db, paths.plan(uid)))).data() as Record<string, unknown> | undefined);
        if (!plan) throw new Error('not today: no current plan');
        const previous = daySnap.exists() ? daySnap.data() as DayDoc : undefined;
        if (previous?.lastSessionId !== snap.days.find(d => d.date === today)?.lastSessionId) throw new Error('not today: progress changed on another device');
        if (input.extra && previous?.completed === false) throw new Error('not today: complete the assigned ward first');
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
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return {
    atomicInventory: !!locks,
    // All new-code tabs share this origin-scoped lock. Without it, legacy v1 browsing stays
    // available, but new guest v2 inventory cannot be written/read with unsafe semantics.
    async exclusive<T>(key: string, op: () => Promise<T>): Promise<T> {
      return locks ? locks.request('rafiq:' + key, op) : op();
    },
    async get(k: string) { return localStorage.getItem(k); },
    async set(k: string, v: string) { localStorage.setItem(k, v); },
    async remove(k: string) { localStorage.removeItem(k); },
  };
}
