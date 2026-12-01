import {
  compareAyahWithCharacterDiff,
  isWordMatchingUthmaniWord,
} from './quranDiffEngine.ts';
import { cleanHadithPunctuationForCompare } from './hadithDiffEngine.ts';
import {
  CANONICAL_UTHMANI_BASMALAH,
  countLeadingIstiadhahTokens,
  countTrailingTasdiqTokens,
  isSurahAlTawbah,
  normalizeArabicForComparison,
  startsWithBasmalahText,
  startsWithBasmalahTokens,
} from './quranQuizGenerator.ts';
import type {
  AcceptableNarrationOption,
  PotentialDifferenceItem,
  RecitationAnalysisReport,
  RecitationPositionItem,
  RecitationWordOrderItem,
  RecognizedWordTiming,
} from '../types.ts';

export const LOW_WORD_CONFIDENCE_THRESHOLD = 0.65;

export interface PreparedNarrationEntry {
  id: string;
  bookTitle: string;
  referenceText: string;
  normalizedCompareText: string;
  expectedWordCount: number;
  wordPosLookup: Array<{ ayahNumber: number | null; wordInAyah: number }>;
}

export interface PreparedEvaluationTarget {
  subjectMode: 'quran' | 'hadith';
  surahNumber?: number;
  surahName?: string;
  fromAyah: number;
  toAyah: number;
  narrations: PreparedNarrationEntry[];
}

export interface EvaluateTranscriptInput {
  rawTranscript: string;
  referenceText: string;
  fromAyah: number;
  toAyah: number;
  surahNumber?: number;
  surahName?: string;
  ayahBoundaries?: { ayahNumber: number; text: string }[];
  subjectMode?: 'quran' | 'hadith';
  acceptableNarrations?: AcceptableNarrationOption[];
  preparedTarget?: PreparedEvaluationTarget;
  audioClarity?: 'clear' | 'moderate' | 'unclear';
  confidenceScore?: number;
  clarityNote?: string;
  uncertainSpokenHints?: string[];
  readingTips?: string[];
  streamDisconnectedPrematurely?: boolean;
  hasAcousticUnclearSegment?: boolean;
  isAcousticVolumeWeak?: boolean;
  wordTimings?: RecognizedWordTiming[];
  sttProvider?: RecitationAnalysisReport['sttProvider'];
  maxAllowedConfirmedErrors?: number;
}

export function buildExpectedWordPositionLookup(
  fromAyah: number,
  toAyah: number,
  ayahBoundaries?: { ayahNumber: number; text: string }[]
): Array<{ ayahNumber: number | null; wordInAyah: number }> {
  if (!ayahBoundaries || ayahBoundaries.length === 0) {
    return [];
  }
  const lookup: Array<{ ayahNumber: number | null; wordInAyah: number }> = [];
  for (const b of ayahBoundaries) {
    const words = b.text
      .trim()
      .split(/\s+/)
      .filter((w) => {
        const cleaned = w.replace(/[\u06D6-\u06ED\u06DD\u06DE]/g, '').trim();
        return cleaned.length > 0;
      });
    words.forEach((_w, idx) => {
      lookup.push({
        ayahNumber: b.ayahNumber || (fromAyah === toAyah ? fromAyah : null),
        wordInAyah: idx + 1,
      });
    });
  }
  return lookup;
}

function countReferenceWords(text: string): number {
  return text
    .replace(/[\u06D6-\u06ED\u06DD\u06DE]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Pre-compiles targeted reference data (boundaries, narration variants, word counts)
 * right when a live session starts or page/question loads so grading upon Stop runs in ~1ms.
 */
export function prepareReferenceEvaluationTarget(params: {
  referenceText: string;
  fromAyah: number;
  toAyah: number;
  surahNumber?: number;
  surahName?: string;
  ayahBoundaries?: { ayahNumber: number; text: string }[];
  subjectMode?: 'quran' | 'hadith';
  acceptableNarrations?: AcceptableNarrationOption[];
}): PreparedEvaluationTarget {
  const subjectMode = params.subjectMode === 'hadith' ? 'hadith' : 'quran';
  const primaryPosLookup =
    subjectMode === 'quran'
      ? buildExpectedWordPositionLookup(
          params.fromAyah,
          params.toAyah,
          params.ayahBoundaries
        )
      : [];

  const narrations: PreparedNarrationEntry[] = [];
  const seenTexts = new Set<string>();

  const pushNarration = (
    id: string,
    bookTitle: string,
    rawText: string,
    lookup: Array<{ ayahNumber: number | null; wordInAyah: number }>
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const normCompare =
      subjectMode === 'hadith'
        ? cleanHadithPunctuationForCompare(trimmed)
        : trimmed;
    if (seenTexts.has(normCompare)) return;
    seenTexts.add(normCompare);
    narrations.push({
      id,
      bookTitle,
      referenceText: trimmed,
      normalizedCompareText: normCompare,
      expectedWordCount: countReferenceWords(normCompare),
      wordPosLookup: lookup,
    });
  };

  pushNarration(
    'primary',
    subjectMode === 'hadith' ? 'الرواية المعتمدة' : 'المصحف الشريف',
    params.referenceText,
    primaryPosLookup
  );

  if (subjectMode === 'hadith' && Array.isArray(params.acceptableNarrations)) {
    for (const alt of params.acceptableNarrations) {
      if (alt && typeof alt.text === 'string' && alt.text.trim()) {
        pushNarration(
          alt.id || `alt-${narrations.length}`,
          alt.bookTitle || 'رواية صحيحة معتمدة',
          alt.text,
          []
        );
      }
    }
  }

  return {
    subjectMode,
    surahNumber: params.surahNumber,
    surahName: params.surahName,
    fromAyah: params.fromAyah,
    toAyah: params.toAyah,
    narrations,
  };
}

export function cleanTranscriptMarkers(rawTranscript: string): {
  cleaned: string;
  hasUnclearMarker: boolean;
  isFullySilentOrUnclear: boolean;
} {
  const trimmed = rawTranscript.trim();
  const isFullySilentOrUnclear =
    trimmed.length === 0 ||
    trimmed.startsWith('[الصوت غير واضح') ||
    trimmed === '[غير واضح]';
  const hasUnclearMarker =
    trimmed.includes('[غير واضح]') || trimmed.includes('[الصوت غير واضح');

  const cleaned = trimmed
    .replace(/\[غير واضح\]/g, ' ')
    .replace(/\[الصوت غير واضح أو صامت\]/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/﴿[^﴾]*﴾/g, ' ')
    .replace(/[\u06DD\u06DE\u06D6-\u06ED0-9\u0660-\u0669\u06F0-\u06F9]/g, ' ')
    .replace(/[.,،؛:!؟«»"'`()\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    cleaned,
    hasUnclearMarker,
    isFullySilentOrUnclear: isFullySilentOrUnclear || cleaned.length === 0,
  };
}

function isLowConfidenceValue(confidence?: number): boolean {
  return (
    typeof confidence === 'number' &&
    Number.isFinite(confidence) &&
    confidence > 0 &&
    confidence < LOW_WORD_CONFIDENCE_THRESHOLD
  );
}

function evaluateSingleNarrationReference(params: {
  cleanedTranscript: string;
  rawTranscript: string;
  narration: PreparedNarrationEntry;
  subjectMode: 'quran' | 'hadith';
  fromAyah: number;
  toAyah: number;
  audioClarity: 'clear' | 'moderate' | 'unclear';
  confidenceScore: number;
  clarityNote: string;
  hasUnclearMarker: boolean;
  hasAcousticUnclearSegment: boolean;
  isAcousticVolumeWeak: boolean;
  uncertainHintSet: Set<string>;
  tajweedSectionNote: string;
  providedTips?: string[];
  wordTimings?: RecognizedWordTiming[];
  sttProvider?: RecitationAnalysisReport['sttProvider'];
  maxAllowedConfirmedErrors: number;
}): RecitationAnalysisReport {
  const {
    cleanedTranscript,
    rawTranscript,
    narration,
    subjectMode,
    fromAyah,
    toAyah,
    audioClarity,
    confidenceScore,
    clarityNote,
    hasUnclearMarker,
    hasAcousticUnclearSegment,
    isAcousticVolumeWeak,
    uncertainHintSet,
    tajweedSectionNote,
    providedTips,
    wordTimings,
    sttProvider,
    maxAllowedConfirmedErrors,
  } = params;

  const transcriptForDiff =
    subjectMode === 'hadith'
      ? cleanHadithPunctuationForCompare(cleanedTranscript)
      : cleanedTranscript;

  const diffResult = compareAyahWithCharacterDiff(
    transcriptForDiff,
    narration.normalizedCompareText
  );

  // Align per-word STT timings/confidence onto user tokens consumed by diffResult.alignedWords
  const timingsList = Array.isArray(wordTimings) ? wordTimings : [];
  let timingCursor = 0;
  const alignedTimings: Array<RecognizedWordTiming | undefined> =
    diffResult.alignedWords.map((w) => {
      if (w.status === 'missing_word') {
        return undefined;
      }
      const consumedCount = Math.max(
        1,
        w.userWordDisplay.trim().split(/\s+/).filter(Boolean).length
      );
      const slice = timingsList.slice(
        timingCursor,
        timingCursor + consumedCount
      );
      timingCursor += consumedCount;
      if (slice.length === 0) return undefined;

      const validConfs = slice
        .map((t) => t.confidence)
        .filter((c): c is number => typeof c === 'number' && Number.isFinite(c) && c > 0);
      const minConf =
        validConfs.length > 0 ? Math.min(...validConfs) : undefined;
      return {
        word: w.userWordDisplay,
        confidence: minConf,
        startMs: slice[0]?.startMs,
        endMs: slice[slice.length - 1]?.endMs,
        isFinal: slice.every((s) => s.isFinal !== false),
      };
    });

  // Detect out-of-order words (swapped/transposed words across positions)
  const unmatchedExpectedEntries = diffResult.alignedWords
    .map((w, idx) => ({ w, idx }))
    .filter((x) => x.w.status === 'missing_word' || x.w.status === 'partial_error');
  const unmatchedSpokenEntries = diffResult.alignedWords
    .map((w, idx) => ({ w, idx }))
    .filter((x) => x.w.status === 'extra_word' || x.w.status === 'partial_error');

  const reorderedExpectedIndices = new Set<number>();
  const reorderedSpokenIndices = new Set<number>();

  for (const exp of unmatchedExpectedEntries) {
    for (const spk of unmatchedSpokenEntries) {
      if (exp.idx === spk.idx) continue;
      if (reorderedSpokenIndices.has(spk.idx)) continue;
      if (
        isWordMatchingUthmaniWord(
          spk.w.userWordDisplay,
          exp.w.expectedWordDisplay,
          true
        )
      ) {
        reorderedExpectedIndices.add(exp.idx);
        reorderedSpokenIndices.add(spk.idx);
        break;
      }
    }
  }

  const recognizedWords: string[] = [];
  const unclearWords: string[] = [];
  const forgottenWords: string[] = [];
  const potentialDifferences: PotentialDifferenceItem[] = [];
  const wordOrderComparison: RecitationWordOrderItem[] = [];
  let outOfOrderCount = 0;

  diffResult.alignedWords.forEach((w, idx) => {
    const posIndex = w.wordIndex ?? wordOrderComparison.length + 1;
    const timing = alignedTimings[idx];
    const tokenConf = timing?.confidence;
    const timingMeta = timing
      ? {
          ...(typeof tokenConf === 'number' ? { confidence: tokenConf } : {}),
          ...(typeof timing.startMs === 'number' ? { startMs: timing.startMs } : {}),
          ...(typeof timing.endMs === 'number' ? { endMs: timing.endMs } : {}),
        }
      : {};

    if (
      w.status === 'correct' ||
      w.status === 'keyboard_variant' ||
      w.status === 'spacing_variant'
    ) {
      recognizedWords.push(w.expectedWordDisplay);
      wordOrderComparison.push({
        wordIndex: posIndex,
        expectedWord: w.expectedWordDisplay,
        heardWord: w.userWordDisplay,
        status: 'recognized',
        ...timingMeta,
      });
    } else if (w.status === 'missing_word') {
      if (reorderedExpectedIndices.has(idx)) {
        outOfOrderCount += 1;
        potentialDifferences.push({
          expectedWord: w.expectedWordDisplay,
          heardAs: 'في موضع آخر',
          note: `اختلاف في الترتيب: الكلمة «${w.expectedWordDisplay}» ذُكرت في غير موضعها.`,
        });
        wordOrderComparison.push({
          wordIndex: posIndex,
          expectedWord: w.expectedWordDisplay,
          heardWord: 'في غير موضعها',
          status: 'out_of_order',
          detailNote: `كلمة «${w.expectedWordDisplay}» جاءت متقدمة أو متأخرة عن ترتيبها`,
        });
        return;
      }

      const prevSpokenTiming = idx > 0 ? alignedTimings[idx - 1] : undefined;
      const nextSpokenTiming =
        idx + 1 < alignedTimings.length ? alignedTimings[idx + 1] : undefined;
      const adjacentHasLowConfidence =
        isLowConfidenceValue(prevSpokenTiming?.confidence) ||
        isLowConfidenceValue(nextSpokenTiming?.confidence);

      // Only treat missing interior words as audio uncertainty when audio/ASR genuinely flagged weak/noisy segment
      const isTrailingAfterLastSpoken = !diffResult.alignedWords
        .slice(idx + 1)
        .some((later) => later.status !== 'missing_word');

      const flaggedUncertain =
        uncertainHintSet.has(w.expectedWordDisplay) ||
        (!isTrailingAfterLastSpoken &&
          (adjacentHasLowConfidence ||
            hasAcousticUnclearSegment ||
            isAcousticVolumeWeak ||
            (audioClarity === 'moderate' &&
              (hasUnclearMarker || confidenceScore < 72))));

      if (flaggedUncertain) {
        unclearWords.push(w.expectedWordDisplay);
        wordOrderComparison.push({
          wordIndex: posIndex,
          expectedWord: w.expectedWordDisplay,
          heardWord: '',
          status: 'uncertain_audio',
          detailNote:
            'انخفاض وضوح الصوت أو درجة الثقة في هذا الموضع — أعد قراءتها دون خصم درجات',
        });
      } else {
        forgottenWords.push(w.expectedWordDisplay);
        wordOrderComparison.push({
          wordIndex: posIndex,
          expectedWord: w.expectedWordDisplay,
          heardWord: '',
          status: 'missing_forgotten',
          detailNote: 'كلمة ناقصة أو موضع نسيان محتمل حسب ترتيب النص',
        });
      }
    } else if (w.status === 'partial_error') {
      if (reorderedExpectedIndices.has(idx) && reorderedSpokenIndices.has(idx)) {
        outOfOrderCount += 1;
        potentialDifferences.push({
          expectedWord: w.expectedWordDisplay,
          heardAs: w.userWordDisplay,
          note: `تبديل في الترتيب: قُرئت «${w.userWordDisplay}» في موضع «${w.expectedWordDisplay}».`,
        });
        wordOrderComparison.push({
          wordIndex: posIndex,
          expectedWord: w.expectedWordDisplay,
          heardWord: w.userWordDisplay,
          status: 'out_of_order',
          detailNote: `تبديل موضع كلمة «${w.userWordDisplay}» مع «${w.expectedWordDisplay}»`,
          ...timingMeta,
        });
        return;
      }

      const wordHasLowConfidence = isLowConfidenceValue(tokenConf);
      const isMinorAsrAmbiguity =
        (audioClarity === 'moderate' || isAcousticVolumeWeak || hasAcousticUnclearSegment) &&
        confidenceScore < 75 &&
        w.charDetails.length <= 1;

      if (
        wordHasLowConfidence ||
        isMinorAsrAmbiguity ||
        uncertainHintSet.has(w.expectedWordDisplay)
      ) {
        unclearWords.push(w.expectedWordDisplay);
        wordOrderComparison.push({
          wordIndex: posIndex,
          expectedWord: w.expectedWordDisplay,
          heardWord: w.userWordDisplay,
          status: 'uncertain_audio',
          detailNote: wordHasLowConfidence
            ? `درجة ثقة التعرف على الصوت منخفضة (${Math.round((tokenConf ?? 0) * 100)}%) — يُسمح بإعادة القراءة ولا يُحسب خطأً`
            : 'اختلاف صوتي غير مؤكد بسبب جودة التسجيل (لم يُحسب خطأً)',
          ...timingMeta,
        });
      } else {
        const diffDesc =
          w.charDetails[0]?.summaryAr ||
          `المتوقع «${w.expectedWordDisplay}» والمسموع «${w.userWordDisplay}»`;
        potentialDifferences.push({
          expectedWord: w.expectedWordDisplay,
          heardAs: w.userWordDisplay,
          note: diffDesc,
        });
        wordOrderComparison.push({
          wordIndex: posIndex,
          expectedWord: w.expectedWordDisplay,
          heardWord: w.userWordDisplay,
          status: 'different',
          detailNote: diffDesc,
          ...timingMeta,
        });
      }
    } else if (w.status === 'extra_word') {
      if (reorderedSpokenIndices.has(idx)) {
        wordOrderComparison.push({
          wordIndex: wordOrderComparison.length + 1,
          expectedWord: '',
          heardWord: w.userWordDisplay,
          status: 'out_of_order',
          detailNote: `كلمة «${w.userWordDisplay}» ذُكرت خارج موضعها`,
          ...timingMeta,
        });
        return;
      }

      // Low-confidence extra token from noisy STT stream should not penalize user
      if (isLowConfidenceValue(tokenConf)) {
        unclearWords.push(w.userWordDisplay);
        wordOrderComparison.push({
          wordIndex: wordOrderComparison.length + 1,
          expectedWord: '',
          heardWord: w.userWordDisplay,
          status: 'uncertain_audio',
          detailNote: `كلمة غير مؤكدة الثقة (${Math.round((tokenConf ?? 0) * 100)}%) — لم تُحسب كلمة زائدة`,
          ...timingMeta,
        });
        return;
      }

      potentialDifferences.push({
        expectedWord: '—',
        heardAs: w.userWordDisplay,
        note: `كلمة زائدة سُمعت: «${w.userWordDisplay}»`,
      });
      wordOrderComparison.push({
        wordIndex: wordOrderComparison.length + 1,
        expectedWord: '',
        heardWord: w.userWordDisplay,
        status: 'extra',
        detailNote: 'كلمة زائدة عن الموضع المحدد',
        ...timingMeta,
      });
    }
  });

  const confirmedDenominator =
    recognizedWords.length + potentialDifferences.length + forgottenWords.length;

  const verifiedCoverage =
    diffResult.totalExpectedWords > 0
      ? recognizedWords.length / diffResult.totalExpectedWords
      : 0;

  if (
    confirmedDenominator === 0 ||
    (unclearWords.length > recognizedWords.length && verifiedCoverage < 0.5)
  ) {
    return {
      audioClarity: 'unclear',
      confidenceScore: Math.min(confidenceScore, 50),
      evaluationStatus: 'unclear_retry_needed',
      canFinalizeScore: false,
      sttProvider,
      confirmedErrorCount: 0,
      maxAllowedConfirmedErrors,
      pageDecision: 'uncertain_audio',
      subjectMode,
      matchedNarrationId: narration.id,
      matchedNarrationBook: narration.bookTitle,
      clarityNote:
        'نسبة الكلمات غير المؤكدة بسبب وضوح الصوت مرتفعة؛ لم تُخصم درجات عن الكلمات غير الواضحة. يرجى إعادة قراءة المقطع للتأكد.',
      transcribedText: cleanedTranscript || rawTranscript,
      recognizedWords,
      unclearWords,
      forgottenWords: [],
      potentialDifferences: [],
      wordOrderComparison,
      wordTimings: wordTimings && wordTimings.length > 0 ? wordTimings : undefined,
      memorizationScorePct: 0,
      memorizationSummary:
        'درجة وضوح الصوت لم تسمح بتأكيد أغلب الكلمات. أعد تسجيل المقطع بصوت أوضح أو أعد قراءة الكلمات المحددة.',
      tajweedSectionNote,
      readingTips: providedTips ?? [
        'اقرأ بسرعة متوسطة وبوضوح بالقرب من الميكروفون ثم أعد المحاولة.',
      ],
      tajweedInitialNotes: [],
    };
  }

  const wordPosLookup = narration.wordPosLookup;

  const formatPositionLabel = (
    oneBasedWordIdx: number
  ): {
    label: string;
    ayahNumber: number | null;
  } => {
    if (subjectMode === 'hadith') {
      return {
        label: `الكلمة رقم (${oneBasedWordIdx}) من الحديث`,
        ayahNumber: null,
      };
    }
    const mapped = wordPosLookup[oneBasedWordIdx - 1];
    if (mapped?.ayahNumber) {
      return {
        label: `الآية (${mapped.ayahNumber}) · الكلمة رقم (${mapped.wordInAyah})`,
        ayahNumber: mapped.ayahNumber,
      };
    }
    if (fromAyah === toAyah) {
      return {
        label: `الآية (${fromAyah}) · الكلمة رقم (${oneBasedWordIdx})`,
        ayahNumber: fromAyah,
      };
    }
    return {
      label: `الكلمة رقم (${oneBasedWordIdx}) في المقطع`,
      ayahNumber: null,
    };
  };

  const mistakesWithPositions: RecitationPositionItem[] = [];
  const forgottenWithPositions: RecitationPositionItem[] = [];
  let expectedCursor = 0;
  let lastReachedExpectedIdx = -1;
  let lastReachedExpectedWord = '';
  let lastReachedAyah: number | null = null;
  let totalExpectedItemsCount = 0;

  for (const item of wordOrderComparison) {
    if (item.status === 'extra' || (item.status === 'out_of_order' && !item.expectedWord)) {
      const approxPos = formatPositionLabel(Math.max(1, expectedCursor));
      mistakesWithPositions.push({
        positionLabel: `بعد ${approxPos.label}`,
        ayahNumber: approxPos.ayahNumber,
        wordIndex: item.wordIndex,
        expectedWord: item.status === 'out_of_order' ? '— (خارج الترتيب)' : '— (كلمة زائدة)',
        heardAs: item.heardWord,
        note: item.detailNote || `كلمة «${item.heardWord}»`,
      });
      continue;
    }

    if (item.status === 'uncertain_audio' && !item.expectedWord) {
      continue;
    }

    expectedCursor += 1;
    totalExpectedItemsCount += 1;
    const pos = formatPositionLabel(expectedCursor);

    if (
      item.status === 'recognized' ||
      item.status === 'different' ||
      item.status === 'uncertain_audio' ||
      item.status === 'out_of_order'
    ) {
      lastReachedExpectedIdx = totalExpectedItemsCount - 1;
      lastReachedExpectedWord = item.expectedWord;
      lastReachedAyah = pos.ayahNumber;
    }

    if (item.status === 'different' || item.status === 'out_of_order') {
      mistakesWithPositions.push({
        positionLabel: pos.label,
        ayahNumber: pos.ayahNumber,
        wordIndex: expectedCursor,
        expectedWord: item.expectedWord,
        heardAs: item.heardWord,
        note: item.detailNote,
      });
    } else if (item.status === 'missing_forgotten') {
      forgottenWithPositions.push({
        positionLabel: pos.label,
        ayahNumber: pos.ayahNumber,
        wordIndex: expectedCursor,
        expectedWord: item.expectedWord,
      });
    }
  }

  const reachedPassageEnd =
    totalExpectedItemsCount > 0 &&
    lastReachedExpectedIdx === totalExpectedItemsCount - 1;
  const completedPassage = reachedPassageEnd && forgottenWords.length === 0;
  const stoppedAtAyah =
    subjectMode === 'hadith'
      ? null
      : reachedPassageEnd
        ? toAyah
        : lastReachedAyah;
  const stoppedAtWord =
    lastReachedExpectedWord ||
    recognizedWords[recognizedWords.length - 1] ||
    '';

  const stoppedAtDescription = reachedPassageEnd
    ? subjectMode === 'hadith'
      ? 'وصلت إلى نهاية متن الحديث المطلوب.'
      : `وصلت إلى نهاية المقطع المطلوب (الآية ${toAyah}).`
    : lastReachedExpectedIdx >= 0
      ? subjectMode === 'hadith'
        ? `توقفت عند منتصف الحديث${stoppedAtWord ? ` عند كلمة «${stoppedAtWord}»` : ''} (الكلمة ${lastReachedExpectedIdx + 1} من ${totalExpectedItemsCount}) قبل نهاية الحديث.`
        : `توقفت عند ${
            stoppedAtAyah ? `الآية (${stoppedAtAyah})` : 'منتصف الصفحة'
          }${stoppedAtWord ? ` عند كلمة «${stoppedAtWord}»` : ''} (الكلمة ${lastReachedExpectedIdx + 1} من ${totalExpectedItemsCount}) قبل نهاية المقطع.`
      : subjectMode === 'hadith'
        ? 'لم يتم بلوغ موضع واضح من متن الحديث المطلوب.'
        : 'لم يتم بلوغ موضع واضح من المقطع المطلوب.';

  const memorizationScorePct = Math.round(
    (recognizedWords.length / confirmedDenominator) * 100
  );

  // Confirmed errors NEVER include unclear/low-confidence words (`uncertain_audio`)
  const confirmedErrorCount =
    forgottenWords.length + potentialDifferences.length;

  const isWithinTolerance =
    confirmedErrorCount <= maxAllowedConfirmedErrors &&
    recognizedWords.length > 0 &&
    reachedPassageEnd;

  const evaluationStatus: RecitationAnalysisReport['evaluationStatus'] =
    isWithinTolerance ? 'passed' : 'needs_review';

  const pageDecision: RecitationAnalysisReport['pageDecision'] =
    evaluationStatus === 'passed' ? 'approved' : 'retry_required';

  const memorizationSummary =
    evaluationStatus === 'passed'
      ? confirmedErrorCount > 0
        ? `تم قبول التسميع واعتماده (${confirmedErrorCount} ${confirmedErrorCount === 1 ? 'خطأ مؤكد' : 'أخطاء مؤكدة'} ضمن الحد المسموح 0–${maxAllowedConfirmedErrors})${
            unclearWords.length > 0
              ? `، مع استثناء ${unclearWords.length} كلمة لم يتضح صوتها من الخصم.`
              : '.'
          }`
        : unclearWords.length > 0
          ? `تم التسميع بنجاح (مع استثناء ${unclearWords.length} كلمة لم يتضح صوتها من الخصم).`
          : subjectMode === 'hadith' && narration.id !== 'primary'
            ? `تم التسميع بنجاح وفق رواية ${narration.bookTitle} الموثقة.`
            : 'تم التسميع بنجاح دون أخطاء مؤكدة.'
      : !reachedPassageEnd
        ? `توقفت قبل نهاية المقطع (${confirmedErrorCount} أخطاء/كلمات ناقصة). يرجى إتمام القراءة حتى النهاية.`
        : `رُصد ${confirmedErrorCount} أخطاء مؤكدة (${mistakesWithPositions.length} موضع اختلاف و${forgottenWithPositions.length} كلمة ناقصة) — الحد المسموح لاجتياز المقطع ${maxAllowedConfirmedErrors} أخطاء كحد أقصى؛ يرجى إعادة التسميع.`;

  const smartDefaultTips: string[] = [];
  if (evaluationStatus === 'passed') {
    smartDefaultTips.push(
      subjectMode === 'hadith'
        ? 'أحسنت! ثبت الحديث بمراجعته في أوقاته المجدولة وتذكّر ألفاظه كما وردت.'
        : confirmedErrorCount > 0
          ? 'قُبل المقطع وفق ضابط الحفظ — راجع مواضع الاختلاف اليسيرة المشار إليها قبل الانتقال.'
          : 'أحسنت! ثبت المقطع بقراءته متصلاً مرة أخرى في صلاتك أو وردك اليومي.'
    );
  } else {
    if (!reachedPassageEnd) {
      smartDefaultTips.push(
        subjectMode === 'hadith'
          ? 'ركز على ربط آخر جملة نطقتها بخاتمة الحديث لاستحضاره كاملاً.'
          : 'ركز على ربط نهاية قراءتك بما بعدها في المصحف لإتمام الصفحة حتى نهايتها.'
      );
    }
    if (forgottenWithPositions.length > 0 || mistakesWithPositions.length > 0) {
      smartDefaultTips.push(
        'راجع الكلمات المحددة ومواضعها في التقرير ثم أعد التسميع الصوتي مباشرة.'
      );
    }
  }

  return {
    audioClarity,
    confidenceScore,
    evaluationStatus,
    canFinalizeScore: true,
    sttProvider,
    confirmedErrorCount,
    maxAllowedConfirmedErrors,
    pageDecision,
    subjectMode,
    matchedNarrationId: narration.id,
    matchedNarrationBook: narration.bookTitle,
    clarityNote,
    transcribedText: cleanedTranscript || rawTranscript,
    recognizedWords,
    unclearWords,
    forgottenWords,
    potentialDifferences,
    wordOrderComparison,
    wordTimings: wordTimings && wordTimings.length > 0 ? wordTimings : undefined,
    memorizationScorePct,
    memorizationSummary,
    tajweedSectionNote,
    readingTips:
      providedTips && providedTips.length > 0 ? providedTips : smartDefaultTips,
    // Strictly never infer acoustic Tajweed rules from speech-to-text transcripts
    tajweedInitialNotes: [],
    completedPassage,
    reachedPassageEnd,
    stoppedAtAyah,
    stoppedAtWord,
    stoppedAtDescription,
    mistakesWithPositions,
    forgottenWithPositions,
  };
}

/**
 * Evaluates a recognized Arabic transcript against ONLY the target reference text
 * (identified by surah/ayah/page — never searching the full Quran).
 * Executes deterministically in ~1ms with zero Gemini or generative AI calls.
 */
export function evaluateTranscriptAgainstReference(
  input: EvaluateTranscriptInput
): RecitationAnalysisReport {
  const tCompareStart =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  const subjectMode = input.subjectMode === 'hadith' ? 'hadith' : 'quran';
  const maxAllowedConfirmedErrors =
    typeof input.maxAllowedConfirmedErrors === 'number' &&
    Number.isFinite(input.maxAllowedConfirmedErrors)
      ? Math.max(0, Math.floor(input.maxAllowedConfirmedErrors))
      : 0;

  const target =
    input.preparedTarget ??
    prepareReferenceEvaluationTarget({
      referenceText: input.referenceText,
      fromAyah: input.fromAyah,
      toAyah: input.toAyah,
      surahNumber: input.surahNumber,
      surahName: input.surahName,
      ayahBoundaries: input.ayahBoundaries,
      subjectMode,
      acceptableNarrations: input.acceptableNarrations,
    });

  const primaryNarration = target.narrations[0] ?? {
    id: 'primary',
    bookTitle: subjectMode === 'hadith' ? 'الرواية المعتمدة' : 'المصحف الشريف',
    referenceText: input.referenceText,
    normalizedCompareText:
      subjectMode === 'hadith'
        ? cleanHadithPunctuationForCompare(input.referenceText)
        : input.referenceText,
    expectedWordCount: countReferenceWords(input.referenceText),
    wordPosLookup: [],
  };

  const {
    cleaned: rawCleanedTranscript,
    hasUnclearMarker,
    isFullySilentOrUnclear,
  } = cleanTranscriptMarkers(input.rawTranscript);

  let effectiveWords = rawCleanedTranscript
    ? rawCleanedTranscript.split(/\s+/).filter(Boolean)
    : [];
  let effectiveWordTimings = Array.isArray(input.wordTimings)
    ? [...input.wordTimings]
    : undefined;

  const resolvedSurahNumber = input.surahNumber ?? target.surahNumber;
  const resolvedSurahName = input.surahName ?? target.surahName;
  const isTawbah = isSurahAlTawbah(resolvedSurahNumber, resolvedSurahName);

  // Strip optional Quranic opening Isti'adhah / closing Tasdiq if not part of the reference ayah text
  if (subjectMode === 'quran' && effectiveWords.length > 0) {
    const refWords = primaryNarration.normalizedCompareText
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const istiadhahCount = countLeadingIstiadhahTokens(effectiveWords);
    if (
      istiadhahCount > 0 &&
      countLeadingIstiadhahTokens(refWords) === 0
    ) {
      effectiveWords = effectiveWords.slice(istiadhahCount);
      if (effectiveWordTimings) {
        effectiveWordTimings = effectiveWordTimings.slice(istiadhahCount);
      }
    }

    const tasdiqCount = countTrailingTasdiqTokens(effectiveWords);
    if (
      tasdiqCount > 0 &&
      effectiveWords.length > tasdiqCount &&
      countTrailingTasdiqTokens(refWords) === 0
    ) {
      effectiveWords = effectiveWords.slice(0, -tasdiqCount);
      if (effectiveWordTimings && effectiveWordTimings.length >= tasdiqCount) {
        effectiveWordTimings = effectiveWordTimings.slice(0, -tasdiqCount);
      }
    }

    // Normalize STT orthographic variant "باسم الله الرحمن الرحيم" -> "بسم الله الرحمن الرحيم"
    for (let i = 0; i + 3 < effectiveWords.length; i++) {
      if (
        normalizeArabicForComparison(effectiveWords[i]) === 'باسم' &&
        startsWithBasmalahTokens(effectiveWords.slice(i, i + 4))
      ) {
        effectiveWords[i] = 'بسم';
      }
    }

    // If reference already starts with Basmalah (e.g. Al-Fatihah 1:1 or unstripped Surah opening)
    // and user recited opening Basmalah + reference in a non-Tawbah Surah, strip ONLY the extra opening Basmalah
    if (
      !isTawbah &&
      startsWithBasmalahText(primaryNarration.normalizedCompareText) &&
      effectiveWords.length >= 8 &&
      startsWithBasmalahTokens(effectiveWords.slice(0, 4)) &&
      startsWithBasmalahTokens(effectiveWords.slice(4, 8))
    ) {
      effectiveWords = effectiveWords.slice(4);
      if (effectiveWordTimings) {
        effectiveWordTimings = effectiveWordTimings.slice(4);
      }
    }
  }

  const cleanedTranscriptForComparison = effectiveWords.join(' ').trim();

  const shouldAcceptWrittenOrOpeningBasmalah =
    subjectMode === 'quran' &&
    !isTawbah &&
    !startsWithBasmalahText(primaryNarration.normalizedCompareText) &&
    startsWithBasmalahText(cleanedTranscriptForComparison);

  const effectivePrimaryNarration: PreparedNarrationEntry =
    shouldAcceptWrittenOrOpeningBasmalah
      ? {
          ...primaryNarration,
          normalizedCompareText:
            `${CANONICAL_UTHMANI_BASMALAH} ${primaryNarration.normalizedCompareText}`.trim(),
          expectedWordCount: primaryNarration.expectedWordCount + 4,
          wordPosLookup: [
            { ayahNumber: null, wordInAyah: 0 },
            { ayahNumber: null, wordInAyah: 0 },
            { ayahNumber: null, wordInAyah: 0 },
            { ayahNumber: null, wordInAyah: 0 },
            ...primaryNarration.wordPosLookup,
          ],
        }
      : primaryNarration;

  const audibleWordCount = effectiveWords.length;

  const expectedWordCount = effectivePrimaryNarration.expectedWordCount;

  // Derive aggregate confidence from per-word STT confidence scores when provided
  const validWordConfs = (effectiveWordTimings ?? [])
    .map((w) => w.confidence)
    .filter((c): c is number => typeof c === 'number' && Number.isFinite(c) && c > 0);
  const avgWordConfidencePct =
    validWordConfs.length > 0
      ? Math.round(
          (validWordConfs.reduce((a, b) => a + b, 0) / validWordConfs.length) *
            100
        )
      : null;
  const lowConfWordsCount = validWordConfs.filter(
    (c) => c < LOW_WORD_CONFIDENCE_THRESHOLD
  ).length;

  const audioClarity: 'clear' | 'moderate' | 'unclear' =
    input.audioClarity ??
    (input.streamDisconnectedPrematurely && audibleWordCount === 0
      ? 'unclear'
      : isFullySilentOrUnclear || audibleWordCount === 0
        ? 'unclear'
        : hasUnclearMarker ||
            input.hasAcousticUnclearSegment ||
            input.isAcousticVolumeWeak ||
            (avgWordConfidencePct !== null && avgWordConfidencePct < 55) ||
            (validWordConfs.length > 0 &&
              lowConfWordsCount > validWordConfs.length / 2)
          ? avgWordConfidencePct !== null && avgWordConfidencePct < 45
            ? 'unclear'
            : 'moderate'
          : 'clear');

  const defaultConfidence =
    avgWordConfidencePct !== null
      ? avgWordConfidencePct
      : audioClarity === 'clear'
        ? Math.min(
            97,
            Math.max(
              82,
              Math.round(
                80 +
                  (expectedWordCount > 0
                    ? Math.min(1, audibleWordCount / expectedWordCount) * 16
                    : 12)
              )
            )
          )
        : audioClarity === 'moderate'
          ? 68
          : 30;

  const confidenceScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        typeof input.confidenceScore === 'number'
          ? input.confidenceScore
          : defaultConfidence
      )
    )
  );

  const clarityNote =
    input.clarityNote?.trim() ||
    (input.streamDisconnectedPrematurely && audioClarity !== 'clear'
      ? 'انقطع الاتصال أثناء التعرف قبل اكتمال التقاط الصوت — لم تصدر نتيجة نهائية.'
      : input.isAcousticVolumeWeak && audioClarity !== 'clear'
        ? 'مستوى الصوت منخفض جداً — يرجى الاقتراب من الميكروفون وإعادة القراءة دون خصم درجات.'
        : audioClarity === 'clear'
          ? 'تم التعرف على الصوت وتحويله إلى نص ثم مطابقته برمجياً مع النص الموثق دون استخدام أي نموذج ذكاء اصطناعي توليدي.'
          : audioClarity === 'moderate'
            ? 'تم التعرف على القراءة مع وجود مواضع منخفضة الثقة أو غير واضحة صوتياً (لم تُحسب أخطاءً).'
            : 'الصوت غير واضح أو قصير جداً للاعتماد عليه في التقييم.');

  const uncertainHintSet = new Set(
    (input.uncertainSpokenHints ?? []).map((s) => s.trim()).filter(Boolean)
  );

  const tajweedSectionNote =
    subjectMode === 'hadith'
      ? 'تقييم حفظ الحديث فوري ودقيق ويقيس تطابق الألفاظ وترتيبها مع الرواية الموثقة دون خلط الروايات.'
      : 'فصل التقييم: يقيس هذا الفحص صحة الحفظ (مطابقة الكلمات والترتيب بدقة مع النص العثماني الموثق) فقط؛ ولا يقيّم التعرف على الصوت أحكام التجويد الصوتية كالمخارج والصفات والغنن والمدود.';

  // Guard: never emit false errors/scores if unclear, weak silent audio, or extremely low confidence
  const isAudioTooUnclear =
    audioClarity === 'unclear' ||
    confidenceScore < 50 ||
    audibleWordCount === 0 ||
    Boolean(input.streamDisconnectedPrematurely);

  if (isAudioTooUnclear) {
    const quickExpected = compareAyahWithCharacterDiff(
      '',
      effectivePrimaryNarration.normalizedCompareText
    ).alignedWords.map((w) => w.expectedWordDisplay);

    const uncertainItems: RecitationWordOrderItem[] = quickExpected.map(
      (ew, idx) => ({
        wordIndex: idx + 1,
        expectedWord: ew,
        heardWord: '',
        status: 'uncertain_audio',
        detailNote: 'لم يتضح الصوت في هذا الموضع — لا تُخصم درجات',
      })
    );

    const tCompareEnd =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    return {
      audioClarity: 'unclear',
      confidenceScore: Math.min(confidenceScore, 45),
      evaluationStatus: 'unclear_retry_needed',
      canFinalizeScore: false,
      sttProvider: input.sttProvider,
      confirmedErrorCount: 0,
      maxAllowedConfirmedErrors,
      pageDecision: 'uncertain_audio',
      subjectMode,
      matchedNarrationId: effectivePrimaryNarration.id,
      matchedNarrationBook: effectivePrimaryNarration.bookTitle,
      clarityNote: input.streamDisconnectedPrematurely
        ? 'انقطع البث الصوتي قبل إتمام التعرف الكامل؛ لم تصدر نتيجة نهائية ولن تُخصم أي درجات. يرجى التحقق من الاتصال وإعادة المحاولة.'
        : input.isAcousticVolumeWeak
          ? 'مستوى الصوت ضعيف جداً في الميكروفون، لذا لم تُحسب أي أخطاء. اقترب من الميكروفون وأعد التسميع بوضوح.'
          : 'التسجيل غير واضح بما يكفي أو لم تُلتقط كلمات مسموعة، لذا لم تصدر نتيجة نهائية ولن تُخصم أي درجات. يرجى إعادة التسميع بصوت واضح.',
      transcribedText:
        cleanedTranscriptForComparison || input.rawTranscript || 'لم يتضح نص مسموع',
      recognizedWords: [],
      unclearWords: quickExpected,
      forgottenWords: [],
      potentialDifferences: [],
      wordOrderComparison: uncertainItems,
      wordTimings:
        effectiveWordTimings && effectiveWordTimings.length > 0
          ? effectiveWordTimings
          : undefined,
      memorizationScorePct: 0,
      memorizationSummary: input.streamDisconnectedPrematurely
        ? 'تعذر استكمال التقييم بسبب انقطاع الاتصال أثناء التسجيل.'
        : 'تعذر التأكد من الكلمات بسبب ضعف أو عدم وضوح الصوت. أعد التسجيل دون خصم درجات.',
      tajweedSectionNote,
      readingTips:
        input.readingTips && input.readingTips.length > 0
          ? input.readingTips
          : [
              'تأكد من وضوح الصوت واقترابك من الميكروفون ثم أعد التسميع بهدوء.',
            ],
      tajweedInitialNotes: [],
      timingMetrics: {
        comparisonMs: Math.max(0, Math.round(tCompareEnd - tCompareStart)),
      },
    };
  }

  let bestReport = evaluateSingleNarrationReference({
    cleanedTranscript: cleanedTranscriptForComparison,
    rawTranscript: input.rawTranscript,
    narration: effectivePrimaryNarration,
    subjectMode,
    fromAyah: input.fromAyah,
    toAyah: input.toAyah,
    audioClarity,
    confidenceScore,
    clarityNote,
    hasUnclearMarker,
    hasAcousticUnclearSegment: Boolean(input.hasAcousticUnclearSegment),
    isAcousticVolumeWeak: Boolean(input.isAcousticVolumeWeak),
    uncertainHintSet,
    tajweedSectionNote,
    providedTips: input.readingTips,
    wordTimings: effectiveWordTimings,
    sttProvider: input.sttProvider,
    maxAllowedConfirmedErrors,
  });

  if (subjectMode === 'hadith' && target.narrations.length > 1) {
    for (let i = 1; i < target.narrations.length; i++) {
      const candidate = target.narrations[i];
      const candidateReport = evaluateSingleNarrationReference({
        cleanedTranscript: cleanedTranscriptForComparison,
        rawTranscript: input.rawTranscript,
        narration: candidate,
        subjectMode,
        fromAyah: input.fromAyah,
        toAyah: input.toAyah,
        audioClarity,
        confidenceScore,
        clarityNote,
        hasUnclearMarker,
        hasAcousticUnclearSegment: Boolean(input.hasAcousticUnclearSegment),
        isAcousticVolumeWeak: Boolean(input.isAcousticVolumeWeak),
        uncertainHintSet,
        tajweedSectionNote,
        providedTips: input.readingTips,
        wordTimings: input.wordTimings,
        sttProvider: input.sttProvider,
        maxAllowedConfirmedErrors,
      });

      const bestScore = bestReport.memorizationScorePct ?? 0;
      const candScore = candidateReport.memorizationScorePct ?? 0;
      if (
        (candidateReport.evaluationStatus === 'passed' &&
          bestReport.evaluationStatus !== 'passed') ||
        candScore > bestScore
      ) {
        bestReport = candidateReport;
      }
    }
  }

  const tCompareEnd =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    ...bestReport,
    timingMetrics: {
      ...(bestReport.timingMetrics ?? {}),
      comparisonMs: Math.max(0, Math.round(tCompareEnd - tCompareStart)),
    },
  };
}
