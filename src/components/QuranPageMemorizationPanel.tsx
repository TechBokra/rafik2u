import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  EyeOff,
  History,
  Loader2,
  Mic,
  PlayCircle,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import {
  fetchAllSurahs,
  fetchSurahAyahsUthmani,
  prewarmSurahAyahsUthmani,
} from '../services/quranApi';
import type {
  CompletedSessionRecord,
  QuranAyah,
  QuranMemorizationDirection,
  QuranPageHifzState,
  QuranPageMasteryRecord,
  QuranPageSegment,
  QuranPageStatus,
  RecitationAnalysisReport,
  SurahSummary,
} from '../types';
import {
  applyPageEvaluationResult,
  computeQuranPageHifzProgress,
  DEFAULT_MAX_PAGE_CONFIRMED_ERRORS,
  getNextSurahInDirection,
  getReviewQueuePages,
  groupSurahAyahsIntoPages,
  loadQuranPageHifzState,
  resolveNextPageProgression,
  saveQuranPageHifzState,
  STORAGE_QURAN_PAGE_HIFZ_KEY,
  TOTAL_MUSHAF_PAGES,
  TOTAL_QURAN_SURAHS,
} from '../utils/quranPageUtils';
import { normalizeArabicForComparison } from '../utils/quranQuizGenerator';
import { prepareReferenceEvaluationTarget } from '../utils/recitationEvaluator';
import { QuizVoiceRecitationInput } from './QuizVoiceRecitationInput';

interface QuranPageMemorizationPanelProps {
  fontSizeClass: string;
  onRecordSession: (
    planId: string | null,
    dayNumber: number | null,
    record: CompletedSessionRecord
  ) => void;
  activeUserId?: string;
  autoAdvanceEnabled?: boolean;
  onToggleAutoAdvance?: (enabled: boolean) => void;
  controlledHifzState?: QuranPageHifzState;
  onUpdateHifzState?: (next: QuranPageHifzState) => void;
  onVoiceResultRecorded?: (report: RecitationAnalysisReport, title: string) => void;
}

interface PendingAdvanceTarget {
  kind:
    | 'next_page_in_surah'
    | 'remaining_unapproved_in_surah'
    | 'next_surah_first_page'
    | 'quran_completed';
  surahNumber: number;
  pageNumber: number | null;
  label: string;
  shortNotice: string;
  autoRun: boolean;
}

const AUTO_ADVANCE_SECONDS = 2;

const STATUS_META: Record<
  QuranPageStatus,
  { label: string; badgeCls: string }
> = {
  new: {
    label: 'جديدة',
    badgeCls:
      'bg-[#EAE2D2] text-[#46524B] dark:bg-[#193729] dark:text-[#D8D0C0]',
  },
  in_progress: {
    label: 'قيد الحفظ',
    badgeCls:
      'bg-[#C69749]/20 text-[#8A6118] dark:text-[#E8C170]',
  },
  initially_mastered: {
    label: 'متقنة مبدئياً',
    badgeCls:
      'bg-[#1B6B46]/15 text-[#1B6B46] dark:text-[#6EE7B7]',
  },
  needs_review: {
    label: 'تحتاج إلى مراجعة',
    badgeCls:
      'bg-[#B84A39]/15 text-[#9E2A1C] dark:text-[#FCA5A5]',
  },
};

export const QuranPageMemorizationPanel: React.FC<
  QuranPageMemorizationPanelProps
> = ({
  fontSizeClass,
  onRecordSession,
  activeUserId = 'default',
  autoAdvanceEnabled = true,
  onToggleAutoAdvance,
  controlledHifzState,
  onUpdateHifzState,
  onVoiceResultRecorded,
}) => {
  const storageKey = useMemo(
    () =>
      activeUserId && activeUserId !== 'default'
        ? `${STORAGE_QURAN_PAGE_HIFZ_KEY}_${activeUserId}`
        : STORAGE_QURAN_PAGE_HIFZ_KEY,
    [activeUserId]
  );

  const [uncontrolledState, setUncontrolledState] = useState<QuranPageHifzState>(() =>
    loadQuranPageHifzState(storageKey)
  );
  const hifzState = controlledHifzState ?? uncontrolledState;
  const setHifzState = (next: QuranPageHifzState) => {
    if (onUpdateHifzState) {
      onUpdateHifzState(next);
    } else {
      setUncontrolledState(next);
    }
  };
  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [surahAyahsByNumber, setSurahAyahsByNumber] = useState<
    Record<number, QuranAyah[]>
  >({});
  const [loadingAyahs, setLoadingAyahs] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hideTextForMemory, setHideTextForMemory] = useState(false);
  const [isReviewSession, setIsReviewSession] = useState(false);
  const [lastReport, setLastReport] = useState<RecitationAnalysisReport | null>(
    null
  );
  const [lastOutcomeMessage, setLastOutcomeMessage] = useState<string | null>(
    null
  );
  const [pendingAdvance, setPendingAdvance] =
    useState<PendingAdvanceTarget | null>(null);
  const [advanceCountdown, setAdvanceCountdown] = useState<number>(0);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);
  const [showRecordsPanel, setShowRecordsPanel] = useState(false);

  const advanceTimerRef = useRef<number | null>(null);
  const voiceSectionRef = useRef<HTMLElement | null>(null);
  const lastLoggedSessionKeyRef = useRef<string | null>(null);

  const clearAutoAdvanceTimer = () => {
    if (advanceTimerRef.current !== null) {
      window.clearInterval(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!controlledHifzState) {
      setUncontrolledState(loadQuranPageHifzState(storageKey));
    }
  }, [storageKey, controlledHifzState]);

  useEffect(() => {
    return () => clearAutoAdvanceTimer();
  }, []);

  useEffect(() => {
    void fetchAllSurahs()
      .then(setSurahs)
      .catch(() => {});
  }, []);

  const persistState = (next: QuranPageHifzState) => {
    if (onUpdateHifzState) {
      onUpdateHifzState(next);
    } else {
      setUncontrolledState(next);
      saveQuranPageHifzState(next, storageKey);
    }
  };

  const effectiveAutoAdvance =
    typeof onToggleAutoAdvance === 'function'
      ? autoAdvanceEnabled
      : hifzState.autoAdvanceEnabled;

  const ensureSurahLoaded = async (surahNum: number): Promise<QuranAyah[]> => {
    if (surahAyahsByNumber[surahNum]) {
      return surahAyahsByNumber[surahNum];
    }
    const ayahs = await fetchSurahAyahsUthmani(surahNum);
    setSurahAyahsByNumber((prev) =>
      prev[surahNum] ? prev : { ...prev, [surahNum]: ayahs }
    );
    return ayahs;
  };

  useEffect(() => {
    let active = true;
    setLoadingAyahs(true);
    setLoadError(null);
    void ensureSurahLoaded(hifzState.currentSurahNumber)
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'تعذر تحميل آيات السورة من المصدر الموثوق.'
        );
      })
      .finally(() => {
        if (active) setLoadingAyahs(false);
      });

    const nextSurah = getNextSurahInDirection(
      hifzState.currentSurahNumber,
      hifzState.direction
    );
    if (nextSurah !== null) {
      prewarmSurahAyahsUthmani(nextSurah);
    }

    return () => {
      active = false;
    };
  }, [hifzState.currentSurahNumber, hifzState.direction]);

  const orderedSurahs = useMemo(() => {
    if (surahs.length === 0) return [];
    const copy = surahs.slice();
    return hifzState.direction === 'desc'
      ? copy.sort((a, b) => b.number - a.number)
      : copy.sort((a, b) => a.number - b.number);
  }, [surahs, hifzState.direction]);

  const currentSurahMeta = useMemo(
    () => surahs.find((s) => s.number === hifzState.currentSurahNumber) ?? null,
    [surahs, hifzState.currentSurahNumber]
  );

  const currentSurahName =
    currentSurahMeta?.name ?? `سورة رقم ${hifzState.currentSurahNumber}`;

  const currentSurahAyahs =
    surahAyahsByNumber[hifzState.currentSurahNumber] ?? [];

  const surahPages: QuranPageSegment[] = useMemo(
    () =>
      groupSurahAyahsIntoPages(
        hifzState.currentSurahNumber,
        currentSurahName,
        currentSurahAyahs
      ),
    [hifzState.currentSurahNumber, currentSurahName, currentSurahAyahs]
  );

  const currentPageIndex = useMemo(() => {
    if (surahPages.length === 0) return -1;
    const idx = surahPages.findIndex(
      (p) => p.pageNumber === hifzState.currentPageNumber
    );
    return idx >= 0 ? idx : 0;
  }, [surahPages, hifzState.currentPageNumber]);

  const currentPage: QuranPageSegment | null =
    currentPageIndex >= 0 ? surahPages[currentPageIndex] : null;

  useEffect(() => {
    if (!currentPage) return;
    if (currentPage.pageNumber !== hifzState.currentPageNumber) {
      persistState({
        ...hifzState,
        currentPageNumber: currentPage.pageNumber,
      });
    }
  }, [currentPage?.pageNumber, hifzState.currentPageNumber]);

  // Precompile next page or next Surah's first page in background for rapid progression
  useEffect(() => {
    if (!currentPage || surahPages.length === 0) return;
    const nextInSurah =
      currentPageIndex >= 0 && currentPageIndex + 1 < surahPages.length
        ? surahPages[currentPageIndex + 1]
        : null;
    if (nextInSurah) {
      prepareReferenceEvaluationTarget({
        referenceText: nextInSurah.referenceText,
        fromAyah: nextInSurah.fromAyah,
        toAyah: nextInSurah.toAyah,
        ayahBoundaries: nextInSurah.ayahBoundaries,
        subjectMode: 'quran',
      });
    } else {
      const nextSurahNum = getNextSurahInDirection(
        hifzState.currentSurahNumber,
        hifzState.direction
      );
      if (nextSurahNum !== null) {
        void ensureSurahLoaded(nextSurahNum)
          .then((nextAyahs) => {
            const nextName =
              surahs.find((s) => s.number === nextSurahNum)?.name ??
              `سورة رقم ${nextSurahNum}`;
            const nextPages = groupSurahAyahsIntoPages(
              nextSurahNum,
              nextName,
              nextAyahs
            );
            if (nextPages[0]) {
              prepareReferenceEvaluationTarget({
                referenceText: nextPages[0].referenceText,
                fromAyah: nextPages[0].fromAyah,
                toAyah: nextPages[0].toAyah,
                ayahBoundaries: nextPages[0].ayahBoundaries,
                subjectMode: 'quran',
              });
            }
          })
          .catch(() => {});
      }
    }
  }, [
    currentPage?.pageNumber,
    currentPageIndex,
    surahPages,
    hifzState.currentSurahNumber,
    hifzState.direction,
    surahs,
  ]);

  const globalProgress = useMemo(
    () => computeQuranPageHifzProgress(hifzState),
    [hifzState]
  );

  const reviewQueue = useMemo(
    () => getReviewQueuePages(hifzState.masteredPages),
    [hifzState.masteredPages]
  );

  const surahApprovedPagesCount = useMemo(
    () =>
      surahPages.filter(
        (p) =>
          hifzState.masteredPages[`${p.surahNumber}:${p.pageNumber}`]?.approved
      ).length,
    [surahPages, hifzState.masteredPages]
  );

  const latestTouchedRecord = useMemo<QuranPageMasteryRecord | null>(() => {
    const all = Object.values(hifzState.masteredPages);
    if (all.length === 0) return null;
    return all
      .slice()
      .sort((a, b) =>
        b.lastEvaluatedAt.localeCompare(a.lastEvaluatedAt)
      )[0];
  }, [hifzState.masteredPages]);

  const pageCues = useMemo(() => {
    if (!currentPage) return { startCue: '', endCue: '' };
    const clean = currentPage.referenceText
      .replace(/[\u06DD\u06DE۝()0-9٠-٩]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return {
      startCue: clean.slice(0, Math.min(3, clean.length)).join(' '),
      endCue: clean.slice(-Math.min(3, clean.length)).join(' '),
    };
  }, [currentPage]);

  const flaggedNormalizedSet = useMemo(() => {
    if (!lastReport) return new Set<string>();
    const words = [
      ...lastReport.unclearWords,
      ...lastReport.potentialDifferences.map((d) => d.expectedWord),
      ...(lastReport.forgottenWords ?? []),
    ];
    return new Set(
      words.map((w) => normalizeArabicForComparison(w)).filter(Boolean)
    );
  }, [lastReport]);

  const executeAdvanceToTarget = (
    target: PendingAdvanceTarget,
    baseState: QuranPageHifzState = hifzState
  ) => {
    clearAutoAdvanceTimer();
    setPendingAdvance(null);
    setAdvanceCountdown(0);
    setLastReport(null);
    setLastOutcomeMessage(null);
    setIsReviewSession(false);

    if (target.kind === 'quran_completed') {
      setCompletionBanner(
        baseState.direction === 'desc'
          ? 'مبارك! أتممت القرآن الكريم وفق المسار التنازلي (من الناس إلى الفاتحة).'
          : 'مبارك! أتممت القرآن الكريم وفق المسار التصاعدي (من الفاتحة إلى الناس).'
      );
      return;
    }

    persistState({
      ...baseState,
      currentSurahNumber: target.surahNumber,
      currentPageNumber: target.pageNumber ?? 1,
    });
    setCompletionBanner(null);
  };

  const handleDirectionChange = (dir: QuranMemorizationDirection) => {
    clearAutoAdvanceTimer();
    setPendingAdvance(null);
    setAdvanceCountdown(0);
    setCompletionBanner(null);
    // Preserves ALL masteredPages and surahRecords untouched!
    persistState({
      ...hifzState,
      direction: dir,
    });
  };

  const navigateToSurahAndPage = async (
    targetSurahNum: number,
    targetPageNum?: number,
    options?: { startHiddenReview?: boolean; newDirection?: QuranMemorizationDirection }
  ) => {
    clearAutoAdvanceTimer();
    setPendingAdvance(null);
    setAdvanceCountdown(0);
    setLastReport(null);
    setLastOutcomeMessage(null);
    setCompletionBanner(null);
    setIsReviewSession(Boolean(options?.startHiddenReview));
    if (options?.startHiddenReview) {
      setHideTextForMemory(true);
    }

    let resolvedPageNum = targetPageNum ?? 1;
    if (targetPageNum === undefined) {
      try {
        const ayahs = await ensureSurahLoaded(targetSurahNum);
        const name =
          surahs.find((s) => s.number === targetSurahNum)?.name ??
          `سورة رقم ${targetSurahNum}`;
        const pages = groupSurahAyahsIntoPages(targetSurahNum, name, ayahs);
        if (pages[0]) {
          // Prefer first unapproved page of that Surah if user hasn't finished it
          const firstUnapproved = pages.find(
            (p) => !hifzState.masteredPages[`${targetSurahNum}:${p.pageNumber}`]?.approved
          );
          resolvedPageNum = (firstUnapproved ?? pages[0]).pageNumber;
        }
      } catch {
        // Fallback sync occurs on load
      }
    }

    persistState({
      ...hifzState,
      ...(options?.newDirection ? { direction: options.newDirection } : {}),
      currentSurahNumber: targetSurahNum,
      currentPageNumber: resolvedPageNum,
    });
  };

  const handleResumeLastPosition = async () => {
    if (latestTouchedRecord) {
      await navigateToSurahAndPage(
        latestTouchedRecord.surahNumber,
        latestTouchedRecord.pageNumber
      );
      return;
    }
    await navigateToSurahAndPage(
      hifzState.currentSurahNumber,
      hifzState.currentPageNumber
    );
  };

  const handleToggleAutoAdvanceControl = () => {
    const nextVal = !effectiveAutoAdvance;
    if (onToggleAutoAdvance) {
      onToggleAutoAdvance(nextVal);
    }
    persistState({
      ...hifzState,
      autoAdvanceEnabled: nextVal,
    });
  };

  const handleStartMemoryRecitation = () => {
    setHideTextForMemory(true);
    setLastReport(null);
    setLastOutcomeMessage(null);
    voiceSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  };

  const handlePageReportReady = async (report: RecitationAnalysisReport) => {
    if (!currentPage) return;
    setLastReport(report);
    onVoiceResultRecorded?.(
      report,
      `${currentPage.surahName} — صفحة ${currentPage.pageNumber}`
    );
    clearAutoAdvanceTimer();
    setPendingAdvance(null);
    setAdvanceCountdown(0);

    const outcome = applyPageEvaluationResult({
      state: hifzState,
      currentPage,
      surahPages,
      report,
      maxAllowedConfirmedErrors: DEFAULT_MAX_PAGE_CONFIRMED_ERRORS,
      isReviewMode: isReviewSession,
    });

    persistState(outcome.nextState);

    if (outcome.isUncertain) {
      setLastOutcomeMessage(
        'لم يتضح الصوت بدرجة كافية — لم تُحتسب أخطاء؛ أعد قراءة الصفحة بصوت أوضح.'
      );
      return;
    }

    if (!outcome.isApproved) {
      if (outcome.isReviewAttempt) {
        setLastOutcomeMessage(
          'أُضيفت الصفحة إلى قائمة المراجعة اللاحقة مع الاحتفاظ باعتمادك السابق لها.'
        );
      } else if (report.reachedPassageEnd === false) {
        setLastOutcomeMessage(
          `حُفظ آخر موضع وصلت إليه (${
            report.stoppedAtAyah
              ? `الآية ${report.stoppedAtAyah}`
              : 'منتصف الصفحة'
          }) دون اعتماد الصفحة — أكمل التلاوة حتى نهاية الصفحة.`
        );
      } else {
        setLastOutcomeMessage(
          `رُصد ${report.confirmedErrorCount ?? 0} أخطاء مؤكدة (الحد المسموح ٠–٢) — أعد تسميع الصفحة.`
        );
      }
      return;
    }

    // Approved! Record completed session once
    const scorePct = report.memorizationScorePct ?? 0;
    const nowIso = outcome.pageRecord.lastEvaluatedAt;
    const dedupeKey = `${currentPage.surahNumber}:${currentPage.pageNumber}:${nowIso.slice(0, 16)}:${scorePct}`;
    if (lastLoggedSessionKeyRef.current !== dedupeKey) {
      lastLoggedSessionKeyRef.current = dedupeKey;
      onRecordSession(null, null, {
        id: `page-sess-${Date.now()}`,
        surahName: `${currentPage.surahName} (صفحة ${currentPage.pageNumber})`,
        surahNumber: currentPage.surahNumber,
        fromAyah: currentPage.fromAyah,
        toAyah: currentPage.toAyah,
        scorePct,
        totalQuestions: 1,
        correctQuestions: 1,
        completedAt: nowIso,
        mode: 'quiz',
      });
    }

    const errCount = report.confirmedErrorCount ?? 0;
    const acceptanceIntro =
      errCount === 0
        ? 'أحسنت، تم اعتماد الصفحة'
        : errCount === 1
          ? 'أحسنت، تم اعتماد الصفحة مع وجود خطأ واحد للتصحيح'
          : 'أحسنت، تم اعتماد الصفحة مع وجود خطأين للمراجعة';

    if (outcome.isReviewAttempt && isReviewSession) {
      setLastOutcomeMessage(
        `${acceptanceIntro} وتمت جدولة المراجعة القادمة لها بنجاح.`
      );
      setIsReviewSession(false);
      return;
    }

    // Check next page or next Surah strictly without skipping unapproved pages
    const nextSurahNum = getNextSurahInDirection(
      currentPage.surahNumber,
      outcome.nextState.direction
    );
    let nextSurahPages: QuranPageSegment[] | undefined;

    if (
      outcome.surahRecord.completed &&
      nextSurahNum !== null
    ) {
      try {
        const nextAyahs = await ensureSurahLoaded(nextSurahNum);
        const nextName =
          surahs.find((s) => s.number === nextSurahNum)?.name ??
          `سورة رقم ${nextSurahNum}`;
        nextSurahPages = groupSurahAyahsIntoPages(
          nextSurahNum,
          nextName,
          nextAyahs
        );
      } catch {
        // Prewarm fallback handled on mount
      }
    }

    const progression = resolveNextPageProgression({
      surahNumber: currentPage.surahNumber,
      currentPageNumber: currentPage.pageNumber,
      surahPages,
      direction: outcome.nextState.direction,
      masteredPages: outcome.nextState.masteredPages,
      nextSurahPages,
    });

    const nextSurahLabel =
      surahs.find((s) => s.number === progression.surahNumber)?.name ??
      `سورة رقم ${progression.surahNumber}`;

    let label = '';
    let shortNotice = '';
    if (progression.kind === 'next_page_in_surah') {
      label = `الصفحة التالية (${progression.pageNumber}) من ${currentPage.surahName}`;
      shortNotice = `${acceptanceIntro}، ننتقل للصفحة التالية.`;
    } else if (progression.kind === 'remaining_unapproved_in_surah') {
      label = `صفحة غير مكتملة في ${currentPage.surahName} (صفحة ${progression.pageNumber})`;
      shortNotice = `${acceptanceIntro}، وننتقل لاستكمال صفحة متبقية في هذه السورة قبل الانتقال للسورة التالية.`;
    } else if (progression.kind === 'next_surah_first_page') {
      label = `${nextSurahLabel}${
        progression.pageNumber ? ` (صفحة ${progression.pageNumber})` : ''
      }`;
      shortNotice = `أحسنت، أتممت ${currentPage.surahName} كاملة! ننتقل إلى ${nextSurahLabel}.`;
    } else {
      label = 'إتمام المسار القرآني الكامل';
      shortNotice = 'مبارك! أتممت جميع السور في المسار المختار.';
    }

    setLastOutcomeMessage(shortNotice);

    const target: PendingAdvanceTarget = {
      kind: progression.kind,
      surahNumber: progression.surahNumber,
      pageNumber: progression.pageNumber,
      label,
      shortNotice,
      autoRun: effectiveAutoAdvance,
    };

    setPendingAdvance(target);

    if (effectiveAutoAdvance) {
      setAdvanceCountdown(AUTO_ADVANCE_SECONDS);
      let remaining = AUTO_ADVANCE_SECONDS;
      advanceTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          executeAdvanceToTarget(target, outcome.nextState);
        } else {
          setAdvanceCountdown(remaining);
        }
      }, 1000);
    } else {
      setAdvanceCountdown(0);
    }
  };

  const currentMasteryKey = currentPage
    ? `${currentPage.surahNumber}:${currentPage.pageNumber}`
    : '';
  const currentMastery = currentMasteryKey
    ? hifzState.masteredPages[currentMasteryKey]
    : undefined;
  const currentStatus: QuranPageStatus = currentMastery?.status ?? 'new';
  const currentStatusMeta = STATUS_META[currentStatus];
  const currentSurahProgress = hifzState.surahRecords[hifzState.currentSurahNumber];

  const reviewAlertCount =
    reviewQueue.failedReviewPages.length + reviewQueue.dueScheduledPages.length;

  const recentPageRecords = useMemo(
    () =>
      Object.values(hifzState.masteredPages)
        .slice()
        .sort((a, b) => b.lastEvaluatedAt.localeCompare(a.lastEvaluatedAt))
        .slice(0, 12),
    [hifzState.masteredPages]
  );

  return (
    <div className="space-y-6">
      {/* 1. Overall Quran Progress & Quick Resumption Bar */}
      <section className="rounded-3xl bg-[#133A2A] text-[#F7F3EA] p-6 space-y-5 border border-[#1E503B]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[#D6A954]">
              <Compass className="w-4 h-4" />
              <span>مسار حفظ القرآن الكريم صفحة بصفحة</span>
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#FFFDF9]">
              تقدّم الحفظ الكلي: {globalProgress.overallProgressPct}%
            </h3>
            <p className="text-xs sm:text-sm text-[#CFC6B4] tabular-nums">
              الصفحات المتقنة: {globalProgress.uniqueApprovedMushafPages} من {TOTAL_MUSHAF_PAGES} صفحة · السور المكتملة: {globalProgress.completedSurahsCount} من {TOTAL_QURAN_SURAHS} سورة
              {reviewAlertCount > 0
                ? ` · صفحات للمراجعة اللاحقة: ${reviewAlertCount}`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Auto-Advance Setting Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={effectiveAutoAdvance}
              onClick={handleToggleAutoAdvanceControl}
              className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-2 ${
                effectiveAutoAdvance
                  ? 'bg-[#C69749] text-[#133A2A]'
                  : 'bg-[#1D4E3A] text-[#F7F3EA] border border-[#2F6D54]'
              }`}
            >
              <span>
                الانتقال التلقائي: {effectiveAutoAdvance ? 'مُفعّل' : 'متوقف لمراجعة النتيجة'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowRecordsPanel((v) => !v)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#1D4E3A] hover:bg-[#246048] text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <History className="w-4 h-4 text-[#D6A954]" />
              <span>سجل التقدم ({Object.keys(hifzState.masteredPages).length})</span>
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2.5 rounded-full bg-[#0F2C20] overflow-hidden">
          <div
            className="h-full bg-[#C69749] transition-all duration-300"
            style={{
              width: `${Math.max(
                globalProgress.uniqueApprovedMushafPages > 0 ? 2 : 0,
                globalProgress.overallProgressPct
              )}%`,
            }}
          />
        </div>

        {/* Starting Point & Path Quick Actions */}
        <div className="pt-2 border-t border-[#21523D] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#D6A954]">نقطة البداية:</span>
            <button
              type="button"
              onClick={() => void navigateToSurahAndPage(1, 1)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1D4E3A] hover:bg-[#25624A] text-xs font-bold cursor-pointer"
            >
              البداية من الفاتحة
            </button>
            <button
              type="button"
              onClick={() => void navigateToSurahAndPage(114)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1D4E3A] hover:bg-[#25624A] text-xs font-bold cursor-pointer"
            >
              البداية من الناس
            </button>
            <button
              type="button"
              onClick={() => void handleResumeLastPosition()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#C69749]/20 border border-[#C69749]/60 hover:bg-[#C69749]/30 text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PlayCircle className="w-3.5 h-3.5 text-[#D6A954]" />
              <span>
                استكمال من آخر موضع (سورة {latestTouchedRecord?.surahNumber ?? hifzState.currentSurahNumber} · ص {latestTouchedRecord?.pageNumber ?? hifzState.currentPageNumber}
                {latestTouchedRecord &&
                !latestTouchedRecord.approved &&
                latestTouchedRecord.recitedUpToAyah
                  ? ` · توقفت عند الآية ${latestTouchedRecord.recitedUpToAyah}`
                  : ''}
                )
              </span>
            </button>
          </div>

          <div className="text-xs text-[#CFC6B4] tabular-nums">
            {currentSurahName}:{' '}
            {currentSurahProgress?.completed
              ? 'مكتملة بالكامل ✓'
              : `${surahApprovedPagesCount} من ${surahPages.length || 1} صفحات معتمدة`}
          </div>
        </div>
      </section>

      {/* 2. Post-Mastery Review Queue (Pages Needing Review / Due Today) */}
      {reviewAlertCount > 0 && (
        <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#C69749] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 font-bold text-sm sm:text-base text-[#133A2A] dark:text-[#F7F3EA]">
              <RefreshCw className="w-4 h-4 text-[#C69749]" />
              <span>مراجعة الصفحات المتقنة ({reviewAlertCount})</span>
            </div>
            <span className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
              تثبيت الحفظ السابق — أي إخفاق هنا يُبقي اعتمادك السابق ويُبقي الصفحة في قائمة المراجعة
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {[...reviewQueue.failedReviewPages, ...reviewQueue.dueScheduledPages]
              .slice(0, 6)
              .map((rec) => (
                <div
                  key={`rev-${rec.key}`}
                  className="p-3.5 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] flex items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold text-xs sm:text-sm text-[#133A2A] dark:text-[#F7F3EA] truncate">
                      {rec.surahName} — صفحة {rec.pageNumber}
                    </div>
                    <div className="text-[11px] text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
                      الآيات {rec.fromAyah}–{rec.toAyah} ·{' '}
                      {rec.status === 'needs_review' ? (
                        <span className="text-[#9E2A1C] dark:text-[#FCA5A5] font-bold">
                          تحتاج إلى مراجعة
                        </span>
                      ) : (
                        <span className="text-[#9C6F21] dark:text-[#D6A954] font-bold">
                          موعد مراجعتها الآن
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void navigateToSurahAndPage(rec.surahNumber, rec.pageNumber, {
                        startHiddenReview: true,
                      })
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] text-[#F7F3EA] dark:text-[#133A2A] text-xs font-bold shrink-0 cursor-pointer"
                  >
                    مراجعة الآن
                  </button>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* 3. Optional Page & Surah Progress Records Drawer */}
      {showRecordsPanel && (
        <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-base text-[#133A2A] dark:text-[#F7F3EA]">
              سجل تقدم الصفحات والسور
            </h4>
            <span className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
              تغيير اتجاه الحفظ لا يحذف أي صفحة أو سورة متقنة
            </span>
          </div>

          {recentPageRecords.length === 0 ? (
            <p className="text-sm text-[#6B6254] dark:text-[#BFB6A4]">
              لم تُسجّل محاولات تسميع بالصفحات بعد. ابدأ بأول صفحة لتظهر تفاصيلها هنا.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {recentPageRecords.map((rec) => {
                const sm = STATUS_META[rec.status];
                return (
                  <div
                    key={`hist-${rec.key}`}
                    className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E6DEC9] dark:border-[#224434] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="font-bold text-sm text-[#133A2A] dark:text-[#F7F3EA]">
                        {rec.surahName} · صفحة {rec.pageNumber}
                      </div>
                      <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
                        الآيات {rec.fromAyah}–{rec.toAyah}
                        {rec.recitedUpToAyah && !rec.approved
                          ? ` (آخر آية مسمّعة: ${rec.recitedUpToAyah})`
                          : ''}
                        {' · '}النتيجة: {rec.lastScorePct}% · الأخطاء المؤكدة: {rec.confirmedErrorCount} · المحاولات: {rec.attemptsCount}
                      </div>
                      <div className="text-[11px] text-[#8C8373] dark:text-[#9CA3AF] inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>
                          {new Date(rec.lastEvaluatedAt).toLocaleDateString('ar-EG', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${sm.badgeCls}`}
                      >
                        {sm.label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void navigateToSurahAndPage(rec.surahNumber, rec.pageNumber)
                        }
                        className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] hover:underline cursor-pointer"
                      >
                        فتح الصفحة
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 4. Direction, Surah & Page Selector + Uthmani Page Display */}
      <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#ECE4D4] dark:border-[#214232] pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-2xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                {currentSurahName} — صفحة {currentPage?.pageNumber ?? hifzState.currentPageNumber}
              </h4>
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-bold ${currentStatusMeta.badgeCls}`}
              >
                {currentStatusMeta.label}
              </span>
              {isReviewSession && (
                <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#C69749]/20 text-[#9C6F21] dark:text-[#D6A954]">
                  وضع مراجعة صفحة متقنة
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
              احفظ الصفحة ثم سمّعها كاملة غيباً من الذاكرة (تُعتمد الصفحة عند إكمالها بـ ٠–٢ أخطاء مؤكدة فقط)
            </p>
          </div>

          {/* Two Explicit Memorization Paths */}
          <div className="flex flex-wrap items-center gap-2 self-start">
            <span className="text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4] inline-flex items-center gap-1">
              <ArrowDownUp className="w-3.5 h-3.5 text-[#C69749]" />
              <span>ترتيب السور:</span>
            </span>
            <button
              type="button"
              onClick={() => handleDirectionChange('asc')}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                hifzState.direction === 'asc'
                  ? 'bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A]'
                  : 'bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-[#1A2A22] dark:text-[#F7F3EA]'
              }`}
            >
              من الفاتحة ← البقرة إلى الناس
            </button>
            <button
              type="button"
              onClick={() => handleDirectionChange('desc')}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                hifzState.direction === 'desc'
                  ? 'bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A]'
                  : 'bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-[#1A2A22] dark:text-[#F7F3EA]'
              }`}
            >
              من الناس ← الفلق إلى الفاتحة
            </button>
          </div>
        </div>

        {/* Specific Surah & Page Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <label
              htmlFor="page-hifz-surah"
              className="block text-xs font-bold text-[#133A2A] dark:text-[#F7F3EA] mb-1.5"
            >
              اختيار السورة ({hifzState.direction === 'desc' ? '١١٤ إلى ١' : '١ إلى ١١٤'})
            </label>
            <select
              id="page-hifz-surah"
              value={hifzState.currentSurahNumber}
              onChange={(e) => void navigateToSurahAndPage(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
            >
              {orderedSurahs.length === 0 ? (
                <option value={hifzState.currentSurahNumber}>
                  {hifzState.currentSurahNumber}. {currentSurahName}
                </option>
              ) : (
                orderedSurahs.map((s) => {
                  const sDone = hifzState.surahRecords[s.number]?.completed;
                  return (
                    <option key={s.number} value={s.number}>
                      {s.number}. {s.name} ({s.numberOfAyahs} آية) {sDone ? '✓' : ''}
                    </option>
                  );
                })
              )}
            </select>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="page-hifz-page"
              className="block text-xs font-bold text-[#133A2A] dark:text-[#F7F3EA] mb-1.5 tabular-nums"
            >
              صفحات السورة ({surahApprovedPagesCount} / {surahPages.length || 1} مجتازة)
            </label>
            <select
              id="page-hifz-page"
              value={currentPage?.pageNumber ?? hifzState.currentPageNumber}
              onChange={(e) =>
                void navigateToSurahAndPage(
                  hifzState.currentSurahNumber,
                  Number(e.target.value)
                )
              }
              disabled={surahPages.length === 0}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] tabular-nums"
            >
              {surahPages.map((p, idx) => {
                const done =
                  hifzState.masteredPages[`${p.surahNumber}:${p.pageNumber}`]
                    ?.approved;
                return (
                  <option key={p.pageNumber} value={p.pageNumber}>
                    صفحة {p.pageNumber} ({idx + 1}/{surahPages.length}) — الآيات {p.fromAyah}–{p.toAyah} {done ? '✓' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="md:col-span-3 flex justify-start md:justify-end">
            <button
              type="button"
              onClick={() => setHideTextForMemory((h) => !h)}
              className="w-full md:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {hideTextForMemory ? (
                <>
                  <Eye className="w-4 h-4" />
                  <span>إظهار نص الصفحة للمراجعة</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-4 h-4" />
                  <span>إخفاء النص للتسميع غيباً</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Authentic Uthmani Page Display OR Memory-Cue Test View */}
        {loadingAyahs ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-[#6B6254]">
            <Loader2 className="w-5 h-5 animate-spin text-[#C69749]" />
            <span>جاري تحميل الصفحة بالرسم العثماني الموثق...</span>
          </div>
        ) : loadError ? (
          <div className="p-5 rounded-2xl bg-[#B84A39]/10 border border-[#B84A39]/35 text-sm text-[#9E2A1C] dark:text-[#FCA5A5] space-y-3">
            <p>{loadError}</p>
            <button
              type="button"
              onClick={() =>
                void ensureSurahLoaded(hifzState.currentSurahNumber)
              }
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#133A2A] text-white text-xs font-bold cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : currentPage ? (
          <div className="rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E6DEC9] dark:border-[#224434] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <div className="text-[#9C6F21] dark:text-[#D6A954] flex items-center gap-2 tabular-nums">
                <BookOpen className="w-4 h-4" />
                <span>
                  {currentPage.surahName} · صفحة المصحف ({currentPage.pageNumber}) · الآيات ({currentPage.fromAyah}–{currentPage.toAyah})
                </span>
              </div>

              {currentMastery && (
                <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] tabular-nums flex items-center gap-3">
                  {currentMastery.approved && (
                    <span className="inline-flex items-center gap-1 text-[#1B6B46] dark:text-[#6EE7B7]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>أفضل درجة: {currentMastery.bestScorePct}%</span>
                    </span>
                  )}
                  {!currentMastery.approved && currentMastery.recitedUpToAyah && (
                    <span className="text-[#9C6F21] dark:text-[#D6A954]">
                      آخر موضع مؤكد: الآية {currentMastery.recitedUpToAyah}
                      {currentMastery.stoppedAtWord
                        ? ` («${currentMastery.stoppedAtWord}»)`
                        : ''}
                    </span>
                  )}
                </div>
              )}
            </div>

            {hideTextForMemory ? (
              <div className="space-y-3 py-2">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] space-y-1">
                    <div className="text-xs font-bold text-[#1B6B46] dark:text-[#6EE7B7] tabular-nums">
                      ابدأ تسميع الصفحة من (الآية {currentPage.fromAyah}):
                    </div>
                    <div
                      dir="rtl"
                      className="font-quran text-2xl leading-[2.3] text-[#1A2A22] dark:text-[#F7F3EA]"
                    >
                      {pageCues.startCue} ...
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] space-y-1">
                    <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] tabular-nums">
                      انتهِ عند ختام الصفحة (الآية {currentPage.toAyah}):
                    </div>
                    <div
                      dir="rtl"
                      className="font-quran text-2xl leading-[2.3] text-[#1A2A22] dark:text-[#F7F3EA]"
                    >
                      ... {pageCues.endCue}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                  النص مخفي لاختبار استرجاع الصفحة كاملة من الذاكرة. ابدأ التسميع الصوتي بالأسفل.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  dir="rtl"
                  className={`font-quran ${
                    fontSizeClass === 'text-xl'
                      ? 'text-3xl leading-[2.5]'
                      : fontSizeClass === 'text-lg'
                        ? 'text-2xl sm:text-3xl leading-[2.45]'
                        : 'text-2xl leading-[2.4]'
                  } text-[#1A2A22] dark:text-[#F7F3EA]`}
                >
                  {currentPage.ayahs.map((ayah) => (
                    <span key={ayah.number} className="inline">
                      {ayah.text.split(/\s+/).map((word, wIdx) => {
                        const norm = normalizeArabicForComparison(word);
                        const needsReview =
                          norm.length > 0 && flaggedNormalizedSet.has(norm);
                        return (
                          <span
                            key={`${ayah.number}-${wIdx}`}
                            className={
                              needsReview
                                ? 'bg-[#C69749]/25 text-[#9C6F21] dark:text-[#D6A954] px-1 rounded-md underline decoration-2'
                                : undefined
                            }
                          >
                            {word}{' '}
                          </span>
                        );
                      })}
                      <span className="text-[#9C6F21] dark:text-[#D6A954] text-lg tabular-nums mx-1">
                        ﴿{ayah.numberInSurah}﴾{' '}
                      </span>
                    </span>
                  ))}
                </div>

                <div className="pt-2 border-t border-[#E6DEC9] dark:border-[#224434] flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                    اقرأ الصفحة وكررها حتى تتقنها، ثم اضغط للانتقال إلى التسميع غيباً:
                  </span>
                  <button
                    type="button"
                    onClick={handleStartMemoryRecitation}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    <span>أتممت حفظ الصفحة — ابدأ التسميع من الذاكرة</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* 5. Acceptance & Auto-Advance (or Manual Review Hold) Banner */}
      {pendingAdvance && (
        <div className="p-5 rounded-2xl bg-[#1B6B46]/15 border-2 border-[#1B6B46] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-base font-bold text-[#1B6B46] dark:text-[#6EE7B7]">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{pendingAdvance.shortNotice}</span>
            </div>
            <p className="text-xs sm:text-sm text-[#133A2A] dark:text-[#E5DDCC] tabular-nums">
              {pendingAdvance.kind === 'quran_completed'
                ? 'أكملت جميع السور في المسار المختار.'
                : pendingAdvance.autoRun && advanceCountdown > 0
                  ? `ننتقل تلقائياً إلى ${pendingAdvance.label} خلال (${advanceCountdown}) ثوانٍ...`
                  : `الوجهة التالية: ${pendingAdvance.label} (الانتقال التلقائي متوقف لتتمكن من مراجعة النتيجة أولاً).`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => executeAdvanceToTarget(pendingAdvance)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B6B46] hover:bg-[#155739] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>الانتقال الآن</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
            {pendingAdvance.autoRun && (
              <button
                type="button"
                onClick={() => {
                  clearAutoAdvanceTimer();
                  setPendingAdvance((prev) =>
                    prev ? { ...prev, autoRun: false } : null
                  );
                  setAdvanceCountdown(0);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] text-[#133A2A] dark:text-[#F7F3EA] text-xs sm:text-sm font-bold cursor-pointer"
              >
                إيقاف والبقاء لمراجعة النتيجة
              </button>
            )}
          </div>
        </div>
      )}

      {completionBanner && (
        <div className="p-5 rounded-2xl bg-[#C69749]/15 border border-[#C69749] text-sm sm:text-base font-bold text-[#133A2A] dark:text-[#F7F3EA] flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-[#1B6B46] dark:text-[#6EE7B7] shrink-0" />
          <span>{completionBanner}</span>
        </div>
      )}

      {/* 6. Retry Required / Stopped Mid-Page Warning Banner */}
      {lastReport && lastReport.pageDecision === 'retry_required' && (
        <div className="p-5 rounded-2xl bg-[#B84A39]/12 border border-[#B84A39] space-y-2">
          <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-[#9E2A1C] dark:text-[#FCA5A5]">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>
              {lastOutcomeMessage ||
                (!lastReport.reachedPassageEnd
                  ? 'لم تكتمل تلاوة الصفحة حتى نهايتها — تبقى هذه الصفحة نشطة حتى تُتمّها'
                  : `عدد الأخطاء المؤكدة (${lastReport.confirmedErrorCount ?? 0}) يتجاوز الحد المسموح (${DEFAULT_MAX_PAGE_CONFIRMED_ERRORS}) — أعد التسميع لاجتياز الصفحة`)}
            </span>
          </div>
          {lastReport.stoppedAtDescription && (
            <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#E5DDCC]">
              {lastReport.stoppedAtDescription}
            </p>
          )}
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] inline-flex items-center gap-1.5 pt-1">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              استخدم زر «إعادة التسميع الصوتي» أدناه بعد مراجعة المواضع المحددة.
            </span>
          </div>
        </div>
      )}

      {/* 7. Streaming Speech-to-Text Evaluation Panel */}
      {currentPage && currentPage.referenceText && (
        <section
          ref={voiceSectionRef}
          className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-base text-[#133A2A] dark:text-[#F7F3EA]">
              التسميع الصوتي للصفحة ({currentPage.pageNumber}) — الآيات {currentPage.fromAyah} إلى {currentPage.toAyah}
            </div>
            <span className="text-xs font-semibold text-[#6B6254] dark:text-[#BFB6A4]">
              ٠–٢ أخطاء مؤكدة + إتمام جميع الآيات = اعتماد وانتقال تلقائي
            </span>
          </div>

          <QuizVoiceRecitationInput
            key={`page-recite-${currentPage.surahNumber}-${currentPage.pageNumber}`}
            subjectMode="quran"
            surahName={currentPage.surahName}
            fromAyah={currentPage.fromAyah}
            toAyah={currentPage.toAyah}
            referenceText={currentPage.referenceText}
            ayahBoundaries={currentPage.ayahBoundaries}
            hidePassageText={hideTextForMemory}
            quizSubmitted={false}
            hideQuizConfirmButtons={true}
            maxAllowedConfirmedErrors={DEFAULT_MAX_PAGE_CONFIRMED_ERRORS}
            onReportReady={(r) => {
              void handlePageReportReady(r);
            }}
            onCompleteEvaluation={() => {}}
          />
        </section>
      )}
    </div>
  );
};
