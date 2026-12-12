/**
 * Learner session controller (0.3.1) — framework-free, shared by the Android and web stores.
 *
 * Responsibilities:
 *  - Exactly one data owner at a time: the device guest, or one signed-in account.
 *  - Every load is tagged with its owner and an epoch; results from a previous owner are discarded,
 *    so stale data from another account is never shown, and saves are refused unless the data on
 *    screen belongs to the active owner.
 *  - Guest → account import only after EXPLICIT confirmation, with a preview of what will be added
 *    and what already exists (create-only: existing account progress is never overwritten).
 *  - After a successful import the guest data is archived on the device and the guest space reset,
 *    so the same guest progress can never be offered to (or imported into) another account.
 *  - 0.3.2: the import is journaled with the guest data (started → committed → finalized). A confirmed
 *    import always goes to the account that confirmed it, even if the learner switches accounts meanwhile;
 *    claimed data is never offered to another account; a failed import resumes for the same account; the
 *    guest space is reset only if it still holds exactly what was imported (compare-and-swap), so guest
 *    work done in the meantime is never lost; failed archive/reset steps are retried at start-up.
 */
import { coversExactLedger, type ExactSessionPolicy, type ExactSessionInput } from './exactWardLedger';
import type { SessionInput } from './studentData';
import { classifyImport, hasImportConflicts, hasTransferable, type SurahConflict } from './studentData';
import type { MemorizationPlan } from './memorization';
import type { CommitResult, StudentRepo, StudentSnapshot } from './repo';
import type { localRepo } from './repo';
import { guestDataHash } from './repo';
import { decodeMemorizedInventory } from './memorizedInventory';
import { countAyahRanges, subtractAyahRanges, type AyahIdRange } from './ayahRanges';

const inventoryRanges = (snap: StudentSnapshot) => snap.memorizedInventory === undefined ? [] : decodeMemorizedInventory(snap.memorizedInventory);
const missingInventory = (local: StudentSnapshot, cloud: StudentSnapshot) => subtractAyahRanges(inventoryRanges(local), inventoryRanges(cloud));
export type InventoryImportResult = { pages: number; surahs: number; plan: boolean; inventoryAyahs?: number };

export type GuestRepo = ReturnType<typeof localRepo>;
export interface CloudRepo extends StudentRepo {
  importLocal(uid: string, local: { plan: MemorizationPlan | null; progress: StudentSnapshot['progress']; surahs: StudentSnapshot['surahs'] }, today: string): Promise<{ plan: boolean; pages: number; surahs: number }>;
}

export interface ImportPreview {
  /** Account the preview was computed for (a preview is never applied to another account). */
  uid: string;
  /** A previous confirmed import into this account did not finish; confirming resumes it. */
  resume: boolean;
  inventoryAyahsToAdd?: number;
  exactWardToImport?: boolean;
  /** Binds the displayed inventory to the explicit confirmation. */
  inventoryHash?: string;
  pagesToAdd: number;
  pagesAlreadyInAccount: number;
  surahsToAdd: number;
  surahsAlreadyInAccount: number;
  /** The local plan is used only when the account has none. */
  planWillBeAdded: boolean;
  accountHasPlan: boolean;
  /** RAFIQ-14 review: the detail behind "already in account". */
  pagesIdentical: number;
  pagesCoveredByAccount: number;
  surahsIdentical: number;
  surahsCoveredByAccount: number;
  /** Device progress the account lacks and the import cannot add; it is never transferred or discarded. */
  surahConflicts: SurahConflict[];
  pageConflicts: number[];
  /** 'account-kept': both have a plan and they differ; the account's plan stays. */
  planStatus: 'add' | 'identical' | 'account-kept' | 'none';
}

export type Owner = { kind: 'guest' } | { kind: 'account'; uid: string };
export const ownerKey = (o: Owner) => (o.kind === 'guest' ? 'guest' : `u:${o.uid}`);

export interface LearnerState {
  owner: Owner;
  epoch: number;
  /** Data of the current owner only (null while loading or after an owner switch). */
  snap: StudentSnapshot | null;
  loadError: string | null;
  importOffer: ImportPreview | null;
  importing: boolean;
  lastImport: InventoryImportResult | null;
  /** True once the guest's progress has been archived after an import on this device during this session. */
  guestArchived: boolean;
  /**
   * RAFIQ-14: what happened to this device's guest progress for the signed-in account, so the screen never
   * stays silent (Omar could not find the transfer offer). null = no guest progress on this device.
   */
  guestStatus: GuestStatus | null;
}

export type GuestStatus =
  | { kind: 'offer'; uid: string }                 // see importOffer
  | { kind: 'declined'; uid: string }              // kept on the device; can be offered again from the account screen
  | { kind: 'already-in-account'; uid: string; hash: string }    // every device record is identical to or covered by the account
  | { kind: 'conflict'; uid: string; hash: string; surahs: SurahConflict[]; pages: number[] } // nothing transferable, but the device holds content the account lacks
  // `hash` = fingerprint of the guest data this status describes; an archive is allowed only for exactly that data.
  | { kind: 'claimed-by-other'; uid: string }      // an unfinished transfer belongs to another account: never offered here
  | { kind: 'check-failed'; uid: string };         // the check could not run (e.g. offline): retry

export class OwnerChangedError extends Error { constructor() { super('The signed-in account changed; nothing was saved.'); } }
/** The guest data changed after the learner saw its status; nothing was archived and the status was refreshed. */
export class GuestChangedError extends Error { constructor() { super('The guest progress changed; nothing was archived.'); this.name = 'GuestChangedError'; } }

export interface LearnerSessionDeps {
  guest: GuestRepo;
  cloud: CloudRepo | null;
  today: () => string;
  onChange?: (s: LearnerState) => void;
}

export function createLearnerSession(deps: LearnerSessionDeps) {
  let state: LearnerState = { owner: { kind: 'guest' }, epoch: 0, snap: null, loadError: null, importOffer: null, importing: false, lastImport: null, guestArchived: false, guestStatus: null };
  let snapOwner: string | null = null;
  let inFlight = false;
  const set = (p: Partial<LearnerState>) => { state = { ...state, ...p }; deps.onChange?.(state); };
  const repoFor = (o: Owner): StudentRepo => (o.kind === 'account' && deps.cloud ? deps.cloud : deps.guest);
  const uidFor = (o: Owner) => (o.kind === 'account' ? o.uid : 'guest');
  const same = (epoch: number) => epoch === state.epoch;

  async function load(): Promise<void> {
    const { owner, epoch } = state;
    try {
      const snap = await repoFor(owner).load(uidFor(owner));
      if (!same(epoch)) return;                       // owner changed meanwhile: discard
      snapOwner = ownerKey(owner);
      set({ snap, loadError: null });
    } catch {
      if (same(epoch)) set({ loadError: 'load-failed' });
    }
  }

  async function computeOffer(): Promise<void> {
    const { owner, epoch } = state;
    if (owner.kind !== 'account' || !deps.cloud) return;
    const uid = owner.uid;
    try {
      if (!(await deps.guest.hasData())) { if (same(epoch)) set({ guestStatus: null }); return; }
      const journal = await deps.guest.importState();
      if (journal && journal.to !== uid) { if (same(epoch)) set({ guestStatus: { kind: 'claimed-by-other', uid } }); return; }
      const [local, cloud] = await Promise.all([deps.guest.load('guest'), deps.cloud.load(uid)]);
      if (!same(epoch)) return;
      // Legacy/test adapters must fail closed rather than silently discard inventory.
      if (local.exactLedger !== undefined && !deps.cloud.mergeExactWard) throw new Error('Exact ward transfer not enabled');
      if (local.memorizedInventory !== undefined && !deps.cloud.declareMemorized) throw new Error('Memorized inventory transfer not enabled');
      await offerFrom(local, cloud, journal, uid);
    } catch (e) {
      if (same(epoch)) set({ importOffer: null, guestStatus: { kind: 'check-failed', uid } });
      throw e;
    }
  }

  function previewOf(c: ReturnType<typeof classifyImport>, uid: string, resume: boolean, accountHasPlan: boolean): ImportPreview {
    return {
      uid, resume,
      pagesToAdd: c.pages.transferable.length, pagesAlreadyInAccount: c.pages.identical.length + c.pages.covered.length,
      surahsToAdd: c.surahs.transferable.length, surahsAlreadyInAccount: c.surahs.identical.length + c.surahs.covered.length,
      planWillBeAdded: !!c.plan.plan, accountHasPlan,
      pagesIdentical: c.pages.identical.length, pagesCoveredByAccount: c.pages.covered.length,
      surahsIdentical: c.surahs.identical.length, surahsCoveredByAccount: c.surahs.covered.length,
      surahConflicts: c.surahs.conflict, pageConflicts: c.pages.conflict, planStatus: c.planStatus,
    };
  }

  async function offerFrom(local: StudentSnapshot, cloud: StudentSnapshot, journal: Awaited<ReturnType<GuestRepo['importState']>>, uid: string): Promise<void> {
    const c = classifyImport(local, cloud, deps.today());
    const resume = journal?.phase === 'started';
    const inventoryAyahsToAdd = countAyahRanges(missingInventory(local, cloud));
    const exactWardToImport=local.exactLedger!==undefined&&!coversExactLedger(cloud.exactLedger,local.exactLedger);
    if (resume || hasTransferable(c) || inventoryAyahsToAdd > 0 || exactWardToImport) {
      const inventoryPreview = local.memorizedInventory === undefined && local.exactLedger===undefined ? {} : { inventoryAyahsToAdd, exactWardToImport, inventoryHash: guestDataHash(local) };
      set({ guestStatus: { kind: 'offer', uid }, importOffer: { ...previewOf(c, uid, resume, !!cloud.plan), ...inventoryPreview } });
      return;
    }
    // Nothing to write. Say exactly why, and never call conflicting progress "already in the account".
    set({ importOffer: null, guestStatus: hasImportConflicts(c)
      ? { kind: 'conflict', uid, hash: guestDataHash(local), surahs: c.surahs.conflict, pages: c.pages.conflict }
      : { kind: 'already-in-account', uid, hash: guestDataHash(local) } });
  }

  /** Finish a committed import: reset the guest space only if it is unchanged since the import. Retried safely. */
  async function finalize(): Promise<'reset' | 'changed' | 'none' | 'failed'> {
    const j = await deps.guest.importState().catch(() => null);
    if (!j || j.phase !== 'committed' || !j.hash) return 'none';
    try {
      const r = await deps.guest.archiveAndResetIf(j.hash, j.to);
      if (r === 'changed') {
        // Guest work happened after the import. Keep it visible; it stays claimed by the same account and is
        // offered to it as a new (create-only) import. Re-base the journal so a later import can finalize.
        await deps.guest.setImportState({ ...j, hash: '' });
      }
      return r === 'empty' ? 'none' : r;
    } catch { return 'failed'; }
  }

  const api = {
    get state() { return state; },
    /** Data for the screen, or null if it does not belong to the current owner. */
    get snap(): StudentSnapshot | null { return snapOwner === ownerKey(state.owner) ? state.snap : null; },

    /** Start-up: finish any interrupted import (archive/reset retry), then load. */
    async init(): Promise<void> {
      await finalize();
      await load();
    },

    /** Switch owner (sign-in, sign-out, account change). Clears everything shown for the previous owner. */
    async setOwner(next: Owner): Promise<void> {
      if (ownerKey(next) === ownerKey(state.owner)) return;
      snapOwner = null;
      set({ owner: next, epoch: state.epoch + 1, snap: null, loadError: null, importOffer: null, importing: false, lastImport: null, guestStatus: null });
      await load();
      await computeOffer().catch(() => undefined);
    },

    reload: load,

    /** Saves go to the current owner only, and only when the data on screen is that owner's. */
    async commitSession(input: SessionInput, sessionId: string, today = deps.today()): Promise<CommitResult> {
      const snap = api.snap; const { owner, epoch } = state;
      if (!snap) throw new OwnerChangedError();
      const r = await repoFor(owner).commitSession(uidFor(owner), snap, today, input, sessionId);
      if (same(epoch)) await load();
      return r;
    },
    async savePlan(plan: MemorizationPlan): Promise<void> {
      const { owner, epoch } = state;
      if (snapOwner !== ownerKey(owner)) throw new OwnerChangedError();
      await repoFor(owner).savePlan(uidFor(owner), plan);
      if (same(epoch)) await load();
    },
    async addInventory(pages: number[], today = deps.today()): Promise<number> {
      const snap = api.snap; const { owner, epoch } = state;
      if (!snap) throw new OwnerChangedError();
      const n = await repoFor(owner).addInventory(uidFor(owner), snap, pages, today);
      if (same(epoch)) await load();
      return n;
    },

    async activateExactWard(): Promise<void> {
      const {owner,epoch}=state;
      if(!api.snap)throw new OwnerChangedError();
      const target=repoFor(owner);
      if(!target.activateExactWard)throw new Error('Exact ward not supported');
      await target.activateExactWard(uidFor(owner));
      if(!same(epoch))throw new OwnerChangedError();
      await load();
    },
    async commitExactSession(today:string,policy:ExactSessionPolicy,input:ExactSessionInput,id:string) {
      const {owner,epoch}=state;
      if(!api.snap)throw new OwnerChangedError();
      const target=repoFor(owner);
      if(!target.commitExactSession)throw new Error('Exact ward not supported');
      const r=await target.commitExactSession(uidFor(owner),today,policy,input,id);
      if(!same(epoch))throw new OwnerChangedError();
      await load();return r;
    },
    async declareMemorized(ranges: readonly AyahIdRange[]): Promise<number> {
      const { owner, epoch } = state;
      if (!api.snap) throw new OwnerChangedError();
      const target = repoFor(owner);
      if (!target.declareMemorized) throw new Error('Memorized inventory not supported');
      const n = await target.declareMemorized(uidFor(owner), ranges);
      if (same(epoch)) await load();
      return n;
    },

    /**
     * Explicit confirmation of the offered import (create-only), for the account the offer was made for.
     * Once the journal is written the import is bound to that account; switching accounts afterwards does
     * not redirect it. Failures leave the journal 'started' so the same account can resume.
     */
    async confirmImport(): Promise<InventoryImportResult> {
      const offer = state.importOffer; const { owner, epoch } = state;
      if (!offer || owner.kind !== 'account' || owner.uid !== offer.uid || !deps.cloud) throw new OwnerChangedError();
      if (inFlight) throw new Error('Import already running');
      inFlight = true;
      set({ importing: true });
      try {
        const existing = await deps.guest.importState();
        if (existing && existing.to !== offer.uid) throw new OwnerChangedError();
        const local = await deps.guest.load('guest');
        if (!same(epoch)) throw new OwnerChangedError();       // nothing written yet: safe to abort
        if (local.exactLedger !== undefined && !deps.cloud.mergeExactWard) throw new Error('Exact ward transfer not enabled');
        if (local.memorizedInventory !== undefined || local.exactLedger!==undefined || offer.inventoryHash !== undefined) {
          if (local.memorizedInventory!==undefined && !deps.cloud.declareMemorized) throw new Error('Memorized inventory transfer not enabled');
          if (offer.inventoryHash !== guestDataHash(local)) {
            await computeOffer();
            throw new GuestChangedError();
          }
        }
        await deps.guest.setImportState({ to: offer.uid, phase: 'started', hash: guestDataHash(local), at: deps.today() });
        const legacy = await deps.cloud.importLocal(offer.uid, local, deps.today());
        const r: InventoryImportResult = local.memorizedInventory === undefined ? legacy : {
          ...legacy, inventoryAyahs: await deps.cloud.declareMemorized!(offer.uid, inventoryRanges(local)),
        };
        if(local.exactLedger)await deps.cloud.mergeExactWard!(offer.uid,local.exactLedger,local.exactReceipts??[]);
        // Re-check against the account as it is now. Anything the create-only import could not carry (device
        // progress ahead of the account) keeps the guest data on the device: no archive, no reset.
        const accountAfter = await deps.cloud.load(offer.uid);
        // Incomplete union must never permit archive; started journal remains resumable.
        if (missingInventory(local, accountAfter).length) throw new Error('Inventory import incomplete');
        if(local.exactLedger&&!coversExactLedger(accountAfter.exactLedger,local.exactLedger))throw new Error('Exact ward import incomplete');
        const after = classifyImport(local, accountAfter, deps.today());
        if (hasImportConflicts(after)) {
          await deps.guest.setImportState({ to: offer.uid, phase: 'partial', hash: guestDataHash(local), at: deps.today() });
          if (same(epoch)) {
            set({ importOffer: null, lastImport: r, guestArchived: false, guestStatus: { kind: 'conflict', uid: offer.uid, hash: guestDataHash(local), surahs: after.surahs.conflict, pages: after.pages.conflict } });
            await load();
          }
          return r;
        }
        await deps.guest.setImportState({ to: offer.uid, phase: 'committed', hash: guestDataHash(local), at: deps.today() });
        const fin = await finalize();
        if (same(epoch)) { set({ importOffer: null, lastImport: r, guestArchived: fin === 'reset', guestStatus: null }); await load(); }
        return r;
      } finally {
        inFlight = false;
        if (same(epoch)) set({ importing: false });
      }
    },
    /** Retry finishing an interrupted import (e.g. after a storage error). */
    finalizeImport: finalize,
    /**
     * Release a claim from an import that never completed ('started'), by the learner's explicit choice.
     * Items already created in that account stay there (create-only); the guest keeps all its data.
     */
    async releaseUnfinishedImport(): Promise<void> {
      const j = await deps.guest.importState();
      if (j?.phase === 'started') await deps.guest.setImportState(null);
      await computeOffer().catch(() => undefined);
    },
    /** Keep the guest progress on this device only. It can be offered again with `checkGuestProgress`. */
    declineImport(): void {
      const o = state.owner;
      set({ importOffer: null, guestStatus: o.kind === 'account' ? { kind: 'declined', uid: o.uid } : null });
    },
    /** Look again for guest progress to transfer (account screen button, or retry after 'check-failed'). */
    async checkGuestProgress(): Promise<void> { await computeOffer(); },
    /**
     * The learner's explicit choice after a conflict or "already in account": keep the account's progress and
     * move this device's guest copy to a local archive (kept on the device, never offered again). Only for the
     * account the status belongs to; never called automatically.
     */
    async archiveGuestCopy(confirmed: { uid: string; hash: string }): Promise<void> {
      // Everything the decision depends on is captured before any await.
      const { owner, epoch, guestStatus: g } = state;
      if (owner.kind !== 'account' || !g || g.uid !== owner.uid || (g.kind !== 'conflict' && g.kind !== 'already-in-account')) throw new OwnerChangedError();
      // A confirmation given for another account, or for guest data shown earlier, is stale.
      if (confirmed.uid !== owner.uid || confirmed.hash !== g.hash) throw new OwnerChangedError();
      // Compare-and-archive runs as one queued repo operation: it archives only if the guest data is still exactly
      // what the learner confirmed; otherwise nothing is touched.
      const r = await deps.guest.archiveAndResetIf(g.hash, owner.uid);
      if (r === 'changed') {
        if (same(epoch)) await computeOffer().catch(() => undefined);
        throw new GuestChangedError();
      }
      if (same(epoch)) set({ guestStatus: null, importOffer: null });
    },
  };
  return api;
}
export type LearnerSession = ReturnType<typeof createLearnerSession>;

/**
 * A StudentRepo facade for screens: every write goes through the session, which refuses it unless the
 * caller's uid is the active owner and the data on screen belongs to that owner.
 */
export function guardedRepo(session: LearnerSession): StudentRepo {
  const check = (uid: string) => { if (uid !== uidOf(session.state.owner)) throw new OwnerChangedError(); };
  return {
    load: async uid => { check(uid); await session.reload(); const s = session.snap; if (!s) throw new OwnerChangedError(); return s; },
    savePlan: async (uid, plan) => { check(uid); await session.savePlan(plan); },
    commitSession: async (uid, _snap, today, input, id) => { check(uid); return session.commitSession(input, id, today); },
    addInventory: async (uid, _snap, pages, today) => { check(uid); return session.addInventory(pages, today); },
    declareMemorized: async (uid, ranges) => { check(uid); return session.declareMemorized(ranges); },
    activateExactWard: async uid=>{check(uid);return session.activateExactWard();},
    commitExactSession: async(uid,today,policy,input,id)=>{check(uid);return session.commitExactSession(today,policy,input,id);},
  };
}
export const uidOf = (o: Owner) => (o.kind === 'account' ? o.uid : 'guest');
