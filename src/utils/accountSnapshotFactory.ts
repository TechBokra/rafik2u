import { DEFAULT_PERSONAL_GOALS, INITIAL_SETTINGS } from '../data/sampleData.ts';
import type {
  AccountProgressSnapshot,
  HadithUserProgressState,
  MemorizationPlan,
  QuranPageHifzState,
  SmartReviewMemory,
  UserSettings,
} from '../types.ts';
import {
  DEFAULT_HADITH_PROGRAM_SETTINGS,
  getTodayIsoDateKey,
} from './hadithMemorizationEngine.ts';
import { createZeroPointsLedger } from './hijriCalendar.ts';
import { createDefaultDailyCheckin, getTodayDateKey } from './motivationEngine.ts';
import { generateDailySchedule } from './quranQuizGenerator.ts';
import { createDefaultQuranPageHifzState } from './quranPageUtils.ts';

export function createCleanDefaultPlan(): MemorizationPlan {
  return {
    id: 'plan-default-112',
    surahNumber: 112,
    surahName: 'سُورَةُ ٱلْإِخْلَاصِ',
    fromAyah: 1,
    toAyah: 4,
    ayahsPerDay: 2,
    level: 'new',
    createdAt: new Date().toISOString(),
    schedule: generateDailySchedule(1, 4, 2, 'new'),
  };
}

export function createEmptySmartMemory(): SmartReviewMemory {
  return {
    ayahStats: {},
    surahLastReviewed: {},
    confusedMutashabihIds: {},
    recentQuestionIds: [],
  };
}

export function createZeroHadithUserState(userId: string): HadithUserProgressState {
  return {
    userId,
    activeCurriculumIndex: 1,
    secondaryDailyIndex: null,
    dailySlotDateKey: getTodayIsoDateKey(),
    newHadithsStartedToday: 0,
    newHadithsMasteredToday: 0,
    todayAssignedIndices: [1],
    records: {},
    settings: { ...DEFAULT_HADITH_PROGRAM_SETTINGS },
  };
}

export function createGuestUserSettings(): UserSettings {
  return {
    ...INITIAL_SETTINGS,
    userName: 'زائر رفيق',
  };
}

export function createEmptyQuranPageState(): QuranPageHifzState {
  return createDefaultQuranPageHifzState();
}

/**
 * Creates a clean zeroed snapshot for a newly registered authenticated user.
 * Guarantees ZERO carryover of guest activity or sample pre-loaded scores.
 */
export function createFreshAccountSnapshot(params: {
  userId: string;
  userName: string;
}): AccountProgressSnapshot {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    updatedAt: nowIso,
    settings: {
      ...INITIAL_SETTINGS,
      userName: params.userName || INITIAL_SETTINGS.userName,
    },
    pointsLedger: createZeroPointsLedger(),
    plans: [createCleanDefaultPlan()],
    activePlanId: 'plan-default-112',
    mistakeQueue: [],
    completedSessions: [],
    smartMemory: createEmptySmartMemory(),
    quranPageHifzState: createEmptyQuranPageState(),
    tajweedProgress: {},
    hadithUserState: createZeroHadithUserState(params.userId),
    favoriteHadithDuaIds: [],
    savedLibraryRecords: [],
    dailyCheckin: createDefaultDailyCheckin(getTodayDateKey()),
    activeDaysCount: 0,
    lastActiveDate: '',
    recitationSessionsCount: 0,
    personalGoals: DEFAULT_PERSONAL_GOALS.map((g) => ({
      ...g,
      currentCount: 0,
      completed: false,
    })),
    voiceRecitationResults: [],
    progressLevelLabel: 'مبتدئ في المسار',
  };
}
