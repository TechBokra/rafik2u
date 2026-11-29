import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  GraduationCap,
  Keyboard,
  Loader2,
  Mic,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  SplitSquareVertical,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  fetchCurriculumItemById,
  fetchCurriculumItemByIndex,
  prewarmNextCurriculumItem,
} from '../services/hadithApi';
import {
  HadithCurriculumItem,
  HadithCurriculumManifest,
  HadithExamAttempt,
  HadithGradingResult,
  HadithProgramSettings,
  HadithRecordProgress,
  HadithUserProgressState,
  RecitationAnalysisReport,
} from '../types';
import { evaluateHadithWrittenAnswer } from '../utils/hadithDiffEngine';
import {
  formatArabicDateFromKey,
  getDueReviewRecords,
  getTodayIsoDateKey,
  recordHadithExamOutcome,
  recordHadithReadingRepetition,
  recordHadithReviewOutcome,
  startHadithTestingPhase,
} from '../utils/hadithMemorizationEngine';
import {
  evaluateInteractiveHadithQuestion,
  GeneratedHadithQuestion,
  generateHadithExamQuestion,
} from '../utils/hadithQuizEngine';
import { QuizVoiceRecitationInput } from './QuizVoiceRecitationInput';
import { useAuth } from '../contexts/AuthContext';

interface HadithDailyMemorizationViewProps {
  userName: string;
  userState: HadithUserProgressState;
  onUpdateUserState: (next: HadithUserProgressState) => void;
  onOpenAchievements: () => void;
  onOpenSettings: () => void;
  jumpToUnifiedId?: string | null;
  onClearJump?: () => void;
}

type ProgramSubTab = 'today' | 'reviews' | 'settings';
type FlowStage = 'reading' | 'testing' | 'exam1_done' | 'mastered_today';

export const HadithDailyMemorizationView: React.FC<
  HadithDailyMemorizationViewProps
> = ({
  userName,
  userState,
  onUpdateUserState,
  onOpenAchievements,
  onOpenSettings,
  jumpToUnifiedId,
  onClearJump,
}) => {
  const { isAuthenticated, openVoiceAuthPrompt } = useAuth();
  const [subTab, setSubTab] = useState<ProgramSubTab>('today');
  const [manifest, setManifest] = useState<HadithCurriculumManifest | null>(
    null
  );
  const [activeItem, setActiveItem] = useState<HadithCurriculumItem | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Reading preferences
  const [hadithFontPx, setHadithFontPx] = useState<number>(24);
  const [showSplitIsnad, setShowSplitIsnad] = useState<boolean>(false);
  const [showAlternateNarrations, setShowAlternateNarrations] =
    useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  // Testing state
  const [flowStage, setFlowStage] = useState<FlowStage>('reading');
  const [activeExamRole, setActiveExamRole] = useState<
    'exam_1' | 'exam_2' | 'review'
  >('exam_1');
  const [attemptSeed, setAttemptSeed] = useState<number>(0);
  const [currentQuestion, setCurrentQuestion] =
    useState<GeneratedHadithQuestion | null>(null);
  const [answerMode, setAnswerMode] = useState<'written' | 'voice'>('written');
  const [writtenAnswer, setWrittenAnswer] = useState<string>('');
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [gapInputs, setGapInputs] = useState<string[]>([]);
  const [selectedMcqId, setSelectedMcqId] = useState<string>('');
  const [gradingResult, setGradingResult] =
    useState<HadithGradingResult | null>(null);
  const [voiceAttemptSubmitted, setVoiceAttemptSubmitted] =
    useState<boolean>(false);

  // Review target if reviewing an older mastered / stabilization hadith
  const [reviewingItemId, setReviewingItemId] = useState<string | null>(null);

  // Local editable settings copy
  const [intervalInput, setIntervalInput] = useState<string>(
    userState.settings.reviewIntervalDays.join(', ')
  );
  const [settingsSavedNotice, setSettingsSavedNotice] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    setIntervalInput(userState.settings.reviewIntervalDays.join(', '));
  }, [userState.settings.reviewIntervalDays]);

  const todayKey = getTodayIsoDateKey();
  const dueReviews = useMemo(
    () => getDueReviewRecords(userState, todayKey),
    [userState, todayKey]
  );

  // Determine which hadith should load when in 'today' vs 'reviews' / jump
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const load = async () => {
      try {
        const res = jumpToUnifiedId
          ? await fetchCurriculumItemById(jumpToUnifiedId)
          : reviewingItemId
          ? await fetchCurriculumItemById(reviewingItemId)
          : await fetchCurriculumItemByIndex(userState.activeCurriculumIndex);

        if (cancelled || !mountedRef.current) return;
        setManifest(res.manifest);
        setActiveItem(res.item);
        if (res.item) {
          prewarmNextCurriculumItem(res.item.curriculumIndex + 1);
        }

        // Reset stage appropriately based on saved progress for this hadith
        const rec = res.item ? userState.records[res.item.unifiedId] : undefined;
        if (jumpToUnifiedId && res.item) {
          setReviewingItemId(null);
          if (rec?.status === 'needs_stabilization' || (rec?.initialMasteredAt && rec.nextReviewAt && rec.nextReviewAt <= todayKey)) {
            setSubTab('reviews');
            setReviewingItemId(res.item.unifiedId);
            setActiveExamRole('review');
            setFlowStage('reading');
          } else {
            setSubTab('today');
            setActiveExamRole(rec?.exam1Passed && !rec.exam2Passed ? 'exam_2' : 'exam_1');
            setFlowStage('reading');
          }
          onClearJump?.();
        } else if (reviewingItemId) {
          setActiveExamRole('review');
          setFlowStage('reading');
        } else {
          if (rec?.exam1Passed && !rec.exam2Passed) {
            setActiveExamRole('exam_2');
          } else {
            setActiveExamRole('exam_1');
          }
          setFlowStage('reading');
        }
        setGradingResult(null);
        setWrittenAnswer('');
      } catch (err) {
        if (cancelled || !mountedRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'تعذر تحميل حديث اليوم من المكتبة الموحدة.'
        );
      } finally {
        if (!cancelled && mountedRef.current) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [userState.userId, userState.activeCurriculumIndex, reviewingItemId, jumpToUnifiedId]);

  const activeProgress: HadithRecordProgress | undefined = activeItem
    ? userState.records[activeItem.unifiedId]
    : undefined;

  const prepareQuestion = (
    item: HadithCurriculumItem,
    role: 'exam_1' | 'exam_2' | 'review',
    seed: number,
    preferredType?: GeneratedHadithQuestion['questionType']
  ) => {
    const rec = userState.records[item.unifiedId];
    const excluded: GeneratedHadithQuestion['questionType'][] = [];
    if (role === 'exam_2' && rec?.exam1Type) {
      excluded.push(rec.exam1Type);
    }
    const q = generateHadithExamQuestion({
      item,
      examRole: role,
      attemptIndex: seed,
      excludedTypes: excluded,
      recurringMissedWords: rec?.recurringMissedWords ?? [],
      preferredType,
    });
    setCurrentQuestion(q);
    setAnswerMode(
      q.questionType === 'voice_recitation' && isAuthenticated ? 'voice' : 'written'
    );
    setWrittenAnswer('');
    setGradingResult(null);
    setVoiceAttemptSubmitted(false);
    setSelectedMcqId('');
    setOrderedIds(q.shuffledParts ? q.shuffledParts.map((p) => p.id) : []);
    setGapInputs(
      q.gapTargetWords ? new Array(q.gapTargetWords.length).fill('') : []
    );
  };

  const handleToggleSpeech = () => {
    if (!activeItem) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSpeechNotice('المتصفح الحالي لا يدعم النطق الصوتي التلقائي.');
      return;
    }
    const synth = window.speechSynthesis;
    if (isSpeaking) {
      synth.cancel();
      setIsSpeaking(false);
      return;
    }
    setSpeechNotice(null);
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(activeItem.cleanMatnForTest);
    utter.lang = 'ar-SA';
    utter.rate = 0.88;
    const voices = synth.getVoices();
    const arVoice = voices.find((v) => v.lang.startsWith('ar'));
    if (arVoice) utter.voice = arVoice;
    utter.onend = () => {
      if (mountedRef.current) setIsSpeaking(false);
    };
    utter.onerror = () => {
      if (mountedRef.current) {
        setIsSpeaking(false);
        setSpeechNotice('تعذر تشغيل النطق الصوتي على هذا الجهاز.');
      }
    };
    setIsSpeaking(true);
    synth.speak(utter);
  };

  const handleCountReading = () => {
    if (!activeItem) return;
    const next = recordHadithReadingRepetition(userState, activeItem);
    onUpdateUserState(next);
  };

  const handleStartMemorizationTests = (
    roleOverride?: 'exam_1' | 'exam_2' | 'review'
  ) => {
    if (!activeItem) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }

    const rec = userState.records[activeItem.unifiedId];
    const targetRole =
      roleOverride ??
      (reviewingItemId
        ? 'review'
        : rec?.exam1Passed && !rec.exam2Passed
        ? 'exam_2'
        : 'exam_1');

    if (targetRole !== 'review') {
      onUpdateUserState(startHadithTestingPhase(userState, activeItem));
    }

    const nextSeed = (rec?.attempts.length ?? 0) + attemptSeed;
    setActiveExamRole(targetRole);
    setAttemptSeed(nextSeed);
    prepareQuestion(activeItem, targetRole, nextSeed);
    setFlowStage('testing');
  };

  const commitExamResult = (
    result: HadithGradingResult,
    method: 'written' | 'voice' | 'interactive',
    userAnswerText: string
  ) => {
    if (!activeItem || !currentQuestion) return;

    const missed = [
      ...result.missingWords,
      ...result.substitutedWords.map((s) => s.expected),
    ];

    const attempt: HadithExamAttempt = {
      attemptId: `hatt-${Date.now()}`,
      examRole: activeExamRole,
      questionType: currentQuestion.questionType,
      promptSummary: currentQuestion.typeLabelAr,
      answerMethod: method,
      userAnswerText,
      scorePct: result.scorePct,
      passed: result.passed,
      missingCoreWords: result.missingCoreWords,
      missedWords: missed,
      summaryAr: result.summaryAr,
      completedAt: new Date().toISOString(),
    };

    if (activeExamRole === 'review') {
      const nextState = recordHadithReviewOutcome({
        state: userState,
        item: activeItem,
        attempt,
        todayKey,
      });
      onUpdateUserState(nextState);
      setGradingResult(result);
      return;
    }

    const nextState = recordHadithExamOutcome({
      state: userState,
      item: activeItem,
      examRole: activeExamRole,
      attempt,
      totalUnifiedCount: manifest?.totalUnifiedCount ?? 99999,
      todayKey,
    });
    onUpdateUserState(nextState);
    setGradingResult(result);

    if (result.passed) {
      const updatedRec = nextState.records[activeItem.unifiedId];
      if (updatedRec?.exam1Passed && updatedRec?.exam2Passed) {
        setFlowStage('mastered_today');
      } else if (activeExamRole === 'exam_1') {
        setFlowStage('exam1_done');
      }
    }
  };

  const handleGradeWrittenOrInteractive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem || !currentQuestion) return;

    const method: 'written' | 'interactive' =
      currentQuestion.questionType === 'order_parts' ||
      currentQuestion.questionType === 'narration_distinction'
        ? 'interactive'
        : 'written';

    const answerSummaryText =
      currentQuestion.questionType === 'order_parts'
        ? orderedIds
            .map(
              (id) =>
                currentQuestion.shuffledParts?.find((p) => p.id === id)?.text ?? ''
            )
            .join(' ')
        : currentQuestion.questionType === 'spot_forgotten_words'
        ? gapInputs.join(' · ')
        : currentQuestion.questionType === 'narration_distinction'
        ? currentQuestion.mcqOptions?.find((o) => o.id === selectedMcqId)?.text ??
          ''
        : writtenAnswer;

    const res = evaluateInteractiveHadithQuestion({
      question: currentQuestion,
      item: activeItem,
      userWrittenText: writtenAnswer,
      orderedSegmentIds: orderedIds,
      gapAnswers: gapInputs,
      selectedMcqOptionId: selectedMcqId,
      minPassScore: userState.settings.minPassScore,
    });

    commitExamResult(res, method, answerSummaryText);
  };

  const handleVoiceEvaluationComplete = (
    _isCorrect: boolean,
    _summaryNote: string,
    report?: RecitationAnalysisReport | null
  ) => {
    if (!activeItem || !currentQuestion) return;
    if (
      report?.canFinalizeScore === false ||
      report?.evaluationStatus === 'unclear_retry_needed'
    ) {
      return;
    }
    if (voiceAttemptSubmitted) return;
    setVoiceAttemptSubmitted(true);

    const transcript = report?.transcribedText ?? '';
    const res = evaluateHadithWrittenAnswer({
      userInput: transcript,
      targetExpectedText: currentQuestion.targetExpectedText,
      item: activeItem,
      allowAlternateNarrations: currentQuestion.allowAlternateNarrations,
      minPassScore: userState.settings.minPassScore,
    });

    commitExamResult(res, 'voice', transcript);
  };

  const handleRetryWithFreshQuestion = () => {
    if (!activeItem) return;
    const nextSeed = attemptSeed + 1;
    setAttemptSeed(nextSeed);
    prepareQuestion(activeItem, activeExamRole, nextSeed);
    setFlowStage('testing');
  };

  const handleProceedToExam2 = () => {
    if (!activeItem) return;
    const nextSeed = attemptSeed + 1;
    setActiveExamRole('exam_2');
    setAttemptSeed(nextSeed);
    prepareQuestion(activeItem, 'exam_2', nextSeed);
    setFlowStage('testing');
  };

  const handleMoveSegment = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= orderedIds.length) return;
    const copy = [...orderedIds];
    const tmp = copy[index];
    copy[index] = copy[target];
    copy[target] = tmp;
    setOrderedIds(copy);
  };

  const handleSaveProgramSettings = (
    dailyNewLimit: 1 | 2,
    minPassScore: number,
    intervalsText: string
  ) => {
    const parsedIntervals = intervalsText
      .split(/[,،\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365)
      .slice(0, 8);

    const nextSettings: HadithProgramSettings = {
      dailyNewLimit,
      minPassScore: Math.max(70, Math.min(100, Math.round(minPassScore))),
      reviewIntervalDays:
        parsedIntervals.length > 0 ? parsedIntervals : [1, 3, 7, 30],
    };

    onUpdateUserState({
      ...userState,
      settings: nextSettings,
    });
    setSettingsSavedNotice(true);
    window.setTimeout(() => setSettingsSavedNotice(false), 2500);
  };

  const dailyLimitReached =
    !reviewingItemId &&
    userState.newHadithsMasteredToday >= userState.settings.dailyNewLimit &&
    !activeProgress?.initialMasteredAt;

  return (
    <div className="space-y-6">
      {/* Program Header & Sequential Position Summary */}
      <section className="rounded-3xl bg-[#133A2A] dark:bg-[#163628] text-[#F7F3EA] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-[#D6A954] tabular-nums">
              برنامج حفظ ومراجعة الحديث النبوي · الحساب النشط: {userName}
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-bold text-white">
              حديث اليوم — المسار المنظّم والمتدرج
            </h3>
            <p className="text-xs sm:text-sm text-[#DFD6C5] tabular-nums">
              الترتيب المعتمد: صحيح البخاري ← الجديد من صحيح مسلم ← الجديد من سنن ابن ماجه ·{' '}
              {manifest
                ? `إجمالي الأحاديث الفريدة: ${manifest.totalUnifiedCount.toLocaleString('en-US')} (دُمج ${manifest.deduplicatedMergedCount.toLocaleString('en-US')} مكرراً)`
                : 'جاري فحص الترتيب الموحد...'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenAchievements}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#C69749] hover:bg-[#B38538] text-[#133A2A] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <GraduationCap className="w-4 h-4" />
              <span>إنجازاتي في حفظ الحديث</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('settings')}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1B4A36] hover:bg-[#235C44] border border-[#C69749]/40 text-[#F7F3EA] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[#D6A954]" />
              <span>إعدادات الخطة</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation inside Hadith Memorization */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#21523D]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setReviewingItemId(null);
                setSubTab('today');
              }}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer tabular-nums ${
                subTab === 'today'
                  ? 'bg-[#C69749] text-[#133A2A]'
                  : 'bg-[#1B4A36] text-[#F7F3EA] hover:bg-[#225841]'
              }`}
            >
              حديث اليوم (#{userState.activeCurriculumIndex})
            </button>

            <button
              type="button"
              onClick={() => setSubTab('reviews')}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer tabular-nums inline-flex items-center gap-1.5 ${
                subTab === 'reviews'
                  ? 'bg-[#C69749] text-[#133A2A]'
                  : 'bg-[#1B4A36] text-[#F7F3EA] hover:bg-[#225841]'
              }`}
            >
              <CalendarClock className="w-4 h-4" />
              <span>المراجعات المستحقة والتثبيت ({dueReviews.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('settings')}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                subTab === 'settings'
                  ? 'bg-[#C69749] text-[#133A2A]'
                  : 'bg-[#1B4A36] text-[#F7F3EA] hover:bg-[#225841]'
              }`}
            >
              إعدادات الحفظ والمراجعة
            </button>
          </div>

          <div className="text-xs text-[#DFD6C5] tabular-nums">
            حد اليوم: {userState.newHadithsMasteredToday} /{' '}
            {userState.settings.dailyNewLimit} حديث جديد · درجة النجاح:{' '}
            {userState.settings.minPassScore}%
          </div>
        </div>
      </section>

      {/* Due Reviews Banner (shown when on 'today' tab and reviews are pending) */}
      {subTab === 'today' && dueReviews.length > 0 && (
        <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#C69749] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] tabular-nums">
            <CalendarClock className="w-5 h-5 text-[#C69749] shrink-0" />
            <span>
              لديك {dueReviews.length} حديثًا مستحقًا للمراجعة أو التثبيت اليوم — راجعها أولًا لترسيخ الحفظ!
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('reviews')}
            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#C69749] hover:bg-[#B38538] text-[#133A2A] text-xs font-bold cursor-pointer"
          >
            فتح قائمة المراجعة
          </button>
        </div>
      )}

      {/* SUB-TAB: SETTINGS */}
      {subTab === 'settings' && (
        <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECE4D4] dark:border-[#214232] pb-4">
            <div>
              <h4 className="font-display text-2xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                إعدادات برنامج حفظ ومراجعة الحديث
              </h4>
              <p className="text-xs sm:text-sm text-[#6B6254] dark:text-[#BFB6A4] mt-0.5">
                إعدادات مستقلة لهذا الحساب ({userName}) وتُحفظ تلقائياً.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-xs font-bold text-[#133A2A] dark:text-[#F7F3EA] cursor-pointer"
            >
              تبديل أو إضافة مستخدم
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Daily Limit 1 or 2 */}
            <div className="space-y-3">
              <div className="text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                عدد الأحاديث الجديدة يومياً (الحد الأقصى 2)
              </div>
              <p className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                عند اختيار «حديثان يومياً»، يظهر الحديث الثاني فقط بعد اجتياز اختباري الحديث الأول بإتقان.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {([1, 2] as const).map((limit) => (
                  <button
                    key={limit}
                    type="button"
                    onClick={() =>
                      handleSaveProgramSettings(
                        limit,
                        userState.settings.minPassScore,
                        intervalInput
                      )
                    }
                    className={`min-h-[48px] rounded-xl font-bold text-sm cursor-pointer transition-colors ${
                      userState.settings.dailyNewLimit === limit
                        ? 'bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A]'
                        : 'bg-[#F4EDE0] dark:bg-[#173326] text-[#1A2A22] dark:text-[#E5DDCC]'
                    }`}
                  >
                    {limit === 1 ? '١ حديث يومياً (الافتراضي)' : '٢ حديثان يومياً'}
                  </button>
                ))}
              </div>
            </div>

            {/* Min Pass Score */}
            <div className="space-y-3">
              <div className="text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                الحد الأدنى لدرجة الاجتياز (%)
              </div>
              <p className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                الافتراضي هو 90% مع اشتراط عدم سقوط كلمات أساسية مؤثرة في المعنى.
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {[85, 90, 95].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() =>
                      handleSaveProgramSettings(
                        userState.settings.dailyNewLimit,
                        pct,
                        intervalInput
                      )
                    }
                    className={`min-h-[48px] rounded-xl font-bold text-sm tabular-nums cursor-pointer ${
                      userState.settings.minPassScore === pct
                        ? 'bg-[#C69749] text-[#133A2A]'
                        : 'bg-[#F4EDE0] dark:bg-[#173326] text-[#1A2A22] dark:text-[#E5DDCC]'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            {/* Spaced Repetition Intervals */}
            <div className="md:col-span-2 space-y-3">
              <label
                htmlFor="hadith-review-intervals"
                className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]"
              >
                فترات المراجعة المتباعدة بالأيام بعد الإتقان المبدئي
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  id="hadith-review-intervals"
                  type="text"
                  dir="ltr"
                  value={intervalInput}
                  onChange={(e) => setIntervalInput(e.target.value)}
                  className="flex-1 min-w-[200px] min-h-[46px] px-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-sm font-mono tabular-nums"
                  placeholder="1, 3, 7, 30"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleSaveProgramSettings(
                      userState.settings.dailyNewLimit,
                      userState.settings.minPassScore,
                      intervalInput
                    )
                  }
                  className="min-h-[46px] px-5 py-2 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] text-sm font-bold cursor-pointer"
                >
                  حفظ فترات المراجعة
                </button>
              </div>
              {settingsSavedNotice && (
                <div className="text-xs font-bold text-[#1B6B46] dark:text-[#6EE7B7]">
                  تم حفظ إعدادات خطة الحديث لهذا الحساب بنجاح.
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* SUB-TAB: REVIEWS LIST */}
      {subTab === 'reviews' && !reviewingItemId && (
        <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECE4D4] dark:border-[#214232] pb-3">
            <div>
              <h4 className="font-display text-2xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                المراجعات المتباعدة والأحاديث التي تحتاج إلى تثبيت
              </h4>
              <p className="text-xs sm:text-sm text-[#6B6254] dark:text-[#BFB6A4] mt-0.5 tabular-nums">
                جدول المراجعة المعتمد: بعد {userState.settings.reviewIntervalDays.join(' · ')} يومًا
              </p>
            </div>
          </div>

          {dueReviews.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] text-sm text-[#5C665E] dark:text-[#BFB6A4]">
              لا توجد مراجعات متأخرة أو مستحقة اليوم. واصل تقدمك في حديث اليوم وسيظهر كل حديث متقن هنا عند حلول موعد مراجعته.
            </div>
          ) : (
            <div className="space-y-3">
              {dueReviews.map((rec) => (
                <div
                  key={rec.unifiedId}
                  className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
                      <span
                        className={
                          rec.status === 'needs_stabilization'
                            ? 'text-[#B84A39] dark:text-[#FCA5A5]'
                            : 'text-[#1B6B46] dark:text-[#6EE7B7]'
                        }
                      >
                        {rec.status === 'needs_stabilization'
                          ? 'تحتاج إلى تثبيت'
                          : 'مستحق للمراجعة الدورية'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#9C6F21] dark:text-[#D6A954]">
                        {rec.bookTitle} (حديث {rec.hadithNumber})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#6B6254] dark:text-[#BFB6A4]">
                        أعلى درجة: {rec.bestScorePct}%
                      </span>
                    </div>
                    <div className="font-display text-lg font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                      {rec.firstLinePreview}
                    </div>
                    <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                      {rec.chapterName} · تاريخ الإتقان الأول:{' '}
                      {rec.initialMasteredAt
                        ? formatArabicDateFromKey(rec.initialMasteredAt.slice(0, 10))
                        : '—'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setReviewingItemId(rec.unifiedId);
                      setActiveExamRole('review');
                      setFlowStage('reading');
                    }}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] text-xs sm:text-sm font-bold shrink-0 cursor-pointer"
                  >
                    بدء مراجعة وتثبيت الحديث
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* MAIN ACTIVE HADITH CARD (Today OR Selected Review) */}
      {(subTab === 'today' || reviewingItemId) && (
        <>
          {loading && (
            <div className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-10 flex items-center justify-center gap-3 text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]">
              <Loader2 className="w-5 h-5 animate-spin text-[#C69749]" />
              <span>جاري تحميل الحديث الشريف من المكتبة الموحدة...</span>
            </div>
          )}

          {error && !loading && (
            <div className="rounded-2xl bg-[#B84A39]/12 border border-[#B84A39] p-5 flex items-center gap-3 text-sm text-[#9E2A1C] dark:text-[#FCA5A5]">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!loading && !error && activeItem && (
            <div className="space-y-5">
              {/* Review Mode Back Bar */}
              {reviewingItemId && (
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setReviewingItemId(null);
                      setSubTab('reviews');
                    }}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                    <span>العودة إلى قائمة المراجعات</span>
                  </button>
                </div>
              )}

              {/* Daily Quota Reached Informational Notice */}
              {dailyLimitReached && flowStage === 'reading' && (
                <div className="rounded-2xl bg-[#1B6B46]/12 border border-[#1B6B46]/40 p-5 space-y-2">
                  <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-[#1B6B46] dark:text-[#6EE7B7]">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>
                      أحسنت! أتممت وردك اليومي من الأحاديث الجديدة ({userState.newHadithsMasteredToday} / {userState.settings.dailyNewLimit})
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
                    سيبقى الحديث التالي جاهزاً لك غداً بمشيئة الله للحفاظ على ثبات الحفظ وعدم التراكم. يمكنك الآن مراجعة الأحاديث السابقة أو استعراض إنجازاتك.
                  </p>
                </div>
              )}

              {/* STAGE 1: READING & LEARNING (Hidden during active testing!) */}
              {flowStage === 'reading' && (
                <article className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 sm:p-8 space-y-6">
                  {/* Top Bar: Position, Book, Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECE4D4] dark:border-[#214232] pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-bold text-[#9C6F21] dark:text-[#D6A954] tabular-nums">
                        <BookOpen className="w-4 h-4 text-[#1B6B46] dark:text-[#6EE7B7]" />
                        <span>
                          {reviewingItemId
                            ? 'مراجعة وتثبيت الحديث'
                            : `الحديث رقم (${activeItem.curriculumIndex}) في الخطة الموحدة`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{activeItem.primaryBookTitle}</span>
                        <span aria-hidden="true">·</span>
                        <span>حديث ({activeItem.hadithNumber})</span>
                      </div>
                      <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
                        الباب: {activeItem.chapterName} · عدد كلمات المتن: {activeItem.wordCount} كلمة
                      </div>
                    </div>

                    {/* Toolbar: Font Zoom, Isnad Split, Audio */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setHadithFontPx((s) => Math.max(18, s - 2))
                        }
                        aria-label="تصغير خط الحديث"
                        className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-[#F4EDE0] dark:bg-[#193729] hover:bg-[#E7DEC9] flex items-center justify-center cursor-pointer"
                      >
                        <ZoomOut className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-bold tabular-nums px-1">
                        {hadithFontPx}px
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setHadithFontPx((s) => Math.min(38, s + 2))
                        }
                        aria-label="تكبير خط الحديث"
                        className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-[#F4EDE0] dark:bg-[#193729] hover:bg-[#E7DEC9] flex items-center justify-center cursor-pointer"
                      >
                        <ZoomIn className="w-4 h-4" />
                      </button>

                      {activeItem.isnad && (
                        <button
                          type="button"
                          onClick={() => setShowSplitIsnad((v) => !v)}
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                            showSplitIsnad
                              ? 'bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A]'
                              : 'bg-[#F4EDE0] dark:bg-[#193729]'
                          }`}
                        >
                          <SplitSquareVertical className="w-3.5 h-3.5" />
                          <span>{showSplitIsnad ? 'النص متصل' : 'تمييز السند والمتن'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleToggleSpeech}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                          isSpeaking
                            ? 'bg-[#B84A39] text-white'
                            : 'bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA]'
                        }`}
                      >
                        {isSpeaking ? (
                          <>
                            <VolumeX className="w-4 h-4" />
                            <span>إيقاف الاستماع</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-4 h-4" />
                            <span>استماع للحديث</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {speechNotice && (
                    <div className="text-xs text-[#9C6F21] dark:text-[#D6A954]">
                      {speechNotice}
                    </div>
                  )}

                  {/* Authentic Text Display */}
                  {!showSplitIsnad ? (
                    <div
                      dir="rtl"
                      style={{ fontSize: `${hadithFontPx}px` }}
                      className="font-display leading-[2.15] text-[#1A2A22] dark:text-[#F7F3EA] p-5 sm:p-6 rounded-2xl bg-[#FBF8F1] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]"
                    >
                      {activeItem.fullArabicText}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="rounded-2xl bg-[#F4EDE0] dark:bg-[#173326] p-4 space-y-1">
                        <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954]">
                          السند كما ورد في المصدر
                        </div>
                        <p className="font-display text-lg leading-relaxed text-[#46524B] dark:text-[#D8D0C0]">
                          {activeItem.isnad}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#FBF8F1] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] p-5 space-y-1">
                        <div className="text-xs font-bold text-[#1B6B46] dark:text-[#6EE7B7]">
                          متن الحديث الشريف (المطلوب حفظه واختباره)
                        </div>
                        <p
                          style={{ fontSize: `${hadithFontPx}px` }}
                          className="font-display leading-[2.15] text-[#133A2A] dark:text-[#F7F3EA]"
                        >
                          {activeItem.matn}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Repetition Counter + Dual-Exam Readiness */}
                  <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleCountReading}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-sm font-bold inline-flex items-center gap-2 tabular-nums cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4 text-[#C69749]" />
                        <span>
                          قرأت الحديث للتكرار ({activeProgress?.readCount ?? 0} مرات)
                        </span>
                      </button>

                      {activeProgress && (
                        <span className="text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
                          الاختبار ١: {activeProgress.exam1Passed ? `مجتاز (${activeProgress.exam1ScorePct}%)` : 'لم يُجتز بعد'} · الاختبار ٢:{' '}
                          {activeProgress.exam2Passed ? `مجتاز (${activeProgress.exam2ScorePct}%)` : 'لم يُجتز بعد'}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={dailyLimitReached}
                      onClick={() => handleStartMemorizationTests()}
                      className="min-h-[48px] px-7 py-2.5 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] disabled:opacity-45 disabled:cursor-not-allowed dark:bg-[#C69749] dark:hover:bg-[#B38538] text-[#F7F3EA] dark:text-[#133A2A] font-bold text-sm sm:text-base inline-flex items-center gap-2 cursor-pointer"
                    >
                      <span>
                        {dailyLimitReached
                          ? 'اكتمل ورد اليوم — يفتح الاختبار غداً'
                          : reviewingItemId
                          ? 'بدء اختبار المراجعة والتثبيت'
                          : activeProgress?.exam1Passed && !activeProgress.exam2Passed
                          ? 'متابعة الاختبار الثاني (بدأت الحفظ)'
                          : 'بدأت الحفظ'}
                      </span>
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Verified Source & Cross-References & Meaning/Vocabulary */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Verified Metadata + All Merged Sources */}
                    <div className="rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] p-5 space-y-2.5 text-xs sm:text-sm">
                      <div className="font-bold text-[#133A2A] dark:text-[#D6A954] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#1B6B46] dark:text-[#6EE7B7]" />
                        <span>التوثيق والمصادر الأصلية</span>
                      </div>
                      <div>
                        <span className="font-bold text-[#9C6F21] dark:text-[#D6A954]">
                          الصحابي الراوي:{' '}
                        </span>
                        <span>{activeItem.companionNarrator}</span>
                      </div>
                      <div>
                        <span className="font-bold text-[#1B6B46] dark:text-[#6EE7B7]">
                          درجة الصحة والحاكم:{' '}
                        </span>
                        <span>
                          {activeItem.authenticityGrade} — {activeItem.gradingScholar}
                        </span>
                      </div>
                      <div className="pt-1">
                        <div className="font-bold text-[#9C6F21] dark:text-[#D6A954] mb-1 tabular-nums">
                          جميع المصادر الموثقة لهذا الحديث ({activeItem.allSources.length}):
                        </div>
                        <ul className="space-y-1 text-xs text-[#46524B] dark:text-[#D8D0C0] tabular-nums">
                          {activeItem.allSources.map((src) => (
                            <li
                              key={src.id}
                              className="flex flex-wrap items-center justify-between gap-2"
                            >
                              <span>
                                {src.bookTitle} · رقم ({src.hadithNumber}) · {src.chapterName}
                              </span>
                              <a
                                href={src.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#1B6B46] dark:text-[#6EE7B7] font-bold hover:underline inline-flex items-center gap-1"
                              >
                                <span>المصدر</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {activeItem.alternateNarrations.length > 0 && (
                        <div className="pt-2 border-t border-[#E5DEC9] dark:border-[#224434]">
                          <button
                            type="button"
                            onClick={() => setShowAlternateNarrations((v) => !v)}
                            className="text-xs font-bold text-[#133A2A] dark:text-[#D6A954] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            {showAlternateNarrations ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {showAlternateNarrations
                                ? 'إخفاء الروايات الأخرى لنفس الحديث'
                                : `عرض الروايات والألفاظ الأخرى لنفس الحديث (${activeItem.alternateNarrations.length})`}
                            </span>
                          </button>

                          {showAlternateNarrations && (
                            <div className="mt-2.5 space-y-2">
                              {activeItem.alternateNarrations.map((alt) => (
                                <div
                                  key={alt.id}
                                  className="p-3 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#E5DEC9] dark:border-[#224434] text-xs space-y-1"
                                >
                                  <div className="font-bold text-[#9C6F21] dark:text-[#D6A954] tabular-nums">
                                    {alt.bookTitle} (حديث {alt.hadithNumber}) — رواية مستقلة
                                  </div>
                                  <p className="font-display text-base leading-relaxed text-[#1A2A22] dark:text-[#F7F3EA]">
                                    {alt.matn}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Meaning Summary & Vocabulary Glossary */}
                    <div className="rounded-2xl bg-[#F4EDE0] dark:bg-[#173326] border border-[#E5DEC9] dark:border-[#224434] p-5 space-y-3 text-xs sm:text-sm">
                      <div className="font-bold text-[#133A2A] dark:text-[#D6A954] flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-[#C69749]" />
                        <span>المعنى الإجمالي وغريب الألفاظ</span>
                      </div>
                      <p className="text-[#46524B] dark:text-[#D8D0C0] leading-relaxed">
                        {activeItem.briefMeaningSummary}
                      </p>

                      {activeItem.vocabularyNotes.length > 0 ? (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954]">
                            شرح الكلمات:
                          </div>
                          <ul className="space-y-1.5">
                            {activeItem.vocabularyNotes.map((v, idx) => (
                              <li
                                key={`${v.term}-${idx}`}
                                className="text-xs sm:text-sm text-[#1A2A22] dark:text-[#F7F3EA]"
                              >
                                <span className="font-bold text-[#133A2A] dark:text-[#6EE7B7]">
                                  {v.term}:{' '}
                                </span>
                                <span className="text-[#46524B] dark:text-[#D8D0C0]">
                                  {v.meaning}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                          ألفاظ المتن واضحة الدلالة؛ ركّز على حفظ الترتيب الدقيق للكلمات والربط بسياق الباب ({activeItem.chapterName}).
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              )}

              {/* STAGE 2: TESTING STAGE (FULL HADITH TEXT HIDDEN!) */}
              {flowStage === 'testing' && currentQuestion && (
                <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#C69749] p-6 sm:p-8 space-y-6">
                  {/* Exam Stepper Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECE4D4] dark:border-[#214232] pb-4">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] tabular-nums">
                        {activeExamRole === 'review'
                          ? 'اختبار المراجعة المتباعدة والتثبيت'
                          : activeExamRole === 'exam_1'
                          ? 'الاختبار ١ من ٢ — استرجاع كامل'
                          : 'الاختبار ٢ من ٢ — صيغة مختلفة للتأكد من الإتقان'}{' '}
                        · {currentQuestion.typeLabelAr}
                      </div>
                      <h4 className="font-display text-2xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                        {currentQuestion.promptCueText}
                      </h4>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setFlowStage('reading');
                        setGradingResult(null);
                      }}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-xs font-bold text-[#133A2A] dark:text-[#F7F3EA] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>العودة لقراءة الحديث</span>
                    </button>
                  </div>

                  {/* Instructions & Cues (NEVER show full text!) */}
                  <div className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-3">
                    <p className="text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                      {currentQuestion.instructionsAr}
                    </p>

                    {currentQuestion.shownPrefix && (
                      <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736]">
                        <div className="text-xs font-bold text-[#1B6B46] dark:text-[#6EE7B7] mb-1">
                          بداية الحديث:
                        </div>
                        <p className="font-display text-xl leading-loose text-[#1A2A22] dark:text-[#F7F3EA]">
                          {currentQuestion.shownPrefix} ...
                        </p>
                      </div>
                    )}

                    {currentQuestion.stopCueText && (
                      <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736]">
                        <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] mb-1">
                          موضع التوقف (واصل من بعده):
                        </div>
                        <p className="font-display text-xl leading-loose text-[#1A2A22] dark:text-[#F7F3EA]">
                          «{currentQuestion.stopCueText}» ...
                        </p>
                      </div>
                    )}

                    {currentQuestion.shownSuffix && (
                      <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736]">
                        <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] mb-1">
                          خاتمة الحديث:
                        </div>
                        <p className="font-display text-xl leading-loose text-[#1A2A22] dark:text-[#F7F3EA]">
                          ... {currentQuestion.shownSuffix}
                        </p>
                      </div>
                    )}

                    {currentQuestion.maskedTextWithGaps && (
                      <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736]">
                        <p className="font-display text-xl leading-loose text-[#1A2A22] dark:text-[#F7F3EA]">
                          {currentQuestion.maskedTextWithGaps}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Written vs Voice Switcher (only when supported and not yet graded) */}
                  {currentQuestion.supportsVoiceMode && !gradingResult && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                        اختر طريقة الإجابة المناسبة لك (لن يُحسب السؤال مرتين عند التبديل):
                      </div>
                      {answerMode === 'written' ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAuthenticated) {
                              openVoiceAuthPrompt(() => setAnswerMode('written'));
                              return;
                            }
                            setAnswerMode('voice');
                          }}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Mic className="w-4 h-4" />
                          <span>أجب بالتسميع الصوتي بدلًا من الكتابة</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAnswerMode('written')}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Keyboard className="w-4 h-4" />
                          <span>العودة للإجابة بالكتابة</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* VOICE ANSWER INPUT */}
                  {currentQuestion.supportsVoiceMode &&
                    answerMode === 'voice' &&
                    !gradingResult && (
                      <QuizVoiceRecitationInput
                        key={currentQuestion.id}
                        subjectMode="hadith"
                        surahName={`${activeItem.primaryBookTitle} — حديث ${activeItem.hadithNumber}`}
                        fromAyah={activeItem.hadithNumber}
                        toAyah={activeItem.hadithNumber}
                        referenceText={currentQuestion.targetExpectedText}
                        acceptableNarrations={
                          currentQuestion.allowAlternateNarrations
                            ? [
                                {
                                  id: activeItem.unifiedId,
                                  bookTitle: activeItem.primaryBookTitle,
                                  text: activeItem.cleanMatnForTest,
                                },
                                ...activeItem.alternateNarrations
                                  .filter((alt) => Boolean(alt.cleanMatn))
                                  .map((alt) => ({
                                    id: alt.id,
                                    bookTitle: alt.bookTitle,
                                    text: alt.cleanMatn,
                                  })),
                              ]
                            : undefined
                        }
                        hidePassageText={true}
                        quizSubmitted={voiceAttemptSubmitted}
                        onCompleteEvaluation={handleVoiceEvaluationComplete}
                        onSwitchToWrite={() => setAnswerMode('written')}
                      />
                    )}

                  {/* WRITTEN / INTERACTIVE ANSWER FORM */}
                  {(answerMode === 'written' || !currentQuestion.supportsVoiceMode) &&
                    !gradingResult && (
                      <form
                        onSubmit={handleGradeWrittenOrInteractive}
                        className="space-y-4"
                      >
                        {/* 1. Order Parts Interactive UI */}
                        {currentQuestion.questionType === 'order_parts' &&
                          currentQuestion.shuffledParts && (
                            <div className="space-y-2.5">
                              {orderedIds.map((segId, idx) => {
                                const seg = currentQuestion.shuffledParts?.find(
                                  (p) => p.id === segId
                                );
                                if (!seg) return null;
                                return (
                                  <div
                                    key={seg.id}
                                    className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] flex items-center justify-between gap-3"
                                  >
                                    <div className="flex items-center gap-3">
                                      <span className="w-7 h-7 rounded-lg bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A] text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
                                        {idx + 1}
                                      </span>
                                      <span className="font-display text-lg text-[#1A2A22] dark:text-[#F7F3EA]">
                                        {seg.text}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => handleMoveSegment(idx, -1)}
                                        aria-label="تحريك للأعلى"
                                        className="min-h-[38px] min-w-[38px] rounded-lg bg-[#EFE8D8] dark:bg-[#1B3A2C] disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowUp className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === orderedIds.length - 1}
                                        onClick={() => handleMoveSegment(idx, 1)}
                                        aria-label="تحريك للأسفل"
                                        className="min-h-[38px] min-w-[38px] rounded-lg bg-[#EFE8D8] dark:bg-[#1B3A2C] disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowDown className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                        {/* 2. Spot Forgotten Words Gap Inputs */}
                        {currentQuestion.questionType === 'spot_forgotten_words' &&
                          currentQuestion.gapTargetWords && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              {currentQuestion.gapTargetWords.map((_, idx) => (
                                <div key={`gap-${idx}`} className="space-y-1">
                                  <label className="block text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] tabular-nums">
                                    الفراغ رقم ({idx + 1})
                                  </label>
                                  <input
                                    type="text"
                                    dir="rtl"
                                    value={gapInputs[idx] ?? ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setGapInputs((prev) =>
                                        prev.map((x, i) => (i === idx ? val : x))
                                      );
                                    }}
                                    placeholder="اكتب الكلمة..."
                                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] font-display text-lg"
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                        {/* 3. Rare Narration Distinction MCQ */}
                        {currentQuestion.questionType === 'narration_distinction' &&
                          currentQuestion.mcqOptions && (
                            <div className="space-y-2.5">
                              {currentQuestion.mcqOptions.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setSelectedMcqId(opt.id)}
                                  className={`w-full p-4 rounded-2xl border text-right font-display text-lg transition-colors cursor-pointer ${
                                    selectedMcqId === opt.id
                                      ? 'bg-[#133A2A] text-[#F7F3EA] border-[#133A2A] dark:bg-[#C69749] dark:text-[#133A2A]'
                                      : 'bg-[#F7F3EA] dark:bg-[#0F241A] border-[#DFD6C5] dark:border-[#244736]'
                                  }`}
                                >
                                  {opt.text}
                                </button>
                              ))}
                            </div>
                          )}

                        {/* 4. Standard Recall Textarea */}
                        {currentQuestion.questionType !== 'order_parts' &&
                          currentQuestion.questionType !== 'spot_forgotten_words' &&
                          currentQuestion.questionType !==
                            'narration_distinction' && (
                            <div className="space-y-2">
                              <label
                                htmlFor="hadith-written-input"
                                className="block text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4]"
                              >
                                اكتب إجابتك هنا (يُتجاهل نقص التشكيل وعلامات الترقيم، وتُقاس دقة الكلمات والترتيب):
                              </label>
                              <textarea
                                id="hadith-written-input"
                                dir="rtl"
                                rows={4}
                                value={writtenAnswer}
                                onChange={(e) => setWrittenAnswer(e.target.value)}
                                placeholder="ابدأ كتابة متن الحديث الشريف من ذاكرتك..."
                                className="w-full p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] font-display text-xl leading-loose text-[#1A2A22] dark:text-[#F7F3EA] focus:outline-2 focus:outline-[#C69749]"
                              />
                            </div>
                          )}

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="submit"
                            className="min-h-[48px] px-7 py-2.5 rounded-xl bg-[#C69749] hover:bg-[#B38538] text-[#133A2A] font-bold text-sm sm:text-base cursor-pointer"
                          >
                            تحقق وصحّح الإجابة
                          </button>

                          <button
                            type="button"
                            onClick={handleRetryWithFreshQuestion}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-xs sm:text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-4 h-4" />
                            <span>تغيير صيغة السؤال</span>
                          </button>
                        </div>
                      </form>
                    )}

                  {/* GRADING RESULT & DETAILED DIFF FEEDBACK */}
                  {gradingResult && (
                    <div className="space-y-5 pt-2 border-t border-[#ECE4D4] dark:border-[#214232]">
                      <div
                        className={`p-5 rounded-2xl border space-y-2 ${
                          gradingResult.passed
                            ? 'bg-[#1B6B46]/12 border-[#1B6B46]/45'
                            : 'bg-[#B84A39]/12 border-[#B84A39]/45'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div
                            className={`text-base sm:text-lg font-bold inline-flex items-center gap-2 ${
                              gradingResult.passed
                                ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                                : 'text-[#9E2A1C] dark:text-[#FCA5A5]'
                            }`}
                          >
                            {gradingResult.passed ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <AlertTriangle className="w-5 h-5" />
                            )}
                            <span>
                              {gradingResult.passed
                                ? 'إجابة متقنة واجتياز معتمد'
                                : 'تحتاج لمزيد من التثبيت قبل الاجتياز'}
                            </span>
                          </div>
                          <div className="text-xl font-bold tabular-nums text-[#133A2A] dark:text-[#F7F3EA]">
                            الدرجة: {gradingResult.scorePct} / 100
                          </div>
                        </div>

                        <p className="text-sm text-[#1A2A22] dark:text-[#F7F3EA]">
                          {gradingResult.summaryAr}
                        </p>

                        {gradingResult.matchedNarrationBook && (
                          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                            تم التصحيح بدقة وفق نص: {gradingResult.matchedNarrationBook} (دون خلط للروايات).
                          </div>
                        )}
                      </div>

                      {/* Missing Core Meaning Words Alert */}
                      {gradingResult.missingCoreWords.length > 0 && (
                        <div className="p-4 rounded-2xl bg-[#C69749]/15 border border-[#C69749] text-xs sm:text-sm space-y-1">
                          <div className="font-bold text-[#8A6118] dark:text-[#E8C170]">
                            تنبيه كلمات أساسية مؤثرة في المعنى:
                          </div>
                          <p className="text-[#46524B] dark:text-[#D8D0C0]">
                            الكلمات التالية مؤثرة في معنى الحديث وسقطت أو تبدلت:{' '}
                            <span className="font-bold">
                              {gradingResult.missingCoreWords.join(' · ')}
                            </span>
                          </p>
                        </div>
                      )}

                      {/* Word-by-word Breakdown */}
                      {gradingResult.alignedWords.length > 0 && (
                        <div className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-3">
                          <div className="text-xs font-bold text-[#133A2A] dark:text-[#F7F3EA] flex flex-wrap gap-3 tabular-nums">
                            <span>مطابق: {gradingResult.matchedWordsCount}</span>
                            <span>ناقص: {gradingResult.missingWords.length}</span>
                            <span>زائد: {gradingResult.extraWords.length}</span>
                            <span>مبدّل: {gradingResult.substitutedWords.length}</span>
                            <span>خارج الترتيب: {gradingResult.outOfOrderCount}</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {gradingResult.alignedWords.map((w, idx) => {
                              const cls =
                                w.status === 'correct' ||
                                w.status === 'keyboard_variant'
                                  ? 'bg-[#1B6B46]/12 border-[#1B6B46]/40 text-[#133A2A] dark:text-[#6EE7B7]'
                                  : w.status === 'out_of_order' ||
                                    w.status === 'extra'
                                  ? 'bg-[#C69749]/15 border-[#C69749] text-[#8A6118] dark:text-[#E8C170]'
                                  : 'bg-[#B84A39]/14 border-[#B84A39]/50 text-[#9E2A1C] dark:text-[#FCA5A5]';

                              return (
                                <div
                                  key={`hw-${idx}`}
                                  className={`px-2.5 py-1.5 rounded-xl border text-center ${cls}`}
                                >
                                  <div className="font-display text-lg">
                                    {w.expectedWord || w.userWord}
                                  </div>
                                  <div className="text-[10px] font-bold opacity-90">
                                    {w.status === 'correct'
                                      ? 'صحيح'
                                      : w.status === 'keyboard_variant'
                                      ? 'صحيح (همزة/هاء)'
                                      : w.status === 'missing'
                                      ? 'ناقصة'
                                      : w.status === 'extra'
                                      ? 'زائدة'
                                      : w.status === 'out_of_order'
                                      ? 'في غير موضعها'
                                      : `كتبت: ${w.userWord}`}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Action Buttons After Grading */}
                      {!gradingResult.passed && (
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={handleRetryWithFreshQuestion}
                            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>إعادة الاختبار بصيغة جديدة</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setFlowStage('reading');
                              setGradingResult(null);
                            }}
                            className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
                          >
                            <BookOpen className="w-4 h-4" />
                            <span>مراجعة نص الحديث للتثبيت</span>
                          </button>
                        </div>
                      )}

                      {gradingResult.passed && activeExamRole === 'review' && (
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewingItemId(null);
                              setSubTab('reviews');
                              setFlowStage('reading');
                            }}
                            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#1B6B46] hover:bg-[#155739] text-white font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>تم تثبيت المراجعة بنجاح — العودة لقائمة المراجعات</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* STAGE 3: EXAM 1 PASSED -> TRANSITION TO EXAM 2 */}
              {flowStage === 'exam1_done' && (
                <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#1B6B46] p-6 sm:p-8 space-y-4">
                  <div className="flex items-center gap-2.5 text-lg sm:text-xl font-bold text-[#1B6B46] dark:text-[#6EE7B7]">
                    <CheckCircle2 className="w-6 h-6 shrink-0" />
                    <span>
                      أحسنت! اجتزت الاختبار الأول بنجاح ({gradingResult?.scorePct ?? activeProgress?.exam1ScorePct}%)
                    </span>
                  </div>
                  <p className="text-sm text-[#46524B] dark:text-[#D8D0C0] leading-relaxed">
                    لتثبيت الإتقان ومنح حالة «متقن مبدئيًا»، يتبقى اجتياز الاختبار الثاني بصيغة وأسلوب مختلف ({activeItem.primaryBookTitle} — حديث {activeItem.hadithNumber}).
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleProceedToExam2}
                      className="min-h-[48px] px-7 py-2.5 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] font-bold text-sm sm:text-base inline-flex items-center gap-2 cursor-pointer"
                    >
                      <span>بدء الاختبار الثاني الآن</span>
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  </div>
                </section>
              )}

              {/* STAGE 4: BOTH EXAMS PASSED -> INITIAL MASTERED */}
              {flowStage === 'mastered_today' && (
                <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#C69749] p-6 sm:p-8 space-y-4">
                  <div className="flex items-center gap-2.5 text-xl font-bold text-[#1B6B46] dark:text-[#6EE7B7]">
                    <CheckCircle2 className="w-6 h-6 shrink-0" />
                    <span>ما شاء الله! الحديث «متقن مبدئيًا»</span>
                  </div>
                  <p className="text-sm text-[#46524B] dark:text-[#D8D0C0] leading-relaxed tabular-nums">
                    أتممت الاختبارين بنجاح ({activeProgress?.exam1ScorePct ?? gradingResult?.scorePct}% و {activeProgress?.exam2ScorePct ?? gradingResult?.scorePct}%). تم جدولة المراجعة القادمة بعد{' '}
                    {userState.settings.reviewIntervalDays[0] ?? 1} يوم ({formatArabicDateFromKey(activeProgress?.nextReviewAt ?? null)}).
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    {userState.secondaryDailyIndex ===
                    userState.activeCurriculumIndex ? (
                      <button
                        type="button"
                        onClick={() => {
                          setFlowStage('reading');
                          setGradingResult(null);
                        }}
                        className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#C69749] hover:bg-[#B38538] text-[#133A2A] font-bold text-sm cursor-pointer inline-flex items-center gap-2"
                      >
                        <span>
                          فتح الحديث الثاني المخصّص لليوم (#{userState.activeCurriculumIndex})
                        </span>
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenAchievements}
                        className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] font-bold text-sm cursor-pointer"
                      >
                        عرض لوحة إنجازاتي في حفظ الحديث
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setFlowStage('reading')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-xs sm:text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] cursor-pointer"
                    >
                      مراجعة بطاقة الحديث
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
