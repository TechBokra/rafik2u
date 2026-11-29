import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AchievementsScreen } from './components/AchievementsScreen';
import { AuthScreen } from './components/AuthScreen';
import {
  HadithDuaScreen,
  HadithScreenViewMode,
} from './components/HadithDuaScreen';
import { HomeScreen } from './components/HomeScreen';
import { MemorizationScreen } from './components/MemorizationScreen';
import { NavigationShell } from './components/NavigationShell';
import { ProfileSettingsScreen } from './components/ProfileSettingsScreen';
import { RecitationScreen } from './components/RecitationScreen';
import { TajweedScreen } from './components/TajweedScreen';
import { WelcomeScreen } from './components/WelcomeScreen';
import { useAuth } from './contexts/AuthContext';
import { DEFAULT_DAILY_HADITH_DUA } from './data/hadithDuaData';
import {
  DEFAULT_PERSONAL_GOALS,
  INITIAL_ACHIEVEMENTS,
  INITIAL_SETTINGS,
  PREVIOUS_MONTH_BASELINE,
  WEEKLY_STATS,
} from './data/sampleData';
import { DEFAULT_TAJWEED_CURRICULUM } from './data/tajweedCurriculum';
import {
  AccountProgressSnapshot,
  AuthUser,
  CompletedSessionRecord,
  DailyHadithDuaEntry,
  DailyMotivationCheckin,
  HadithLibraryRecord,
  HadithUserProgressState,
  MemorizationLevel,
  MemorizationPlan,
  MistakeQueueItem,
  PersonalGoal,
  PointsLedger,
  QuizQuestion,
  QuranPageHifzState,
  RecitationAnalysisReport,
  ScreenId,
  SmartReviewMemory,
  TajweedLesson,
  TajweedProgressMap,
  UserProfileMeta,
  UserSettings,
  VoiceRecitationResultRecord,
} from './types';
import {
  createCleanDefaultPlan,
  createEmptyQuranPageState,
  createEmptySmartMemory,
  createGuestUserSettings,
  createZeroHadithUserState,
} from './utils/accountSnapshotFactory';
import {
  awardPointsToLedger,
  computeProgressLevelLabel,
  createZeroPointsLedger,
  normalizePointsLedgerForDate,
} from './utils/hijriCalendar';
import {
  calculateDailyWirdProgress,
  createDefaultDailyCheckin,
  getGentleEncouragement,
  getTodayDateKey,
} from './utils/motivationEngine';

const STORAGE_TAJWEED_LESSONS_KEY = 'rifq_tajweed_curriculum_v2';
const STORAGE_TAJWEED_LESSONS_V1_KEY = 'rifq_tajweed_curriculum_v1';
const STORAGE_TAJWEED_CURRICULUM_REV_KEY = 'rifq_tajweed_curriculum_rev_v1';
const CURRENT_TAJWEED_CURRICULUM_REV = 'v3-audited-39-lessons';
const STORAGE_HADITH_ENTRIES_KEY = 'rifq_hadith_dua_entries_v1';
const STORAGE_HADITH_ENTRIES_REV_KEY = 'rifq_hadith_dua_entries_rev_v1';
const CURRENT_HADITH_ENTRIES_REV = 'v2-complete-canonical-hadiths';

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeTajweedLessonQuestions(lesson: TajweedLesson): TajweedLesson {
  return {
    ...lesson,
    quizQuestions: (lesson.quizQuestions ?? []).map((q) => {
      const opts = Array.isArray(q.options) ? q.options : [];
      const safeIdx =
        opts.length > 0
          ? Math.max(0, Math.min(opts.length - 1, q.correctIndex ?? 0))
          : 0;
      return {
        ...q,
        lessonId: lesson.id,
        topic: q.topic?.trim() || lesson.title,
        questionType: q.questionType ?? 'multiple_choice',
        correctIndex: safeIdx,
        correctAnswerText: opts[safeIdx] ?? q.correctAnswerText ?? '',
        gradingMethod: 'exact_choice_index' as const,
        difficulty: q.difficulty ?? 'medium',
      };
    }),
  };
}

function countHadithAttempts(state: HadithUserProgressState): {
  attempts: number;
  reads: number;
  mastered: number;
} {
  let attempts = 0;
  let reads = 0;
  let mastered = 0;
  for (const rec of Object.values(state.records)) {
    attempts += rec.attempts?.length ?? 0;
    reads += rec.readCount ?? 0;
    if (rec.initialMasteredAt) mastered += 1;
  }
  return { attempts, reads, mastered };
}

export default function App() {
  const {
    user: authUser,
    isAuthenticated,
    setActiveScreen,
    navigateToAuth,
    openPointsAuthPrompt,
    authFetch,
    logout,
    subscribeAuthSync,
  } = useAuth();

  const [currentScreen, setCurrentScreen] = useState<ScreenId>('welcome');
  const [requestedHadithViewMode, setRequestedHadithViewMode] =
    useState<HadithScreenViewMode | null>(null);

  const navigateTo = useCallback(
    (screen: ScreenId) => {
      setCurrentScreen(screen);
      setActiveScreen(screen);
    },
    [setActiveScreen]
  );

  // Content libraries (shared non-user-specific curriculum & canonical references)
  const [tajweedLessons, setTajweedLessons] = useState<TajweedLesson[]>(() => {
    let storedRev: string | null = null;
    try {
      storedRev = localStorage.getItem(STORAGE_TAJWEED_CURRICULUM_REV_KEY);
    } catch {
      storedRev = null;
    }

    const v2 = loadJsonStorage<TajweedLesson[] | null>(
      STORAGE_TAJWEED_LESSONS_KEY,
      null
    );
    const v1 = loadJsonStorage<TajweedLesson[]>(
      STORAGE_TAJWEED_LESSONS_V1_KEY,
      []
    );

    const extractCustom = (list: TajweedLesson[] | null): TajweedLesson[] =>
      (Array.isArray(list) ? list : [])
        .filter((l) => l && typeof l.id === 'string' && l.id.startsWith('taj-custom-'))
        .map((l) =>
          normalizeTajweedLessonQuestions({
            ...l,
            unitId: l.unitId ?? 'unit-01',
            unitNumber: l.unitNumber ?? 1,
            unitTitle: l.unitTitle ?? 'أساسيات علم التجويد',
            category: l.category ?? ('tajweed_phonetics' as const),
            learningObjectives: l.learningObjectives ?? [],
            mutunWitnesses: l.mutunWitnesses ?? [],
          })
        );

    if (
      storedRev === CURRENT_TAJWEED_CURRICULUM_REV &&
      v2 &&
      Array.isArray(v2) &&
      v2.length >= DEFAULT_TAJWEED_CURRICULUM.length &&
      v2[0]?.unitId
    ) {
      return v2.map(normalizeTajweedLessonQuestions);
    }

    const customLessonsMap = new Map<string, TajweedLesson>();
    for (const c of extractCustom(v1)) customLessonsMap.set(c.id, c);
    for (const c of extractCustom(v2)) customLessonsMap.set(c.id, c);

    try {
      localStorage.setItem(
        STORAGE_TAJWEED_CURRICULUM_REV_KEY,
        CURRENT_TAJWEED_CURRICULUM_REV
      );
    } catch {
      // Ignore storage quota errors
    }

    return [
      ...DEFAULT_TAJWEED_CURRICULUM,
      ...Array.from(customLessonsMap.values()),
    ];
  });

  const [selectedTajweedId, setSelectedTajweedId] = useState(
    DEFAULT_TAJWEED_CURRICULUM[0].id
  );

  const [hadithEntries, setHadithEntries] = useState<DailyHadithDuaEntry[]>(
    () => {
      let storedRev: string | null = null;
      try {
        storedRev = localStorage.getItem(STORAGE_HADITH_ENTRIES_REV_KEY);
      } catch {
        storedRev = null;
      }

      const stored = loadJsonStorage<DailyHadithDuaEntry[] | null>(
        STORAGE_HADITH_ENTRIES_KEY,
        null
      );

      if (
        storedRev === CURRENT_HADITH_ENTRIES_REV &&
        Array.isArray(stored) &&
        stored.length > 0
      ) {
        return stored;
      }

      const customEntries = (Array.isArray(stored) ? stored : []).filter(
        (e) =>
          e &&
          typeof e.id === 'string' &&
          !DEFAULT_DAILY_HADITH_DUA.some((d) => d.id === e.id)
      );

      try {
        localStorage.setItem(
          STORAGE_HADITH_ENTRIES_REV_KEY,
          CURRENT_HADITH_ENTRIES_REV
        );
      } catch {
        // Ignore storage errors
      }

      return [...DEFAULT_DAILY_HADITH_DUA, ...customEntries];
    }
  );

  // User-scoped state: defaults cleanly to Transient Guest Mode (0 points, no permanent records)
  const [settings, setSettings] = useState<UserSettings>(() =>
    createGuestUserSettings()
  );
  const [pointsLedger, setPointsLedger] = useState<PointsLedger>(() =>
    createZeroPointsLedger()
  );
  const [plans, setPlans] = useState<MemorizationPlan[]>(() => [
    createCleanDefaultPlan(),
  ]);
  const [activePlanId, setActivePlanId] = useState<string>('plan-default-112');
  const [mistakeQueue, setMistakeQueue] = useState<MistakeQueueItem[]>([]);
  const [completedSessions, setCompletedSessions] = useState<
    CompletedSessionRecord[]
  >([]);
  const [smartMemory, setSmartMemory] = useState<SmartReviewMemory>(() =>
    createEmptySmartMemory()
  );
  const [quranPageHifzState, setQuranPageHifzState] =
    useState<QuranPageHifzState>(() => createEmptyQuranPageState());
  const [tajweedProgress, setTajweedProgress] = useState<TajweedProgressMap>(
    {}
  );
  const [hadithUserState, setHadithUserState] =
    useState<HadithUserProgressState>(() => createZeroHadithUserState('guest'));
  const [favoriteHadithDuaIds, setFavoriteHadithDuaIds] = useState<string[]>(
    []
  );
  const [savedLibraryRecords, setSavedLibraryRecords] = useState<
    HadithLibraryRecord[]
  >([]);
  const [dailyCheckin, setDailyCheckin] = useState<DailyMotivationCheckin>(() =>
    createDefaultDailyCheckin(getTodayDateKey())
  );
  const [activeDaysCount, setActiveDaysCount] = useState<number>(0);
  const [lastActiveDate, setLastActiveDate] = useState<string>('');
  const [recitationSessionsCount, setRecitationSessionsCount] =
    useState<number>(0);
  const [personalGoals, setPersonalGoals] = useState<PersonalGoal[]>(() =>
    DEFAULT_PERSONAL_GOALS.map((g) => ({
      ...g,
      currentCount: 0,
      completed: false,
    }))
  );
  const [voiceRecitationResults, setVoiceRecitationResults] = useState<
    VoiceRecitationResultRecord[]
  >([]);

  // Track whether authenticated snapshot has finished hydrating to avoid overwriting server state during login switch
  const hydratedAccountRef = useRef<string | null>(null);
  const syncTimeoutRef = useRef<number | null>(null);

  const buildCurrentSnapshot = useCallback((): AccountProgressSnapshot => {
    const approvedPages = Object.values(quranPageHifzState.masteredPages).filter(
      (p) => p.approved
    ).length;
    const masteredHadiths = Object.values(hadithUserState.records).filter(
      (r) => r.initialMasteredAt !== null
    ).length;
    const passedTajweed = Object.values(tajweedProgress).filter(
      (t) => t.passed
    ).length;
    const normalizedLedger = normalizePointsLedgerForDate(pointsLedger);

    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      settings,
      pointsLedger: normalizedLedger,
      plans,
      activePlanId,
      mistakeQueue,
      completedSessions,
      smartMemory,
      quranPageHifzState,
      tajweedProgress,
      hadithUserState,
      favoriteHadithDuaIds,
      savedLibraryRecords,
      dailyCheckin,
      activeDaysCount,
      lastActiveDate,
      recitationSessionsCount,
      personalGoals,
      voiceRecitationResults,
      progressLevelLabel: computeProgressLevelLabel({
        totalPoints: normalizedLedger.totalPoints,
        approvedPages,
        masteredHadiths,
        passedTajweed,
      }),
    };
  }, [
    settings,
    pointsLedger,
    plans,
    activePlanId,
    mistakeQueue,
    completedSessions,
    smartMemory,
    quranPageHifzState,
    tajweedProgress,
    hadithUserState,
    favoriteHadithDuaIds,
    savedLibraryRecords,
    dailyCheckin,
    activeDaysCount,
    lastActiveDate,
    recitationSessionsCount,
    personalGoals,
    voiceRecitationResults,
  ]);

  const hydrateFromServerSnapshot = useCallback(
    (user: AuthUser, snapshot: AccountProgressSnapshot) => {
      hydratedAccountRef.current = null;
      const today = getTodayDateKey();
      const loadedCheckin = snapshot.dailyCheckin
        ? snapshot.dailyCheckin.dateKey === today
          ? snapshot.dailyCheckin
          : createDefaultDailyCheckin(today)
        : createDefaultDailyCheckin(today);

      setSettings({
        ...INITIAL_SETTINGS,
        ...(snapshot.settings ?? {}),
        userName: snapshot.settings?.userName || user.name,
      });
      setPointsLedger(
        normalizePointsLedgerForDate(
          snapshot.pointsLedger ?? createZeroPointsLedger()
        )
      );
      setPlans(
        Array.isArray(snapshot.plans) && snapshot.plans.length > 0
          ? snapshot.plans
          : [createCleanDefaultPlan()]
      );
      setActivePlanId(snapshot.activePlanId || 'plan-default-112');
      setMistakeQueue(
        Array.isArray(snapshot.mistakeQueue) ? snapshot.mistakeQueue : []
      );
      setCompletedSessions(
        Array.isArray(snapshot.completedSessions)
          ? snapshot.completedSessions
          : []
      );
      setSmartMemory(snapshot.smartMemory ?? createEmptySmartMemory());
      setQuranPageHifzState(
        snapshot.quranPageHifzState ?? createEmptyQuranPageState()
      );
      setTajweedProgress(snapshot.tajweedProgress ?? {});
      setHadithUserState({
        ...(snapshot.hadithUserState ?? createZeroHadithUserState(user.id)),
        userId: user.id,
      });
      setFavoriteHadithDuaIds(
        Array.isArray(snapshot.favoriteHadithDuaIds)
          ? snapshot.favoriteHadithDuaIds
          : []
      );
      setSavedLibraryRecords(
        Array.isArray(snapshot.savedLibraryRecords)
          ? snapshot.savedLibraryRecords
          : []
      );
      setDailyCheckin(loadedCheckin);
      setActiveDaysCount(snapshot.activeDaysCount ?? 0);
      setLastActiveDate(snapshot.lastActiveDate ?? '');
      setRecitationSessionsCount(snapshot.recitationSessionsCount ?? 0);
      setPersonalGoals(
        Array.isArray(snapshot.personalGoals) && snapshot.personalGoals.length > 0
          ? snapshot.personalGoals
          : DEFAULT_PERSONAL_GOALS.map((g) => ({
              ...g,
              currentCount: 0,
              completed: false,
            }))
      );
      setVoiceRecitationResults(
        Array.isArray(snapshot.voiceRecitationResults)
          ? snapshot.voiceRecitationResults
          : []
      );

      // Enable syncing after React applies state
      window.setTimeout(() => {
        hydratedAccountRef.current = user.id;
      }, 0);
    },
    []
  );

  const resetToCleanGuestState = useCallback(() => {
    hydratedAccountRef.current = null;
    if (syncTimeoutRef.current !== null) {
      window.clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }
    setSettings(createGuestUserSettings());
    setPointsLedger(createZeroPointsLedger());
    setPlans([createCleanDefaultPlan()]);
    setActivePlanId('plan-default-112');
    setMistakeQueue([]);
    setCompletedSessions([]);
    setSmartMemory(createEmptySmartMemory());
    setQuranPageHifzState(createEmptyQuranPageState());
    setTajweedProgress({});
    setHadithUserState(createZeroHadithUserState('guest'));
    setFavoriteHadithDuaIds([]);
    setSavedLibraryRecords([]);
    setDailyCheckin(createDefaultDailyCheckin(getTodayDateKey()));
    setActiveDaysCount(0);
    setLastActiveDate('');
    setRecitationSessionsCount(0);
    setPersonalGoals(
      DEFAULT_PERSONAL_GOALS.map((g) => ({
        ...g,
        currentCount: 0,
        completed: false,
      }))
    );
    setVoiceRecitationResults([]);
    navigateTo('home');
  }, [navigateTo]);

  useEffect(() => {
    return subscribeAuthSync({
      onHydrateSnapshot: hydrateFromServerSnapshot,
      onResetToGuest: resetToCleanGuestState,
      onNavigateToScreen: navigateTo,
    });
  }, [
    subscribeAuthSync,
    hydrateFromServerSnapshot,
    resetToCleanGuestState,
    navigateTo,
  ]);

  // Persist dark mode class
  useEffect(() => {
    const root = document.documentElement;
    if (settings.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.darkMode]);

  // Persist non-user-specific curriculum customizations cleanly
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_TAJWEED_LESSONS_KEY,
        JSON.stringify(tajweedLessons)
      );
      localStorage.setItem(
        STORAGE_TAJWEED_CURRICULUM_REV_KEY,
        CURRENT_TAJWEED_CURRICULUM_REV
      );
      localStorage.setItem(
        STORAGE_HADITH_ENTRIES_KEY,
        JSON.stringify(hadithEntries)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [tajweedLessons, hadithEntries]);

  // Debounced server sync strictly for authenticated user account
  useEffect(() => {
    if (!isAuthenticated || !authUser) return;
    if (hydratedAccountRef.current !== authUser.id) return;

    if (syncTimeoutRef.current !== null) {
      window.clearTimeout(syncTimeoutRef.current);
    }
    const snapshot = buildCurrentSnapshot();
    syncTimeoutRef.current = window.setTimeout(() => {
      void authFetch('/api/account/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot }),
      }).catch(() => {});
    }, 350);

    return () => {
      if (syncTimeoutRef.current !== null) {
        window.clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
    };
  }, [isAuthenticated, authUser, buildCurrentSnapshot, authFetch]);

  const flushAndLogout = useCallback(async () => {
    await logout(async () => {
      if (!isAuthenticated || !authUser) return;
      const snapshot = buildCurrentSnapshot();
      await authFetch('/api/account/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot }),
      });
    });
  }, [logout, isAuthenticated, authUser, buildCurrentSnapshot, authFetch]);

  const awardPointsIfAuthenticated = useCallback(
    (delta: number) => {
      if (!isAuthenticated) {
        openPointsAuthPrompt();
        return false;
      }
      if (delta > 0) {
        setPointsLedger((prev) => awardPointsToLedger(prev, delta));
      }
      return true;
    },
    [isAuthenticated, openPointsAuthPrompt]
  );

  const markTodayActiveIfAuthenticated = useCallback(() => {
    if (!isAuthenticated) return;
    const today = getTodayDateKey();
    if (lastActiveDate !== today) {
      setLastActiveDate(today);
      setActiveDaysCount((c) => c + 1);
    }
  }, [isAuthenticated, lastActiveDate]);

  const fontSizeClass = useMemo(() => {
    if (settings.fontScale === 'xlarge') return 'text-xl';
    if (settings.fontScale === 'large') return 'text-lg';
    return 'text-base';
  }, [settings.fontScale]);

  const activePlan =
    plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null;

  const completedDaysCount = activePlan
    ? activePlan.schedule.filter((d) => d.completed).length
    : 0;
  const totalDaysCount = activePlan ? activePlan.schedule.length : 0;

  const completedTajweedCount = tajweedLessons.filter(
    (l) => tajweedProgress[l.id]?.passed
  ).length;

  const dailyCompletionPct = useMemo(() => {
    const planRatio =
      totalDaysCount > 0 ? (completedDaysCount / totalDaysCount) * 70 : 0;
    const tajweedRatio = Math.min(completedTajweedCount, 2) * 15;
    return Math.min(100, Math.round(planRatio + tajweedRatio));
  }, [completedDaysCount, totalDaysCount, completedTajweedCount]);

  const progressLevelLabel = useMemo(() => {
    const approvedPages = Object.values(quranPageHifzState.masteredPages).filter(
      (p) => p.approved
    ).length;
    const masteredHadiths = Object.values(hadithUserState.records).filter(
      (r) => r.initialMasteredAt !== null
    ).length;
    return computeProgressLevelLabel({
      totalPoints: isAuthenticated ? pointsLedger.totalPoints : 0,
      approvedPages,
      masteredHadiths,
      passedTajweed: completedTajweedCount,
    });
  }, [
    isAuthenticated,
    pointsLedger.totalPoints,
    quranPageHifzState.masteredPages,
    hadithUserState.records,
    completedTajweedCount,
  ]);

  const handleCreatePlan = (newPlan: MemorizationPlan) => {
    setPlans((prev) => [newPlan, ...prev]);
    setActivePlanId(newPlan.id);
  };

  const handleUpdatePlanLevel = (planId: string, level: MemorizationLevel) => {
    setPlans((prev) =>
      prev.map((p) => (p.id === planId ? { ...p, level } : p))
    );
  };

  const handleDeletePlan = (planId: string) => {
    setPlans((prev) => {
      const next = prev.filter((p) => p.id !== planId);
      if (activePlanId === planId && next[0]) {
        setActivePlanId(next[0].id);
      }
      return next;
    });
  };

  const handleRecordSession = (
    planId: string | null,
    dayNumber: number | null,
    record: CompletedSessionRecord
  ) => {
    // Allow transient UI feedback in guest mode, but DO NOT earn/save points or permanent completion records
    if (!isAuthenticated) {
      openPointsAuthPrompt();
      return;
    }

    setCompletedSessions((prev) => [record, ...prev]);
    setDailyCheckin((prev) => ({
      ...prev,
      wirdMemorizationDone: true,
    }));
    markTodayActiveIfAuthenticated();
    const earned = record.mode === 'reading' ? 20 : 30;
    setPointsLedger((prev) => awardPointsToLedger(prev, earned));

    if (planId && dayNumber !== null) {
      setPlans((prev) =>
        prev.map((plan) => {
          if (plan.id !== planId) return plan;
          return {
            ...plan,
            schedule: plan.schedule.map((day) =>
              day.dayNumber === dayNumber
                ? {
                    ...day,
                    completed: true,
                    completedAt: record.completedAt,
                    lastScorePct: record.scorePct,
                  }
                : day
            ),
          };
        })
      );
    }
  };

  const handleAddMistake = (item: MistakeQueueItem) => {
    setMistakeQueue((prev) => {
      const existing = prev.find((m) => m.id === item.id);
      if (existing) {
        return prev.map((m) =>
          m.id === item.id
            ? { ...m, attempts: m.attempts + 1, errorSummary: item.errorSummary }
            : m
        );
      }
      return [item, ...prev];
    });
  };

  const handleResolveMistake = (mistakeId: string) => {
    setMistakeQueue((prev) => prev.filter((m) => m.id !== mistakeId));
  };

  const handleRecordSmartOutcome = (
    question: QuizQuestion,
    isCorrect: boolean
  ) => {
    const nowIso = new Date().toISOString();
    const ayahKey = `${question.surahNumber}:${question.targetAyahNumber}`;
    setSmartMemory((prev) => {
      const existing = prev.ayahStats[ayahKey];
      const nextCorrect = (existing?.correctCount ?? 0) + (isCorrect ? 1 : 0);
      const nextMistake = (existing?.mistakeCount ?? 0) + (isCorrect ? 0 : 1);
      const mastered = nextCorrect >= 2 && (isCorrect || nextMistake === 0);

      const nextConfused = { ...prev.confusedMutashabihIds };
      if (!isCorrect && question.mutashabihPairId) {
        nextConfused[question.mutashabihPairId] =
          (nextConfused[question.mutashabihPairId] ?? 0) + 1;
      }

      const nextRecent = [
        question.id,
        ...prev.recentQuestionIds.filter((id) => id !== question.id),
      ].slice(0, 40);

      return {
        ayahStats: {
          ...prev.ayahStats,
          [ayahKey]: {
            key: ayahKey,
            surahNumber: question.surahNumber,
            surahName: question.surahName,
            ayahNumber: question.targetAyahNumber,
            juzNumber: question.juzNumber,
            correctCount: nextCorrect,
            mistakeCount: nextMistake,
            lastReviewedAt: nowIso,
            mastered,
          },
        },
        surahLastReviewed: {
          ...prev.surahLastReviewed,
          [question.surahNumber]: nowIso,
        },
        confusedMutashabihIds: nextConfused,
        recentQuestionIds: nextRecent,
      };
    });
  };

  const handleMarkTajweedPractice = (lessonId: string) => {
    if (!awardPointsIfAuthenticated(15)) {
      return;
    }
    setTajweedProgress((prev) => ({
      ...prev,
      [lessonId]: {
        passed: prev[lessonId]?.passed ?? false,
        bestScorePct: prev[lessonId]?.bestScorePct ?? 0,
        practiceCompleted: true,
      },
    }));
    setDailyCheckin((prev) => ({
      ...prev,
      wirdTajweedDone: true,
    }));
    markTodayActiveIfAuthenticated();
  };

  const handleRecordTajweedQuiz = (
    lessonId: string,
    scorePct: number,
    passed: boolean
  ) => {
    if (!awardPointsIfAuthenticated(passed ? 25 : 10)) {
      return;
    }
    setTajweedProgress((prev) => {
      const current = prev[lessonId];
      return {
        ...prev,
        [lessonId]: {
          passed: (current?.passed ?? false) || passed,
          bestScorePct: Math.max(current?.bestScorePct ?? 0, scorePct),
          practiceCompleted: current?.practiceCompleted ?? false,
        },
      };
    });
    setDailyCheckin((prev) => ({
      ...prev,
      wirdTajweedDone: true,
    }));
    markTodayActiveIfAuthenticated();
  };

  const handleSaveTajweedLesson = (lesson: TajweedLesson, isNew: boolean) => {
    const normalized = normalizeTajweedLessonQuestions(lesson);
    setTajweedLessons((prev) => {
      if (isNew) return [...prev, normalized];
      return prev.map((l) => (l.id === normalized.id ? normalized : l));
    });
    setSelectedTajweedId(normalized.id);
  };

  const handleDeleteTajweedLesson = (lessonId: string) => {
    setTajweedLessons((prev) => {
      const next = prev.filter((l) => l.id !== lessonId);
      if (selectedTajweedId === lessonId && next[0]) {
        setSelectedTajweedId(next[0].id);
      }
      return next;
    });
  };

  const handleResetTajweedCurriculum = () => {
    setTajweedLessons(DEFAULT_TAJWEED_CURRICULUM);
    setSelectedTajweedId(DEFAULT_TAJWEED_CURRICULUM[0].id);
  };

  const handleToggleHadithDuaFavorite = (favoriteKey: string) => {
    setFavoriteHadithDuaIds((prev) =>
      prev.includes(favoriteKey)
        ? prev.filter((k) => k !== favoriteKey)
        : [...prev, favoriteKey]
    );
    if (isAuthenticated) {
      setDailyCheckin((prev) => ({
        ...prev,
        wirdHadithDuaDone: true,
      }));
      markTodayActiveIfAuthenticated();
    }
  };

  const handleToggleSaveLibraryRecord = (record: HadithLibraryRecord) => {
    setSavedLibraryRecords((prev) =>
      prev.some((r) => r.id === record.id)
        ? prev.filter((r) => r.id !== record.id)
        : [record, ...prev]
    );
    if (isAuthenticated) {
      setDailyCheckin((prev) => ({
        ...prev,
        wirdHadithDuaDone: true,
      }));
      markTodayActiveIfAuthenticated();
    }
  };

  const handleSaveHadithDuaEntry = (
    entry: DailyHadithDuaEntry,
    isNew: boolean
  ) => {
    setHadithEntries((prev) => {
      if (isNew) return [entry, ...prev];
      return prev.map((item) => (item.id === entry.id ? entry : item));
    });
  };

  const handleDeleteHadithDuaEntry = (id: string) => {
    setHadithEntries((prev) => prev.filter((item) => item.id !== id));
    setFavoriteHadithDuaIds((prev) =>
      prev.filter((key) => key !== `hadith:${id}` && key !== `dua:${id}`)
    );
  };

  const handleResetHadithDuaEntries = () => {
    setHadithEntries(DEFAULT_DAILY_HADITH_DUA);
  };

  const handleUpdateSettings = (next: UserSettings) => {
    setSettings(next);
  };

  const handleUpdateHadithUserState = (next: HadithUserProgressState) => {
    const prevCounts = countHadithAttempts(hadithUserState);
    const nextCounts = countHadithAttempts(next);
    const hasNewAttempt = nextCounts.attempts > prevCounts.attempts;
    const hasNewMastery = nextCounts.mastered > prevCounts.mastered;
    const hasNewRead = nextCounts.reads > prevCounts.reads;

    if (!isAuthenticated) {
      // Guest may browse and practice written tests transiently in memory, but cannot earn points or permanent mastery progress
      setHadithUserState(next);
      if (hasNewAttempt || hasNewMastery) {
        openPointsAuthPrompt();
      }
      return;
    }

    setHadithUserState(next);
    let earned = 0;
    if (hasNewMastery) earned = 30;
    else if (hasNewAttempt) earned = 20;
    else if (hasNewRead) earned = 5;

    if (earned > 0) {
      setPointsLedger((prev) => awardPointsToLedger(prev, earned));
      setDailyCheckin((prev) => ({
        ...prev,
        wirdHadithDuaDone: true,
      }));
      markTodayActiveIfAuthenticated();
    }
  };

  const handleRecordVoiceResult = (
    report: RecitationAnalysisReport,
    title: string
  ) => {
    if (!isAuthenticated) return;
    const record: VoiceRecitationResultRecord = {
      id: `vr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      subjectMode: report.subjectMode === 'hadith' ? 'hadith' : 'quran',
      title,
      scorePct: report.memorizationScorePct ?? 0,
      confirmedErrorCount: report.confirmedErrorCount ?? 0,
      evaluationStatus: report.evaluationStatus ?? 'needs_review',
      summary:
        report.memorizationSummary ||
        `درجة التسميع الصوتي: ${report.memorizationScorePct ?? 0}%`,
      recordedAt: new Date().toISOString(),
    };
    setVoiceRecitationResults((prev) => [record, ...prev].slice(0, 60));
    if (report.canFinalizeScore !== false) {
      setPointsLedger((prev) => awardPointsToLedger(prev, 25));
      markTodayActiveIfAuthenticated();
    }
  };

  const handleOpenHadithMemorize = () => {
    setRequestedHadithViewMode('memorize');
    navigateTo('hadith_dua');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleWirdItem = (
    key:
      | 'wirdMemorizationDone'
      | 'wirdTajweedDone'
      | 'wirdRecitationDone'
      | 'wirdHadithDuaDone'
  ) => {
    if (!isAuthenticated) {
      openPointsAuthPrompt();
      return;
    }
    const ptsMap: Record<typeof key, number> = {
      wirdMemorizationDone: 30,
      wirdTajweedDone: 25,
      wirdRecitationDone: 25,
      wirdHadithDuaDone: 20,
    };
    const wasDone = dailyCheckin[key];
    setDailyCheckin((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
    if (!wasDone) {
      setPointsLedger((prev) => awardPointsToLedger(prev, ptsMap[key]));
      markTodayActiveIfAuthenticated();
    }
  };

  const handleToggleRestDay = () => {
    if (!isAuthenticated) {
      openPointsAuthPrompt();
      return;
    }
    const wasTaken = dailyCheckin.restDayTaken;
    setDailyCheckin((prev) => ({
      ...prev,
      restDayTaken: !prev.restDayTaken,
    }));
    if (!wasTaken) {
      setPointsLedger((prev) => awardPointsToLedger(prev, 10));
    }
  };

  const handleAddPersonalGoal = (
    goalData: Omit<PersonalGoal, 'id' | 'createdAt' | 'completed'>
  ) => {
    if (!isAuthenticated) {
      openPointsAuthPrompt();
      return;
    }
    const newGoal: PersonalGoal = {
      ...goalData,
      id: `pg-${Date.now()}`,
      createdAt: new Date().toISOString(),
      completed: goalData.currentCount >= goalData.targetCount,
    };
    setPersonalGoals((prev) => [newGoal, ...prev]);
  };

  const handleIncrementPersonalGoal = (goalId: string, delta: number) => {
    if (!isAuthenticated) {
      openPointsAuthPrompt();
      return;
    }
    setPersonalGoals((prev) =>
      prev.map((goal) => {
        if (goal.id !== goalId) return goal;
        const nextCount = Math.max(0, goal.currentCount + delta);
        const completed = nextCount >= goal.targetCount;
        return {
          ...goal,
          currentCount: nextCount,
          completed,
        };
      })
    );
    if (delta > 0) {
      setDailyCheckin((prev) => ({
        ...prev,
        bonusPoints: prev.bonusPoints + 5,
      }));
      setPointsLedger((prev) => awardPointsToLedger(prev, 10));
      markTodayActiveIfAuthenticated();
    }
  };

  const handleDeletePersonalGoal = (goalId: string) => {
    if (!isAuthenticated) {
      openPointsAuthPrompt();
      return;
    }
    setPersonalGoals((prev) => prev.filter((g) => g.id !== goalId));
  };

  const handleResetPersonalGoals = () => {
    if (!isAuthenticated) {
      openPointsAuthPrompt();
      return;
    }
    setPersonalGoals(
      DEFAULT_PERSONAL_GOALS.map((g) => ({
        ...g,
        currentCount: 0,
        completed: false,
      }))
    );
  };

  const dailySummary = useMemo(
    () => calculateDailyWirdProgress(dailyCheckin),
    [dailyCheckin]
  );

  const normalizedPointsLedger = useMemo(
    () => normalizePointsLedgerForDate(pointsLedger),
    [pointsLedger]
  );

  const totalGentlePoints = isAuthenticated
    ? normalizedPointsLedger.totalPoints
    : 0;

  const encouragement = useMemo(
    () =>
      getGentleEncouragement({
        completedWirdItems: dailySummary.completedItems,
        restDayTaken: dailyCheckin.restDayTaken,
        totalSessions: completedSessions.length,
      }),
    [dailySummary.completedItems, dailyCheckin.restDayTaken, completedSessions.length]
  );

  const completedGoalsCount = personalGoals.filter((g) => g.completed).length;

  const dynamicBadges = useMemo(() => {
    const tajweedPct =
      tajweedLessons.length > 0
        ? Math.round((completedTajweedCount / tajweedLessons.length) * 100)
        : 0;

    return INITIAL_ACHIEVEMENTS.map((badge) => {
      if (badge.id === 'ach-1') {
        const unlocked =
          isAuthenticated &&
          (completedSessions.length > 0 ||
            completedDaysCount > 0 ||
            dailySummary.completedItems > 0);
        return {
          ...badge,
          unlocked,
          progressLabel: unlocked ? 'مكتمل' : '٠ / ١ جلسة',
        };
      }
      if (badge.id === 'ach-daily-wird') {
        const unlocked = isAuthenticated && dailySummary.completedItems >= 3;
        return {
          ...badge,
          unlocked,
          progressLabel: unlocked
            ? 'مكتمل اليوم'
            : `${isAuthenticated ? dailySummary.completedItems : 0} / 3 عناصر`,
        };
      }
      if (badge.id === 'ach-2') {
        const unlocked = isAuthenticated && activeDaysCount >= 5;
        return {
          ...badge,
          unlocked,
          progressLabel: `${isAuthenticated ? activeDaysCount : 0} / 5 أيام`,
        };
      }
      if (badge.id === 'ach-3') {
        const unlocked = isAuthenticated && completedTajweedCount >= 3;
        return {
          ...badge,
          unlocked,
          progressLabel: unlocked
            ? 'مكتمل'
            : `${isAuthenticated ? completedTajweedCount : 0} / 3 دروس`,
        };
      }
      if (badge.id === 'ach-4') {
        const unlocked = isAuthenticated && recitationSessionsCount >= 5;
        return {
          ...badge,
          unlocked,
          progressLabel: unlocked
            ? 'مكتمل'
            : `${isAuthenticated ? recitationSessionsCount : 0} / 5 جلسات`,
        };
      }
      if (badge.id === 'ach-monthly-companion') {
        const unlocked = isAuthenticated && totalGentlePoints >= 200;
        return {
          ...badge,
          unlocked,
          progressLabel: unlocked
            ? 'مكتمل'
            : `${totalGentlePoints} / 200 نقطة`,
        };
      }
      if (badge.id === 'ach-monthly-goals') {
        const unlocked = isAuthenticated && completedGoalsCount >= 2;
        return {
          ...badge,
          unlocked,
          progressLabel: unlocked
            ? 'مكتمل'
            : `${isAuthenticated ? completedGoalsCount : 0} / 2 هدف`,
        };
      }
      if (badge.id === 'ach-monthly-tajweed') {
        const unlocked = isAuthenticated && tajweedPct >= 50;
        return {
          ...badge,
          unlocked,
          progressLabel: `${isAuthenticated ? tajweedPct : 0}%`,
        };
      }
      return badge;
    });
  }, [
    isAuthenticated,
    completedSessions.length,
    completedDaysCount,
    dailySummary.completedItems,
    activeDaysCount,
    completedTajweedCount,
    tajweedLessons.length,
    recitationSessionsCount,
    totalGentlePoints,
    completedGoalsCount,
  ]);

  const activeUserId = authUser?.id ?? 'guest';
  const legacyProfileList: UserProfileMeta[] = useMemo(
    () => [
      {
        userId: activeUserId,
        userName: settings.userName,
        createdAt: authUser?.createdAt ?? new Date().toISOString(),
      },
    ],
    [activeUserId, settings.userName, authUser?.createdAt]
  );

  if (currentScreen === 'welcome') {
    return (
      <WelcomeScreen
        onStart={() => navigateTo('home')}
        onNavigate={navigateTo}
      />
    );
  }

  const todayTajweed =
    tajweedLessons.find((l) => !tajweedProgress[l.id]?.passed) ??
    tajweedLessons[0];
  const todayHadithDua =
    hadithEntries.find((e) => e.publishStatus === 'published') ??
    hadithEntries[0] ??
    DEFAULT_DAILY_HADITH_DUA[0];

  return (
    <NavigationShell
      currentScreen={currentScreen}
      onNavigate={(screen) => {
        navigateTo(screen);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
    >
      {currentScreen === 'auth' && (
        <AuthScreen
          onDoneNavigate={(dest) => {
            navigateTo(dest);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {currentScreen === 'home' && (
        <HomeScreen
          userName={settings.userName}
          dailyCompletionPct={isAuthenticated ? dailyCompletionPct : 0}
          completedDaysCount={isAuthenticated ? completedDaysCount : 0}
          totalDaysCount={totalDaysCount}
          activePlan={activePlan}
          mistakeQueueCount={mistakeQueue.length}
          completedSessionsCount={isAuthenticated ? completedSessions.length : 0}
          todayTajweed={todayTajweed}
          todayHadithDua={todayHadithDua}
          completedTajweedCount={isAuthenticated ? completedTajweedCount : 0}
          activeDaysCount={isAuthenticated ? activeDaysCount : 0}
          dailyPoints={
            isAuthenticated ? normalizedPointsLedger.dailyPoints : 0
          }
          dailyWirdDoneCount={isAuthenticated ? dailySummary.completedItems : 0}
          personalGoalsCompletedCount={isAuthenticated ? completedGoalsCount : 0}
          personalGoalsTotalCount={personalGoals.length}
          encouragementTitle={encouragement.title}
          recitationSessionsCount={isAuthenticated ? recitationSessionsCount : 0}
          onNavigate={navigateTo}
          onSelectTajweedLesson={(id) => setSelectedTajweedId(id)}
          fontSizeClass={fontSizeClass}
          activeHadithIndex={hadithUserState.activeCurriculumIndex}
          hadithMasteredCount={
            isAuthenticated
              ? Object.values(hadithUserState.records).filter(
                  (r) => r.initialMasteredAt !== null
                ).length
              : 0
          }
          onOpenHadithMemorize={handleOpenHadithMemorize}
        />
      )}

      {currentScreen === 'memorization' && (
        <MemorizationScreen
          plans={plans}
          activePlanId={activePlan?.id ?? ''}
          mistakeQueue={mistakeQueue}
          completedSessions={completedSessions}
          smartMemory={smartMemory}
          onSelectActivePlan={setActivePlanId}
          onCreatePlan={handleCreatePlan}
          onUpdatePlanLevel={handleUpdatePlanLevel}
          onDeletePlan={handleDeletePlan}
          onRecordSession={handleRecordSession}
          onRecordSmartOutcome={handleRecordSmartOutcome}
          onAddMistake={handleAddMistake}
          onResolveMistake={handleResolveMistake}
          fontSizeClass={fontSizeClass}
          activeUserId={activeUserId}
          autoAdvanceQuranPages={settings.autoAdvanceQuranPages !== false}
          onToggleAutoAdvanceQuranPages={(enabled) =>
            handleUpdateSettings({ ...settings, autoAdvanceQuranPages: enabled })
          }
          quranPageHifzState={quranPageHifzState}
          onUpdateQuranPageHifzState={setQuranPageHifzState}
          onRecordVoiceResult={handleRecordVoiceResult}
        />
      )}

      {currentScreen === 'tajweed' && (
        <TajweedScreen
          lessons={tajweedLessons}
          progressMap={tajweedProgress}
          selectedLessonId={selectedTajweedId}
          onSelectLesson={setSelectedTajweedId}
          onMarkPracticeDone={handleMarkTajweedPractice}
          onRecordQuizResult={handleRecordTajweedQuiz}
          onSaveLesson={handleSaveTajweedLesson}
          onDeleteLesson={handleDeleteTajweedLesson}
          onResetCurriculum={handleResetTajweedCurriculum}
          fontSizeClass={fontSizeClass}
        />
      )}

      {currentScreen === 'recitation' && (
        <RecitationScreen
          activePlan={activePlan}
          onLogSession={() => {
            if (!isAuthenticated) {
              openPointsAuthPrompt();
              return;
            }
            setRecitationSessionsCount((c) => c + 1);
            setDailyCheckin((prev) => ({
              ...prev,
              wirdRecitationDone: true,
            }));
            markTodayActiveIfAuthenticated();
          }}
          onVoiceReportReady={handleRecordVoiceResult}
          sessionsCount={recitationSessionsCount}
          fontSizeClass={fontSizeClass}
        />
      )}

      {currentScreen === 'hadith_dua' && (
        <HadithDuaScreen
          entries={hadithEntries}
          favoriteIds={favoriteHadithDuaIds}
          savedLibraryRecords={savedLibraryRecords}
          onToggleFavorite={handleToggleHadithDuaFavorite}
          onToggleSaveLibraryRecord={handleToggleSaveLibraryRecord}
          onSaveEntry={handleSaveHadithDuaEntry}
          onDeleteEntry={handleDeleteHadithDuaEntry}
          onResetEntries={handleResetHadithDuaEntries}
          fontSizeClass={fontSizeClass}
          activeUserName={settings.userName}
          hadithUserState={hadithUserState}
          onUpdateHadithUserState={handleUpdateHadithUserState}
          onOpenProfileSettings={() => navigateTo('profile')}
          requestedViewMode={requestedHadithViewMode}
          onClearRequestedViewMode={() => setRequestedHadithViewMode(null)}
        />
      )}

      {currentScreen === 'achievements' && (
        <AchievementsScreen
          activeDaysCount={isAuthenticated ? activeDaysCount : 0}
          totalGentlePoints={totalGentlePoints}
          dailyCheckin={dailyCheckin}
          onToggleWirdItem={handleToggleWirdItem}
          onToggleRestDay={handleToggleRestDay}
          dailyCompletionPct={isAuthenticated ? dailyCompletionPct : 0}
          completedTajweedCount={isAuthenticated ? completedTajweedCount : 0}
          totalTajweedCount={tajweedLessons.length}
          recitationSessionsCount={isAuthenticated ? recitationSessionsCount : 0}
          completedSessions={isAuthenticated ? completedSessions : []}
          tajweedLessons={tajweedLessons}
          tajweedProgress={isAuthenticated ? tajweedProgress : {}}
          weeklyStats={WEEKLY_STATS}
          previousMonthSnapshot={PREVIOUS_MONTH_BASELINE}
          badges={dynamicBadges}
          personalGoals={personalGoals}
          onAddGoal={handleAddPersonalGoal}
          onIncrementGoal={handleIncrementPersonalGoal}
          onDeleteGoal={handleDeletePersonalGoal}
          onResetGoals={handleResetPersonalGoals}
          onNavigate={navigateTo}
          isAuthenticated={isAuthenticated}
          onNavigateToAuth={() => navigateToAuth('achievements')}
          pointsLedger={normalizedPointsLedger}
          voiceRecitationResults={
            isAuthenticated ? voiceRecitationResults : []
          }
          progressLevelLabel={progressLevelLabel}
        />
      )}

      {currentScreen === 'profile' && (
        <ProfileSettingsScreen
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onNavigate={navigateTo}
          userProfiles={legacyProfileList}
          activeUserId={activeUserId}
          onSwitchUserProfile={() => {}}
          onCreateUserProfile={() => navigateToAuth('profile')}
          hadithUserState={hadithUserState}
          onUpdateHadithUserState={handleUpdateHadithUserState}
          onOpenHadithMemorize={handleOpenHadithMemorize}
          authUser={authUser}
          isAuthenticated={isAuthenticated}
          onNavigateToAuth={() => navigateToAuth('profile')}
          onLogout={flushAndLogout}
          pointsLedger={normalizedPointsLedger}
          progressLevelLabel={progressLevelLabel}
        />
      )}
    </NavigationShell>
  );
}
