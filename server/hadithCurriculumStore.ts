import fs from 'fs';
import path from 'path';
import type {
  HadithAlternateNarration,
  HadithBookId,
  HadithCurriculumItem,
  HadithCurriculumManifest,
  HadithLibraryRecord,
  HadithSourceReference,
  HadithVocabularyNote,
} from '../src/types.ts';
import {
  ensureHadithLibraryLoaded,
  stripArabicDiacritics,
} from './hadithLibraryStore.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data', 'hadith-library');
const CURRICULUM_CACHE_PATH = path.join(DATA_DIR, 'unified-curriculum-v1.json');

interface CachedCurriculumFile {
  sourceImportedAt: string;
  manifest: HadithCurriculumManifest;
  items: HadithCurriculumItem[];
}

interface LoadedCurriculumStore {
  sourceImportedAt: string;
  manifest: HadithCurriculumManifest;
  items: HadithCurriculumItem[];
  byUnifiedId: Map<string, HadithCurriculumItem>;
  bySourceRecordId: Map<string, HadithCurriculumItem>;
}

let cachedCurriculum: LoadedCurriculumStore | null = null;
let buildingPromise: Promise<LoadedCurriculumStore> | null = null;

/**
 * Curated classical Arabic Gharib al-Hadith glossary used strictly to explain
 * vocabulary in-place without fabricating hadiths or altering original texts.
 */
const GHARIB_HADITH_GLOSSARY: Array<{
  pattern: RegExp;
  term: string;
  meaning: string;
}> = [
  {
    pattern: /النيات|النية/,
    term: 'النِّيَّة',
    meaning: 'قصد القلب وتوجهه إلى العمل ابتغاء مرضاة الله تعالى.',
  },
  {
    pattern: /امري|امرئ/,
    term: 'امْرِئ',
    meaning: 'كل إنسان، والمراد: لكل عاملٍ ما قصده ونواه في عمله.',
  },
  {
    pattern: /هجرته/,
    term: 'الهِجْرَة',
    meaning: 'الانتقال من بلد إلى آخر أو هجر ما نهى الله عنه طاعةً لله ورسوله.',
  },
  {
    pattern: /الوحي/,
    term: 'الوَحْي',
    meaning: 'إعلام الله تعالى نبيَّه ﷺ بما أراد من الهدى والشريعة.',
  },
  {
    pattern: /صلصله الجرس|الصلصله/,
    term: 'صَلْصَلَة الجَرَس',
    meaning: 'صوتٌ شديد متتابعٌ يشبه رنين الحديد في وقعه، وهو أشد أحوال الوحي.',
  },
  {
    pattern: /فيفصم|فصم/,
    term: 'فُصِمَ عَنْهُ',
    meaning: 'انقطع وانجلى عنه الوحي بعد أن وعى ﷺ ما أُلقي إليه.',
  },
  {
    pattern: /شبهات|المشتبهات/,
    term: 'المُشْتَبِهَات',
    meaning: 'الأمور التي يلتبس حكمها على الناس أهي حلال أم حرام.',
  },
  {
    pattern: /استبرا/,
    term: 'اسْتَبْرَأَ',
    meaning: 'طلب البراءة لدينه وعِرضه بالابتعاد عن مواطن الشبهة.',
  },
  {
    pattern: /الحمي|حمي الله/,
    term: 'الحِمَى',
    meaning: 'الموضع المحظور الممنوع دخوله؛ وحِمى الله: محارمه.',
  },
  {
    pattern: /مضغه/,
    term: 'مُضْغَة',
    meaning: 'قطعة لحم صغيرة بقدر ما يُمضغ، والمراد بها القلب.',
  },
  {
    pattern: /فطره|الفطره/,
    term: 'الفِطْرَة',
    meaning: 'الخلقة السوية والتهيؤ الفطري لقبول الحق والإسلام.',
  },
  {
    pattern: /البر/,
    term: 'البِرّ',
    meaning: 'كلمة جامعة للخير كله، وحُسن الخلق وطاعة الله والصلة.',
  },
  {
    pattern: /الاثم/,
    term: 'الإِثْم',
    meaning: 'الذنب والمعصية وكل ما حاك في الصدر وكره الإنسان أن يطلع عليه الناس.',
  },
  {
    pattern: /النصيحه/,
    term: 'النَّصِيحَة',
    meaning: 'إخلاص القصد وإرادة الخير للمنصوح له.',
  },
  {
    pattern: /الحياء/,
    term: 'الحَيَاء',
    meaning: 'خُلقٌ يبعث على ترك القبيح واجتناب التقصير في حق ذي الحق.',
  },
  {
    pattern: /شعبه/,
    term: 'شُعْبَة',
    meaning: 'خَصلة أو طائفة وجزء من خصال الإيمان.',
  },
  {
    pattern: /الورع/,
    term: 'الوَرَع',
    meaning: 'ترك ما يريب العبد خشية الوقوع في الحرام.',
  },
  {
    pattern: /الغيبه/,
    term: 'الغِيبَة',
    meaning: 'ذكرك أخاك المسلم في غيبته بما يكره ولو كان فيه.',
  },
  {
    pattern: /النميمه/,
    term: 'النَّمِيمَة',
    meaning: 'نقل الكلام بين الناس على وجه الإفساد وإيقاع العداوة.',
  },
  {
    pattern: /الرفق/,
    term: 'الرِّفْق',
    meaning: 'اللين واللطف والأناة في القول والفعل والأخذ بالأسهل.',
  },
  {
    pattern: /شح|الشح/,
    term: 'الشُّحّ',
    meaning: 'شدة البخل مع الحرص والطمع ومنع الحقوق.',
  },
  {
    pattern: /الزهد/,
    term: 'الزُّهْد',
    meaning: 'ترك ما لا ينفع في الآخرة والاكتفاء بالكفاف مع تعلق القلب بالله.',
  },
  {
    pattern: /الغلول/,
    term: 'الغُلُول',
    meaning: 'الخيانة والأخذ من المغنم أو المال العام قبل قسمته.',
  },
  {
    pattern: /التقوي|تقوي/,
    term: 'التَّقْوَى',
    meaning: 'وقاية النفس من عذاب الله بفعل أوامره واجتناب نواهيه.',
  },
  {
    pattern: /الصدق|صادق/,
    term: 'الصِّدْق',
    meaning: 'مطابقة القول والعمل للحق والواقع في السر والعلن.',
  },
  {
    pattern: /صله الرحم|الرحم/,
    term: 'صِلَة الرَّحِم',
    meaning: 'الإحسان إلى الأقارب وتفقدهم بالزيارة والعون والكلمة الطيبة.',
  },
  {
    pattern: /الوضوء|يتوضا/,
    term: 'الوُضُوء',
    meaning: 'التطهر بالماء في أعضاء مخصوصة تعبداً لله قبل الصلاة.',
  },
  {
    pattern: /التيمم/,
    term: 'التَّيَمُّم',
    meaning: 'مسح الوجه واليدين بالتراب الطهور بدلاً من الماء عند العذر أو الفقد.',
  },
  {
    pattern: /الوتر/,
    term: 'الوِتْر',
    meaning: 'صلاة تُختم بها صلاة الليل بركعة مفردة أو أعداد فردية.',
  },
  {
    pattern: /الاعتكاف/,
    term: 'الاعْتِكَاف',
    meaning: 'لزوم المسجد لطاعة الله والتفرغ للعبادة والذكر.',
  },
];

export function cleanMatnForTesting(rawMatn: string): string {
  return (rawMatn || '')
    .replace(/[\u200E\u200F\u202A-\u202E]/g, '')
    .replace(/^[«"'`]+|[»"'`‏.،؛:\s]+$/g, '')
    .replace(/\s*‏\.‏\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeForDedupe(text: string): string {
  return stripArabicDiacritics(cleanMatnForTesting(text))
    .replace(/[^\u0621-\u064A0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:قال|فقال|انه|انها|ان|يا ايها الناس)\s+/g, '')
    .replace(/بالنيات/g, 'بالنيه')
    .replace(/بالنيه/g, 'بالنيه')
    .trim();
}

function isPureReferenceStub(fullText: string, matn: string): boolean {
  const cleanM = cleanMatnForTesting(matn);
  const norm = normalizeForDedupe(cleanM);
  const words = norm.split(/\s+/).filter(Boolean);
  if (words.length < 3) return true;
  if (
    words.length <= 7 &&
    /^(بمثله|مثله|نحوه|بنحوه|باسناده|بهذا الاسناد|نحو حديث|مثل حديث|بنحو حديث|في هذا|غير انه|وزاد|وفيه شيء|لا يذكر)/.test(
      norm
    )
  ) {
    return true;
  }

  // Strip the leading isnad prefix when inspecting whether there is an independent matn
  const fullNorm = stripArabicDiacritics(fullText)
    .replace(/[^\u0621-\u064A0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Check if the record contains a real standalone prophetic quotation (>= 24 chars inside quotes)
  const quoteMatches = cleanM.match(/["«]([^"»]+)["»]/g) || [];
  const hasLongQuote = quoteMatches.some(
    (q) => q.replace(/["«»\s]+/g, '').length >= 22
  );
  if (hasLongQuote && !/مثله الي قوله/.test(norm)) {
    return false;
  }

  // Strip chain prefix up to the final companion / prophetic marker to measure independent matn length
  const postChain = norm
    .replace(
      /^(?:.*?(?:عن النبي صلي الله عليه وسلم|عن رسول الله صلي الله عليه وسلم|الي النبي صلي الله عليه وسلم|يرفعه|رضي الله عنها?|رضي الله عنهما|رضي الله عنهم))\s+/,
      ''
    )
    .trim();
  const postWords = postChain.split(/\s+/).filter(Boolean);

  // Explicit reference-only endings without independent matn
  if (
    /(?:وساق الحديث(?: بقصته)?|ساق الحديث|فاقتص الحديث|واقتص الحديث|ذكرا الحديث|بهذا الاسناد مثله|باسناده مثله|بهذا الاسناد نحوه|نحوه بهذا|بمثله سواء|مثله سواء|مثله الي قوله.*)$/.test(
      norm
    ) &&
    (postWords.length <= 18 || words.length <= 45)
  ) {
    return true;
  }

  // Short post-chain body that only cites a prior hadith ("بمثله", "نحوه", "كنحو حديثهم", "غير أنه...")
  if (
    postWords.length <= 16 &&
    /^(?:بهذا الاسناد|باسناده|بمثله|مثله|بنحوه|نحوه|فذكر نحوه|فذكر مثله|فاقتص الحديث|وساق الحديث|كنحو حديث|نحو حديث|مثل حديث|غير ان|الا ان)/.test(
      postChain
    )
  ) {
    return true;
  }

  // Full chain that remained in matn ending directly in "بمثله" / "نحوه" / "بهذا الإسناد"
  if (
    /^(?:و?حدثن[اي]|و?اخبرن[اي]|انبان[اي])/.test(norm) &&
    words.length < 52 &&
    /(?:بهذا الاسناد|باسناده|بمثله|مثله|بنحوه|نحوه|فاقتص الحديث|وساق الحديث)(?:\s+(?:سواء|غير ان.*|الا انه.*|وزاد.*))?$/.test(
      norm
    )
  ) {
    return true;
  }

  if (
    /(?:كنحو حديثهم|نحو حديث|مثل حديث|بهذا الاسناد مثله|بهذا الاسناد نحوه)/.test(
      fullNorm
    ) &&
    words.length < 58 &&
    !hasLongQuote
  ) {
    return true;
  }

  return false;
}

function tokenizeDedupe(normText: string): string[] {
  return normText
    .split(/\s+/)
    .map((w) => w.replace(/^و(?=[ا-ي]{3,})/, '')) // ignore leading conjunctive و in cross-narration match
    .filter((w) => w.length >= 2);
}

function buildShingles(words: string[], size: number): Set<string> {
  const set = new Set<string>();
  if (words.length < size) {
    if (words.length >= 2) set.add(words.join(' '));
    return set;
  }
  for (let i = 0; i <= words.length - size; i++) {
    set.add(words.slice(i, i + size).join(' '));
  }
  return set;
}

function extractVocabularyAndSummary(record: HadithLibraryRecord): {
  briefMeaningSummary: string;
  vocabularyNotes: HadithVocabularyNote[];
} {
  const normFull = stripArabicDiacritics(record.fullArabicText);
  const vocabularyNotes: HadithVocabularyNote[] = [];

  for (const entry of GHARIB_HADITH_GLOSSARY) {
    if (entry.pattern.test(normFull)) {
      vocabularyNotes.push({ term: entry.term, meaning: entry.meaning });
      if (vocabularyNotes.length >= 5) break;
    }
  }

  const chapterClean = record.chapterName.trim();
  const topicsClean = record.topicCategories.join('، ');
  const narratorText =
    record.companionNarrator &&
    record.companionNarrator !== 'غير محدد في السند المقتضب'
      ? `عن ${record.companionNarrator}`
      : 'بسنده الموثق';

  const briefMeaningSummary =
    `حديث نبوي مرفوع يُروى ${narratorText} في «${chapterClean}» ضمن موضوعات (${topicsClean}). ` +
    `يُرشد المتعلم إلى تأمل ألفاظ المتن النبوي وفهم دلالته الشرعية قبل الانتقال إلى مرحلة الاختبار والحفظ.`;

  return { briefMeaningSummary, vocabularyNotes };
}

function toSourceRef(r: HadithLibraryRecord): HadithSourceReference {
  return {
    id: r.id,
    bookId: r.bookId,
    bookTitle: r.bookTitle,
    hadithNumber: r.hadithNumber,
    internationalNumber: r.internationalNumber,
    chapterName: r.chapterName,
    authenticityGrade: r.authenticityGrade,
    gradingScholar: r.gradingScholar,
    companionNarrator: r.companionNarrator,
    sourceUrl: r.sourceUrl,
  };
}

function toAlternateNarration(r: HadithLibraryRecord): HadithAlternateNarration {
  return {
    id: r.id,
    bookId: r.bookId,
    bookTitle: r.bookTitle,
    hadithNumber: r.hadithNumber,
    fullArabicText: r.fullArabicText,
    isnad: r.isnad,
    matn: r.matn,
    cleanMatn: cleanMatnForTesting(r.matn),
    companionNarrator: r.companionNarrator,
    authenticityGrade: r.authenticityGrade,
  };
}

async function buildUnifiedCurriculum(): Promise<LoadedCurriculumStore> {
  const store = await ensureHadithLibraryLoaded();

  // Order strictly: Bukhari (source order) -> Muslim (source order) -> Ibn Majah (sorted by hadithNumber so Muqaddimah 1..266 precedes 267+)
  const bukhariOrdered = store.byBook.bukhari;
  const muslimOrdered = store.byBook.muslim;
  const ibnmajahOrdered = [...store.byBook.ibnmajah].sort(
    (a, b) => a.hadithNumber - b.hadithNumber || a.id.localeCompare(b.id)
  );

  const orderedBooks: Array<{
    bookId: HadithBookId;
    records: HadithLibraryRecord[];
  }> = [
    { bookId: 'bukhari', records: bukhariOrdered },
    { bookId: 'muslim', records: muslimOrdered },
    { bookId: 'ibnmajah', records: ibnmajahOrdered },
  ];

  interface WorkingEntry {
    item: HadithCurriculumItem;
    exactNorm: string;
    shingles2: Set<string>;
    shingles3: Set<string>;
    wordCount: number;
    seenAltNorms: Set<string>;
  }

  const working: WorkingEntry[] = [];
  const exactMap = new Map<string, number>();
  const shingle3Bucket = new Map<string, number[]>();
  const shingle2Bucket = new Map<string, number[]>();

  let rawTotalPropheticCount = 0;
  let deduplicatedMergedCount = 0;
  const countsByBook: Record<HadithBookId, number> = {
    bukhari: 0,
    muslim: 0,
    ibnmajah: 0,
  };
  const lastWorkingByBook = new Map<HadithBookId, WorkingEntry>();
  const recordsById = new Map<string, HadithLibraryRecord>();
  for (const r of store.allRecords) {
    recordsById.set(r.id, r);
  }

  for (const group of orderedBooks) {
    for (const r of group.records) {
      if (r.recordClassification !== 'prophetic_hadith') continue;
      if (isPureReferenceStub(r.fullArabicText, r.matn)) {
        // Attach the reference chain onto the immediate preceding curriculum item from the same book
        const parentEntry = lastWorkingByBook.get(r.bookId);
        if (
          parentEntry &&
          !parentEntry.item.allSources.some((s) => s.id === r.id)
        ) {
          parentEntry.item.allSources.push(toSourceRef(r));
        }
        continue;
      }
      rawTotalPropheticCount++;

      const cleanMatn = cleanMatnForTesting(r.matn);
      const exactNorm = normalizeForDedupe(cleanMatn);
      const tokens = tokenizeDedupe(exactNorm);
      if (tokens.length < 3) continue;

      let matchedIdx: number | undefined = exactMap.get(exactNorm);

      if (matchedIdx === undefined) {
        const useSize3 = tokens.length >= 9;
        const shSet = buildShingles(tokens, useSize3 ? 3 : 2);
        const bucket = useSize3 ? shingle3Bucket : shingle2Bucket;
        const hits = new Map<number, number>();

        for (const sh of shSet) {
          const list = bucket.get(sh);
          if (!list) continue;
          for (const idx of list) {
            hits.set(idx, (hits.get(idx) ?? 0) + 1);
          }
        }

        let bestIdx = -1;
        let bestScore = 0;
        for (const [idx, count] of hits.entries()) {
          const cand = working[idx];
          const candSize = useSize3 ? cand.shingles3.size : cand.shingles2.size;
          if (candSize === 0) continue;
          const overlapMin = count / Math.min(shSet.size, candSize);
          const jaccard = count / (shSet.size + candSize - count);
          const minRequired = useSize3 ? 0.62 : 0.55;
          if (
            (overlapMin >= minRequired || jaccard >= 0.48) &&
            jaccard > bestScore
          ) {
            bestScore = jaccard;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0) {
          matchedIdx = bestIdx;
        }
      }

      if (matchedIdx !== undefined) {
        deduplicatedMergedCount++;
        const target = working[matchedIdx];
        // Always retain every verified reference source
        if (!target.item.allSources.some((s) => s.id === r.id)) {
          target.item.allSources.push(toSourceRef(r));
        }
        // Keep distinct verbatim alternate narrations (never blended!)
        if (
          !target.seenAltNorms.has(exactNorm) &&
          target.item.alternateNarrations.length < 8
        ) {
          target.seenAltNorms.add(exactNorm);
          target.item.alternateNarrations.push(toAlternateNarration(r));
        }
        lastWorkingByBook.set(r.bookId, target);
        continue;
      }

      const curriculumIndex = working.length + 1;
      const { briefMeaningSummary, vocabularyNotes } =
        extractVocabularyAndSummary(r);

      const item: HadithCurriculumItem = {
        curriculumIndex,
        unifiedId: r.id,
        primaryBookId: r.bookId,
        primaryBookTitle: r.bookTitle,
        hadithNumber: r.hadithNumber,
        internationalNumber: r.internationalNumber,
        chapterId: r.chapterId,
        chapterName: r.chapterName,
        companionNarrator: r.companionNarrator,
        authenticityGrade: r.authenticityGrade,
        gradingScholar: r.gradingScholar,
        topicCategories: r.topicCategories,
        sourceUrl: r.sourceUrl,
        fullArabicText: r.fullArabicText,
        isnad: r.isnad,
        matn: r.matn,
        cleanMatnForTest: cleanMatn,
        wordCount: cleanMatn.split(/\s+/).filter(Boolean).length,
        allSources: [toSourceRef(r)],
        alternateNarrations: [],
        briefMeaningSummary,
        vocabularyNotes,
      };

      const sh2 = buildShingles(tokens, 2);
      const sh3 = buildShingles(tokens, 3);
      const newIdx = working.length;

      const newEntry: WorkingEntry = {
        item,
        exactNorm,
        shingles2: sh2,
        shingles3: sh3,
        wordCount: tokens.length,
        seenAltNorms: new Set([exactNorm]),
      };
      working.push(newEntry);
      lastWorkingByBook.set(r.bookId, newEntry);

      exactMap.set(exactNorm, newIdx);
      for (const sh of sh2) {
        let list = shingle2Bucket.get(sh);
        if (!list) {
          list = [];
          shingle2Bucket.set(sh, list);
        }
        if (list.length < 120) list.push(newIdx);
      }
      for (const sh of sh3) {
        let list = shingle3Bucket.get(sh);
        if (!list) {
          list = [];
          shingle3Bucket.set(sh, list);
        }
        if (list.length < 120) list.push(newIdx);
      }

      countsByBook[r.bookId]++;
    }
  }

  // Upgrade abridged repetitions when a substantially fuller narration of the SAME hadith exists in the SAME book
  for (const entry of working) {
    const curItem = entry.item;
    const pTokens = new Set(tokenizeDedupe(normalizeForDedupe(curItem.cleanMatnForTest)));
    let bestAlt: HadithAlternateNarration | null = null;

    for (const alt of curItem.alternateNarrations) {
      if (alt.bookId !== curItem.primaryBookId) continue;
      if (
        alt.cleanMatn.length < curItem.cleanMatnForTest.length * 1.35 ||
        alt.cleanMatn.length - curItem.cleanMatnForTest.length < 45
      ) {
        continue;
      }
      const altTokenSet = new Set(tokenizeDedupe(normalizeForDedupe(alt.cleanMatn)));
      let shared = 0;
      for (const t of pTokens) {
        if (altTokenSet.has(t)) shared++;
      }
      const containment = pTokens.size > 0 ? shared / pTokens.size : 0;
      if (containment >= 0.6) {
        if (!bestAlt || alt.cleanMatn.length > bestAlt.cleanMatn.length) {
          bestAlt = alt;
        }
      }
    }

    if (bestAlt) {
      const fullRec = recordsById.get(bestAlt.id);
      if (fullRec) {
        const previousPrimaryAlt: HadithAlternateNarration = {
          id: curItem.unifiedId,
          bookId: curItem.primaryBookId,
          bookTitle: curItem.primaryBookTitle,
          hadithNumber: curItem.hadithNumber,
          fullArabicText: curItem.fullArabicText,
          isnad: curItem.isnad,
          matn: curItem.matn,
          cleanMatn: curItem.cleanMatnForTest,
          companionNarrator: curItem.companionNarrator,
          authenticityGrade: curItem.authenticityGrade,
        };
        const { briefMeaningSummary, vocabularyNotes } =
          extractVocabularyAndSummary(fullRec);
        const cleanFull = cleanMatnForTesting(fullRec.matn);
        curItem.unifiedId = fullRec.id;
        curItem.hadithNumber = fullRec.hadithNumber;
        curItem.internationalNumber = fullRec.internationalNumber;
        curItem.chapterId = fullRec.chapterId;
        curItem.chapterName = fullRec.chapterName;
        curItem.companionNarrator = fullRec.companionNarrator;
        curItem.sourceUrl = fullRec.sourceUrl;
        curItem.fullArabicText = fullRec.fullArabicText;
        curItem.isnad = fullRec.isnad;
        curItem.matn = fullRec.matn;
        curItem.cleanMatnForTest = cleanFull;
        curItem.wordCount = cleanFull.split(/\s+/).filter(Boolean).length;
        curItem.briefMeaningSummary = briefMeaningSummary;
        curItem.vocabularyNotes = vocabularyNotes;
        curItem.alternateNarrations = [
          previousPrimaryAlt,
          ...curItem.alternateNarrations.filter((a) => a.id !== bestAlt!.id),
        ];
      }
    }
  }

  const items = working.map((w) => w.item);
  const manifest: HadithCurriculumManifest = {
    totalUnifiedCount: items.length,
    countsByBook,
    rawTotalPropheticCount,
    deduplicatedMergedCount,
    builtAt: new Date().toISOString(),
  };

  try {
    const cachePayload: CachedCurriculumFile = {
      sourceImportedAt: store.manifest.importedAt,
      manifest,
      items,
    };
    fs.writeFileSync(CURRICULUM_CACHE_PATH, JSON.stringify(cachePayload));
  } catch {
    // Non-fatal if cache cannot be written
  }

  return indexLoadedCurriculum(store.manifest.importedAt, manifest, items);
}

function indexLoadedCurriculum(
  sourceImportedAt: string,
  manifest: HadithCurriculumManifest,
  items: HadithCurriculumItem[]
): LoadedCurriculumStore {
  const byUnifiedId = new Map<string, HadithCurriculumItem>();
  const bySourceRecordId = new Map<string, HadithCurriculumItem>();

  for (const item of items) {
    byUnifiedId.set(item.unifiedId, item);
    for (const src of item.allSources) {
      bySourceRecordId.set(src.id, item);
    }
  }

  return {
    sourceImportedAt,
    manifest,
    items,
    byUnifiedId,
    bySourceRecordId,
  };
}

export async function ensureHadithCurriculumLoaded(): Promise<LoadedCurriculumStore> {
  const baseStore = await ensureHadithLibraryLoaded();

  if (
    cachedCurriculum &&
    cachedCurriculum.sourceImportedAt === baseStore.manifest.importedAt
  ) {
    return cachedCurriculum;
  }

  if (fs.existsSync(CURRICULUM_CACHE_PATH)) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(CURRICULUM_CACHE_PATH, 'utf-8')
      ) as CachedCurriculumFile;
      if (
        parsed.sourceImportedAt === baseStore.manifest.importedAt &&
        Array.isArray(parsed.items) &&
        parsed.items.length > 0
      ) {
        cachedCurriculum = indexLoadedCurriculum(
          parsed.sourceImportedAt,
          parsed.manifest,
          parsed.items
        );
        return cachedCurriculum;
      }
    } catch {
      // Rebuild below if cache file corrupt
    }
  }

  if (!buildingPromise) {
    buildingPromise = buildUnifiedCurriculum()
      .then((res) => {
        cachedCurriculum = res;
        return res;
      })
      .finally(() => {
        buildingPromise = null;
      });
  }

  return buildingPromise;
}

export function invalidateHadithCurriculumCache(): void {
  cachedCurriculum = null;
}

export async function getHadithCurriculumMeta(): Promise<HadithCurriculumManifest> {
  const curr = await ensureHadithCurriculumLoaded();
  return curr.manifest;
}

export async function getCurriculumItemByIndex(
  index1Based: number
): Promise<{ manifest: HadithCurriculumManifest; item: HadithCurriculumItem | null }> {
  const curr = await ensureHadithCurriculumLoaded();
  const idx = Math.max(1, Math.min(curr.items.length, Math.floor(index1Based)));
  return {
    manifest: curr.manifest,
    item: curr.items[idx - 1] ?? null,
  };
}

export async function getCurriculumItemById(
  unifiedOrSourceId: string
): Promise<{ manifest: HadithCurriculumManifest; item: HadithCurriculumItem | null }> {
  const curr = await ensureHadithCurriculumLoaded();
  const item =
    curr.byUnifiedId.get(unifiedOrSourceId) ??
    curr.bySourceRecordId.get(unifiedOrSourceId) ??
    null;
  return {
    manifest: curr.manifest,
    item,
  };
}

export async function listCurriculumItems(params: {
  page?: number;
  pageSize?: number;
  book?: 'all' | HadithBookId;
  q?: string;
}): Promise<{
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: HadithCurriculumItem[];
}> {
  const curr = await ensureHadithCurriculumLoaded();
  const book = params.book ?? 'all';
  const qNorm = stripArabicDiacritics((params.q ?? '').trim());
  const qNum = /^\d+$/.test((params.q ?? '').trim())
    ? Number((params.q ?? '').trim())
    : null;

  let filtered = curr.items;
  if (book !== 'all') {
    filtered = filtered.filter((it) => it.primaryBookId === book);
  }
  if (qNorm) {
    filtered = filtered.filter((it) => {
      if (qNum !== null) {
        return (
          it.curriculumIndex === qNum ||
          it.hadithNumber === qNum ||
          it.allSources.some((s) => s.hadithNumber === qNum)
        );
      }
      const hay = stripArabicDiacritics(
        `${it.fullArabicText} ${it.chapterName} ${it.companionNarrator}`
      );
      return hay.includes(qNorm);
    });
  }

  const pageSize = Math.min(50, Math.max(5, Number(params.pageSize) || 20));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
  const start = (page - 1) * pageSize;

  return {
    total,
    page,
    pageSize,
    totalPages,
    items: filtered.slice(start, start + pageSize),
  };
}
