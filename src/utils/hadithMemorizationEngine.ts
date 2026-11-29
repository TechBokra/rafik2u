import {
  HadithCurriculumItem,
  HadithExamAttempt,
  HadithProgramSettings,
  HadithQuizQuestionType,
  HadithRecordProgress,
  HadithUserProgressState,
  UserProfileMeta,
} from '../types';

const PROFILES_STORAGE_KEY = 'rifq_user_profiles_v1';
const ACTIVE_PROFILE_ID_KEY = 'rifq_active_user_id_v1';
const HADITH_STATE_PREFIX = 'rifq_hadith_program_user_';

export const DEFAULT_HADITH_PROGRAM_SETTINGS: HadithProgramSettings = {
  dailyNewLimit: 1,
  minPassScore: 90,
  reviewIntervalDays: [1, 3, 7, 30],
};

export function getTodayIsoDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + Math.max(1, Math.round(days)));
  return getTodayIsoDateKey(dt);
}

export function formatArabicDateFromKey(dateKey: string | null): string {
  if (!dateKey) return 'غير محدد';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return dt.toLocaleDateString('ar-EG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function loadUserProfiles(defaultUserName = 'عبد الله'): UserProfileMeta[] {
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UserProfileMeta[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage parse error
  }
  const initial: UserProfileMeta[] = [
    {
      userId: 'default-user',
      userName: defaultUserName,
      createdAt: new Date().toISOString(),
    },
  ];
  try {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // Ignore storage error
  }
  return initial;
}

export function saveUserProfiles(profiles: UserProfileMeta[]): void {
  try {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore
  }
}

export function getActiveUserId(): string {
  try {
    const stored = localStorage.getItem(ACTIVE_PROFILE_ID_KEY);
    if (stored && stored.trim()) return stored.trim();
  } catch {
    // Ignore
  }
  return 'default-user';
}

export function setActiveUserId(userId: string): void {
  try {
    localStorage.setItem(ACTIVE_PROFILE_ID_KEY, userId);
  } catch {
    // Ignore
  }
}

export function createNewUserProfile(userName: string): {
  profiles: UserProfileMeta[];
  created: UserProfileMeta;
} {
  const cleaned = userName.trim() || 'مستخدم جديد';
  const profiles = loadUserProfiles();
  const created: UserProfileMeta = {
    userId: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userName: cleaned,
    createdAt: new Date().toISOString(),
  };
  const next = [...profiles, created];
  saveUserProfiles(next);
  setActiveUserId(created.userId);
  return { profiles: next, created };
}

export function renameUserProfile(
  userId: string,
  newName: string
): UserProfileMeta[] {
  const cleaned = newName.trim() || 'عبد الله';
  const profiles = loadUserProfiles(cleaned);
  const next = profiles.map((p) =>
    p.userId === userId ? { ...p, userName: cleaned } : p
  );
  saveUserProfiles(next);
  return next;
}

export function createDefaultHadithUserState(
  userId: string,
  todayKey = getTodayIsoDateKey()
): HadithUserProgressState {
  return {
    userId,
    activeCurriculumIndex: 1,
    secondaryDailyIndex: null,
    dailySlotDateKey: todayKey,
    newHadithsStartedToday: 0,
    newHadithsMasteredToday: 0,
    todayAssignedIndices: [1],
    records: {},
    settings: { ...DEFAULT_HADITH_PROGRAM_SETTINGS },
  };
}

export function syncHadithStateForToday(
  state: HadithUserProgressState,
  todayKey = getTodayIsoDateKey()
): HadithUserProgressState {
  if (state.dailySlotDateKey === todayKey) {
    return state;
  }
  // New day: NEVER skip activeCurriculumIndex if it is not yet mastered.
  // Simply reset today's daily mastery counter and resume exact current index!
  return {
    ...state,
    dailySlotDateKey: todayKey,
    secondaryDailyIndex: null,
    newHadithsStartedToday: 0,
    newHadithsMasteredToday: 0,
    todayAssignedIndices: [state.activeCurriculumIndex],
  };
}

export function loadUserHadithState(
  userId: string,
  todayKey = getTodayIsoDateKey()
): HadithUserProgressState {
  try {
    const raw = localStorage.getItem(`${HADITH_STATE_PREFIX}${userId}_v1`);
    if (raw) {
      const parsed = JSON.parse(raw) as HadithUserProgressState;
      if (parsed && typeof parsed.activeCurriculumIndex === 'number') {
        return syncHadithStateForToday(
          {
            ...createDefaultHadithUserState(userId, todayKey),
            ...parsed,
            userId,
            settings: {
              ...DEFAULT_HADITH_PROGRAM_SETTINGS,
              ...(parsed.settings ?? {}),
              dailyNewLimit: parsed.settings?.dailyNewLimit === 2 ? 2 : 1,
            },
          },
          todayKey
        );
      }
    }
  } catch {
    // Fallback to clean state
  }
  return createDefaultHadithUserState(userId, todayKey);
}

export function saveUserHadithState(state: HadithUserProgressState): void {
  try {
    localStorage.setItem(
      `${HADITH_STATE_PREFIX}${state.userId}_v1`,
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage quota error
  }
}

export function ensureRecordProgress(
  state: HadithUserProgressState,
  item: HadithCurriculumItem,
  nowIso = new Date().toISOString()
): HadithRecordProgress {
  const existing = state.records[item.unifiedId];
  if (existing) return existing;

  const firstWords = item.cleanMatnForTest.split(/\s+/).slice(0, 10).join(' ');
  return {
    unifiedId: item.unifiedId,
    curriculumIndex: item.curriculumIndex,
    bookTitle: item.primaryBookTitle,
    hadithNumber: item.hadithNumber,
    chapterName: item.chapterName,
    firstLinePreview:
      item.cleanMatnForTest.split(/\s+/).length > 10
        ? `${firstWords}...`
        : firstWords,
    status: 'reading',
    startedAt: nowIso,
    readCount: 0,
    exam1Passed: false,
    exam1ScorePct: null,
    exam1Type: null,
    exam2Passed: false,
    exam2ScorePct: null,
    exam2Type: null,
    bestScorePct: 0,
    initialMasteredAt: null,
    masteredAt: null,
    reviewStageIndex: 0,
    nextReviewAt: null,
    lastReviewedAt: null,
    recurringMissedWords: [],
    attempts: [],
  };
}

export function recordHadithReadingRepetition(
  state: HadithUserProgressState,
  item: HadithCurriculumItem
): HadithUserProgressState {
  const rec = ensureRecordProgress(state, item);
  const nextRec: HadithRecordProgress = {
    ...rec,
    readCount: rec.readCount + 1,
    status: rec.status === 'unstarted' ? 'reading' : rec.status,
  };
  return {
    ...state,
    records: {
      ...state.records,
      [item.unifiedId]: nextRec,
    },
  };
}

export function startHadithTestingPhase(
  state: HadithUserProgressState,
  item: HadithCurriculumItem
): HadithUserProgressState {
  const rec = ensureRecordProgress(state, item);
  const nextStatus = rec.exam1Passed
    ? 'testing_2'
    : rec.status === 'initial_mastered' || rec.status === 'needs_stabilization'
    ? rec.status
    : 'testing_1';

  return {
    ...state,
    records: {
      ...state.records,
      [item.unifiedId]: {
        ...rec,
        readCount: Math.max(1, rec.readCount),
        status: nextStatus,
      },
    },
  };
}

function mergeMissedWords(existing: string[], newlyMissed: string[]): string[] {
  const map = new Map<string, number>();
  for (const w of existing) {
    if (w) map.set(w, (map.get(w) ?? 0) + 1);
  }
  for (const w of newlyMissed) {
    if (w) map.set(w, (map.get(w) ?? 0) + 2);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([w]) => w);
}

/**
 * Updates progression when an attempt for Exam 1 or Exam 2 completes.
 * Enforces the 2-exam mastery gate strictly and sequentially unlocks Hadith #2
 * ONLY if dailyNewLimit === 2 and Hadith #1 passed both exams today.
 */
export function recordHadithExamOutcome(params: {
  state: HadithUserProgressState;
  item: HadithCurriculumItem;
  examRole: 'exam_1' | 'exam_2';
  attempt: HadithExamAttempt;
  totalUnifiedCount?: number;
  todayKey?: string;
}): HadithUserProgressState {
  const {
    state,
    item,
    examRole,
    attempt,
    totalUnifiedCount = 99999,
    todayKey = getTodayIsoDateKey(),
  } = params;

  const synced = syncHadithStateForToday(state, todayKey);
  const rec = ensureRecordProgress(synced, item, attempt.completedAt);

  const nextBest = Math.max(rec.bestScorePct, attempt.scorePct);
  const nextMissed = attempt.passed
    ? rec.recurringMissedWords
    : mergeMissedWords(rec.recurringMissedWords, attempt.missedWords);

  let exam1Passed = rec.exam1Passed;
  let exam1ScorePct = rec.exam1ScorePct;
  let exam1Type: HadithQuizQuestionType | null = rec.exam1Type;
  let exam2Passed = rec.exam2Passed;
  let exam2ScorePct = rec.exam2ScorePct;
  let exam2Type: HadithQuizQuestionType | null = rec.exam2Type;

  if (examRole === 'exam_1') {
    exam1ScorePct = Math.max(exam1ScorePct ?? 0, attempt.scorePct);
    exam1Type = attempt.questionType;
    if (attempt.passed) {
      exam1Passed = true;
    }
  } else {
    exam2ScorePct = Math.max(exam2ScorePct ?? 0, attempt.scorePct);
    exam2Type = attempt.questionType;
    if (attempt.passed) {
      exam2Passed = true;
    }
  }

  const bothPassed = exam1Passed && exam2Passed;
  const intervals =
    synced.settings.reviewIntervalDays.length > 0
      ? synced.settings.reviewIntervalDays
      : DEFAULT_HADITH_PROGRAM_SETTINGS.reviewIntervalDays;

  let nextStatus = rec.status;
  let initialMasteredAt = rec.initialMasteredAt;
  let masteredAt = rec.masteredAt;
  let nextReviewAt = rec.nextReviewAt;
  let reviewStageIndex = rec.reviewStageIndex;

  let activeCurriculumIndex = synced.activeCurriculumIndex;
  let secondaryDailyIndex = synced.secondaryDailyIndex;
  let newHadithsMasteredToday = synced.newHadithsMasteredToday;
  const todayAssignedIndices = [...synced.todayAssignedIndices];

  if (bothPassed) {
    nextStatus = 'initial_mastered';
    if (!initialMasteredAt) initialMasteredAt = attempt.completedAt;
    masteredAt = attempt.completedAt;
    reviewStageIndex = 0;
    nextReviewAt = addDaysToDateKey(todayKey, intervals[0] ?? 1);

    // Unlock progression strictly sequentially if this was today's active hadith
    const wasAlreadyCountedToday = Boolean(rec.initialMasteredAt);
    if (!wasAlreadyCountedToday) {
      newHadithsMasteredToday = synced.newHadithsMasteredToday + 1;
    }

    if (item.curriculumIndex === synced.activeCurriculumIndex) {
      const nextIdx = Math.min(totalUnifiedCount, item.curriculumIndex + 1);
      if (
        synced.settings.dailyNewLimit === 2 &&
        newHadithsMasteredToday < 2 &&
        nextIdx > item.curriculumIndex
      ) {
        // Unlock Hadith #2 for today sequentially!
        secondaryDailyIndex = nextIdx;
        activeCurriculumIndex = nextIdx;
        if (!todayAssignedIndices.includes(nextIdx)) {
          todayAssignedIndices.push(nextIdx);
        }
      } else {
        // Daily quota complete or 1/day setting -> advance curriculum index for tomorrow's slot
        activeCurriculumIndex = nextIdx;
      }
    }
  } else if (exam1Passed && !exam2Passed) {
    nextStatus = 'testing_2';
  } else {
    nextStatus = attempt.passed ? 'testing_1' : 'failed_in_progress';
  }

  const updatedRec: HadithRecordProgress = {
    ...rec,
    status: nextStatus,
    exam1Passed,
    exam1ScorePct,
    exam1Type,
    exam2Passed,
    exam2ScorePct,
    exam2Type,
    bestScorePct: nextBest,
    initialMasteredAt,
    masteredAt,
    reviewStageIndex,
    nextReviewAt,
    recurringMissedWords: nextMissed,
    attempts: [attempt, ...rec.attempts].slice(0, 30),
  };

  return {
    ...synced,
    activeCurriculumIndex,
    secondaryDailyIndex,
    newHadithsMasteredToday,
    todayAssignedIndices,
    records: {
      ...synced.records,
      [item.unifiedId]: updatedRec,
    },
  };
}

/**
 * Records a spaced repetition / stabilization review outcome WITHOUT ever erasing
 * the historical mastery timestamp (`initialMasteredAt` / `masteredAt`).
 */
export function recordHadithReviewOutcome(params: {
  state: HadithUserProgressState;
  item: HadithCurriculumItem;
  attempt: HadithExamAttempt;
  todayKey?: string;
}): HadithUserProgressState {
  const { state, item, attempt, todayKey = getTodayIsoDateKey() } = params;
  const synced = syncHadithStateForToday(state, todayKey);
  const rec = ensureRecordProgress(synced, item, attempt.completedAt);

  const intervals =
    synced.settings.reviewIntervalDays.length > 0
      ? synced.settings.reviewIntervalDays
      : DEFAULT_HADITH_PROGRAM_SETTINGS.reviewIntervalDays;

  const nextBest = Math.max(rec.bestScorePct, attempt.scorePct);

  if (attempt.passed) {
    const nextStage = Math.min(intervals.length - 1, rec.reviewStageIndex + 1);
    const intervalDays = intervals[nextStage] ?? intervals[intervals.length - 1] ?? 30;
    const updatedRec: HadithRecordProgress = {
      ...rec,
      status: 'initial_mastered',
      bestScorePct: nextBest,
      lastReviewedAt: attempt.completedAt,
      reviewStageIndex: nextStage,
      nextReviewAt: addDaysToDateKey(todayKey, intervalDays),
      attempts: [attempt, ...rec.attempts].slice(0, 30),
    };
    return {
      ...synced,
      records: {
        ...synced.records,
        [item.unifiedId]: updatedRec,
      },
    };
  }

  // Review failed: preserve original mastery timestamps intact, move to "تحتاج إلى تثبيت"
  const updatedRec: HadithRecordProgress = {
    ...rec,
    status: 'needs_stabilization',
    bestScorePct: nextBest,
    lastReviewedAt: attempt.completedAt,
    nextReviewAt: todayKey,
    recurringMissedWords: mergeMissedWords(
      rec.recurringMissedWords,
      attempt.missedWords
    ),
    attempts: [attempt, ...rec.attempts].slice(0, 30),
  };

  return {
    ...synced,
    records: {
      ...synced.records,
      [item.unifiedId]: updatedRec,
    },
  };
}

export function isRecordDueForReview(
  rec: HadithRecordProgress,
  todayKey = getTodayIsoDateKey()
): boolean {
  if (rec.status === 'needs_stabilization') return true;
  if (rec.status === 'initial_mastered' && rec.nextReviewAt) {
    return rec.nextReviewAt <= todayKey;
  }
  return false;
}

export function getDueReviewRecords(
  state: HadithUserProgressState,
  todayKey = getTodayIsoDateKey()
): HadithRecordProgress[] {
  return Object.values(state.records)
    .filter((r) => isRecordDueForReview(r, todayKey))
    .sort((a, b) => {
      if (a.status === 'needs_stabilization' && b.status !== 'needs_stabilization') {
        return -1;
      }
      if (b.status === 'needs_stabilization' && a.status !== 'needs_stabilization') {
        return 1;
      }
      return (a.nextReviewAt ?? '').localeCompare(b.nextReviewAt ?? '');
    });
}

export interface HadithDashboardStats {
  readCount: number;
  masteredCount: number;
  currentlySolidMasteredCount: number;
  needsStabilizationCount: number;
  dueTodayReviewCount: number;
  unpassedCount: number;
  unpassedRecords: HadithRecordProgress[];
  stabilizationRecords: HadithRecordProgress[];
  upcomingReviews: HadithRecordProgress[];
  bestScorePct: number;
  averageBestScorePct: number;
  overallProgressPct: number;
  allTouchedRecords: HadithRecordProgress[];
}

export function computeHadithDashboardStats(
  state: HadithUserProgressState,
  totalUnifiedCount: number,
  todayKey = getTodayIsoDateKey()
): HadithDashboardStats {
  const allRecords = Object.values(state.records).sort(
    (a, b) => a.curriculumIndex - b.curriculumIndex
  );

  const readCount = allRecords.filter((r) => r.readCount > 0 || r.attempts.length > 0).length;
  const masteredRecords = allRecords.filter((r) => r.initialMasteredAt !== null);
  const currentlySolidMasteredCount = allRecords.filter(
    (r) => r.status === 'initial_mastered'
  ).length;
  const stabilizationRecords = allRecords.filter(
    (r) => r.status === 'needs_stabilization'
  );
  const dueReviews = allRecords.filter((r) => isRecordDueForReview(r, todayKey));
  const unpassedRecords = allRecords.filter(
    (r) => r.initialMasteredAt === null && (r.attempts.length > 0 || r.readCount > 0)
  );
  const upcomingReviews = allRecords
    .filter((r) => r.status === 'initial_mastered' && r.nextReviewAt)
    .sort((a, b) => (a.nextReviewAt ?? '').localeCompare(b.nextReviewAt ?? ''));

  const tested = allRecords.filter((r) => r.attempts.length > 0);
  const bestScorePct =
    tested.length > 0 ? Math.max(...tested.map((r) => r.bestScorePct)) : 0;
  const averageBestScorePct =
    tested.length > 0
      ? Math.round(
          tested.reduce((sum, r) => sum + r.bestScorePct, 0) / tested.length
        )
      : 0;

  const overallProgressPct =
    totalUnifiedCount > 0
      ? Number(
          ((masteredRecords.length / totalUnifiedCount) * 100).toFixed(2)
        )
      : 0;

  return {
    readCount,
    masteredCount: masteredRecords.length,
    currentlySolidMasteredCount,
    needsStabilizationCount: stabilizationRecords.length,
    dueTodayReviewCount: dueReviews.length,
    unpassedCount: unpassedRecords.length,
    unpassedRecords,
    stabilizationRecords,
    upcomingReviews,
    bestScorePct,
    averageBestScorePct,
    overallProgressPct,
    allTouchedRecords: allRecords,
  };
}
