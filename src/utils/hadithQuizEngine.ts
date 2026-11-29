import {
  HadithCurriculumItem,
  HadithGradingResult,
  HadithQuizQuestionType,
} from '../types';
import {
  evaluateHadithWrittenAnswer,
  isEssentialCoreWord,
  normalizeHadithTokenBasic,
} from './hadithDiffEngine';

export interface GeneratedHadithQuestion {
  id: string;
  questionType: HadithQuizQuestionType;
  typeLabelAr: string;
  instructionsAr: string;
  promptCueText: string;
  shownPrefix?: string;
  shownSuffix?: string;
  stopCueText?: string;
  /** Exact expected Arabic string to be written/recited (or joined expected order) */
  targetExpectedText: string;
  allowAlternateNarrations: boolean;
  supportsVoiceMode: boolean;
  /** For order_parts */
  shuffledParts?: { id: string; text: string; correctOrder: number }[];
  /** For spot_forgotten_words */
  maskedTextWithGaps?: string;
  gapTargetWords?: string[];
  /** For rare narration_distinction MCQ */
  mcqOptions?: { id: string; text: string; isCorrect: boolean }[];
}

export const HADITH_QUESTION_TYPE_LABELS: Record<HadithQuizQuestionType, string> = {
  full_write: 'كتابة الحديث كاملًا من الذاكرة',
  complete_next: 'إظهار بداية الحديث وإكمال ما بعده',
  complete_missing_part: 'إكمال الجزء الناقص من الحديث',
  recall_from_cues: 'الاسترجاع من كلمات مفتاحية (بداية ونهاية)',
  order_parts: 'ترتيب أجزاء الحديث بالترتيب الصحيح',
  spot_forgotten_words: 'تثبيت الكلمات المنسية أو المخطئ فيها',
  voice_recitation: 'تسميع الحديث كاملًا بالصوت',
  continue_from_stop: 'إظهار موضع توقف ثم الإكمال من الذاكرة',
  narration_distinction: 'تمييز الرواية الدقيقة (الروايات المتقاربة)',
};

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  let state = (seed + 137) >>> 0;
  for (let i = copy.length - 1; i > 0; i--) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  // Ensure at least two elements moved when length >= 2
  if (copy.length >= 2) {
    const identical = copy.every((item, idx) => item === arr[idx]);
    if (identical) {
      const first = copy[0];
      copy[0] = copy[1];
      copy[1] = first;
    }
  }
  return copy;
}

function getCleanWords(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

function splitIntoOrderSegments(words: string[], seed: number): string[] {
  const n = words.length;
  const targetSegments = n >= 24 ? 5 : n >= 14 ? 4 : 3;
  const segCount = Math.min(targetSegments, Math.max(2, Math.floor(n / 2)));
  const baseSize = Math.floor(n / segCount);
  const remainder = n % segCount;
  const segments: string[] = [];
  let cursor = 0;

  // Vary boundary slightly on retries using seed
  const shift = seed % 2;
  for (let i = 0; i < segCount; i++) {
    let len = baseSize + (i < remainder ? 1 : 0);
    if (shift === 1 && i === 0 && len > 2 && segCount >= 3) {
      len -= 1;
    } else if (shift === 1 && i === 1 && len >= 2 && segCount >= 3) {
      len += 1;
    }
    const slice = words.slice(cursor, cursor + len);
    if (slice.length > 0) {
      segments.push(slice.join(' '));
    }
    cursor += len;
  }
  if (cursor < n) {
    const rest = words.slice(cursor).join(' ');
    if (segments.length > 0) {
      segments[segments.length - 1] = `${segments[segments.length - 1]} ${rest}`.trim();
    } else {
      segments.push(rest);
    }
  }
  return segments;
}

/**
 * Selects a non-identical question format on Exam 1, Exam 2, Reviews, and Retries.
 */
export function selectNextQuestionType(params: {
  examRole: 'exam_1' | 'exam_2' | 'review';
  attemptIndex: number;
  excludedTypes: HadithQuizQuestionType[];
  recurringMissedWords: string[];
  item: HadithCurriculumItem;
  preferredInitialType?: HadithQuizQuestionType;
}): HadithQuizQuestionType {
  const {
    examRole,
    attemptIndex,
    excludedTypes,
    recurringMissedWords,
    item,
    preferredInitialType,
  } = params;

  const words = getCleanWords(item.cleanMatnForTest);
  const wordCount = words.length;

  if (preferredInitialType && !excludedTypes.includes(preferredInitialType)) {
    return preferredInitialType;
  }

  if (examRole === 'exam_1') {
    const pool: HadithQuizQuestionType[] = ['full_write', 'voice_recitation'];
    const candidate = pool.find((t) => !excludedTypes.includes(t));
    if (candidate) return candidate;
    return attemptIndex % 2 === 0 ? 'full_write' : 'voice_recitation';
  }

  // Exam 2 & Review pool: diverse recall formats, distinct from Exam 1
  const pool: HadithQuizQuestionType[] = [
    'complete_next',
    'complete_missing_part',
    'recall_from_cues',
    'continue_from_stop',
  ];
  if (wordCount >= 6) {
    pool.push('order_parts');
  }
  if (recurringMissedWords.length > 0 || wordCount >= 7) {
    pool.push('spot_forgotten_words');
  }
  // Rare MCQ ONLY when alternate distinct narrations exist and it's a later review/attempt
  if (
    item.alternateNarrations.length > 0 &&
    attemptIndex > 0 &&
    attemptIndex % 4 === 3
  ) {
    pool.push('narration_distinction');
  }

  const eligible = pool.filter((t) => !excludedTypes.includes(t));
  const finalPool = eligible.length > 0 ? eligible : pool;

  // Rotate deterministically across attemptIndex so failed retries change question format
  return finalPool[attemptIndex % finalPool.length];
}

export function generateHadithExamQuestion(params: {
  item: HadithCurriculumItem;
  examRole: 'exam_1' | 'exam_2' | 'review';
  attemptIndex: number;
  excludedTypes?: HadithQuizQuestionType[];
  recurringMissedWords?: string[];
  preferredType?: HadithQuizQuestionType;
}): GeneratedHadithQuestion {
  const {
    item,
    examRole,
    attemptIndex,
    excludedTypes = [],
    recurringMissedWords = [],
    preferredType,
  } = params;

  const qType = selectNextQuestionType({
    examRole,
    attemptIndex,
    excludedTypes,
    recurringMissedWords,
    item,
    preferredInitialType: preferredType,
  });

  const words = getCleanWords(item.cleanMatnForTest);
  const n = words.length;
  const seed = item.curriculumIndex * 31 + attemptIndex * 17;
  const id = `hq-${item.unifiedId}-${examRole}-${qType}-${attemptIndex}`;

  const cueHeader = `${item.primaryBookTitle} (حديث ${item.hadithNumber}) · عن ${item.companionNarrator}`;

  switch (qType) {
    case 'full_write':
      return {
        id,
        questionType: 'full_write',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.full_write,
        instructionsAr:
          'اكتب متن الحديث الشريف كاملًا من ذاكرتك بدقة، دون الحاجة لكتابة التشكيل أو علامات الترقيم.',
        promptCueText: cueHeader,
        targetExpectedText: item.cleanMatnForTest,
        allowAlternateNarrations: true,
        supportsVoiceMode: true,
      };

    case 'voice_recitation':
      return {
        id,
        questionType: 'voice_recitation',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.voice_recitation,
        instructionsAr:
          'اقرأ متن الحديث كاملًا بصوتك من ذاكرتك. يمكنك التبديل إلى الكتابة إذا تعذر التسجيل.',
        promptCueText: cueHeader,
        targetExpectedText: item.cleanMatnForTest,
        allowAlternateNarrations: true,
        supportsVoiceMode: true,
      };

    case 'complete_next': {
      // Shift split point across retries so the exact prompt never repeats verbatim
      const ratio = 0.3 + ((attemptIndex % 3) * 0.08);
      const splitIdx = Math.max(2, Math.min(n - 2, Math.round(n * ratio)));
      const shownPrefix = words.slice(0, splitIdx).join(' ');
      const restExpected = words.slice(splitIdx).join(' ');
      return {
        id,
        questionType: 'complete_next',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.complete_next,
        instructionsAr:
          'أكمل متن الحديث من الموضع الظاهر حتى نهايته بدقة من الذاكرة (كتابةً أو تسميعًا صوتيًا).',
        promptCueText: cueHeader,
        shownPrefix,
        targetExpectedText: restExpected,
        allowAlternateNarrations: false,
        supportsVoiceMode: true,
      };
    }

    case 'complete_missing_part': {
      const startRatio = 0.25 + ((attemptIndex % 2) * 0.12);
      const endRatio = 0.72 + ((attemptIndex % 2) * 0.06);
      const gapStart = Math.max(2, Math.min(n - 3, Math.floor(n * startRatio)));
      const gapEnd = Math.max(
        gapStart + 2,
        Math.min(n - 1, Math.floor(n * endRatio))
      );
      const shownPrefix = words.slice(0, gapStart).join(' ');
      const missingSegment = words.slice(gapStart, gapEnd).join(' ');
      const shownSuffix = words.slice(gapEnd).join(' ');
      return {
        id,
        questionType: 'complete_missing_part',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.complete_missing_part,
        instructionsAr:
          'اكتب الجزء المفقود المحذوف بين بداية الحديث وخاتمته بدقة.',
        promptCueText: cueHeader,
        shownPrefix,
        shownSuffix,
        targetExpectedText: missingSegment,
        allowAlternateNarrations: false,
        supportsVoiceMode: true,
      };
    }

    case 'recall_from_cues': {
      const startLen = n >= 10 ? 2 : 1;
      const endLen = n >= 10 ? 2 : 1;
      const startCue = words.slice(0, startLen).join(' ');
      const endCue = words.slice(n - endLen).join(' ');
      const middleAndRest = words.slice(startLen, n - endLen).join(' ');
      return {
        id,
        questionType: 'recall_from_cues',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.recall_from_cues,
        instructionsAr:
          'استرجع الكلمات الواقعة بين إشارة البداية وإشارة النهاية (أو اكتب الحديث كاملًا).',
        promptCueText: `${cueHeader} · يبدأ بـ: «${startCue}» وينتهي بـ: «${endCue}»`,
        shownPrefix: startCue,
        shownSuffix: endCue,
        targetExpectedText: middleAndRest || item.cleanMatnForTest,
        allowAlternateNarrations: false,
        supportsVoiceMode: true,
      };
    }

    case 'continue_from_stop': {
      const midStart = Math.max(
        1,
        Math.min(n - 4, Math.floor(n * (0.28 + (attemptIndex % 3) * 0.1)))
      );
      const cueWordsCount = Math.min(4, Math.max(2, Math.floor(n * 0.2)));
      const stopWindowEnd = Math.min(n - 2, midStart + cueWordsCount);
      const stopCueText = words.slice(midStart, stopWindowEnd).join(' ');
      const restExpected = words.slice(stopWindowEnd).join(' ');
      return {
        id,
        questionType: 'continue_from_stop',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.continue_from_stop,
        instructionsAr:
          'توقفنا عند هذه العبارة من وسط الحديث؛ واصل بقية المتن حتى نهايته من ذاكرتك.',
        promptCueText: cueHeader,
        stopCueText,
        targetExpectedText: restExpected,
        allowAlternateNarrations: false,
        supportsVoiceMode: true,
      };
    }

    case 'order_parts': {
      const segments = splitIntoOrderSegments(words, seed);
      const orderedItems = segments.map((text, idx) => ({
        id: `seg-${idx}`,
        text,
        correctOrder: idx,
      }));
      const shuffledParts = seededShuffle(orderedItems, seed);
      return {
        id,
        questionType: 'order_parts',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.order_parts,
        instructionsAr:
          'رتّب أجزاء متن الحديث التالية بالترتيب النبوي الصحيح من الأول إلى الأخير.',
        promptCueText: cueHeader,
        shuffledParts,
        targetExpectedText: item.cleanMatnForTest,
        allowAlternateNarrations: false,
        supportsVoiceMode: false,
      };
    }

    case 'spot_forgotten_words': {
      // Pick up to 3 target indices prioritizing recurringMissedWords
      const targetNormSet = new Set(
        recurringMissedWords.map((w) => normalizeHadithTokenBasic(w))
      );
      const chosenIndices: number[] = [];

      words.forEach((w, idx) => {
        if (chosenIndices.length >= 3) return;
        const norm = normalizeHadithTokenBasic(w);
        if (norm && targetNormSet.has(norm)) {
          chosenIndices.push(idx);
        }
      });

      if (chosenIndices.length < 2) {
        words.forEach((w, idx) => {
          if (chosenIndices.length >= 3) return;
          if (chosenIndices.includes(idx)) return;
          if (idx > 0 && isEssentialCoreWord(w) && (idx + attemptIndex) % 2 === 0) {
            chosenIndices.push(idx);
          }
        });
      }

      if (chosenIndices.length === 0) {
        chosenIndices.push(Math.min(n - 1, Math.max(1, Math.floor(n / 2))));
      }
      chosenIndices.sort((a, b) => a - b);

      const gapTargetWords = chosenIndices.map((idx) => words[idx]);
      const chosenSet = new Set(chosenIndices);
      let gapCursor = 0;
      const maskedTextWithGaps = words
        .map((w, idx) => (chosenSet.has(idx) ? `(__${++gapCursor}__)` : w))
        .join(' ');

      return {
        id,
        questionType: 'spot_forgotten_words',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.spot_forgotten_words,
        instructionsAr:
          'أكمل الكلمات الناقصة (التي قد تُنسى أثناء التسميع) بالترتيب الصحيح في الفراغات المرقّمة.',
        promptCueText: cueHeader,
        maskedTextWithGaps,
        gapTargetWords,
        targetExpectedText: gapTargetWords.join(' '),
        allowAlternateNarrations: false,
        supportsVoiceMode: false,
      };
    }

    case 'narration_distinction': {
      const alt = item.alternateNarrations[0];
      const primaryWords = item.cleanMatnForTest;
      const altWords = alt ? alt.cleanMatn : primaryWords;
      const swapped = getCleanWords(item.cleanMatnForTest);
      if (swapped.length >= 4) {
        const tmp = swapped[1];
        swapped[1] = swapped[2];
        swapped[2] = tmp;
      }
      const distractor = swapped.join(' ');

      const rawOptions = [
        {
          id: 'opt-primary',
          text: `${primaryWords} (${item.primaryBookTitle})`,
          isCorrect: true,
        },
        {
          id: 'opt-altered',
          text: `${distractor} (صياغة مقلوبة الكلمات)`,
          isCorrect: false,
        },
      ];
      if (alt && normalizeHadithTokenBasic(altWords) !== normalizeHadithTokenBasic(primaryWords)) {
        rawOptions.push({
          id: 'opt-alt-book',
          text: `${altWords} (لفظ ${alt.bookTitle} - رواية مستقلة)`,
          isCorrect: false,
        });
      }
      const shuffled = seededShuffle(rawOptions, seed);
      return {
        id,
        questionType: 'narration_distinction',
        typeLabelAr: HADITH_QUESTION_TYPE_LABELS.narration_distinction,
        instructionsAr: `اختر النص الدقيق المطابق للفظ «${item.primaryBookTitle}» دون خلط بين الروايات.`,
        promptCueText: cueHeader,
        mcqOptions: shuffled,
        targetExpectedText: primaryWords,
        allowAlternateNarrations: false,
        supportsVoiceMode: false,
      };
    }
  }
}

export function evaluateOrderPartsAnswer(
  orderedSegmentIds: string[],
  question: GeneratedHadithQuestion,
  minPassScore = 90
): HadithGradingResult {
  const parts = question.shuffledParts ?? [];
  const byId = new Map(parts.map((p) => [p.id, p]));
  let correctSlots = 0;
  orderedSegmentIds.forEach((id, idx) => {
    const seg = byId.get(id);
    if (seg && seg.correctOrder === idx) {
      correctSlots++;
    }
  });
  const total = Math.max(1, parts.length);
  const scorePct = Math.round((correctSlots / total) * 100);
  const passed = scorePct === 100 && scorePct >= minPassScore;

  return {
    scorePct,
    passed,
    matchedWordsCount: correctSlots,
    totalExpectedWords: total,
    missingWords: [],
    extraWords: [],
    substitutedWords: [],
    outOfOrderCount: total - correctSlots,
    missingCoreWords: [],
    keyboardVariantCount: 0,
    alignedWords: [],
    matchedNarrationId: '',
    matchedNarrationBook: '',
    summaryAr: passed
      ? 'أحسنت! رتّبت أجزاء الحديث بالترتيب النبوي الصحيح بنسبة 100%.'
      : `ترتيب ${correctSlots} من أصل ${total} أجزاء صحيح. أعد ترتيب المقاطع لتطابق التسلسل الكامل للحديث.`,
  };
}

export function evaluateInteractiveHadithQuestion(params: {
  question: GeneratedHadithQuestion;
  item: HadithCurriculumItem;
  userWrittenText?: string;
  orderedSegmentIds?: string[];
  gapAnswers?: string[];
  selectedMcqOptionId?: string;
  minPassScore?: number;
}): HadithGradingResult {
  const {
    question,
    item,
    userWrittenText = '',
    orderedSegmentIds = [],
    gapAnswers = [],
    selectedMcqOptionId = '',
    minPassScore = 90,
  } = params;

  if (question.questionType === 'order_parts') {
    return evaluateOrderPartsAnswer(orderedSegmentIds, question, minPassScore);
  }

  if (question.questionType === 'spot_forgotten_words') {
    const joinedUser = gapAnswers.map((a) => a.trim()).join(' ');
    return evaluateHadithWrittenAnswer({
      userInput: joinedUser,
      targetExpectedText: question.targetExpectedText,
      item,
      allowAlternateNarrations: false,
      minPassScore,
    });
  }

  if (question.questionType === 'narration_distinction') {
    const picked = question.mcqOptions?.find((o) => o.id === selectedMcqOptionId);
    const passed = Boolean(picked?.isCorrect);
    return {
      scorePct: passed ? 100 : 0,
      passed,
      matchedWordsCount: passed ? 1 : 0,
      totalExpectedWords: 1,
      missingWords: [],
      extraWords: [],
      substitutedWords: [],
      outOfOrderCount: 0,
      missingCoreWords: [],
      keyboardVariantCount: 0,
      alignedWords: [],
      matchedNarrationId: item.unifiedId,
      matchedNarrationBook: item.primaryBookTitle,
      summaryAr: passed
        ? `صحيح! ميّزت لفظ ${item.primaryBookTitle} بدقة دون خلط بالروايات الأخرى.`
        : `الاختيار غير مطابق للفظ ${item.primaryBookTitle}. انتبه لفروق الألفاظ بين الكتب.`,
    };
  }

  // For recall_from_cues, allow user to type EITHER the middle between cues OR the full hadith cleanly
  if (question.questionType === 'recall_from_cues') {
    const resMiddle = evaluateHadithWrittenAnswer({
      userInput: userWrittenText,
      targetExpectedText: question.targetExpectedText,
      item,
      allowAlternateNarrations: false,
      minPassScore,
    });
    const resFull = evaluateHadithWrittenAnswer({
      userInput: userWrittenText,
      targetExpectedText: item.cleanMatnForTest,
      item,
      allowAlternateNarrations: true,
      minPassScore,
    });
    return resFull.scorePct > resMiddle.scorePct ? resFull : resMiddle;
  }

  return evaluateHadithWrittenAnswer({
    userInput: userWrittenText,
    targetExpectedText: question.targetExpectedText,
    item,
    allowAlternateNarrations: question.allowAlternateNarrations,
    minPassScore,
  });
}
