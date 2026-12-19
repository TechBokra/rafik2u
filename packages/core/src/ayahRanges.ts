/**
 * RAFIQ-15A: canonical, inclusive ranges of verified Hafs ayah IDs.
 *
 * Coverage is a learner's self-reported memorization inventory, not evidence of
 * mastery or a completed daily task. This pure module has no storage or network
 * side effects. Persistence and scheduling are separate integration steps.
 */
import { SURAH_AYAH_COUNTS, TOTAL_AYAH_IDS, ayahIdOf, pageIdRange, refOfId } from './quranIndex';

export interface AyahIdRange { fromId: number; toId: number }
export interface SurahAyahRange { surah: number; from: number; to: number }

function assertRange(r: AyahIdRange): void {
  if (!r || !Number.isInteger(r.fromId) || !Number.isInteger(r.toId)
    || r.fromId < 1 || r.toId > TOTAL_AYAH_IDS || r.fromId > r.toId) {
    throw new RangeError('Invalid Hafs ayah ID range');
  }
}

/** Sort, deduplicate and coalesce touching/overlapping ranges. Never mutates input. */
export function normalizeAyahRanges(input: readonly AyahIdRange[]): AyahIdRange[] {
  if (!Array.isArray(input)) throw new RangeError('Invalid Hafs ayah range list');
  const sorted = Array.from(input, r => {
    assertRange(r);
    return { fromId: r.fromId, toId: r.toId };
  }).sort((a, b) => a.fromId - b.fromId || a.toId - b.toId);
  const out: AyahIdRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.fromId <= last.toId + 1) {
      last.toId = Math.max(r.toId, last.toId);
    } else {
      out.push(r);
    }
  }
  return out;
}

export function unionAyahRanges(a: readonly AyahIdRange[], b: readonly AyahIdRange[]): AyahIdRange[] {
  return normalizeAyahRanges([...normalizeAyahRanges(a), ...normalizeAyahRanges(b)]);
}

/** The unique ayahs in a that are not present in b. */
export function subtractAyahRanges(a: readonly AyahIdRange[], b: readonly AyahIdRange[]): AyahIdRange[] {
  const left = normalizeAyahRanges(a);
  const right = normalizeAyahRanges(b);
  const out: AyahIdRange[] = [];
  let j = 0;
  for (const range of left) {
    let from = range.fromId;
    while (j < right.length && right[j].toId < from) j++;
    let k = j;
    while (k < right.length && right[k].fromId <= range.toId) {
      const cut = right[k];
      if (cut.fromId > from) out.push({ fromId: from, toId: Math.min(cut.fromId - 1, range.toId) });
      from = Math.max(from, cut.toId + 1);
      if (from > range.toId) break;
      k++;
    }
    if (from <= range.toId) out.push({ fromId: from, toId: range.toId });
    j = k;
  }
  return out;
}

/** The unique ayahs shared by both inputs. */
export function intersectAyahRanges(a: readonly AyahIdRange[], b: readonly AyahIdRange[]): AyahIdRange[] {
  const left = normalizeAyahRanges(a);
  const right = normalizeAyahRanges(b);
  const out: AyahIdRange[] = [];
  let i = 0, j = 0;
  while (i < left.length && j < right.length) {
    const fromId = Math.max(left[i].fromId, right[j].fromId);
    const toId = Math.min(left[i].toId, right[j].toId);
    if (fromId <= toId) out.push({ fromId, toId });
    if (left[i].toId < right[j].toId) i++;
    else j++;
  }
  return out;
}

export function countAyahRanges(input: readonly AyahIdRange[]): number {
  return normalizeAyahRanges(input).reduce((sum, r) => sum + r.toId - r.fromId + 1, 0);
}

export function coversAyahRange(input: readonly AyahIdRange[], target: AyahIdRange): boolean {
  assertRange(target);
  return normalizeAyahRanges(input).some(r => r.fromId <= target.fromId && r.toId >= target.toId);
}

/** Reject impossible surah/ayah pairs before calling the compact Quran index. */
export function ayahRangeFromSurah(segment: SurahAyahRange): AyahIdRange {
  if (!segment || !Number.isInteger(segment.surah) || segment.surah < 1
    || segment.surah > SURAH_AYAH_COUNTS.length
    || !Number.isInteger(segment.from) || !Number.isInteger(segment.to)
    || segment.from < 1 || segment.from > segment.to
    || segment.to > SURAH_AYAH_COUNTS[segment.surah - 1]) {
    throw new RangeError('Invalid surah ayah range');
  }
  return { fromId: ayahIdOf(segment.surah, segment.from), toId: ayahIdOf(segment.surah, segment.to) };
}

export function ayahRangeFromPage(page: number): AyahIdRange {
  if (!Number.isInteger(page) || page < 1 || page > 604) throw new RangeError('Invalid mushaf page');
  const [fromId, toId] = pageIdRange(page);
  return { fromId, toId };
}

/** Convert once for display; storage remains compact even for the whole Quran. */
export function rangesToSurahSegments(input: readonly AyahIdRange[]): SurahAyahRange[] {
  const out: SurahAyahRange[] = [];
  for (const r of normalizeAyahRanges(input)) {
    let cursor = r.fromId;
    while (cursor <= r.toId) {
      const start = refOfId(cursor);
      const lastId = Math.min(r.toId, ayahIdOf(start.surah, SURAH_AYAH_COUNTS[start.surah - 1]));
      out.push({ surah: start.surah, from: start.ayah, to: refOfId(lastId).ayah });
      cursor = lastId + 1;
    }
  }
  return out;
}
