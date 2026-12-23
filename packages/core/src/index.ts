export * from './roles';
export * from './firebaseEnv';
export * from './review';
export * from './demo';
export { JUZ_BOUNDARIES, getJuzNumberForSurahAyah, getJuzRangeForPlan } from './quran/metadata';
export type { JuzBoundary } from './quran/metadata';
export { compareAyahWithCharacterDiff, isWordMatchingUthmaniWord, splitWordIntoDisplayClusters } from './quran/textDiff';
export type { QuranCharComparisonResult, AlignedWordComparison, WordDiffStatus } from './quran/textDiff';
export * from './memorization';
export * from './studentData';
export * from './quranIndex';
export * from './repo';
export * from './audio';
export * from './tajweed';
export * from './learnerSession';
export * from './accountDeletion';
export * from './atomicFileKV';
export * from './ayahRanges';
export * from './memorizedInventory';
export * from './exactWard';
export * from './exactWardLedger';
export * from './learnerQuiz';
export * from './reminders';
export * from './progressiveHide';
/** Shown in «عن رفيق» (requested by Omar in the 0.6.0 review, 20 Dec 2026). One place for Android and web. */
export const APP_DEDICATION_AR = ['صدقة جارية على روح إبراهيم مصطفى الحلو', 'صدقة جارية على روح محمد العريان عبد الستار'] as const;
export * from './khatma';
export * from './recitationTracker';
/** Content sources shown in «عن رفيق» (one list for Android and web). Keep in step with docs/CONTENT-LICENSES.md. */
export const CONTENT_SOURCES_AR: readonly { what: string; source: string; license: string; url: string }[] = [
  { what: 'نص المصحف', source: 'رواية حفص، النص العثماني لمجمع الملك فهد كما نشرته موسوعة القرآن الكريم (quranenc.com)، عبر حزمة quran-json. يُعرض دون تغيير، مع تحويل عرض موثّق لعلامات التنوين المفتوح فقط', license: 'CC BY-SA 4.0 (حسب الحزمة)', url: 'https://quranenc.com' },
  { what: 'ترقيم الصفحات', source: 'مصحف المدينة، طبعة مجمع الملك فهد 1421هـ (604 صفحات)، تخطيط Digital Khatt من QUL / Tarteel', license: 'CC BY 4.0', url: 'https://qul.tarteel.ai' },
  { what: 'الخط', source: 'Amiri Quran', license: 'SIL OFL 1.1', url: 'https://github.com/aliftype/amiri' },
];
