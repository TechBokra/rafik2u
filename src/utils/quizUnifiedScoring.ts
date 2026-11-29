import {
  MemorizationPlan,
  QuizQuestion,
  RecitationAnalysisReport,
} from '../types';
import {
  compareAyahWithCharacterDiff,
  QuranCharComparisonResult,
} from './quranDiffEngine';

export type QuizAnswerMethod = 'write' | 'voice' | 'choice' | 'order' | 'spot';

export interface QuestionEvaluationMetrics {
  diffCharCount: number;
  keyboardVariantCount: number;
  missingWordsCount: number;
  extraWordsCount: number;
  uncertainWordsCount: number;
}

export interface QuestionAttemptOutcome {
  question: QuizQuestion;
  isCorrect: boolean;
  answerMethod: QuizAnswerMethod;
  userAnswerText: string;
  attemptNumber: number;
  updatedAt: string;
  metrics: QuestionEvaluationMetrics;
  explanation?: string;
  charComparison?: QuranCharComparisonResult;
  voiceReport?: RecitationAnalysisReport | null;
}

export interface MethodScoreSummary {
  total: number;
  correct: number;
  scorePct: number | null; // null if 0 questions answered via this method
}

export interface ReviewNeededAyahEntry {
  questionId: string;
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  endAyahNumber?: number;
  juzNumber: number;
  questionTypeLabel: string;
  answerMethod: QuizAnswerMethod;
  userAnswerText: string;
  explanation: string;
  hidePassageText: boolean;
  mistakesSummaryItems: string[];
  metrics: QuestionEvaluationMetrics;
}

export interface UnifiedQuizReportSummary {
  totalQuestions: number;
  correctCount: number;
  scorePct: number;
  memorizedCoveragePct: number;
  retrievalLevelLabel: string;
  writingSummary: MethodScoreSummary;
  voiceSummary: MethodScoreSummary;
  otherSummary: MethodScoreSummary;
  totalDiffCharCount: number;
  totalKeyboardVariantCount: number;
  totalMissingWordsCount: number;
  totalExtraWordsCount: number;
  totalUncertainWordsCount: number;
  surahsTested: string[];
  juzTested: number[];
  ayahsNeedingReview: ReviewNeededAyahEntry[];
}

export function evaluateWrittenQuestionAnswer(
  question: QuizQuestion,
  typedAnswer: string,
  previousAttemptCount = 0
): QuestionAttemptOutcome {
  const charComparison = compareAyahWithCharacterDiff(
    typedAnswer,
    question.correctAnswerText,
    { allowOptionalLeadingBasmalah: question.surahNumber !== 9 }
  );

  const diffCharCount = charComparison.alignedWords
    .filter((w) => w.status === 'partial_error')
    .reduce((sum, w) => sum + w.charDetails.length, 0);

  const missingWordsCount = charComparison.alignedWords.filter(
    (w) => w.status === 'missing_word'
  ).length;

  const extraWordsCount = charComparison.alignedWords.filter(
    (w) => w.status === 'extra_word'
  ).length;

  const keyboardVariantCount = charComparison.keyboardVariants.length;

  return {
    question,
    isCorrect: charComparison.isMemorizationCorrect,
    answerMethod: 'write',
    userAnswerText: typedAnswer,
    attemptNumber: previousAttemptCount + 1,
    updatedAt: new Date().toISOString(),
    metrics: {
      diffCharCount,
      keyboardVariantCount,
      missingWordsCount,
      extraWordsCount,
      uncertainWordsCount: 0,
    },
    explanation: charComparison.explanation,
    charComparison,
  };
}

export function evaluateVoiceQuestionAnswer(
  question: QuizQuestion,
  isCorrect: boolean,
  summaryNote: string,
  voiceReport?: RecitationAnalysisReport | null,
  previousAttemptCount = 0
): QuestionAttemptOutcome {
  let diffCharCount = 0;
  let extraWordsCount = 0;
  let missingWordsCount = voiceReport?.forgottenWords?.length ?? 0;
  const uncertainWordsCount = voiceReport?.unclearWords?.length ?? 0;

  if (voiceReport?.wordOrderComparison) {
    for (const item of voiceReport.wordOrderComparison) {
      if (item.status === 'different' && item.expectedWord && item.heardWord) {
        const subDiff = compareAyahWithCharacterDiff(
          item.heardWord,
          item.expectedWord
        );
        diffCharCount += Math.max(
          1,
          subDiff.charDetails.length
        );
      } else if (item.status === 'extra') {
        extraWordsCount += 1;
      }
    }
  } else if (voiceReport?.potentialDifferences) {
    diffCharCount = voiceReport.potentialDifferences.length;
  }

  return {
    question,
    isCorrect,
    answerMethod: 'voice',
    userAnswerText: voiceReport?.transcribedText || summaryNote,
    attemptNumber: previousAttemptCount + 1,
    updatedAt: new Date().toISOString(),
    metrics: {
      diffCharCount,
      keyboardVariantCount: 0,
      missingWordsCount,
      extraWordsCount,
      uncertainWordsCount,
    },
    explanation: summaryNote,
    voiceReport: voiceReport ?? null,
  };
}

/**
 * Guarantees each question is counted at most once. Switching modes or
 * re-reciting replaces the outcome for that question ID with the latest attempt.
 */
export function upsertQuestionOutcome(
  existing: QuestionAttemptOutcome[],
  nextOutcome: QuestionAttemptOutcome
): QuestionAttemptOutcome[] {
  const idx = existing.findIndex(
    (o) => o.question.id === nextOutcome.question.id
  );
  if (idx === -1) {
    return [...existing, nextOutcome];
  }
  const updated = [...existing];
  updated[idx] = {
    ...nextOutcome,
    attemptNumber: Math.max(
      existing[idx].attemptNumber + 1,
      nextOutcome.attemptNumber
    ),
  };
  return updated;
}

export function getAnswerMethodLabelAr(method: QuizAnswerMethod): string {
  switch (method) {
    case 'write':
      return 'إجابة كتابية';
    case 'voice':
      return 'تسميع صوتي';
    case 'choice':
      return 'اختيار من متعدد';
    case 'order':
      return 'ترتيب آيات';
    case 'spot':
      return 'اكتشاف موضع الخطأ';
  }
}

export function buildUnifiedQuizReport(
  outcomes: QuestionAttemptOutcome[],
  plans: MemorizationPlan[]
): UnifiedQuizReportSummary {
  const totalQuestions = outcomes.length;
  const correctCount = outcomes.filter((o) => o.isCorrect).length;
  const scorePct =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const writeOutcomes = outcomes.filter((o) => o.answerMethod === 'write');
  const voiceOutcomes = outcomes.filter((o) => o.answerMethod === 'voice');
  const otherOutcomes = outcomes.filter(
    (o) => o.answerMethod !== 'write' && o.answerMethod !== 'voice'
  );

  const summarizeMethod = (list: QuestionAttemptOutcome[]): MethodScoreSummary => {
    const total = list.length;
    const correct = list.filter((o) => o.isCorrect).length;
    return {
      total,
      correct,
      scorePct: total > 0 ? Math.round((correct / total) * 100) : null,
    };
  };

  let totalDiffCharCount = 0;
  let totalKeyboardVariantCount = 0;
  let totalMissingWordsCount = 0;
  let totalExtraWordsCount = 0;
  let totalUncertainWordsCount = 0;

  for (const o of outcomes) {
    totalDiffCharCount += o.metrics.diffCharCount;
    totalKeyboardVariantCount += o.metrics.keyboardVariantCount;
    totalMissingWordsCount += o.metrics.missingWordsCount;
    totalExtraWordsCount += o.metrics.extraWordsCount;
    totalUncertainWordsCount += o.metrics.uncertainWordsCount;
  }

  const surahsTested = Array.from(
    new Set(outcomes.map((o) => o.question.surahName))
  );
  const juzTested = Array.from(
    new Set(outcomes.map((o) => o.question.juzNumber).filter((j) => j > 0))
  ).sort((a, b) => a - b);

  const totalMemorizedAyahs = plans.reduce(
    (sum, p) => sum + Math.max(0, p.toAyah - p.fromAyah + 1),
    0
  );
  const uniqueTestedAyahKeys = new Set(
    outcomes.map(
      (o) => `${o.question.surahNumber}:${o.question.targetAyahNumber}`
    )
  );
  const memorizedCoveragePct =
    totalMemorizedAyahs > 0
      ? Math.min(
          100,
          Math.round((uniqueTestedAyahKeys.size / totalMemorizedAyahs) * 100)
        )
      : 100;

  const retrievalLevelLabel =
    scorePct >= 85
      ? 'متقن ومستحضر بقوة'
      : scorePct >= 60
        ? 'جيد ويتثبت بالمراجعة الهادئة'
        : 'يحتاج إلى تثبيت إضافي للآيات';

  const ayahsNeedingReview: ReviewNeededAyahEntry[] = outcomes
    .filter((o) => !o.isCorrect)
    .map((o) => {
      const hidePassageText = Boolean(
        o.question.recitationRange?.hideFullPassage ||
          o.question.type === 'voice_recitation'
      );
      const mistakesSummaryItems: string[] = [];
      if (o.voiceReport?.mistakesWithPositions) {
        for (const m of o.voiceReport.mistakesWithPositions) {
          mistakesSummaryItems.push(
            `${m.positionLabel}: الصحيح «${m.expectedWord}»${m.heardAs ? ` (المسموع «${m.heardAs}»)` : ''}`
          );
        }
      }
      if (o.voiceReport?.forgottenWithPositions) {
        for (const f of o.voiceReport.forgottenWithPositions) {
          mistakesSummaryItems.push(
            `${f.positionLabel}: كلمة ناقصة «${f.expectedWord}»`
          );
        }
      }
      return {
        questionId: o.question.id,
        surahNumber: o.question.surahNumber,
        surahName: o.question.surahName,
        ayahNumber: o.question.targetAyahNumber,
        endAyahNumber: o.question.endAyahNumber,
        juzNumber: o.question.juzNumber,
        questionTypeLabel: o.question.typeLabel,
        answerMethod: o.answerMethod,
        userAnswerText: hidePassageText ? '' : o.userAnswerText,
        explanation: o.explanation || 'موضع يحتاج إلى مراجعة وتثبيت.',
        hidePassageText,
        mistakesSummaryItems,
        metrics: o.metrics,
      };
    });

  return {
    totalQuestions,
    correctCount,
    scorePct,
    memorizedCoveragePct,
    retrievalLevelLabel,
    writingSummary: summarizeMethod(writeOutcomes),
    voiceSummary: summarizeMethod(voiceOutcomes),
    otherSummary: summarizeMethod(otherOutcomes),
    totalDiffCharCount,
    totalKeyboardVariantCount,
    totalMissingWordsCount,
    totalExtraWordsCount,
    totalUncertainWordsCount,
    surahsTested,
    juzTested,
    ayahsNeedingReview,
  };
}
