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
export * from './encourage';
/** Shown at the top of the home screen (owner decision 1 Jan 2027, requested by Omar). The only hadith in Rafiq. */
export const HOME_HADITH_AR = { text: 'قال رسول الله ﷺ: «خيركم من تعلّم القرآن وعلّمه»', source: 'رواه البخاري (٥٠٢٧)' };
/** Top of home (owner, 2 Jan 2027): one text a day, in turn. The ayah is drawn from the canonical text by reference, never typed here. */
export type HomeText = { kind: 'ayah'; surah: number; ayah: number } | { kind: 'hadith'; text: string; source: string };
export const HOME_TEXTS: readonly HomeText[] = [
  { kind: 'ayah', surah: 54, ayah: 17 },
  { kind: 'hadith', text: 'قال رسول الله ﷺ: «يُقال لصاحب القرآن: اقرأ وارتقِ ورتّل كما كنت ترتّل في الدنيا، فإنّ منزلتك عند آخر آية تقرؤها»', source: 'رواه أبو داود (١٤٦٤) والترمذي (٢٩١٤) وقال: حسن صحيح' },
  { kind: 'hadith', ...HOME_HADITH_AR },
];
/** Same text all day; the next one tomorrow. */
export function homeTextFor(isoDay: string): HomeText {
  const [y, m, d] = isoDay.split('-').map(Number);
  const days = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  return HOME_TEXTS[((days % HOME_TEXTS.length) + HOME_TEXTS.length) % HOME_TEXTS.length];
}
export * from './khatma';
export * from './memorizeCheck';
export * from './listening';
export * from './planForecast';
export * from './hijri';
export * from './recitationTracker';
/** Content sources shown in «عن رفيق» (one list for Android and web). Keep in step with docs/CONTENT-LICENSES.md. */
export const CONTENT_SOURCES_AR: readonly { what: string; source: string; license: string; url: string }[] = [
  { what: 'نص المصحف', source: 'رواية حفص، نص Tanzil العثماني (Uthmani 1.1)، حقوقه لمشروع Tanzil 2007-2026، منسوخ حرفيًا دون تعديل', license: 'CC BY 3.0 وشروط Tanzil', url: 'https://tanzil.net' },
  { what: 'ترقيم الصفحات', source: 'مصحف المدينة، طبعة مجمع الملك فهد 1421هـ (604 صفحات)، تخطيط Digital Khatt من QUL / Tarteel', license: 'CC BY 4.0', url: 'https://qul.tarteel.ai' },
  { what: 'الخط', source: 'Amiri Quran', license: 'SIL OFL 1.1', url: 'https://github.com/aliftype/amiri' },
  { what: 'علامات الوقف', source: 'نسخة Tanzil العثمانية بعلامات الوقف (الإصدار نفسه)، للعرض فقط', license: 'CC BY 3.0 وشروط Tanzil', url: 'https://tanzil.net' },
  { what: 'التفسير', source: 'المختصر في التفسير — مركز تفسير للدراسات القرآنية', license: 'CC BY 4.0', url: 'https://tafsir.net' },
  { what: 'التفسير', source: 'الوجيز في تفسير الكتاب العزيز، للواحدي (ت 468هـ)، من Quranic Universal Library', license: 'ملكية عامة', url: 'https://qul.tarteel.ai/resources/tafsir/al-wajiz-wahidi' },
  { what: 'عن السورة', source: 'بيانات السور ومقاصدها — مركز تفسير للدراسات القرآنية', license: 'CC BY 4.0', url: 'https://tafsir.net' },
  { what: 'الأحزاب والأرباع والسجدات', source: 'Quran Metadata — Tanzil.info', license: 'CC BY 3.0', url: 'https://tanzil.net/docs/quran_metadata' },
  { what: 'المتشابهات', source: 'Mutashabihat ul Quran وSimilar Ayah — QUL / Tarteel', license: 'CC BY 4.0', url: 'https://qul.tarteel.ai' },
];
export * from './similarity';
export * from './planChoice';
export * from './surprise';
export * from './appConfig';
export * from './playStore';
