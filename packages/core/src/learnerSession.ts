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
 *  - Guest data already imported by 0.3.0's automatic import is archived at start-up for the same reason.
 */
import type { SessionInput } from './studentData';
import { buildImport } from './studentData';
import type { MemorizationPlan } from './memorization';
import type { CommitResult, StudentRepo, StudentSnapshot } from './repo';
import type { localRepo } from './repo';

export type GuestRepo = ReturnType<typeof localRepo>;
export interface CloudRepo extends StudentRepo {
  importLocal(uid: string, local: { plan: MemorizationPlan | null; progress: StudentSnapshot['progress']; surahs: StudentSnapshot['surahs'] }, today: string): Promise<{ plan: boolean; pages: number; surahs: number }>;
}

export interface ImportPreview {
  /** Account the preview was computed for (a preview is never applied to another account). */
  uid: string;
  pagesToAdd: number;
  pagesAlreadyInAccount: number;
  surahsToAdd: number;
  surahsAlreadyInAccount: number;
  /** The local plan is used only when the account has none. */
  planWillBeAdded: boolean;
  accountHasPlan: boolean;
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
  lastImport: { pages: number; surahs: number; plan: boolean } | null;
  /** True once the guest's progress has been archived after an import on this device during this session. */
  guestArchived: boolean;
}

export class OwnerChangedError extends Error { constructor() { super('The signed-in account changed; nothing was saved.'); } }

export interface LearnerSessionDeps {
  guest: GuestRepo;
  cloud: CloudRepo | null;
  today: () => string;
  onChange?: (s: LearnerState) => void;
}

export function createLearnerSession(deps: LearnerSessionDeps) {
  let state: LearnerState = { owner: { kind: 'guest' }, epoch: 0, snap: null, loadError: null, importOffer: null, importing: false, lastImport: null, guestArchived: false };
  let snapOwner: string | null = null;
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
    if (!(await deps.guest.hasData()) || (await deps.guest.importedTo())) return;
    const [local, cloud] = await Promise.all([deps.guest.load('guest'), deps.cloud.load(owner.uid)]);
    if (!same(epoch)) return;
    const im = buildImport(local, cloud, deps.today());
    const localPages = Object.keys(local.progress).length, localSurahs = Object.keys(local.surahs).length;
    if (!im.pages.length && !im.surahs.length && !im.plan) return; // nothing new to add
    set({
      importOffer: {
        uid: owner.uid,
        pagesToAdd: im.pages.length, pagesAlreadyInAccount: localPages - im.pages.length,
        surahsToAdd: im.surahs.length, surahsAlreadyInAccount: localSurahs - im.surahs.length,
        planWillBeAdded: !!im.plan, accountHasPlan: !!cloud.plan,
      },
    });
  }

  const api = {
    get state() { return state; },
    /** Data for the screen, or null if it does not belong to the current owner. */
    get snap(): StudentSnapshot | null { return snapOwner === ownerKey(state.owner) ? state.snap : null; },

    /** Start-up: archive guest data already imported by 0.3.0 (never offer it to another account), then load. */
    async init(): Promise<void> {
      const importedTo = await deps.guest.importedTo();
      if (importedTo) { await deps.guest.archiveAndReset(`legacy-${importedTo}`); }
      await load();
    },

    /** Switch owner (sign-in, sign-out, account change). Clears everything shown for the previous owner. */
    async setOwner(next: Owner): Promise<void> {
      if (ownerKey(next) === ownerKey(state.owner)) return;
      snapOwner = null;
      set({ owner: next, epoch: state.epoch + 1, snap: null, loadError: null, importOffer: null, importing: false, lastImport: null });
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

    /** Explicit confirmation of the offered import (create-only), for the account the offer was made for. */
    async confirmImport(): Promise<{ pages: number; surahs: number; plan: boolean }> {
      const offer = state.importOffer; const { owner, epoch } = state;
      if (!offer || owner.kind !== 'account' || owner.uid !== offer.uid || !deps.cloud) throw new OwnerChangedError();
      if (state.importing) throw new Error('Import already running');
      set({ importing: true });
      try {
        const local = await deps.guest.load('guest');
        if (!same(epoch)) throw new OwnerChangedError();
        const r = await deps.cloud.importLocal(offer.uid, local, deps.today());
        // The guest progress now lives in this account: archive it so no other account is ever offered it.
        await deps.guest.archiveAndReset(offer.uid);
        if (same(epoch)) { set({ importOffer: null, lastImport: r, guestArchived: true }); await load(); }
        return r;
      } finally {
        if (same(epoch)) set({ importing: false });
      }
    },
    /** Keep the guest progress on this device only (asked again next time an account signs in). */
    declineImport(): void { set({ importOffer: null }); },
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
  };
}
export const uidOf = (o: Owner) => (o.kind === 'account' ? o.uid : 'guest');
