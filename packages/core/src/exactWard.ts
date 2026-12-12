/**
 * Exact-coverage ward primitives shared by web/Android. The old prefix/page
 * engine cannot represent gaps. Do not convert these ranges into SurahProgress.done.
 * Scheduling is pure: callers must persist completion/evidence atomically and
 * revalidate against current coverage before committing a task.
 */
import { ayahRangeFromPage, ayahRangeFromSurah, countAyahRanges, intersectAyahRanges,
  normalizeAyahRanges, rangesToSurahSegments, subtractAyahRanges, unionAyahRanges,
  type AyahIdRange, type SurahAyahRange } from './ayahRanges';
import { decodeMemorizedInventory, type MemorizedInventory } from './memorizedInventory';
import { addDaysToIsoDate } from './review';
import { type Direction, type PageProgress, type SurahProgress, type Rating } from './memorization';
import { TOTAL_AYAH_IDS } from './quranIndex';

export interface ExactCoverageInput {
  memorizedInventory?: MemorizedInventory;
  progress: Record<number, PageProgress>;
  surahs: Record<number, SurahProgress>;
}
export function exactCoverage(input: ExactCoverageInput) {
  const legacy = normalizeAyahRanges([
    ...Object.values(input.progress).map(p => ayahRangeFromPage(p.page)),
    ...Object.values(input.surahs).filter(s => s.done > 0)
      .map(s => ayahRangeFromSurah({ surah: s.surah, from: 1, to: s.done })),
  ]);
  const declared = input.memorizedInventory ? decodeMemorizedInventory(input.memorizedInventory) : [];
  return { all: unionAyahRanges(legacy, declared), legacy, declaredOnly: subtractAyahRanges(declared, legacy) };
}

function cap(n: number): void {
  if (!Number.isInteger(n) || n < 0 || n > TOTAL_AYAH_IDS) throw new RangeError('Invalid daily ayah limit');
}

/** Ayah-mode: advance surah by surah, always ascending within each surah.
 * The explicit scope, rather than a page-derived prefix, governs eligibility.
 */
export function exactNewAyahs(scope: readonly AyahIdRange[], covered: readonly AyahIdRange[], limit: number, direction: Direction): SurahAyahRange[] {
  cap(limit);
  if (direction !== 'forward' && direction !== 'backward') throw new RangeError('Invalid direction');
  const gaps = rangesToSurahSegments(subtractAyahRanges(scope, covered));
  if (direction === 'backward') gaps.sort((a,b) => b.surah - a.surah || a.from - b.from);
  const out: SurahAyahRange[] = [];
  let left = limit;
  for (const r of gaps) {
    if (left === 0) break;
    const take = Math.min(left, r.to - r.from + 1);
    out.push({ ...r, to: r.from + take - 1 });
    left -= take;
  }
  return out;
}

/** Page-mode: omit fully covered pages; only assign missing ayahs of a partial
 * page. The result must be committed as exact ranges, never a synthetic prefix.
 */
export function exactNewPages(orderedPages: readonly number[], covered: readonly AyahIdRange[], pageLimit: number) {
  if (!Number.isInteger(pageLimit) || pageLimit < 0 || pageLimit > 604) throw new RangeError('Invalid page limit');
  const pages = [...new Set(orderedPages)].map(page => ({ page, range: ayahRangeFromPage(page) }));
  const out: { page: number; segments: SurahAyahRange[] }[] = [];
  for (const {page, range} of pages) {
    if (out.length === pageLimit) break;
    const gaps = subtractAyahRanges([range], covered);
    if (gaps.length) out.push({ page, segments: rangesToSurahSegments(gaps) });
  }
  return out;
}

export interface ExactReviewEvidence { range: AyahIdRange; date: string; rating: Rating }
const validDate = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day)
  && Number.isFinite(Date.parse(day + 'T00:00:00Z'))
  && new Date(day + 'T00:00:00Z').toISOString().slice(0,10) === day;
const interval = (rating: Rating) => rating === 'good' ? 7 : rating === 'hard' ? 3 : 1;

/** Candidate queue for declared-only ayahs. Legacy progress stays owned by
 * its existing scheduler, avoiding double assignment. Review evidence is exact,
 * self-reported and must come from persisted successful sessions; coverage
 * declarations themselves never count as a completed review. New/unreviewed
 * ayahs and overdue items sort first, with canonical ID tie-breaking.
 */
export function exactReviewWard(declaredOnly: readonly AyahIdRange[], evidence: readonly ExactReviewEvidence[], today: string, limit: number): SurahAyahRange[] {
  cap(limit);
  if (!validDate(today)) throw new RangeError('Invalid review date');
  const pool = normalizeAyahRanges(declaredOnly);
  const eligible = new Uint8Array(TOTAL_AYAH_IDS + 1);
  for (const r of pool) eligible.fill(1, r.fromId, r.toId + 1);
  const latest: Map<number,{date:string; rating: Rating}> = new Map();
  for (const event of evidence) {
    if (!validDate(event.date) || event.date > today || !['good','hard','forgot'].includes(event.rating)) throw new RangeError('Invalid review evidence');
    for (const r of normalizeAyahRanges([event.range])) {
      for (let id = r.fromId; id <= r.toId; id++) {
        if (!eligible[id]) continue;
        const prev = latest.get(id);
        // On same-day duplicates prefer the more conservative rating.
        if (!prev || prev.date < event.date || (prev.date === event.date && interval(event.rating) < interval(prev.rating)))
          latest.set(id, { date:event.date, rating:event.rating });
      }
    }
  }
  const due: { id:number; due:string }[] = [];
  let completedToday = 0;
  for (const range of pool) for (let id = range.fromId; id <= range.toId; id++) {
    const prev = latest.get(id);
    if (prev?.date === today) { completedToday++; continue; }
    const next = prev ? addDaysToIsoDate(prev.date, interval(prev.rating)) : '';
    if (!prev || next <= today) due.push({id, due:next});
  }
  due.sort((a,b) => a.due.localeCompare(b.due) || a.id - b.id);
  // Subtract today's successful reviews so a refresh cannot endlessly refill the ward.
  return rangesToSurahSegments(due.slice(0, Math.max(0, limit - completedToday)).map(x => ({fromId:x.id,toId:x.id})));
}

/** Exact progress in explicit scope, counting each ayah once. */
export function exactScopeProgress(scope: readonly AyahIdRange[], covered: readonly AyahIdRange[]) {
  const total = countAyahRanges(scope), done = countAyahRanges(intersectAyahRanges(scope, covered));
  return { total, done, remaining: total - done };
}
