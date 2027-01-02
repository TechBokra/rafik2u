/**
 * Tajweed learning module — structure + DRAFT content.
 *
 * Governance (see docs/TAJWEED-CONTENT.md):
 *  - Every lesson carries a review record. Only lessons with status 'approved' (named, qualified reviewer
 *    and date) are visible to learners. Drafts are visible only in the admin portal for review.
 *  - Examples never copy or alter Quran text: they reference (surah, ayah) plus the word(s) to point at.
 *    The canonical text is shown unchanged; highlighting is a display-only overlay. A unit test checks
 *    that every example word really occurs in the referenced ayah of the verified text.
 *  - No automated tajweed assessment exists or is claimed.
 */
export type ReviewStatus = 'draft' | 'in-review' | 'approved';
export interface ContentReview { status: ReviewStatus; reviewer: string | null; qualification: string | null; reviewedOn: string | null; notes?: string }
export interface TajweedExample { surah: number; ayah: number; /** Word(s) as they appear (letters only are matched). */ words: string; noteAr: string }
export interface TajweedRule { id: string; nameAr: string; definitionAr: string; lettersAr?: string; examples: TajweedExample[] }
export interface TajweedLesson { id: string; order: number; titleAr: string; introAr: string; rules: TajweedRule[]; review: ContentReview }

const DRAFT: ContentReview = { status: 'draft', reviewer: null, qualification: null, reviewedOn: null, notes: 'مسودة أولية — تنتظر مراجعة معلم مؤهل مُجاز.' };

export const TAJWEED_LESSONS: readonly TajweedLesson[] = [
  {
    id: 'noon-sakinah', order: 1, titleAr: 'أحكام النون الساكنة والتنوين',
    introAr: 'للنون الساكنة والتنوين أربعة أحكام بحسب الحرف الذي يأتي بعدهما.',
    review: DRAFT,
    rules: [
      { id: 'izhar', nameAr: 'الإظهار الحلقي', definitionAr: 'تُنطق النون الساكنة أو التنوين واضحة من غير غنة زائدة إذا جاء بعدها حرف من حروف الحلق.', lettersAr: 'ء هـ ع ح غ خ',
        examples: [{ surah: 106, ayah: 4, words: 'من خوف', noteAr: 'نون ساكنة بعدها خاء.' }] },
      { id: 'idgham-ghunnah', nameAr: 'الإدغام بغنة', definitionAr: 'تُدغم النون الساكنة أو التنوين في الحرف التالي مع الغنة إذا كان من حروف «ينمو» وكانا في كلمتين.', lettersAr: 'ي ن م و',
        examples: [{ surah: 99, ayah: 7, words: 'فمن يعمل', noteAr: 'نون ساكنة بعدها ياء في كلمة أخرى.' }] },
      { id: 'idgham-no-ghunnah', nameAr: 'الإدغام بغير غنة', definitionAr: 'تُدغم النون الساكنة أو التنوين في اللام أو الراء من غير غنة.', lettersAr: 'ل ر',
        examples: [{ surah: 2, ayah: 5, words: 'من ربهم', noteAr: 'نون ساكنة بعدها راء.' }] },
      { id: 'iqlab', nameAr: 'الإقلاب', definitionAr: 'تُقلب النون الساكنة أو التنوين ميمًا مخفاة بغنة إذا جاء بعدها حرف الباء.', lettersAr: 'ب',
        examples: [{ surah: 104, ayah: 4, words: 'لينبذن', noteAr: 'نون ساكنة بعدها باء في كلمة واحدة.' }] },
      { id: 'ikhfa', nameAr: 'الإخفاء الحقيقي', definitionAr: 'تُنطق النون الساكنة أو التنوين بين الإظهار والإدغام مع الغنة عند بقية الحروف الخمسة عشر.',
        examples: [{ surah: 113, ayah: 2, words: 'من شر', noteAr: 'نون ساكنة بعدها شين.' }] },
    ],
  },
  {
    id: 'meem-sakinah', order: 2, titleAr: 'أحكام الميم الساكنة',
    introAr: 'للميم الساكنة ثلاثة أحكام بحسب الحرف الذي يليها.',
    review: DRAFT,
    rules: [
      { id: 'ikhfa-shafawi', nameAr: 'الإخفاء الشفوي', definitionAr: 'تُخفى الميم الساكنة مع الغنة إذا جاء بعدها حرف الباء.', lettersAr: 'ب',
        examples: [{ surah: 105, ayah: 4, words: 'ترميهم بحجارة', noteAr: 'ميم ساكنة بعدها باء.' }] },
      { id: 'idgham-shafawi', nameAr: 'إدغام المثلين الصغير', definitionAr: 'تُدغم الميم الساكنة في ميم بعدها مع الغنة.', lettersAr: 'م',
        examples: [{ surah: 2, ayah: 10, words: 'قلوبهم مرض', noteAr: 'ميم ساكنة بعدها ميم.' }] },
      { id: 'izhar-shafawi', nameAr: 'الإظهار الشفوي', definitionAr: 'تُظهر الميم الساكنة عند بقية الحروف، ويُعتنى بإظهارها عند الواو والفاء.',
        examples: [{ surah: 105, ayah: 1, words: 'ألم تر', noteAr: 'ميم ساكنة بعدها تاء.' }] },
    ],
  },
  {
    id: 'ghunnah-qalqalah', order: 3, titleAr: 'الغنة والقلقلة',
    introAr: 'الغنة صوت يخرج من الخيشوم، والقلقلة اضطراب الحرف الساكن حتى يُسمع له نبرة.',
    review: DRAFT,
    rules: [
      { id: 'ghunnah', nameAr: 'غنة النون والميم المشددتين', definitionAr: 'تُغنّ النون والميم المشددتان بمقدار حركتين.',
        examples: [{ surah: 108, ayah: 1, words: 'إنا', noteAr: 'نون مشددة.' }] },
      { id: 'qalqalah', nameAr: 'القلقلة', definitionAr: 'تكون في حروف «قطب جد» إذا كانت ساكنة، وتظهر أكثر عند الوقف.', lettersAr: 'ق ط ب ج د',
        examples: [
          { surah: 112, ayah: 1, words: 'أحد', noteAr: 'دال ساكنة عند الوقف.' },
          { surah: 111, ayah: 1, words: 'وتب', noteAr: 'باء ساكنة عند الوقف.' },
        ] },
    ],
  },
  {
    id: 'madd', order: 4, titleAr: 'المدود',
    introAr: 'المد إطالة الصوت بحرف المد. يختلف مقداره بحسب سببه (همز أو سكون).',
    review: DRAFT,
    rules: [
      { id: 'madd-muttasil', nameAr: 'المد المتصل', definitionAr: 'حرف مد بعده همز في الكلمة نفسها، ويُمد أربع أو خمس حركات.',
        examples: [{ surah: 110, ayah: 1, words: 'جاء', noteAr: 'ألف مد بعدها همزة في كلمة واحدة.' }] },
      { id: 'madd-munfasil', nameAr: 'المد المنفصل', definitionAr: 'حرف مد في آخر كلمة وهمز في أول الكلمة التالية.',
        examples: [{ surah: 108, ayah: 1, words: 'إنا أعطيناك', noteAr: 'ألف في آخر «إنا» وهمزة في أول «أعطيناك».' }] },
      { id: 'madd-lazim', nameAr: 'المد اللازم', definitionAr: 'حرف مد بعده سكون أصلي، ويُمد ست حركات.',
        examples: [{ surah: 1, ayah: 7, words: 'الضالين', noteAr: 'ألف مد بعدها لام مشددة.' }] },
      { id: 'madd-arid', nameAr: 'المد العارض للسكون', definitionAr: 'حرف مد بعده حرف سُكّن للوقف، ويجوز فيه حركتان أو أربع أو ست.',
        examples: [{ surah: 1, ayah: 3, words: 'الرحيم', noteAr: 'ياء مد بعدها ميم سُكّنت للوقف.' }] },
    ],
  },
];

/** Only approved lessons with a named reviewer and date may be shown to learners. */
export const isLearnerVisible = (l: TajweedLesson) =>
  l.review.status === 'approved' && !!l.review.reviewer && !!l.review.qualification && !!l.review.reviewedOn;
export const learnerVisibleLessons = () => TAJWEED_LESSONS.filter(isLearnerVisible);

export const REVIEW_STATUS_AR: Record<ReviewStatus, string> = { draft: 'مسودة — غير مراجَعة', 'in-review': 'قيد المراجعة', approved: 'مُعتمد' };

/**
 * Letters-only normalisation used to MATCH example words against the canonical text.
 * Display-only helper: never used to change what is shown (see docs/QURAN-TEXT-TRANSFORMS.md).
 */
export function lettersOnly(s: string): string {
  return s
    .replace(/\u0670/g, '\u0627')                          // superscript (dagger) alef reads as alef
    .replace(/[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF\u0640]/g, '') // marks, small signs, tatweel
    .replace(/[\u0671\u0622\u0623\u0625]/g, '\u0627')   // alef forms (wasla, madda, hamza)
    .replace(/[\u0649\u06CC]/g, '\u064A')                 // alef maqsura / Farsi yeh as yeh
    .replace(/\s+/g, ' ').trim();
}
