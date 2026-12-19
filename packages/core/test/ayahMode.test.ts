import { describe, expect, it } from 'vitest';
import data from '../../quran-text/data/quran-hafs.json';
import {
  PAGE_START_AYAH_ID, SURAH_AYAH_COUNTS, ayahIdOf, pageOfId, refOfId, surahsWithinPages,
  buildDailyTasks, buildExtraMemorizationTasks, defaultPlan, effectiveSurahDone, goalSurahsInOrder, inventoryPages, isDayComplete, summarize, validatePlan,
  buildImport, buildSessionWrites, newSessionId, surahsFromDocs, planFromDoc,
  emptySnapshot, GuestDataError, localRepo, memoryKV, parseGuest,
  type MemorizationPlan, type PageProgress, type SurahProgress,
} from '../src';

const D = '2026-12-10'; // Thursday
const ayahPlan = (o: Partial<MemorizationPlan> = {}): MemorizationPlan =>
  defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6], ...o });
const sid = () => newSessionId();

describe('compact Quran index matches the verified dataset', () => {
  const q = data as unknown as { surahs: { ayahs: number; firstAyahId: number }[]; pageStart: number[] };
  it('ayah counts, page starts, id ↔ ref ↔ page', () => {
    expect(SURAH_AYAH_COUNTS).toEqual(q.surahs.map(s => s.ayahs));
    expect(PAGE_START_AYAH_ID).toEqual(q.pageStart);
    expect(q.surahs.map((_, i) => ayahIdOf(i + 1, 1))).toEqual(q.surahs.map(s => s.firstAyahId));
    expect(refOfId(6236)).toEqual({ surah: 114, ayah: 6 });
    expect(refOfId(8)).toEqual({ surah: 2, ayah: 1 });
    expect(pageOfId(ayahIdOf(2, 255))).toBe(42);
    expect(pageOfId(ayahIdOf(114, 6))).toBe(604);
    expect(pageOfId(1)).toBe(1);
  });
  it('whole surahs inside Juz ʿAmma pages are 78..114', () => {
    expect(surahsWithinPages(582, 604)).toEqual(Array.from({ length: 37 }, (_, i) => 78 + i));
    expect(surahsWithinPages(2, 3)).toEqual([]); // Al-Baqarah does not fit in two pages
  });
});

describe('ayah-based daily target', () => {
  it('backward Juz ʿAmma starts with An-Nas and continues into Al-Falaq within the daily target', () => {
    const t = buildDailyTasks(ayahPlan({ newAyahsPerDay: 8 }), {}, D);
    expect(goalSurahsInOrder(ayahPlan())[0]).toBe(114);
    expect(t.unit).toBe('ayah');
    expect(t.newPages).toEqual([]);
    expect(t.newAyahs).toEqual([{ surah: 114, from: 1, to: 6 }, { surah: 113, from: 1, to: 2 }]);
    expect(t.currentSurah).toBe(114);
    expect(t.nextSurah).toBe(113);
    expect(t.newAyahTarget).toBe(8);
  });
  it('nothing before the start date, nothing on a rest day', () => {
    expect(buildDailyTasks(ayahPlan({ startDate: '2026-12-20' }), {}, D).newAyahs).toEqual([]);
    expect(buildDailyTasks(ayahPlan({ studyDays: [5] }), {}, D).newAyahs).toEqual([]);
  });
  it('completing today\'s ayahs never unlocks more; partial sessions leave exactly the rest', () => {
    const plan = ayahPlan({ newAyahsPerDay: 5, direction: 'forward', scope: { fromPage: 582, toPage: 583 } }); // An-Naba (40 ayahs)
    expect(buildDailyTasks(plan, {}, D).newAyahs).toEqual([{ surah: 78, from: 1, to: 5 }]);
    const w1 = buildSessionWrites(plan, {}, D, { memorized: [], ratings: {}, ayahs: [{ surah: 78, from: 1, to: 3 }] }, 'web', sid());
    const s1 = surahsFromDocs(w1.surahs as unknown as Record<string, unknown>[]);
    expect(s1[78]).toMatchObject({ done: 3, todayStart: 0, completedOn: null });
    expect(w1.day).toMatchObject({ newAyahsDone: 3, completed: false });
    const t2 = buildDailyTasks(plan, {}, D, s1);
    expect(t2.newAyahs).toEqual([{ surah: 78, from: 4, to: 5 }]);
    const w2 = buildSessionWrites(plan, {}, D, { memorized: [], ratings: {}, ayahs: [{ surah: 78, from: 4, to: 5 }] }, 'web', sid(), w1.day, s1);
    const s2 = surahsFromDocs(w2.surahs as unknown as Record<string, unknown>[]);
    expect(s2[78]).toMatchObject({ done: 5, todayStart: 0 });
    expect(w2.day).toMatchObject({ newAyahsDone: 5, completed: true });
    expect(buildDailyTasks(plan, {}, D, s2).newAyahs).toEqual([]);
    // Next day: continues at 6, and yesterday's ayahs are a warm-up.
    const t3 = buildDailyTasks(plan, {}, '2026-12-11', s2);
    expect(t3.newAyahs).toEqual([{ surah: 78, from: 6, to: 10 }]);
    // Yesterday's ayahs are now a near (ربط) review unit, so the separate warm-up is not repeated.
    expect(t3.surahReview).toMatchObject([{ surah: 78, from: 1, to: 5, near: true }]);
    expect(t3.warmup).toBeNull();
  });
  it('rejects segments that are not today\'s (wrong start, too long, other surah)', () => {
    const plan = ayahPlan();
    const bad = (ayahs: { surah: number; from: number; to: number }[]) => () => buildSessionWrites(plan, {}, D, { memorized: [], ratings: {}, ayahs }, 'web', sid());
    expect(bad([{ surah: 114, from: 2, to: 4 }])).toThrow();
    expect(bad([{ surah: 114, from: 1, to: 7 }])).toThrow();
    expect(bad([{ surah: 2, from: 1, to: 3 }])).toThrow();
    expect(bad([{ surah: 114, from: 1, to: 2 }, { surah: 114, from: 1, to: 2 }])).toThrow();
  });
  it('finishing a surah marks it complete and moves on to the next surah', () => {
    const plan = ayahPlan({ newAyahsPerDay: 6 });
    const w = buildSessionWrites(plan, {}, D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 6 }] }, 'android', sid());
    const s = surahsFromDocs(w.surahs as unknown as Record<string, unknown>[]);
    expect(s[114].completedOn).toBe(D);
    const next = buildDailyTasks(plan, {}, '2026-12-11', s);
    expect(next.currentSurah).toBe(113);
    expect(next.newAyahs[0]).toEqual({ surah: 113, from: 1, to: 5 });
    expect(buildDailyTasks(plan, {}, D, s).surahsCompletedToday).toEqual([114]);
  });
  it('a page enters page review only when all of its ayahs are memorized', () => {
    const plan = ayahPlan({ newAyahsPerDay: 20 });
    // Page 604 = Al-Ikhlas, Al-Falaq, An-Nas (4 + 5 + 6 = 15 ayahs).
    const w = buildSessionWrites(plan, {}, D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 6 }, { surah: 113, from: 1, to: 5 }, { surah: 112, from: 1, to: 4 }] }, 'web', sid());
    expect(w.session.newPages).toEqual([604]);
    expect(w.pages[0]).toMatchObject({ page: 604, origin: 'new', memorizedAt: D, stage: 0 });
    expect(w.day.newDone).toBe(1);
    expect(w.session.newAyahs).toHaveLength(3);
    const partial = buildSessionWrites(plan, {}, D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 6 }] }, 'web', sid());
    expect(partial.session.newPages).toEqual([]);
  });
  it('inventory pages count as memorized: surahs fully covered are skipped', () => {
    const plan = ayahPlan();
    const inv: Record<number, PageProgress> = {};
    for (const x of inventoryPages(plan, [604, 603], {}, '2026-12-01')) inv[x.page] = x;
    expect(effectiveSurahDone(114, {}, inv)).toBe(6);
    const t = buildDailyTasks(plan, inv, D);
    expect(t.currentSurah).toBe(108); // 109–114 are on pages 603–604
    expect(t.newAyahs[0]).toEqual({ surah: 108, from: 1, to: 3 });
  });
  it('validation: unit, ayah target bounds, whole surah needed in ayah mode', () => {
    expect(validatePlan(ayahPlan())).toEqual([]);
    expect(validatePlan(ayahPlan({ newAyahsPerDay: 0 }))).not.toEqual([]);
    expect(validatePlan(ayahPlan({ newAyahsPerDay: 21 }))).not.toEqual([]);
    expect(validatePlan(ayahPlan({ scope: { fromPage: 2, toPage: 3 } }))).not.toEqual([]);
    expect(validatePlan(defaultPlan(D, { unit: 'page', scope: { fromPage: 2, toPage: 3 } }))).toEqual([]);
  });
  it('summary reports ayah progress and finished surahs', () => {
    const plan = ayahPlan();
    const surahs: Record<number, SurahProgress> = { 114: { surah: 114, done: 6, startedOn: D, updatedOn: D, todayStart: 0, completedOn: D }, 113: { surah: 113, done: 2, startedOn: D, updatedOn: D, todayStart: 0, completedOn: null } };
    const s = summarize(plan, {}, [], D, surahs);
    expect(s.ayahGoalDone).toBe(8);
    expect(s.surahsDone).toBe(1);
    expect(s.surahsTotal).toBe(37);
    expect(s.ayahGoalTotal).toBe(564);
  });
  it('isDayComplete counts ayah work', () => {
    const plan = ayahPlan({ newAyahsPerDay: 2 });
    const s: Record<number, SurahProgress> = { 114: { surah: 114, done: 2, startedOn: D, updatedOn: D, todayStart: 0, completedOn: null } };
    expect(isDayComplete(buildDailyTasks(plan, {}, D, s))).toBe(true);
  });
  it('older plans without newAyahsPerDay keep page mode and default to 5 ayahs', () => {
    const p = planFromDoc({ version: 1, unit: 'page', scope: { fromPage: 582, toPage: 604 }, direction: 'backward', newPagesPerDay: 1, studyDays: [0], startDate: D, technique: 'x', review: defaultPlan(D).review });
    expect(p).toMatchObject({ unit: 'page', newAyahsPerDay: 5 });
  });
});

describe('page mode is unchanged by the new fields', () => {
  it('still offers pages and no ayah segments', () => {
    const t = buildDailyTasks(defaultPlan('2026-12-01', { studyDays: [0, 1, 2, 3, 4, 5, 6] }), {}, D);
    expect(t.newPages).toEqual([604]);
    expect(t.newAyahs).toEqual([]);
    expect(t.currentSurah).toBeNull();
  });
});

describe('guest mode (local only) and import', () => {
  it('persists plan, sessions and inventory across reloads; idempotent sessions', async () => {
    const kv = memoryKV();
    const a = localRepo(kv);
    expect(await a.hasData()).toBe(false);
    await a.savePlan('guest', ayahPlan());
    const id = sid();
    await a.commitSession('guest', emptySnapshot(), D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 5 }] }, id);
    expect((await a.commitSession('guest', emptySnapshot(), D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 5 }] }, id)).duplicate).toBe(true);
    const b = localRepo(kv); // "app restart"
    const s = await b.load('guest');
    expect(s.surahs[114].done).toBe(5);
    expect(s.days[0]).toMatchObject({ date: D, newAyahsDone: 5, completed: true });
    expect(s.sessions[0].client).toBe('web');
    expect(await b.addInventory('guest', s, [582], D)).toBe(1);
    expect(await b.hasData()).toBe(true);
  });
  // RAFIQ-14 review: this test used to require corrupt or foreign data to read as EMPTY, which let the next save
  // overwrite real progress. Missing data still reads as empty; unusable data now stops with GuestDataError.
  it('missing storage reads as empty; corrupt or foreign storage is refused, never read as empty', () => {
    expect(parseGuest(null)).toMatchObject({ plan: null, progress: {} });
    expect(() => parseGuest('{not json')).toThrow(GuestDataError);
    expect(() => parseGuest(JSON.stringify({ v: 99, plan: 1 }))).toThrow(GuestDataError);
  });
  it('import is create-only: cloud documents and plan win, local-only progress is added', () => {
    const plan = ayahPlan();
    const p = (page: number, memorizedAt = '2026-12-05'): PageProgress => ({ page, stage: 2, memorizedAt, lastReviewed: '2026-12-08', nextReview: '2026-12-15', reviews: 2, lapses: 0, origin: 'new' });
    const local = { plan, progress: { 604: p(604), 603: p(603) }, surahs: { 113: { surah: 113, done: 3, startedOn: D, updatedOn: D, todayStart: 0, completedOn: null } } };
    const cloud = { plan: defaultPlan(D), progress: { 604: p(604, '2026-11-01') }, surahs: {} };
    const im = buildImport(local, cloud, D);
    expect(im.plan).toBeNull();                          // the account's plan is kept
    expect(im.pages.map(x => x.page)).toEqual([603]);   // 604 already in the cloud → not overwritten
    expect(im.pages[0]).toMatchObject({ stage: 2, reviews: 2, lastSessionId: 'import' });
    expect(im.surahs.map(x => x.surah)).toEqual([113]);
    expect(buildImport(local, { plan: null, progress: {}, surahs: {} }, D).plan).toEqual(plan);
    // Future-dated or inconsistent local records are not imported.
    expect(buildImport({ plan, progress: { 1: p(1, '2027-01-01') }, surahs: {} }, { plan: null, progress: {}, surahs: {} }, D).pages).toEqual([]);
  });
});

describe('optional extra ward after completion', () => {
  it('offers nothing before completion; saves a contiguous extra passage without changing the plan', async () => {
    const plan = ayahPlan();
    expect(buildExtraMemorizationTasks(plan, {}, D)).toEqual({ newPages: [], newAyahs: [] });
    const a = localRepo(memoryKV());
    await a.savePlan('guest', plan);
    await a.commitSession('guest', emptySnapshot(), D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 3 }] }, sid());
    let snap = await a.load('guest');
    expect(buildDailyTasks(plan, snap.progress, D, snap.surahs).newAyahs).toEqual([{ surah: 114, from: 4, to: 5 }]);
    expect(buildExtraMemorizationTasks(plan, snap.progress, D, snap.surahs).newAyahs).toEqual([]);
    await a.commitSession('guest', snap, D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 4, to: 5 }] }, sid());
    snap = await a.load('guest');
    const extra = buildExtraMemorizationTasks(plan, snap.progress, D, snap.surahs);
    expect(extra.newAyahs).toEqual([{ surah: 114, from: 6, to: 6 }]);
    expect(() => buildSessionWrites(plan, snap.progress, D, { memorized: [], ratings: {}, ayahs: extra.newAyahs }, 'android', sid(), snap.days[0], snap.surahs)).toThrow();
    await a.commitSession('guest', snap, D, { extra: true, memorized: [], ratings: {}, ayahs: extra.newAyahs }, sid());
    snap = await a.load('guest');
    expect(snap.surahs[114].done).toBe(6);
    expect(snap.days[0]).toMatchObject({ completed: true, newAyahsDone: 6 });
    expect(snap.plan?.newAyahsPerDay).toBe(5);
    const tomorrow = buildDailyTasks(plan, snap.progress, '2026-12-11', snap.surahs);
    expect(tomorrow.newAyahs[0]).toEqual({ surah: 113, from: 1, to: 5 });
    expect(tomorrow.surahReview[0]).toMatchObject({ surah: 114, from: 1, to: 6, near: true });
  });
  it('page mode offers one extra page only after the ward, and never outside the scope', () => {
    const plan = defaultPlan(D, { scope: { fromPage: 603, toPage: 604 }, studyDays: [0,1,2,3,4,5,6] });
    const first = buildSessionWrites(plan, {}, D, { memorized: [604], ratings: {} }, 'web', sid());
    const progress = { 604: first.pages[0] };
    expect(buildDailyTasks(plan, progress, D).newPages).toEqual([]);
    expect(buildExtraMemorizationTasks(plan, progress, D).newPages).toEqual([603]);
    const extra = buildSessionWrites(plan, progress, D, { extra: true, memorized: [603], ratings: {} }, 'web', sid(), first.day);
    expect(extra.day).toMatchObject({ completed: true, newDone: 2 });
    expect(buildExtraMemorizationTasks(plan, { ...progress, 603: extra.pages[0] }, D).newPages).toEqual([]);
  });
});
