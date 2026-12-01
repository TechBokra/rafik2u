import type {
  HadithCurriculumItem,
  HadithGradingResult,
  HadithWordDiffDetail,
} from '../types.ts';
import {
  compareAyahWithCharacterDiff,
  isWordMatchingUthmaniWord,
} from './quranDiffEngine.ts';

const ARABIC_DIACRITICS_REGEX =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

const FUNCTION_WORDS = new Set([
  'في',
  'من',
  'إلى',
  'الى',
  'على',
  'عن',
  'مع',
  'بين',
  'عند',
  'ثم',
  'أو',
  'او',
  'و',
  'ف',
  'قد',
  'لقد',
  'كان',
  'كانت',
  'يكون',
  'هو',
  'هي',
  'هم',
  'هذا',
  'هذه',
  'ذلك',
  'تلك',
  'الذي',
  'التي',
  'الذين',
  'يا',
  'إن',
  'ان',
  'أن',
  'قال',
  'فقال',
  'قالت',
  'قالوا',
  'صلى',
  'الله',
  'عليه',
  'وسلم',
]);

const PIVOTAL_NEGATION_OR_LOGIC_WORDS = new Set([
  'لا',
  'لم',
  'لن',
  'ليس',
  'ليست',
  'ما',
  'إلا',
  'الا',
  'إنما',
  'انما',
  'كل',
  'بعض',
  'غير',
  'دون',
  'أو',
  'او',
]);

export function normalizeHadithTokenBasic(word: string): string {
  return (word || '')
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(/[.,،؛:!؟«»"'`()﴿﴾\-–—]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

export function cleanHadithPunctuationForCompare(text: string): string {
  return (text || '')
    .replace(/[\u200E\u200F\u202A-\u202E]/g, '')
    .replace(/[.,،؛:!؟«»"'`()﴿﴾\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isEssentialCoreWord(word: string): boolean {
  const norm = normalizeHadithTokenBasic(word);
  if (!norm) return false;
  if (PIVOTAL_NEGATION_OR_LOGIC_WORDS.has(norm)) return true;
  if (FUNCTION_WORDS.has(norm)) return false;
  return norm.length >= 3;
}

function gradeSingleNarrationText(
  userInput: string,
  expectedText: string,
  narrationId: string,
  narrationBook: string,
  minPassScore: number
): HadithGradingResult {
  const cleanUser = cleanHadithPunctuationForCompare(userInput);
  const cleanExpected = cleanHadithPunctuationForCompare(expectedText);

  const diff = compareAyahWithCharacterDiff(cleanUser, cleanExpected);

  // Detect out-of-order words: match unmatched expected words (missing or misaligned partial_error)
  // against unmatched written words (extra or misaligned partial_error) at a different position.
  const unmatchedExpectedEntries = diff.alignedWords
    .map((w, idx) => ({ w, idx }))
    .filter((x) => x.w.status === 'missing_word' || x.w.status === 'partial_error');
  const unmatchedWrittenEntries = diff.alignedWords
    .map((w, idx) => ({ w, idx }))
    .filter((x) => x.w.status === 'extra_word' || x.w.status === 'partial_error');

  const reorderedExpectedIndices = new Set<number>();
  const reorderedWrittenIndices = new Set<number>();

  for (const exp of unmatchedExpectedEntries) {
    for (const wrt of unmatchedWrittenEntries) {
      if (exp.idx === wrt.idx) continue; // same slot would have matched if identical
      if (reorderedWrittenIndices.has(wrt.idx)) continue;
      if (
        isWordMatchingUthmaniWord(
          wrt.w.userWordDisplay,
          exp.w.expectedWordDisplay,
          true
        )
      ) {
        reorderedExpectedIndices.add(exp.idx);
        reorderedWrittenIndices.add(wrt.idx);
        break;
      }
    }
  }

  const alignedWords: HadithWordDiffDetail[] = [];
  const missingWords: string[] = [];
  const extraWords: string[] = [];
  const substitutedWords: { expected: string; written: string; position: number }[] = [];
  const missingCoreWordsSet = new Set<string>();
  let matchedWordsCount = 0;
  let keyboardVariantCount = 0;
  const outOfOrderCount = reorderedExpectedIndices.size;

  diff.alignedWords.forEach((w, idx) => {
    const pos = w.wordIndex ?? idx + 1;
    if (w.status === 'correct') {
      matchedWordsCount++;
      alignedWords.push({
        expectedWord: w.expectedWordDisplay,
        userWord: w.userWordDisplay,
        position: pos,
        status: 'correct',
        note: 'مطابق',
      });
    } else if (w.status === 'keyboard_variant' || w.status === 'spacing_variant') {
      matchedWordsCount++;
      keyboardVariantCount++;
      alignedWords.push({
        expectedWord: w.expectedWordDisplay,
        userWord: w.userWordDisplay,
        position: pos,
        status: 'keyboard_variant',
        note: w.spacingNote ?? 'اختلاف همزة أو تاء مربوطة فقط (صحيح)',
      });
    } else if (w.status === 'missing_word') {
      if (reorderedExpectedIndices.has(idx)) {
        alignedWords.push({
          expectedWord: w.expectedWordDisplay,
          userWord: 'في موضع آخر',
          position: pos,
          status: 'out_of_order',
          note: `الكلمة «${w.expectedWordDisplay}» ذُكرت في غير موضعها`,
        });
      } else {
        missingWords.push(w.expectedWordDisplay);
        if (isEssentialCoreWord(w.expectedWordDisplay)) {
          missingCoreWordsSet.add(w.expectedWordDisplay);
        }
        alignedWords.push({
          expectedWord: w.expectedWordDisplay,
          userWord: '',
          position: pos,
          status: 'missing',
          note: `كلمة ناقصة: «${w.expectedWordDisplay}»`,
        });
      }
    } else if (w.status === 'extra_word') {
      if (reorderedWrittenIndices.has(idx)) {
        alignedWords.push({
          expectedWord: '',
          userWord: w.userWordDisplay,
          position: pos,
          status: 'out_of_order',
          note: `كلمة «${w.userWordDisplay}» خارج الترتيب`,
        });
      } else {
        extraWords.push(w.userWordDisplay);
        alignedWords.push({
          expectedWord: '',
          userWord: w.userWordDisplay,
          position: pos,
          status: 'extra',
          note: `كلمة زائدة: «${w.userWordDisplay}»`,
        });
      }
    } else {
      // partial_error (substitution, letter differences, or direct swap)
      if (reorderedExpectedIndices.has(idx) && reorderedWrittenIndices.has(idx)) {
        alignedWords.push({
          expectedWord: w.expectedWordDisplay,
          userWord: w.userWordDisplay,
          position: pos,
          status: 'out_of_order',
          note: `تبديل في الترتيب: كُتبت «${w.userWordDisplay}» في موضع «${w.expectedWordDisplay}»`,
        });
      } else {
        substitutedWords.push({
          expected: w.expectedWordDisplay,
          written: w.userWordDisplay,
          position: pos,
        });
        if (
          isEssentialCoreWord(w.expectedWordDisplay) &&
          !reorderedExpectedIndices.has(idx)
        ) {
          const expectedBase = normalizeHadithTokenBasic(w.expectedWordDisplay);
          const writtenBase = normalizeHadithTokenBasic(w.userWordDisplay);
          if (expectedBase !== writtenBase) {
            missingCoreWordsSet.add(w.expectedWordDisplay);
          }
        }
        const charNote =
          w.charDetails[0]?.summaryAr ??
          `اختلاف في الحروف: «${w.userWordDisplay}» بدلًا من «${w.expectedWordDisplay}»`;
        alignedWords.push({
          expectedWord: w.expectedWordDisplay,
          userWord: w.userWordDisplay,
          position: pos,
          status: 'substituted',
          note: charNote,
        });
      }
    }
  });

  const totalExpectedWords = Math.max(1, diff.totalExpectedWords);
  // Weighted score: matched = 1.0, out-of-order = 0.45 partial credit, extra words penalize mildly
  const penaltyForExtras = Math.min(25, extraWords.length * 4);
  const rawPct =
    ((matchedWordsCount + outOfOrderCount * 0.45) / totalExpectedWords) * 100 -
    penaltyForExtras;
  const scorePct = Math.max(0, Math.min(100, Math.round(rawPct)));

  const missingCoreWords = Array.from(missingCoreWordsSet);
  const hasCriticalNegationDrop = missingCoreWords.some((w) =>
    PIVOTAL_NEGATION_OR_LOGIC_WORDS.has(normalizeHadithTokenBasic(w))
  );

  // Strict mastery gate: score >= minPassScore AND no critical meaning negation dropped
  // and core omitted/substituted content words must not exceed threshold
  const allowedCoreMiss = totalExpectedWords >= 35 ? 1 : 0;
  const coreWordsBlocked =
    hasCriticalNegationDrop || missingCoreWords.length > allowedCoreMiss;

  const passed = scorePct >= minPassScore && !coreWordsBlocked;

  let summaryAr = '';
  if (passed) {
    if (scorePct === 100 && outOfOrderCount === 0) {
      summaryAr =
        'أحسنت! إجابة دقيقة ومطابقة للمتن النبوي الموثق بنسبة 100% (مع تجاهل فروق التشكيل وعلامات الترقيم).';
    } else {
      summaryAr = `اجتزت الاختبار بنسبة ${scorePct}% (${matchedWordsCount} من أصل ${totalExpectedWords} كلمة مطابقة).`;
    }
  } else if (coreWordsBlocked && scorePct >= minPassScore) {
    summaryAr = `النسبة ${scorePct}%، لكن سقطت أو تبدلت كلمات أساسية مؤثرة في المعنى (${missingCoreWords.slice(0, 4).join('، ')}). أعد التثبيت للوصول إلى الإتقان.`;
  } else if (cleanUser.length === 0) {
    summaryAr = 'لم تُكتب أي كلمات للمقارنة. استرجع الحديث من الذاكرة وحاول مجدداً.';
  } else {
    const parts: string[] = [`النتيجة ${scorePct}% (الحد المطلوب ${minPassScore}%).`];
    if (missingWords.length > 0) parts.push(`ناقص: ${missingWords.length} كلمة`);
    if (substitutedWords.length > 0) parts.push(`مبدّل: ${substitutedWords.length} كلمة`);
    if (extraWords.length > 0) parts.push(`زائد: ${extraWords.length} كلمة`);
    if (outOfOrderCount > 0) parts.push(`ترتيب: ${outOfOrderCount} كلمة`);
    summaryAr = parts.join(' · ');
  }

  return {
    scorePct,
    passed,
    matchedWordsCount,
    totalExpectedWords,
    missingWords,
    extraWords,
    substitutedWords,
    outOfOrderCount,
    missingCoreWords,
    keyboardVariantCount,
    alignedWords,
    matchedNarrationId: narrationId,
    matchedNarrationBook: narrationBook,
    summaryAr,
  };
}

/**
 * Evaluates a user's written Hadith answer strictly against the active narration,
 * or (only when explicitly enabled on full-hadith recall) against an exact unblended
 * verified alternate narration of the same unified hadith. Never mixes wording.
 */
export function evaluateHadithWrittenAnswer(params: {
  userInput: string;
  targetExpectedText: string;
  item?: HadithCurriculumItem;
  allowAlternateNarrations?: boolean;
  minPassScore?: number;
}): HadithGradingResult {
  const {
    userInput,
    targetExpectedText,
    item,
    allowAlternateNarrations = false,
    minPassScore = 90,
  } = params;

  const primaryResult = gradeSingleNarrationText(
    userInput,
    targetExpectedText,
    item?.unifiedId ?? 'custom',
    item?.primaryBookTitle ?? 'الرواية المعتمدة',
    minPassScore
  );

  if (
    !allowAlternateNarrations ||
    !item ||
    item.alternateNarrations.length === 0
  ) {
    return primaryResult;
  }

  // Evaluate each verified alternate narration independently — NEVER blending texts
  let bestResult = primaryResult;
  for (const alt of item.alternateNarrations) {
    if (!alt.cleanMatn) continue;
    const altRes = gradeSingleNarrationText(
      userInput,
      alt.cleanMatn,
      alt.id,
      alt.bookTitle,
      minPassScore
    );
    if (
      (altRes.passed && !bestResult.passed) ||
      altRes.scorePct > bestResult.scorePct
    ) {
      bestResult = altRes;
    }
  }

  return bestResult;
}
