import type {
  QuranAyah,
  QuranMemorizationDirection,
  QuranPageHifzState,
  QuranPageMasteryRecord,
  QuranPageSegment,
  QuranPageStatus,
  QuranSurahProgressRecord,
  RecitationAnalysisReport,
} from '../types.ts';
import {
  normalizeArabicForComparison,
  stripOptionalLeadingBasmalah,
} from './quranQuizGenerator.ts';

export const STORAGE_QURAN_PAGE_HIFZ_KEY = 'rifq_quran_page_hifz_v1';
export const TOTAL_MUSHAF_PAGES = 604;
export const TOTAL_QURAN_SURAHS = 114;
export const DEFAULT_MAX_PAGE_CONFIRMED_ERRORS = 2;
export const QURAN_PAGE_REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30];

export function createDefaultQuranPageHifzState(
  autoAdvanceEnabled = true
): QuranPageHifzState {
  return {
    direction: 'desc',
    currentSurahNumber: 114,
    currentPageNumber: 604,
    autoAdvanceEnabled,
    masteredPages: {},
    surahRecords: {},
  };
}

function normalizeLegacyMasteryRecord(
  key: string,
  raw: Partial<QuranPageMasteryRecord>
): QuranPageMasteryRecord {
  const approved = Boolean(raw.approved);
  const status: QuranPageStatus =
    raw.status === 'new' ||
    raw.status === 'in_progress' ||
    raw.status === 'initially_mastered' ||
    raw.status === 'needs_review'
      ? raw.status
      : approved
        ? 'initially_mastered'
        : (raw.attemptsCount ?? 0) > 0
          ? 'needs_review'
          : 'new';

  return {
    key: raw.key || key,
    surahNumber: typeof raw.surahNumber === 'number' ? raw.surahNumber : 114,
    surahName: raw.surahName || 'سورة قرآنية',
    pageNumber: typeof raw.pageNumber === 'number' ? raw.pageNumber : 1,
    fromAyah: typeof raw.fromAyah === 'number' ? raw.fromAyah : 1,
    toAyah: typeof raw.toAyah === 'number' ? raw.toAyah : 1,
    recitedUpToAyah: raw.recitedUpToAyah ?? null,
    stoppedAtWord: raw.stoppedAtWord,
    approved,
    status,
    lastScorePct:
      typeof raw.lastScorePct === 'number'
        ? raw.lastScorePct
        : typeof raw.bestScorePct === 'number'
          ? raw.bestScorePct
          : 0,
    bestScorePct: typeof raw.bestScorePct === 'number' ? raw.bestScorePct : 0,
    confirmedErrorCount:
      typeof raw.confirmedErrorCount === 'number' ? raw.confirmedErrorCount : 0,
    unclearWordsCount:
      typeof raw.unclearWordsCount === 'number' ? raw.unclearWordsCount : 0,
    attemptsCount: typeof raw.attemptsCount === 'number' ? raw.attemptsCount : 0,
    reviewStage: typeof raw.reviewStage === 'number' ? raw.reviewStage : 0,
    nextReviewAt: raw.nextReviewAt ?? null,
    lastReviewedAt: raw.lastReviewedAt ?? null,
    lastEvaluatedAt: raw.lastEvaluatedAt || new Date().toISOString(),
    approvedAt: raw.approvedAt,
  };
}

export function loadQuranPageHifzState(
  storageKey = STORAGE_QURAN_PAGE_HIFZ_KEY
): QuranPageHifzState {
  try {
    let raw = localStorage.getItem(storageKey);
    if (!raw && storageKey !== STORAGE_QURAN_PAGE_HIFZ_KEY) {
      raw = localStorage.getItem(STORAGE_QURAN_PAGE_HIFZ_KEY);
    }
    if (!raw) return createDefaultQuranPageHifzState();
    const parsed = JSON.parse(raw) as Partial<QuranPageHifzState>;
    const direction: QuranMemorizationDirection =
      parsed.direction === 'asc' ? 'asc' : 'desc';
    const currentSurahNumber =
      typeof parsed.currentSurahNumber === 'number' &&
      parsed.currentSurahNumber >= 1 &&
      parsed.currentSurahNumber <= 114
        ? parsed.currentSurahNumber
        : direction === 'desc'
          ? 114
          : 1;
    const currentPageNumber =
      typeof parsed.currentPageNumber === 'number' &&
      parsed.currentPageNumber >= 1 &&
      parsed.currentPageNumber <= 604
        ? parsed.currentPageNumber
        : direction === 'desc'
          ? 604
          : 1;

    const normalizedMastered: Record<string, QuranPageMasteryRecord> = {};
    if (parsed.masteredPages && typeof parsed.masteredPages === 'object') {
      for (const [k, val] of Object.entries(parsed.masteredPages)) {
        if (val && typeof val === 'object') {
          normalizedMastered[k] = normalizeLegacyMasteryRecord(k, val);
        }
      }
    }

    return {
      direction,
      currentSurahNumber,
      currentPageNumber,
      autoAdvanceEnabled:
        typeof parsed.autoAdvanceEnabled === 'boolean'
          ? parsed.autoAdvanceEnabled
          : true,
      masteredPages: normalizedMastered,
      surahRecords:
        parsed.surahRecords && typeof parsed.surahRecords === 'object'
          ? parsed.surahRecords
          : {},
    };
  } catch {
    return createDefaultQuranPageHifzState();
  }
}

export function saveQuranPageHifzState(
  state: QuranPageHifzState,
  storageKey = STORAGE_QURAN_PAGE_HIFZ_KEY
): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Groups verified Uthmani ayahs of a Surah into ordered Mushaf page segments
 * while preserving the authentic Uthmani script untouched on each ayah.
 */
export function groupSurahAyahsIntoPages(
  surahNumber: number,
  surahName: string,
  ayahs: QuranAyah[]
): QuranPageSegment[] {
  if (!Array.isArray(ayahs) || ayahs.length === 0) return [];

  const buckets = new Map<number, QuranAyah[]>();
  const orderedPageNumbers: number[] = [];

  ayahs.forEach((ayah, idx) => {
    const pageNum =
      typeof ayah.page === 'number' && ayah.page > 0
        ? ayah.page
        : Math.floor(idx / 8) + 1;
    let bucket = buckets.get(pageNum);
    if (!bucket) {
      bucket = [];
      buckets.set(pageNum, bucket);
      orderedPageNumbers.push(pageNum);
    }
    bucket.push(ayah);
  });

  orderedPageNumbers.sort((a, b) => a - b);

  return orderedPageNumbers.map((pageNumber) => {
    const pageAyahs = (buckets.get(pageNumber) ?? [])
      .slice()
      .sort((a, b) => a.numberInSurah - b.numberInSurah);

    const ayahBoundaries = pageAyahs.map((a) => ({
      ayahNumber: a.numberInSurah,
      text: stripOptionalLeadingBasmalah(a.text, surahNumber, a.numberInSurah),
    }));

    return {
      pageNumber,
      surahNumber,
      surahName,
      fromAyah: pageAyahs[0]?.numberInSurah ?? 1,
      toAyah: pageAyahs[pageAyahs.length - 1]?.numberInSurah ?? 1,
      ayahs: pageAyahs,
      referenceText: ayahBoundaries.map((b) => b.text).join(' ').trim(),
      ayahBoundaries,
    };
  });
}

export function getNextSurahInDirection(
  currentSurahNumber: number,
  direction: QuranMemorizationDirection
): number | null {
  if (direction === 'desc') {
    return currentSurahNumber > 1 ? currentSurahNumber - 1 : null;
  }
  return currentSurahNumber < 114 ? currentSurahNumber + 1 : null;
}

export function addDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function computeSurahProgressRecord(params: {
  surahNumber: number;
  surahName: string;
  surahPages: QuranPageSegment[];
  masteredPages: Record<string, QuranPageMasteryRecord>;
  prevRecord?: QuranSurahProgressRecord;
  nowIso?: string;
}): QuranSurahProgressRecord {
  const {
    surahNumber,
    surahName,
    surahPages,
    masteredPages,
    prevRecord,
    nowIso = new Date().toISOString(),
  } = params;

  const totalPagesCount = surahPages.length;
  const approvedPagesCount = surahPages.filter(
    (p) => masteredPages[`${surahNumber}:${p.pageNumber}`]?.approved
  ).length;
  const completed =
    totalPagesCount > 0 && approvedPagesCount === totalPagesCount;

  return {
    surahNumber,
    surahName,
    totalPagesCount,
    approvedPagesCount,
    completed,
    completedAt: completed
      ? prevRecord?.completedAt || nowIso
      : prevRecord?.completedAt,
    lastUpdatedAt: nowIso,
  };
}

export interface PageEvaluationApplicationOutcome {
  nextState: QuranPageHifzState;
  isApproved: boolean;
  isUncertain: boolean;
  isReviewAttempt: boolean;
  surahJustCompleted: boolean;
  pageRecord: QuranPageMasteryRecord;
  surahRecord: QuranSurahProgressRecord;
}

/**
 * Applies a recitation evaluation report deterministically onto QuranPageHifzState:
 * - Preserves prior approval (`approved: true`) if user fails a later review, marking
 *   `status: 'needs_review'` so it enters the Review Queue without losing past mastery.
 * - On mid-page stops, saves exact `recitedUpToAyah` & `stoppedAtWord` with `in_progress`.
 * - Marks Surah completed ONLY when every page in `surahPages` is approved.
 */
export function applyPageEvaluationResult(params: {
  state: QuranPageHifzState;
  currentPage: QuranPageSegment;
  surahPages: QuranPageSegment[];
  report: RecitationAnalysisReport;
  maxAllowedConfirmedErrors?: number;
  isReviewMode?: boolean;
  now?: Date;
}): PageEvaluationApplicationOutcome {
  const {
    state,
    currentPage,
    surahPages,
    report,
    maxAllowedConfirmedErrors = DEFAULT_MAX_PAGE_CONFIRMED_ERRORS,
    isReviewMode = false,
    now = new Date(),
  } = params;

  const key = `${currentPage.surahNumber}:${currentPage.pageNumber}`;
  const prevRecord = state.masteredPages[key];
  const wasAlreadyApproved = Boolean(prevRecord?.approved);
  const isReviewAttempt = isReviewMode || wasAlreadyApproved;
  const nowIso = now.toISOString();

  const isUncertain =
    report.pageDecision === 'uncertain_audio' ||
    report.canFinalizeScore === false;

  const isApproved =
    !isUncertain &&
    (report.pageDecision === 'approved' ||
      (report.evaluationStatus === 'passed' &&
        (report.confirmedErrorCount ?? 0) <= maxAllowedConfirmedErrors &&
        report.reachedPassageEnd !== false));

  const scorePct = report.memorizationScorePct ?? 0;
  const confirmedErr = report.confirmedErrorCount ?? 0;
  const reachedEnd = report.reachedPassageEnd !== false;

  let nextStatus: QuranPageStatus;
  let nextStage = prevRecord?.reviewStage ?? 0;
  let nextReviewAt = prevRecord?.nextReviewAt ?? null;
  let lastReviewedAt = prevRecord?.lastReviewedAt ?? null;

  if (isUncertain) {
    nextStatus =
      prevRecord?.status ?? (wasAlreadyApproved ? 'initially_mastered' : 'in_progress');
  } else if (isApproved) {
    nextStatus = 'initially_mastered';
    if (isReviewAttempt) {
      nextStage = Math.min(
        QURAN_PAGE_REVIEW_INTERVAL_DAYS.length - 1,
        (prevRecord?.reviewStage ?? 0) + 1
      );
      lastReviewedAt = nowIso;
    } else {
      nextStage = 0;
    }
    const intervalDays =
      QURAN_PAGE_REVIEW_INTERVAL_DAYS[
        Math.min(nextStage, QURAN_PAGE_REVIEW_INTERVAL_DAYS.length - 1)
      ];
    nextReviewAt = addDaysIso(now, intervalDays);
  } else if (wasAlreadyApproved) {
    // Failed a post-mastery review: keep approved=true, flag as needs_review
    nextStatus = 'needs_review';
    lastReviewedAt = nowIso;
    nextReviewAt = nowIso;
  } else if (!reachedEnd) {
    // Stopped before completing the page: preserve confirmed stop position as in_progress
    nextStatus = 'in_progress';
  } else {
    // Reached end of page with >= 3 confirmed errors: requires re-recitation
    nextStatus = 'needs_review';
  }

  const pageRecord: QuranPageMasteryRecord = {
    key,
    surahNumber: currentPage.surahNumber,
    surahName: currentPage.surahName,
    pageNumber: currentPage.pageNumber,
    fromAyah: currentPage.fromAyah,
    toAyah: currentPage.toAyah,
    recitedUpToAyah: report.reachedPassageEnd
      ? currentPage.toAyah
      : report.stoppedAtAyah ?? prevRecord?.recitedUpToAyah ?? null,
    stoppedAtWord: report.stoppedAtWord || prevRecord?.stoppedAtWord,
    approved: wasAlreadyApproved || isApproved,
    status: nextStatus,
    lastScorePct: isUncertain ? (prevRecord?.lastScorePct ?? 0) : scorePct,
    bestScorePct: Math.max(
      prevRecord?.bestScorePct ?? 0,
      isUncertain ? 0 : scorePct
    ),
    confirmedErrorCount: isUncertain
      ? (prevRecord?.confirmedErrorCount ?? 0)
      : confirmedErr,
    unclearWordsCount: report.unclearWords.length,
    attemptsCount: (prevRecord?.attemptsCount ?? 0) + (isUncertain ? 0 : 1),
    reviewStage: nextStage,
    nextReviewAt,
    lastReviewedAt,
    lastEvaluatedAt: nowIso,
    approvedAt: isApproved
      ? prevRecord?.approvedAt || nowIso
      : prevRecord?.approvedAt,
  };

  const nextMasteredPages = {
    ...state.masteredPages,
    [key]: pageRecord,
  };

  const prevSurahRecord = state.surahRecords[currentPage.surahNumber];
  const surahRecord = computeSurahProgressRecord({
    surahNumber: currentPage.surahNumber,
    surahName: currentPage.surahName,
    surahPages,
    masteredPages: nextMasteredPages,
    prevRecord: prevSurahRecord,
    nowIso,
  });

  const surahJustCompleted =
    surahRecord.completed && !Boolean(prevSurahRecord?.completed);

  const nextState: QuranPageHifzState = {
    ...state,
    masteredPages: nextMasteredPages,
    surahRecords: {
      ...state.surahRecords,
      [currentPage.surahNumber]: surahRecord,
    },
  };

  return {
    nextState,
    isApproved,
    isUncertain,
    isReviewAttempt,
    surahJustCompleted,
    pageRecord,
    surahRecord,
  };
}

export interface PageProgressionOutcome {
  kind:
    | 'next_page_in_surah'
    | 'remaining_unapproved_in_surah'
    | 'next_surah_first_page'
    | 'quran_completed';
  surahNumber: number;
  pageNumber: number | null;
}

/**
 * Computes the next target strictly deterministically while guaranteeing
 * NO Surah is marked finished or exited with unapproved pages remaining:
 * 1) Next page in current Surah if available.
 * 2) If at end of current Surah pages, check ALL pages of current Surah:
 *    - If any earlier page is NOT yet approved, move to the first unapproved page in this Surah.
 *    - Otherwise, move to the first page of the next Surah in `direction` (asc or desc).
 * 3) If final Surah in that direction is complete, signals `quran_completed`.
 */
export function resolveNextPageProgression(params: {
  surahNumber: number;
  currentPageNumber: number;
  surahPages: QuranPageSegment[];
  direction: QuranMemorizationDirection;
  masteredPages?: Record<string, QuranPageMasteryRecord>;
  nextSurahPages?: QuranPageSegment[];
}): PageProgressionOutcome {
  const {
    surahNumber,
    currentPageNumber,
    surahPages,
    direction,
    masteredPages,
    nextSurahPages,
  } = params;

  const currentIdx = surahPages.findIndex(
    (p) => p.pageNumber === currentPageNumber
  );

  if (currentIdx >= 0 && currentIdx + 1 < surahPages.length) {
    return {
      kind: 'next_page_in_surah',
      surahNumber,
      pageNumber: surahPages[currentIdx + 1].pageNumber,
    };
  }

  // Ensure all pages in current Surah are actually approved before moving to next Surah
  if (masteredPages && surahPages.length > 0) {
    const firstUnapproved = surahPages.find(
      (p) => !masteredPages[`${surahNumber}:${p.pageNumber}`]?.approved
    );
    if (firstUnapproved && firstUnapproved.pageNumber !== currentPageNumber) {
      return {
        kind: 'remaining_unapproved_in_surah',
        surahNumber,
        pageNumber: firstUnapproved.pageNumber,
      };
    }
  }

  const nextSurah = getNextSurahInDirection(surahNumber, direction);
  if (nextSurah === null) {
    return {
      kind: 'quran_completed',
      surahNumber,
      pageNumber: null,
    };
  }

  return {
    kind: 'next_surah_first_page',
    surahNumber: nextSurah,
    pageNumber: nextSurahPages?.[0]?.pageNumber ?? null,
  };
}

export function getReviewQueuePages(
  masteredPages: Record<string, QuranPageMasteryRecord>,
  now = new Date()
): {
  failedReviewPages: QuranPageMasteryRecord[];
  dueScheduledPages: QuranPageMasteryRecord[];
} {
  const nowMs = now.getTime();
  const failedReviewPages: QuranPageMasteryRecord[] = [];
  const dueScheduledPages: QuranPageMasteryRecord[] = [];

  for (const rec of Object.values(masteredPages)) {
    if (!rec.approved) continue;
    if (rec.status === 'needs_review') {
      failedReviewPages.push(rec);
    } else if (rec.nextReviewAt) {
      const dueMs = Date.parse(rec.nextReviewAt);
      if (Number.isFinite(dueMs) && dueMs <= nowMs) {
        dueScheduledPages.push(rec);
      }
    }
  }

  failedReviewPages.sort((a, b) => b.surahNumber - a.surahNumber || a.pageNumber - b.pageNumber);
  dueScheduledPages.sort((a, b) => a.pageNumber - b.pageNumber);

  return { failedReviewPages, dueScheduledPages };
}

export function computeQuranPageHifzProgress(state: QuranPageHifzState): {
  uniqueApprovedMushafPages: number;
  overallProgressPct: number;
  approvedSegmentsCount: number;
  completedSurahsCount: number;
} {
  const uniquePages = new Set<number>();
  let approvedSegmentsCount = 0;

  for (const rec of Object.values(state.masteredPages)) {
    if (rec.approved) {
      approvedSegmentsCount += 1;
      uniquePages.add(rec.pageNumber);
    }
  }

  const completedSurahsCount = Object.values(state.surahRecords).filter(
    (s) => s.completed
  ).length;

  const uniqueApprovedMushafPages = uniquePages.size;
  const overallProgressPct = Math.min(
    100,
    Math.round((uniqueApprovedMushafPages / TOTAL_MUSHAF_PAGES) * 100)
  );

  return {
    uniqueApprovedMushafPages,
    overallProgressPct,
    approvedSegmentsCount,
    completedSurahsCount,
  };
}

/**
 * Builds compact PhraseSet adaptation hints strictly from the current targeted
 * page/ayah reference text (NEVER the entire Quran).
 */
export function buildTargetedPhraseHints(
  referenceText: string,
  maxPhrases = 180
): string[] {
  const seen = new Set<string>();
  const hints: string[] = [];

  const tokens = normalizeArabicForComparison(referenceText)
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);

  for (const tok of tokens) {
    if (!seen.has(tok)) {
      seen.add(tok);
      hints.push(tok);
      if (hints.length >= maxPhrases) break;
    }
  }

  return hints;
}
