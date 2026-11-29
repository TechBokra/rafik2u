import {
  TajweedLesson,
  TajweedPracticeItem,
  TajweedQuestionDifficulty,
  TajweedQuestionType,
  TajweedQuizQuestion,
} from '../types';

export type RawTajweedQuizQuestion = Omit<
  TajweedQuizQuestion,
  'lessonId' | 'topic' | 'questionType' | 'correctAnswerText' | 'gradingMethod' | 'difficulty'
> &
  Partial<
    Pick<
      TajweedQuizQuestion,
      'lessonId' | 'topic' | 'questionType' | 'correctAnswerText' | 'gradingMethod' | 'difficulty'
    >
  >;

export type RawTajweedLesson = Omit<TajweedLesson, 'quizQuestions'> & {
  quizQuestions: RawTajweedQuizQuestion[];
};

export interface TajweedLessonAuditedSupplement {
  applicationConditions: string;
  lessonSummary: string;
  extraPracticeItems?: TajweedPracticeItem[];
  reorderedPracticeFirst?: {
    id: string;
    options: string[];
    correctOption: string;
  };
  quizQuestions: TajweedQuizQuestion[];
}

export function makeAuditedQuizQuestion(params: {
  id: string;
  lessonId: string;
  topic: string;
  questionType: TajweedQuestionType;
  question: string;
  options: string[];
  correctIndex: number;
  difficulty: TajweedQuestionDifficulty;
  explanation: string;
}): TajweedQuizQuestion {
  const idx = Math.max(0, Math.min(params.options.length - 1, params.correctIndex));
  return {
    id: params.id,
    lessonId: params.lessonId,
    topic: params.topic,
    questionType: params.questionType,
    question: params.question,
    options: params.options,
    correctIndex: idx,
    correctAnswerText: params.options[idx],
    gradingMethod: 'exact_choice_index',
    difficulty: params.difficulty,
    explanation: params.explanation,
  };
}

export function applyAuditedSupplements(
  lessons: RawTajweedLesson[],
  supplements: Record<string, TajweedLessonAuditedSupplement>
): TajweedLesson[] {
  return lessons.map((lesson) => {
    const sup = supplements[lesson.id];
    if (!sup) {
      return {
        ...lesson,
        quizQuestions: lesson.quizQuestions.map((q) => {
          const safeIdx = Math.max(0, Math.min(q.options.length - 1, q.correctIndex));
          return {
            ...q,
            lessonId: q.lessonId ?? lesson.id,
            topic: q.topic ?? lesson.title,
            questionType: q.questionType ?? 'multiple_choice',
            correctIndex: safeIdx,
            correctAnswerText: q.correctAnswerText ?? q.options[safeIdx] ?? '',
            gradingMethod: q.gradingMethod ?? 'exact_choice_index',
            difficulty: q.difficulty ?? 'medium',
          };
        }),
      };
    }

    const basePractice = lesson.practiceItems.map((item) => {
      if (sup.reorderedPracticeFirst && item.id === sup.reorderedPracticeFirst.id) {
        return {
          ...item,
          options: sup.reorderedPracticeFirst.options,
          correctOption: sup.reorderedPracticeFirst.correctOption,
        };
      }
      return item;
    });

    const combinedPractice = [...basePractice, ...(sup.extraPracticeItems ?? [])];

    return {
      ...lesson,
      applicationConditions: sup.applicationConditions,
      lessonSummary: sup.lessonSummary,
      practiceItems: combinedPractice,
      quizQuestions: sup.quizQuestions,
    };
  });
}

export const TAJWEED_SUPPLEMENTS_PART_1: Record<
  string,
  TajweedLessonAuditedSupplement
> = {
  'taj-u1-def-importance': {
    applicationConditions:
      'يشترط في القراءة المجوَّدة إخراج كل حرف من مخرجه الصحيح، وإيفاؤه صفاته الذاتية اللازمة ومستحقاته العارضة عند التلاوة، مع التدرج باللطف دون تكلّف أو تعسّف ومراعاة ما تلقاه القارئ من المشايخ المتقنين.',
    lessonSummary:
      'التجويد التطبيقي واجب على قارئ القرآن لإقامة حروفه وحركاته كما أُنزلت، ويقوم على ركنين: إعطاء الحرف حقه (صفاته اللازمة) ومستحقه (الأحكام العارضة)، واللفظ في نظيره كمثله باللطف ودون تكلف.',
    reorderedPracticeFirst: {
      id: 'pr-u1-def-1',
      options: [
        'علامات الوقف في المصحف',
        'صفاته اللازمة التي لا تفارقه كالجهر والشدة',
        'المدود الفرعية فقط',
      ],
      correctOption: 'صفاته اللازمة التي لا تفارقه كالجهر والشدة',
    },
    extraPracticeItems: [
      {
        id: 'pr-u1-def-2',
        prompt: 'ما المقصود بقول ابن الجزري: «بِاللُّطْفِ فِي النُّطْقِ بِلَا تَعَسُّفِ»؟',
        targetToken: 'بِلَا تَعَسُّفِ',
        options: [
          'تمطيط الحركات والمبالغة في الغنة',
          'النطق السلس المنضبط بغير تكلف ولا تشدد مصطنع',
          'إسراع التلاوة وإسقاط المدود',
        ],
        correctOption: 'النطق السلس المنضبط بغير تكلف ولا تشدد مصطنع',
        feedbackText: 'أحسنت! التجويد كمال في الأداء لا تكلف فيه ولا تمطيط.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u1-def-1',
        lessonId: 'taj-u1-def-importance',
        topic: 'الحكم الشرعي للتجويد العملي',
        questionType: 'multiple_choice',
        question: 'ما الحكم الشرعي للتجويد العملي عند قراءة القرآن الكريم؟',
        options: [
          'مباح فقط للمتخصصين',
          'لازم متأكد لإقامة الحروف ومنع تغيير المعنى',
          'خاص بسور الفاتحة والإخلاص',
        ],
        correctIndex: 1,
        difficulty: 'easy',
        explanation:
          'نصّ ابن الجزري على أن الأخذ بالتجويد حتم لازم لإقامة القراءة السليمة كما أُنزلت.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u1-def-2',
        lessonId: 'taj-u1-def-importance',
        topic: 'التفريق بين حق الحرف ومستحقه',
        questionType: 'multiple_choice',
        question: 'أيّ العبارات التالية تصف «مستحق الحرف»؟',
        options: [
          'مخرجه الذي لا ينفك عنه',
          'رسم الكلمة في المصحف',
          'الأحكام العارضة الناشئة عن صفاته كالتفخيم والترقيق والإخفاء',
        ],
        correctIndex: 2,
        difficulty: 'medium',
        explanation:
          'مستحق الحرف هو ما يترتب على صفاته اللازمة كالترقيق للاستفال والتفخيم للاستعلاء.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u1-def-3',
        lessonId: 'taj-u1-def-importance',
        topic: 'شروط الأداء وضابط الترتيل',
        questionType: 'true_false',
        question:
          'صواب أم خطأ: دراسة علم التجويد النظري وقواعده فرض كفاية، بينما تطبيقه بقدر ما يصح به النطق واجب عيني على القارئ.',
        options: ['صواب', 'خطأ'],
        correctIndex: 0,
        difficulty: 'medium',
        explanation:
          'يتعين على كل قارئ إقامة الحروف والحركات في قراءته، أما حفظ القواعد والاصطلاحات النظرية ففرض كفاية.',
      }),
    ],
  },

  'taj-u1-lahn': {
    applicationConditions:
      'يُحكم على الخطأ بكونه لحناً جلياً إذا غيّر مبنى الكلمة أو حركة إعرابها سواء تغيّر المعنى أم لا، ويُحكم عليه باللحن الخفي إذا أخلّ بدقائق الصفات والأحكام (كالمد والغنة والقلقلة) مع بقاء الحرف وحركته سالمين.',
    lessonSummary:
      'اللحن في التلاوة نوعان: جلي ظاهر يخل باللفظ أو الإعراب ويأثم القارئ بتعمده أو التفريط فيه، وخفي يخل بكمال الأداء التجويدي ولا يدركه إلا المتقنون، والواجب تجنب النوعين.',
    reorderedPracticeFirst: {
      id: 'pr-u1-lahn-1',
      options: ['لحن خفي', 'لحن جلي', 'أداء صحيح'],
      correctOption: 'لحن جلي',
    },
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u1-lahn-1',
        lessonId: 'taj-u1-lahn',
        topic: 'أمثلة اللحن الجلي',
        questionType: 'example_analysis',
        question: 'أيّ الأمثلة الآتية يمثل اللحن الجلي؟',
        options: [
          'مد المنفصل ٣ حركات سهواً',
          'إبدال الصاد سيناً في «عَصَى» فتُقرأ «عَسَى»، أو ضم تاء «أَنْعَمْتَ»',
          'تقصير غنة الإخفاء قليلاً',
        ],
        correctIndex: 1,
        difficulty: 'medium',
        explanation:
          'إبدال حرف بآخر أو تغيير حركة إعرابية لحن جلي يدركه العامة والعلماء وقد يغير المعنى.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u1-lahn-2',
        lessonId: 'taj-u1-lahn',
        topic: 'تعريف اللحن الخفي',
        questionType: 'multiple_choice',
        question: 'بماذا يُعرف اللحن الخفي في علم التجويد؟',
        options: [
          'إسقاط آية كاملة أثناء التلاوة',
          'تحريك الحرف الساكن وتغيير الإعراب',
          'خطأ يطرأ على الألفاظ فيخل بكمال التلاوة التجويدية كترك الغنة أو إنقاص المد',
        ],
        correctIndex: 2,
        difficulty: 'easy',
        explanation:
          'سُمّي خفياً لاختصاص أهل العلم والتجويد بمعرفته، لأنه لا يخل ببنية الكلمة ولا إعرابها.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u1-lahn-3',
        lessonId: 'taj-u1-lahn',
        topic: 'التمييز التطبيقي بين نوعي اللحن',
        questionType: 'example_analysis',
        question:
          'قرأ شخص كلمة «أَحَدٌ» وقفاً من غير قلقلة للدال الساكنة مع بقاء الحروف والحركات صحيحة، فماذا يُعدّ ذلك؟',
        options: ['لحن خفي', 'لحن جلي', 'لا يُعدّ لحناً'],
        correctIndex: 0,
        difficulty: 'hard',
        explanation:
          'ترك قلقلة الدال عند الوقف خلل في صفة تجويدية لا يغيّر بنية الكلمة، فهو لحن خفي.',
      }),
    ],
  },

  'taj-u1-maratib': {
    applicationConditions:
      'يشترط في كل مرتبة من مراتب التلاوة الثلاث (التحقيق، التدوير، الحدر) استيفاء المخارج والصفات والغنن ومقادير المدود المتناسبة مع سرعة القراءة دون اختلاس حركة أو إدغام غير جائز.',
    lessonSummary:
      'مراتب القراءة الجائزة ثلاث: التحقيق للتعليم والتدبر بتؤدة، والتدوير بالتوسط، والحدر بالإسراع المنضبط مع حفظ جميع أحكام التجويد؛ والترتيل وصف جامع يشملها كلها.',
    reorderedPracticeFirst: {
      id: 'pr-u1-mar-1',
      options: ['الحدر السريع', 'التحقيق', 'القراءة الصامتة'],
      correctOption: 'التحقيق',
    },
    extraPracticeItems: [
      {
        id: 'pr-u1-mar-2',
        prompt: 'أي مرتبة يغلب استخدامها في مراجعة الحفظ اليومي مع التزام الأحكام؟',
        targetToken: 'مرتبة المراجعة',
        options: ['الترتيل الممطط', 'الحدر المنضبط', 'الهذرمة السريعة'],
        correctOption: 'الحدر المنضبط',
        feedbackText: 'صحيح! الحدر يساعد الحافظ على المراجعة السريعة مع المحافظة التامة على الأحكام.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u1-mar-1',
        lessonId: 'taj-u1-maratib',
        topic: 'ضابط مرتبة الحدر',
        questionType: 'multiple_choice',
        question: 'أيّ عبارة صحيحة حول مرتبة «الحدر»؟',
        options: [
          'إسراع يسقط الغنن والمدود',
          'إسراع في التلاوة مع المحافظة التامة على أحكام التجويد',
          'توقف بعد كل كلمة',
        ],
        correctIndex: 1,
        difficulty: 'easy',
        explanation:
          'الحدر سرعة منضبطة تحفظ جميع أحكام التجويد ومقادير الغنن والمدود.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u1-mar-2',
        lessonId: 'taj-u1-maratib',
        topic: 'الفرق بين التحقيق والتدوير',
        questionType: 'multiple_choice',
        question: 'أي المرتبتين تتوسط بين البطء التعليمي والإسراع في المراجعة؟',
        options: ['التحقيق', 'الهذرمة', 'التدوير'],
        correctIndex: 2,
        difficulty: 'medium',
        explanation:
          'التدوير هو التوسط بين التحقيق والحدر مع مراعاة جميع أحكام التجويد.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u1-mar-3',
        lessonId: 'taj-u1-maratib',
        topic: 'علاقة الترتيل بالمراتب الثلاث',
        questionType: 'true_false',
        question:
          'صواب أم خطأ: يصح الترتيل في مراتب التحقيق والتدوير والحدر متى أُديت الحروف بحقها مع التدبر.',
        options: ['صواب', 'خطأ'],
        correctIndex: 0,
        difficulty: 'medium',
        explanation:
          'نصّ ابن الجزري والمحققون على أن الترتيل يعم المراتب الثلاث إذا اجتمع فيها إتقان التجويد والتدبر.',
      }),
    ],
  },

  'taj-u1-istiadhah-basmalah': {
    applicationConditions:
      'يُشترط الإتيان بالاستعاذة عند الشروع في التلاوة سراً أو جهراً بحسب المقام، والإتيان بالبسملة عند ابتداء كل سورة ما عدا سورة التوبة، ومنع وصل آخر السورة بالبسملة ثم الوقف عليها بين السورتين.',
    lessonSummary:
      'للاستعاذة مع البسملة وأول السورة أربعة أوجه كلها جائزة، وللبسملة بين السورتين ثلاثة أوجه جائزة ووجه رابع ممتنع (وصل آخر السورة بالبسملة ثم الوقف عليها)، وتخلو أول سورة التوبة من البسملة.',
    reorderedPracticeFirst: {
      id: 'pr-u1-ist-1',
      options: [
        'قطع الجميع',
        'وصل الجميع',
        'وصل آخر السورة بالبسملة ثم الوقف عليها',
      ],
      correctOption: 'وصل آخر السورة بالبسملة ثم الوقف عليها',
    },
    extraPracticeItems: [
      {
        id: 'pr-u1-ist-2',
        prompt: 'ما الأوجه الجائزة عند الانتقال من آخر سورة الأنفال إلى أول سورة التوبة؟',
        targetToken: 'الأنفال ← التوبة',
        options: [
          'الإتيان بالبسملة وجوباً',
          'القطع أو السكت أو الوصل من غير بسملة',
          'الإدغام فقط',
        ],
        correctOption: 'القطع أو السكت أو الوصل من غير بسملة',
        feedbackText: 'صحيح! لأن سورة التوبة لا بسملة في أولها، فتُقرأ بين السورتين بالوقف أو السكت أو الوصل.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u1-ist-1',
        lessonId: 'taj-u1-istiadhah-basmalah',
        topic: 'حكم البسملة أول سورة التوبة',
        questionType: 'multiple_choice',
        question: 'ما حكم البسملة عند الابتداء بسورة التوبة؟',
        options: [
          'تُقرأ البسملة وجوباً',
          'يُسكت بعد البسملة',
          'يُؤتى بالاستعاذة فقط دون البسملة',
        ],
        correctIndex: 2,
        difficulty: 'easy',
        explanation:
          'أُنزلت سورة التوبة بغير بسملة في أولها فيُكتفى بالاستعاذة عند الابتداء بها.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u1-ist-2',
        lessonId: 'taj-u1-istiadhah-basmalah',
        topic: 'أوجه الجمع بين الاستعاذة والبسملة وأول السورة',
        questionType: 'multiple_choice',
        question: 'كم وجهاً جائزاً عند الابتداء بأول سورة (غير التوبة) مع الاستعاذة والبسملة؟',
        options: ['أربعة أوجه كلها جائزة', 'وجه واحد فقط', 'ثلاثة أوجه'],
        correctIndex: 0,
        difficulty: 'medium',
        explanation:
          'الأوجه الأربعة هي: قطع الجميع، قطع الأول ووصل الثاني بالثالث، وصل الأول بالثاني وقطع الثالث، ووصل الجميع.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u1-ist-3',
        lessonId: 'taj-u1-istiadhah-basmalah',
        topic: 'الوجه الممتنع بين السورتين',
        questionType: 'example_analysis',
        question: 'لماذا يمتنع وصل آخر سورة الإخلاص بالبسملة ثم الوقف عليها قبل بدء الفلق؟',
        options: [
          'لأن ذلك يطيل زمن التلاوة',
          'لئلا يُتوهم أن البسملة آية من آخر السورة السابقة مع أنها جُعلت لأوائل السور',
          'لأن البسملة ليست من القرآن في الفاتحة',
        ],
        correctIndex: 1,
        difficulty: 'hard',
        explanation:
          'البسملة شُرعت لفواتح السور لا لخواتيمها، فالوصل بها ثم الوقف يوهم كونها من آخر السورة السابقة.',
      }),
    ],
  },

  'taj-u2-general-jawf-halq': {
    applicationConditions:
      'يشترط لخروج حروف المد من الجوف أن تكون ساكنة ومجانسة لحركة ما قبلها (فتح قبل الألف، ضم قبل الواو، كسر قبل الياء)، ويُشترط لضبط مخارج الحلق عدم المبالغة في الضغط أو إمالة الهاء أو العين إلى غير مخرجها.',
    lessonSummary:
      'تتوزع الحروف العربية عند ابن الجزري على ٥ مخارج عامة و١٧ مخرجاً خاصاً؛ أولها الجوف (مخرج مقدّر لحروف المد الثلاثة)، وثانيها الحلق وفيه ٣ مخارج خاصة لستة حروف (ء هـ، ع ح، غ خ).',
    reorderedPracticeFirst: {
      id: 'pr-u2-jh-1',
      options: ['وسط الحلق', 'أقصى الحلق', 'أدنى الحلق'],
      correctOption: 'وسط الحلق',
    },
    extraPracticeItems: [
      {
        id: 'pr-u2-jh-2',
        prompt: 'أي الحروف تخرج من مخرج «الجوف» المقدَّر؟',
        targetToken: 'نُوحِيهَا',
        options: [
          'حروف المد الثلاثة الساكنة المجانس لها ما قبلها (ا، و، ي)',
          'الهمزة والهاء والعين',
          'الواو والياء المفتوح ما قبلهما',
        ],
        correctOption: 'حروف المد الثلاثة الساكنة المجانس لها ما قبلها (ا، و، ي)',
        feedbackText: 'صحيح! «فَأَلِفُ الْجَوْفِ وَأُخْتَاهَا وَهِي حُرُوفُ مَدٍّ لِلْهَوَاءِ تَنْتَهِي».',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u2-jh-1',
        lessonId: 'taj-u2-general-jawf-halq',
        topic: 'عدد المخارج الخاصة في الجزرية',
        questionType: 'multiple_choice',
        question: 'كم عدد المخارج الخاصة للحروف عند الإمام ابن الجزري؟',
        options: ['١٤ مخرجاً', '١٧ مخرجاً', '٢٨ مخرجاً'],
        correctIndex: 1,
        difficulty: 'easy',
        explanation: 'قول الناظم: «مَخَارِجُ الحُرُوفِ سَبْعَةَ عَشَرْ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u2-jh-2',
        lessonId: 'taj-u2-general-jawf-halq',
        topic: 'أقسام مخرج الحلق',
        questionType: 'multiple_choice',
        question: 'أيّ الحروف التالية يخرج من أدنى الحلق (أقربه إلى الفم)؟',
        options: ['العين والحاء', 'الهمزة والهاء', 'الغين والخاء'],
        correctIndex: 2,
        difficulty: 'medium',
        explanation: 'أدنى الحلق مخرج الغين والخاء، ووسطه للعين والحاء، وأقصاه للهمزة والهاء.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u2-jh-3',
        lessonId: 'taj-u2-general-jawf-halq',
        topic: 'تحليل مخرجي الجوف والحلق في الفاتحة',
        questionType: 'example_analysis',
        question: 'في قوله تعالى «ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ»، من أين يخرج حرفا الحاء والعين؟',
        options: [
          'من وسط الحلق',
          'من الجوف',
          'من أقصى اللسان',
        ],
        correctIndex: 0,
        difficulty: 'medium',
        explanation: 'الحاء في «ٱلْحَمْدُ» والعين في «ٱلْعَٰلَمِينَ» كلاهما من وسط الحلق.',
      }),
    ],
  },

  'taj-u2-lisan': {
    applicationConditions:
      'يشترط لضبط مخارج اللسان العشرة التمييز الدقيق بين أقصى اللسان (القاف والكاف)، ووسطه، وحافتيه (الضاد دون إخراج الطرف)، وطرفه مع لثة الأسنان أو أصول الثنايا أو أطرافها.',
    lessonSummary:
      'يحتوي اللسان على عشرة مخارج خاصة تخرج منها ثمانية عشر حرفاً؛ تبدأ من أقصاه (ق ثم ك)، فوسطه (ج ش ي)، فحافته (ض ثم ل)، فطرفه (ن، ر، ط د ت، ص ز س، ظ ذ ث).',
    reorderedPracticeFirst: {
      id: 'pr-u2-lis-1',
      options: ['وسط اللسان', 'أقصى اللسان', 'حافة اللسان'],
      correctOption: 'وسط اللسان',
    },
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u2-lis-1',
        lessonId: 'taj-u2-lisan',
        topic: 'عدد مخارج اللسان الخاصة',
        questionType: 'multiple_choice',
        question: 'كم مخرجاً خاصاً يتفرع من مخرج اللسان العام؟',
        options: ['٥ مخارج', '١٠ مخارج', '٣ مخارج'],
        correctIndex: 1,
        difficulty: 'easy',
        explanation: 'يتوزع اللسان على ١٠ مخارج خاصة لـ ١٨ حرفاً.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u2-lis-2',
        lessonId: 'taj-u2-lisan',
        topic: 'مخرج الضاد من حافة اللسان',
        questionType: 'multiple_choice',
        question: 'أيّ الحروف يخرج من حافة اللسان مع ما يليها من الأضراس العليا؟',
        options: ['الطاء', 'القاف', 'الضاد'],
        correctIndex: 2,
        difficulty: 'medium',
        explanation:
          'حرف الضاد يخرج من إحدى حافتي اللسان أو كلتيهما مع الأضراس العليا.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u2-lis-3',
        lessonId: 'taj-u2-lisan',
        topic: 'تحليل مخارج اللسان في الآية',
        questionType: 'example_analysis',
        question: 'في قوله تعالى «ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ»، إلى أي مجموعة مخرجية تنتمي الطاء والتاء؟',
        options: [
          'الحروف النطعية (ظهر طرف اللسان مع أصول الثنايا العليا)',
          'أقصى اللسان',
          'الحروف اللثوية',
        ],
        correctIndex: 0,
        difficulty: 'hard',
        explanation:
          'الطاء والدال والتاء تخرج من ظهر طرف اللسان مع أصول الثنايا العليا وتُسمى الحروف النطعية.',
      }),
    ],
  },

  'taj-u2-shafatan-khayshum': {
    applicationConditions:
      'يشترط في الشفتين إبعاد الثنايا عن الفاء دون كزّ، وعدم كتم الواو غير المدية، ولطافة الانطباق في الباء والميم؛ وفي الخيشوم خلوص صوت الغنة من الأنف عند النون والميم.',
    lessonSummary:
      'للشفتين مخرجان خاصان لأربعة أحرف: الفاء من بطن الشفة السفلى وأطراف الثنايا العليا، والواو والباء والميم من بين الشفتين؛ وللخيشوم مخرج واحد لصوت الغنة؛ وتُعرف المخارج عملياً بتسكين الحرف بعد همزة.',
    reorderedPracticeFirst: {
      id: 'pr-u2-sh-1',
      options: ['الفاء والنون والراء', 'الواو والباء والميم', 'العين والحاء والهاء'],
      correctOption: 'الواو والباء والميم',
    },
    extraPracticeItems: [
      {
        id: 'pr-u2-sh-2',
        prompt: 'من أين يخرج صوت الغنة المصاحب للنون والميم؟',
        targetToken: 'إِنَّا',
        options: ['من الجوف', 'من طرف اللسان', 'من الخيشوم (أعلى التجويف الأنفي)'],
        correctOption: 'من الخيشوم (أعلى التجويف الأنفي)',
        feedbackText: 'صحيح! «وَغُنَّةٌ مَخْرَجُهَا الْخَيْشُومُ».',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u2-sh-1',
        lessonId: 'taj-u2-shafatan-khayshum',
        topic: 'طريقة اختبار المخرج عملياً',
        questionType: 'multiple_choice',
        question: 'كيف تتدرب عملياً على معرفة مخرج أي حرف محقق؟',
        options: [
          'بمدّه ست حركات دائماً',
          'بتسكين الحرف وإدخال همزة وصل قبله والإنصات لموضع انقطاع الصوت',
          'بتحريكه بالضم دائماً',
        ],
        correctIndex: 1,
        difficulty: 'easy',
        explanation:
          'تسكين الحرف مع همزة قبله (أَفْ، أَبْ، أَتْ) يوضح موضع تصادم طرفي المخرج بدقة.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u2-sh-2',
        lessonId: 'taj-u2-shafatan-khayshum',
        topic: 'مخرج الفاء في الجزرية',
        questionType: 'multiple_choice',
        question: 'ما المخرج الخاص لحرف الفاء كما نص عليه ابن الجزري؟',
        options: [
          'باطن الشفة السفلى مع أطراف الثنايا العليا',
          'بين الشفتين بانطباق تام',
          'أطراف الثنايا السفلى فقط',
        ],
        correctIndex: 0,
        difficulty: 'medium',
        explanation: 'قال الناظم: «وَمِنْ بَطْنِ الشَّفَهْ فَالْفَا مَعَ اطْرَافِ الثَّنَايَا الْمُشْرِفَهْ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u2-sh-3',
        lessonId: 'taj-u2-shafatan-khayshum',
        topic: 'تمييز الواو الشفوية من الواو الجوفية',
        questionType: 'example_analysis',
        question: 'ما مخرج الواو في كلمة «يَوْمِ» (المفتوح ما قبلها) بخلاف الواو المدية في «نُوحِيهَا»؟',
        options: [
          'الجوف',
          'أقصى اللسان',
          'من بين الشفتين بانضمامهما (مخرج محقق)',
        ],
        correctIndex: 2,
        difficulty: 'hard',
        explanation:
          'الواو غير المدية (المتحركة أو اللينة الساكنة بعد فتح) تخرج من بين الشفتين، أما المدية المسبوقة بضم فمن الجوف.',
      }),
    ],
  },

  'taj-u3-opposite-1': {
    applicationConditions:
      'يشترط أن يتصف كل حرف عربي بإحدى صفتي النفس (همس أو جهر) وبإحدى صفات الصوت الثلاث (شدة أو توسط أو رخاوة)؛ وتتجلى هذه الصفات بوضوح أكبر عند سكون الحرف.',
    lessonSummary:
      'صفات النفس: الهمس (فحثه شخص سكت) وضده الجهر؛ وصفات جريان الصوت: الشدة (أجد قط بكت)، وبينها التوسط (لن عمر)، وضدها الرخاوة في بقية الحروف.',
    reorderedPracticeFirst: {
      id: 'pr-u3-op1-1',
      options: ['الهمس', 'التوسط (البينية)', 'الاستعلاء'],
      correctOption: 'التوسط (البينية)',
    },
    extraPracticeItems: [
      {
        id: 'pr-u3-op1-2',
        prompt: 'أي الحروف تتصف بانحباس النفس وجريان الصوت معاً (مجهور رخو)؟',
        targetToken: 'ٱلذَّالِ',
        options: [
          'الذال والزاي والغين',
          'التاء والكاف والسين',
          'الهمزة والقاف والطاء',
        ],
        correctOption: 'الذال والزاي والغين',
        feedbackText: 'صحيح! ليست من «فحثه شخص سكت» فهي مجهورة، وليست من «أجد قط بكت» ولا «لن عمر» فهي رخوة.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u3-op1-1',
        lessonId: 'taj-u3-opposite-1',
        topic: 'حروف الشدة',
        questionType: 'multiple_choice',
        question: 'ما حروف الشدة التي ينحبس الصوت عند النطق بها؟',
        options: ['فحثه شخص سكت', 'أجد قط بكت', 'يرملون'],
        correctIndex: 1,
        difficulty: 'easy',
        explanation: 'حروف الشدة ثمانية مجموعة في «أجد قط بكت».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u3-op1-2',
        lessonId: 'taj-u3-opposite-1',
        topic: 'حروف الهمس',
        questionType: 'multiple_choice',
        question: 'أيّ الكلمات الآتية تجمع حروف الهمس العشرة التي يجري معها النفس؟',
        options: ['خص ضغط قظ', 'لن عمر', 'فحثه شخص سكت'],
        correctIndex: 2,
        difficulty: 'medium',
        explanation: '«مَهْمُوسُهَا فَحَثَّهُ شَخْصٌ سَكَتْ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u3-op1-3',
        lessonId: 'taj-u3-opposite-1',
        topic: 'تطبيق صفات الحرف في الآية',
        questionType: 'example_analysis',
        question: 'في قوله تعالى «نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ»، ما صفة حرف العين من حيث جريان الصوت؟',
        options: ['التوسط (البينية)', 'الشدة التامة', 'الهمس'],
        correctIndex: 0,
        difficulty: 'medium',
        explanation: 'العين من حروف «لِنْ عُمَرْ» الخمسة التي يجري فيها الصوت جرياناً جزئياً.',
      }),
    ],
  },

  'taj-u3-opposite-2': {
    applicationConditions:
      'يشترط في حروف الاستعلاء السبع رفع أقصى اللسان نحو الحنك الأعلى؛ ويزيد في حروف الإطباق الأربعة (ص، ض، ط، ظ) لصق طائفة من اللسان بالحنك الأعلى وانحصار الصوت، أما الاستفال والانفتاح فيقتضيان إبقاء اللسان منخفضاً.',
    lessonSummary:
      'حروف الاستعلاء سبعة (خص ضغط قظ) وتفخم كلها، وأقواها حروف الإطباق الأربعة (ص ض ط ظ)، وبقية الحروف مستفلة منفتحة؛ أما الإذلاق (فر من لب) والإصمات فمبحث صرفي لخفة الحرف وثقله.',
    reorderedPracticeFirst: {
      id: 'pr-u3-op2-1',
      options: ['خ، غ، ق', 'ص، ض، ط، ظ', 'ف، ر، م، ن، ل، ب'],
      correctOption: 'ص، ض، ط، ظ',
    },
    extraPracticeItems: [
      {
        id: 'pr-u3-op2-2',
        prompt: 'أي الحروف الآتية مستعلٍ منفتح (مفخم دون إطباق)؟',
        targetToken: 'قَالَ',
        options: ['الطاء', 'الصاد', 'القاف والغين والخاء'],
        correctOption: 'القاف والغين والخاء',
        feedbackText: 'صحيح! حروف «خص ضغط قظ» سبعة: أربعة مطبقة (ص ض ط ظ) وثلاثة منفتحة (ق غ خ).',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u3-op2-1',
        lessonId: 'taj-u3-opposite-2',
        topic: 'حروف الإذلاق',
        questionType: 'multiple_choice',
        question: 'حروف الإذلاق الستة مجموعة في عبارة:',
        options: ['قطب جد', 'فر من لب', 'لن عمر'],
        correctIndex: 1,
        difficulty: 'easy',
        explanation: 'قول الناظم: «وَفَرَّ مِنْ لُبِّ الحُرُوفُ المُذْلَقَهْ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u3-op2-2',
        lessonId: 'taj-u3-opposite-2',
        topic: 'حروف الاستعلاء',
        questionType: 'multiple_choice',
        question: 'ما عدد حروف الاستعلاء التي جمعتها عبارة «خُصَّ ضَغْطٍ قِظْ»؟',
        options: ['سبعة أحرف', 'أربعة أحرف', 'ستة أحرف'],
        correctIndex: 0,
        difficulty: 'medium',
        explanation: '«وَسَبْعُ عُلْوٍ خُصَّ ضَغْطٍ قِظْ حَصَرْ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u3-op2-3',
        lessonId: 'taj-u3-opposite-2',
        topic: 'الجمع بين الاستعلاء والإطباق',
        questionType: 'example_analysis',
        question: 'في كلمة «صِرَٰطَ»، لماذا يكون تفخيم الصاد والطاء أقوى من القاف؟',
        options: [
          'لأن الصاد والطاء من حروف الإطباق التي ينحصر فيها الصوت بين اللسان والحنك الأعلى',
          'لأن القاف من حروف الاستفال',
          'لأن الصاد والطاء من حروف الإذلاق',
        ],
        correctIndex: 0,
        difficulty: 'hard',
        explanation:
          'الأربعة المطبقة (ص، ض، ط، ظ) أقوى تفخيماً من المستعلية المنفتحة (ق، غ، خ).',
      }),
    ],
  },

  'taj-u3-no-opposite': {
    applicationConditions:
      'يشترط في كل صفة غير متضادة التقيد بمحلها الخاص: الصفير في (ص ز س)، والقلقلة عند سكون (قطب جد)، واللين في (و ي) ساكنتين بعد فتح، وتجنب المبالغة في تكرير الراء.',
    lessonSummary:
      'الصفات التي لا ضد لها في الجزرية سبع: الصفير، القلقلة، اللين، الانحراف، التكرير (يُتجنب تكراره)، التفشي (الشين)، الاستطالة (الضاد)، وتُضم إليها الغنة اللازمة للنون والميم.',
    reorderedPracticeFirst: {
      id: 'pr-u3-no-1',
      options: ['الاستطالة', 'التفشي', 'الصفير'],
      correctOption: 'التفشي',
    },
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u3-no-1',
        lessonId: 'taj-u3-no-opposite',
        topic: 'حروف الصفير',
        questionType: 'multiple_choice',
        question: 'ما الحروف المتصفة بصفة الصفير؟',
        options: ['الظاء والذال والثاء', 'الصاد والزاي والسين', 'الطاء والدال والتاء'],
        correctIndex: 1,
        difficulty: 'easy',
        explanation: '«صَفِيرُهَا صَادٌ وَزَايٌ سِينُ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u3-no-2',
        lessonId: 'taj-u3-no-opposite',
        topic: 'صفة الاستطالة',
        questionType: 'multiple_choice',
        question: 'أيّ الحروف الآتية يمتاز بصفة الاستطالة في مخرجه؟',
        options: ['الشين', 'الظاء', 'الضاد'],
        correctIndex: 2,
        difficulty: 'medium',
        explanation: 'الاستطالة صفة خاصة بحرف الضاد («ضَادًا اسْتَطِلْ»).',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u3-no-3',
        lessonId: 'taj-u3-no-opposite',
        topic: 'تحليل اللين والتفشي في قريش',
        questionType: 'example_analysis',
        question: 'في كلمة «قُرَيْشٍ»، أي صفتين غير متضادتين تجتمعان في الياء والشين على الترتيب؟',
        options: ['اللين في الياء، والتفشي في الشين', 'القلقلة والصفير', 'الانحراف والاستطالة'],
        correctIndex: 0,
        difficulty: 'hard',
        explanation:
          'الياء الساكنة بعد فتح فيها اللين، والشين فيها التفشي لانتشار الهواء في الفم عند نطقها.',
      }),
    ],
  },

  'taj-u3-qalqalah-levels': {
    applicationConditions:
      'يشترط لتحقق القلقلة أن يكون الحرف من حروف «قُطْبُ جَدٍّ» وأن يكون ساكناً غير مدغم؛ فإذا أدغم في مثله أو مجانسه (مثل: أَحَطتُ، قَد دَّخَلُوا) امتنعت قلقلته.',
    lessonSummary:
      'القلقلة نبرة صوتية في حروف «قُطْبُ جَدٍّ» الساكنة؛ وتكون صغرى وسط الكلمة أو حال الوصل، وكبرى عند الوقف على الساكن وتشتد بياناً في الحرف المشدد الموقوف عليه مثل «وَتَبَّ».',
    reorderedPracticeFirst: {
      id: 'pr-u3-ql-1',
      options: [
        'قلقلة صغرى',
        'قلقلة كبرى (أشد وضوحاً للتشديد عند الوقف)',
        'لا قلقلة فيها',
      ],
      correctOption: 'قلقلة كبرى (أشد وضوحاً للتشديد عند الوقف)',
    },
    extraPracticeItems: [
      {
        id: 'pr-u3-ql-2',
        prompt: 'لماذا تمتنع قلقلة الطاء الساكنة في كلمة «أَحَطتُ»؟',
        targetToken: 'أَحَطتُ',
        options: [
          'لأنها مدغمة في التاء إدغاماً ناقصاً',
          'لأن الطاء ليست من حروف القلقلة',
          'لأنها مفتوحة',
        ],
        correctOption: 'لأنها مدغمة في التاء إدغاماً ناقصاً',
        feedbackText: 'صحيح! يُشترط للقلقلة عدم الإدغام؛ فالمدغم كالمتحرك بالانطباق لا يُقلقل.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u3-ql-1',
        lessonId: 'taj-u3-qalqalah-levels',
        topic: 'حروف القلقلة',
        questionType: 'multiple_choice',
        question: 'ما الحروف الخمسة التي تقع فيها القلقلة عند سكونها؟',
        options: ['يرملون', 'فحثه شخص سكت', 'قُطْبُ جَدٍّ'],
        correctIndex: 2,
        difficulty: 'easy',
        explanation: 'قال ابن الجزري: «قَلْقَلَةٌ قُطْبُ جَدٍّ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u3-ql-2',
        lessonId: 'taj-u3-qalqalah-levels',
        topic: 'الفرق بين القلقلة الصغرى والكبرى',
        questionType: 'multiple_choice',
        question: 'متى تكون القلقلة «كبرى» وأبين في الأداء؟',
        options: [
          'عند الوقف على حرف القلقلة الساكن آخر الكلمة',
          'عندما يكون حرف القلقلة متحركاً بالفتح',
          'عندما يُدغم الحرف في مثله',
        ],
        correctIndex: 0,
        difficulty: 'medium',
        explanation:
          'نص ابن الجزري: «وَبَيِّنَنْ مُقَلْقَلًا إِنْ سَكَنَا وَإِنْ يَكُنْ فِي الْوَقْفِ كَانَ أَبْيَنَا».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u3-ql-3',
        lessonId: 'taj-u3-qalqalah-levels',
        topic: 'تطبيق مراتب القلقلة في القرآن',
        questionType: 'example_analysis',
        question: 'ما مرتبة القلقلة في الباء الساكنة في كلمة «ضَبْحًا»؟',
        options: [
          'قلقلة كبرى',
          'قلقلة صغرى لأنها في وسط الكلمة',
          'لا قلقلة في وسط الكلمة',
        ],
        correctIndex: 1,
        difficulty: 'medium',
        explanation: 'سكون حرف القلقلة وسط الكلمة يقتضي القلقلة الصغرى.',
      }),
    ],
  },

  'taj-u4-heavy-light-ranks': {
    applicationConditions:
      'يشترط تفخيم حروف «خُصَّ ضَغْطٍ قِظْ» في جميع أحوالها بتفاوت المراتب الخمس بحسب حركتها؛ أما الألف المدية فتتبع ما قبلها وجوباً (تُفخَّم بعد المفخم وتُرقَّق بعد المرقق).',
    lessonSummary:
      'الحروف العربية إما مفخمة دائماً (خص ضغط قظ، أعلاها المطبقة ثم المفتوح فبعده ألف وأدناها المكسور)، أو مرققة دائماً (بقية الاستفال)، أو دائرة بينهما (الألف، اللام، الراء).',
    reorderedPracticeFirst: {
      id: 'pr-u4-hl-1',
      options: ['المكسور', 'المفتوح وبعده ألف', 'المضموم'],
      correctOption: 'المفتوح وبعده ألف',
    },
    extraPracticeItems: [
      {
        id: 'pr-u4-hl-2',
        prompt: 'أي الحروف التالية لا يُفخَّم أبداً بل يلتزم الترقيق دائماً؟',
        targetToken: 'ٱلْمُسْتَفِلَةُ',
        options: ['الطاء', 'القاف', 'السين والباء والميم'],
        correctOption: 'السين والباء والميم',
        feedbackText: 'صحيح! سائر حروف الاستفال عدا الألف واللام والراء مرققة دائماً.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u4-hl-1',
        lessonId: 'taj-u4-heavy-light-ranks',
        topic: 'حكم الألف المدية',
        questionType: 'multiple_choice',
        question: 'متى تُفخَّم الألف المدية؟',
        options: [
          'تُفخَّم دائماً في كل القرآن',
          'إذا وقعت بعد حرف مفخم (كالقاف أو الصاد)',
          'إذا وقعت بعد الباء',
        ],
        correctIndex: 1,
        difficulty: 'easy',
        explanation: 'الألف المدية تتبع ما قبلها تفخيماً وترقيقاً.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u4-hl-2',
        lessonId: 'taj-u4-heavy-light-ranks',
        topic: 'ترتيب مراتب التفخيم',
        questionType: 'multiple_choice',
        question: 'ما أعلى مراتب التفخيم الخمس لحروف الاستعلاء عند المحققين؟',
        options: [
          'الساكن بعد ضم',
          'المكسور',
          'المفتوح وبعده ألف مدية (نحو: قَالَ)',
        ],
        correctIndex: 2,
        difficulty: 'medium',
        explanation:
          'المرتبة الأولى هي المفتوح بعده ألف، ثم المفتوح، فالمضموم، فالساكن، فالمكسور.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u4-hl-3',
        lessonId: 'taj-u4-heavy-light-ranks',
        topic: 'تطبيق المراتب في سورة الإخلاص والفاتحة',
        questionType: 'example_analysis',
        question: 'في قوله تعالى «قُلْ هُوَ ٱللَّهُ أَحَدٌ»، في أي مرتبة من مراتب التفخيم تقع القاف؟',
        options: [
          'المرتبة الثالثة (المضموم)',
          'المرتبة الأولى (المفتوح وبعده ألف)',
          'المرتبة الخامسة (المكسور)',
        ],
        correctIndex: 0,
        difficulty: 'hard',
        explanation: 'القاف في «قُلْ» مضمومة فتقع في المرتبة الثالثة من مراتب التفخيم.',
      }),
    ],
  },

  'taj-u4-ra-rules': {
    applicationConditions:
      'يشترط لترقيق الراء الساكنة بعد كسر أن يكون الكسر أصلياً في الكلمة نفسه، وألا يقع بعدها حرف استعلاء غير مكسور في نفس الكلمة؛ وإلا وجب تفخيمها (مثل: مِرْصَادًا، ٱرْجِعُوا).',
    lessonSummary:
      'تُفخم الراء مع الفتح والضم وما يلحق بهما، وتُرقق مع الكسر أو السكون بعد كسر أصلي لم يله استعلاء أو بعد ياء ساكنة وقفاً؛ ويجوز الوجهان في «فِرْقٍ» وصلاً و«مِصْرَ، ٱلْقِطْرِ» وقفاً.',
    reorderedPracticeFirst: {
      id: 'pr-u4-ra-1',
      options: ['مفخمة دائماً', 'مرققة', 'مقلقلة'],
      correctOption: 'مرققة',
    },
    extraPracticeItems: [
      {
        id: 'pr-u4-ra-2',
        prompt: 'لماذا تُفخَّم الراء في «ٱرْجِعِي» رغم أن قبلها كسرة همزة الوصل؟',
        targetToken: 'ٱرْجِعِي',
        options: [
          'لأن همزة الوصل كسرتها عارضة وليست أصلية',
          'لأن الجيم حرف استعلاء',
          'لأن الراء مشددة',
        ],
        correctOption: 'لأن همزة الوصل كسرتها عارضة وليست أصلية',
        feedbackText: 'ممتاز! «أَوْ كَانَتِ الْكَسْرَةُ لَيْسَتْ أَصْلَا».',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u4-ra-1',
        lessonId: 'taj-u4-ra-rules',
        topic: 'شرط حرف الاستعلاء بعد الراء الساكنة',
        questionType: 'multiple_choice',
        question: 'لماذا تُفخَّم الراء الساكنة في كلمة «مِرْصَادًا» رغم أنها مسبوقة بكسر؟',
        options: [
          'لأنها في أول الكلمة',
          'لأن الميم مضمومة',
          'لأن بعدها حرف استعلاء مفتوحاً (الصاد) في الكلمة نفسها',
        ],
        correctIndex: 2,
        difficulty: 'medium',
        explanation:
          '«إِنْ لَمْ تَكُنْ مِنْ قَبْلِ حَرْفِ اسْتِعْلَا» أي متبوعة بحرف استعلاء غير مكسور في نفس الكلمة.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u4-ra-2',
        lessonId: 'taj-u4-ra-rules',
        topic: 'جواز الوجهين في الراء',
        questionType: 'multiple_choice',
        question: 'أيّ كلمة نص ابن الجزري في البيت ٤٢ على جواز الوجهين (التفخيم والترقيق) في رائها؟',
        options: ['فِرْقٍ (في سورة الشعراء)', 'فِرْعَوْنَ', 'خُسْرٍ وصلاً'],
        correctIndex: 0,
        difficulty: 'medium',
        explanation: 'قال الناظم: «وَالْخُلْفُ فِي فِرْقٍ لِكَسْرٍ يُوجَدُ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u4-ra-3',
        lessonId: 'taj-u4-ra-rules',
        topic: 'حكم الراء في خسر وصلاً ووقفاً',
        questionType: 'example_analysis',
        question: 'ما حكم الراء في «خُسْرٍ» عند الوقف عليها مقارنة بالوصل؟',
        options: [
          'تُرقَّق في الحالين',
          'تُرقَّق وصلاً (لكسرها) وتُفخَّم وقفاً (لسكونها بعد ساكن قبله ضم)',
          'تُفخَّم وصلاً وتُرقَّق وقفاً',
        ],
        correctIndex: 1,
        difficulty: 'hard',
        explanation:
          'عند الوصل الراء مكسورة فترقق، وعند الوقف تسكن وقبلها السين الساكنة وقبلها الخاء المضمومة فتفخم.',
      }),
    ],
  },

  'taj-u4-lafz-jalalah': {
    applicationConditions:
      'يشترط لتفخيم لام لفظ الجلالة «الله، اللهم» أن يُسبق بفتح أو ضم أو يُبتدأ به، ويُشترط لترقيقه أن يُسبق بكسر أصلي أو عارض أو تنوين، مع تخليص الحروف المستفلة المجاورة.',
    lessonSummary:
      'لام لفظ الجلالة تُفخَّم بعد الفتح والضم وعند الابتداء بها، وتُرقَّق بعد الكسر ولو كان عارضاً أو ناتجاً عن التقاء الساكنين مثل «قُلِ ٱللَّهُمَّ»، وتبقى سائر اللامات مرققةً في القرآن.',
    reorderedPracticeFirst: {
      id: 'pr-u4-lj-1',
      options: ['مفخمة', 'مرققة لسبقها بكسر اللام', 'مدغمة في الميم'],
      correctOption: 'مرققة لسبقها بكسر اللام',
    },
    extraPracticeItems: [
      {
        id: 'pr-u4-lj-2',
        prompt: 'كيف ننطق لام لفظ الجلالة في «قُلْ هُوَ ٱللَّهُ أَحَدٌ»؟',
        targetToken: 'هُوَ ٱللَّهُ',
        options: ['مفخمة لسبقها بفتح الواو', 'مرققة', 'مقلقلة'],
        correctOption: 'مفخمة لسبقها بفتح الواو',
        feedbackText: 'صحيح! الواو في «هُوَ» مفتوحة فتُفخَّم لام لفظ الجلالة.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u4-lj-1',
        lessonId: 'taj-u4-lafz-jalalah',
        topic: 'ترقيق لام لفظ الجلالة بعد الكسر',
        questionType: 'example_analysis',
        question: 'ما حكم اللام في «وَمَا ٱلنَّصْرُ إِلَّا مِنْ عِندِ ٱللَّهِ»؟',
        options: ['مفخمة دائماً', 'مرققة لأن الدال قبلها مكسورة', 'مقلقلة'],
        correctIndex: 1,
        difficulty: 'easy',
        explanation: 'الدال مكسورة فتُرقَّق لام لفظ الجلالة بعدها.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u4-lj-2',
        lessonId: 'taj-u4-lafz-jalalah',
        topic: 'شاهد لام لفظ الجلالة في الجزرية',
        questionType: 'multiple_choice',
        question: 'متى تُفخَّم لام اسم الجلالة بحسب نص ابن الجزري في البيت ٤٣؟',
        options: [
          'عن فتح أو ضم مثل «عَبْدُ اللَّهِ»',
          'بعد الكسر فقط',
          'في جميع المواضع بلا استثناء',
        ],
        correctIndex: 0,
        difficulty: 'medium',
        explanation: '«وَفَخِّمِ اللَّامَ مِنِ اسْمِ اللَّهِ عَنْ فَتْحٍ اوْ ضَمٍّ كَعَبْدِ اللَّهِ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u4-lj-3',
        lessonId: 'taj-u4-lafz-jalalah',
        topic: 'الابتداء بلفظ الجلالة',
        questionType: 'true_false',
        question:
          'صواب أم خطأ: إذا بدأ القارئ بلفظ الجلالة «ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ»، فإن لام لفظ الجلالة تُفخَّم لأن همزة الوصل تُفتح عند الابتداء.',
        options: ['خطأ', 'صواب'],
        correctIndex: 1,
        difficulty: 'hard',
        explanation:
          'عند البدء بلفظ الجلالة نبدأ بهمزة وصل مفتوحة فتقع اللام بعد فتح وتُفخَّم.',
      }),
    ],
  },

  'taj-u4-takhlis-huruf': {
    applicationConditions:
      'يشترط عند تجاور الحروف المتقاربة أو المتضادة تفخيماً وترقيقاً عدم نقل تفخيم المستعلي إلى المستفل الذي قبله أو بعده، وتحقيق انفتاح «عَسَى» و«مَحْذُورًا» وشدة وجهر الباء والجيم.',
    lessonSummary:
      '«باب استعمال الحروف» في الجزرية يدرب القارئ على تخليص الحرف المستفل من جاره المفخم (مثل: وَلْيَتَلَطَّفْ، مَخْمَصَةٍ، حَصْحَصَ)، وضبط الباء والجيم بالشدة والجهر، وحفظ الكاف والتاء من تفريط الشدة أو إفراط الهمس.',
    reorderedPracticeFirst: {
      id: 'pr-u4-tk-1',
      options: [
        'لأنها مشددة',
        'لمجاورتها الخاء والصاد المفخمتين مع أن الميم مستفلة مرققة',
        'لأنها في آخر السورة',
      ],
      correctOption: 'لمجاورتها الخاء والصاد المفخمتين مع أن الميم مستفلة مرققة',
    },
    extraPracticeItems: [
      {
        id: 'pr-u4-tk-2',
        prompt: 'لماذا نبّه ابن الجزري على تخليص الانفتاح في «مَحْذُورًا» و«عَسَى»؟',
        targetToken: 'مَحْذُورًا عَسَى',
        options: [
          'خوف اشتباههما بالمفخم المطبق «مَحْظُورًا» و«عَصَى» وتغيّر المعنى',
          'لأنهما مدان طبيعيان',
          'لإدغامهما في الحرف التالي',
        ],
        correctOption: 'خوف اشتباههما بالمفخم المطبق «مَحْظُورًا» و«عَصَى» وتغيّر المعنى',
        feedbackText: 'صحيح! تسرّب الإطباق إلى الذال والسين يقلبهما ظاءً وصاداً ويُفسد المعنى.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u4-tk-1',
        lessonId: 'taj-u4-takhlis-huruf',
        topic: 'ترقيق اللامات قبل الطاء',
        questionType: 'example_analysis',
        question: 'ما التنبيه التجويدي الأساسي في كلمة «وَلْيَتَلَطَّفْ» (الكهف ١٩)؟',
        options: [
          'ترقيق اللامين والتاء والفاء مع إبقاء التفخيم للطاء المشددة وحدها',
          'تفخيم الكلمة كلها لمناسبة الطاء',
          'قلقلة اللام الساكنة',
        ],
        correctIndex: 0,
        difficulty: 'medium',
        explanation:
          'من أخطاء النطق الشائعة تفخيم اللام الثانية قبل الطاء في «وَلْيَتَلَطَّفْ»، والواجب تخليص ترقيقها.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u4-tk-2',
        lessonId: 'taj-u4-takhlis-huruf',
        topic: 'شدة وجهر الباء والجيم',
        questionType: 'multiple_choice',
        question: 'على أي صفتين أمر ابن الجزري بالحرص في الباء والجيم (مثل: بَرْقٍ، حَجِّ، ٱلْفَجْرِ)؟',
        options: ['الهمس والرخاوة', 'الاستطالة والصفير', 'الشدة والجهر'],
        correctIndex: 2,
        difficulty: 'easy',
        explanation:
          '«وَبَاءَ بَرْقٍ بَاطِلٍ بِهِمْ بِذِي فَاحْرِصْ عَلَى الشِّدَّةِ وَالْجَهْرِ الَّذِي فِيهَا وَفِي الْجِيمِ».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u4-tk-3',
        lessonId: 'taj-u4-takhlis-huruf',
        topic: 'تخليص الحاء والسين',
        questionType: 'example_analysis',
        question: 'في قوله تعالى «حَصْحَصَ ٱلْحَقُّ»، ما الصواب في نطق الحاءين؟',
        options: [
          'تفخيمهما لمجاورة الصاد والقاف',
          'تخليص ترقيقهما مع تفخيم الصادين والقاف',
          'إدغام الحاء في الصاد',
        ],
        correctIndex: 1,
        difficulty: 'hard',
        explanation: 'الحاء مستفلة منفتحة فيجب ترقيقها في «حَصْحَصَ» وفي «ٱلْحَقُّ» دون تأثر بالصاد أو القاف.',
      }),
    ],
  },

  'taj-u5-izhar': {
    applicationConditions:
      'يشترط للإظهار الحلقي وقوع أحد حروف الحلق الستة (ء، هـ، ع، ح، غ، خ) بعد النون الساكنة (في كلمة أو كلمتين) أو بعد التنوين (في كلمتين دائماً)، مع إخراج النون واضحة من غير سكت ولا تشديد ولا زيادة في الغنة.',
    lessonSummary:
      'الإظهار الحلقي هو إخراج النون الساكنة أو التنوين من مخرجهما بغير غنة زائدة ولا سكت إذا تلاهما حرف من حروف الحلق الستة: الهمزة والهاء والعين والحاء والغين والخاء، وسببه بُعد المخرج.',
    reorderedPracticeFirst: {
      id: 'pr-u5-izh-1',
      options: ['إخفاء حقيقي', 'إظهار حلقي', 'إدغام بغنة'],
      correctOption: 'إظهار حلقي',
    },
    extraPracticeItems: [
      {
        id: 'pr-u5-izh-2',
        prompt: 'ما سبب إظهار النون الساكنة والتنوين عند حروف الحلق الستة؟',
        targetToken: 'كُفُوًا أَحَدٌ',
        options: [
          'اتحاد المخرج بين النون والحلق',
          'التقاء الساكنين',
          'بُعد مخرج النون اللساني عن مخرج الحلق',
        ],
        correctOption: 'بُعد مخرج النون اللساني عن مخرج الحلق',
        feedbackText: 'صحيح! التباعد في المخرج يوجب الإظهار.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u5-izh-1',
        lessonId: 'taj-u5-izhar',
        topic: 'حروف الإظهار الحلقي',
        questionType: 'multiple_choice',
        question: 'أيّ الحروف الآتية لا ينتمي إلى حروف الإظهار الحلقي؟',
        options: ['الغين والخاء', 'الهمزة والهاء', 'القاف والكاف'],
        correctIndex: 2,
        difficulty: 'easy',
        explanation: 'القاف والكاف من حروف الإخفاء الحقيقي وليسا من حروف الحلق.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u5-izh-2',
        lessonId: 'taj-u5-izhar',
        topic: 'الفرق بين النون الساكنة والتنوين',
        questionType: 'multiple_choice',
        question: 'بماذا يفترق التنوين عن النون الساكنة؟',
        options: [
          'التنوين يثبت في اللفظ وصلاً ويسقط خطاً ووقفاً ولا يكون إلا في آخر الأسماء',
          'التنوين يقع في وسط الأفعال',
          'التنوين لا يخضع لأحكام الإظهار والإدغام',
        ],
        correctIndex: 0,
        difficulty: 'medium',
        explanation:
          'النون الساكنة أصلية تثبت لفظاً وخطاً ووصلاً ووقفاً وتكون في الأسماء والأفعال والحروف، أما التنوين فزائد يثبت لفظاً ووصلاً في أواخر الأسماء.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u5-izh-3',
        lessonId: 'taj-u5-izhar',
        topic: 'استخراج الإظهار الحلقي في كلمة',
        questionType: 'example_analysis',
        question: 'في قوله تعالى «فَصَلِّ لِرَبِّكَ وَٱنْحَرْ»، ما الحكم في النون الساكنة في «وَٱنْحَرْ»؟',
        options: [
          'إظهار حلقي في كلمة واحدة لوقوع الحاء بعد النون',
          'إخفاء حقيقي',
          'إدغام بغير غنة',
        ],
        correctIndex: 0,
        difficulty: 'medium',
        explanation: 'الحاء من وسط الحلق وهي من حروف الإظهار الستة.',
      }),
    ],
  },

  'taj-u5-idgham-mutlaq': {
    applicationConditions:
      'يشترط لإدغام النون الساكنة في حروف «يَرْمُلُونَ» أن يقعا في كلمتين؛ فإن اجتمعا في كلمة واحدة (الدنيا، صنوان، قنوان، بنيان) امتنع الإدغام ووجب الإظهار المطلق.',
    lessonSummary:
      'الإدغام يقع في ٦ حروف «يرملون» من كلمتين: بغنة في «ينمو» (ناقص في الواو والياء، كامل في النون والميم)، وبغير غنة كامل في (اللام والراء)؛ وإذا اجتمعا في كلمة واحدة وجب الإظهار المطلق.',
    reorderedPracticeFirst: {
      id: 'pr-u5-idg-1',
      options: [
        'لأن الياء من حروف الحلق',
        'لأنهما في كلمة واحدة (إظهار مطلق)',
        'لأنه إقلاب',
      ],
      correctOption: 'لأنهما في كلمة واحدة (إظهار مطلق)',
    },
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u5-idg-1',
        lessonId: 'taj-u5-idgham-mutlaq',
        topic: 'مواضع الإظهار المطلق',
        questionType: 'multiple_choice',
        question: 'أيّ الكلمات التالية ليست من مواضع الإظهار المطلق الأربع في القرآن؟',
        options: ['بُنْيَٰنٌ', 'قِنْوَانٌ', 'مِن وَالٍ'],
        correctIndex: 2,
        difficulty: 'medium',
        explanation:
          '«مِن وَالٍ» في كلمتين فتُدغم إدغاماً ناقصاً بغنة، أما الأربع فهي: الدنيا، صنوان، قنوان، بنيان.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u5-idg-2',
        lessonId: 'taj-u5-idgham-mutlaq',
        topic: 'الإدغام الكامل والناقص',
        questionType: 'multiple_choice',
        question: 'أي حروف الإدغام يكون الإدغام فيها ناقصاً بغنة (تذهب ذات النون وتبقى الغنة)؟',
        options: ['الواو والياء', 'اللام والراء', 'النون والميم'],
        correctIndex: 0,
        difficulty: 'easy',
        explanation:
          'في الواو والياء تبقى صفة الغنة فيكون الإدغام ناقصاً، أما في النون والميم واللام والراء فكامل.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u5-idg-3',
        lessonId: 'taj-u5-idgham-mutlaq',
        topic: 'تحليل سورة الرعد الآية ٤',
        questionType: 'example_analysis',
        question: 'في قوله تعالى «صِنْوَانٌ وَغَيْرُ صِنْوَانٍ»، ما الحكم في النون الأولى مقارنة بالتنوين بعدها؟',
        options: [
          'إدغام في الأولى وإظهار في الثانية',
          'إظهار مطلق في «صِنْوَانٌ» (كلمة واحدة)، وإدغام ناقص بغنة في «صِنْوَانٌ وَغَيْرُ» (كلمتان)',
          'إظهار مطلق في الموضعين',
        ],
        correctIndex: 1,
        difficulty: 'hard',
        explanation:
          'اجتمعت النون والواو في «صِنْوَانٌ» فأُظهرت إظهاراً مطلقاً، والتقى التنوين بالواو في كلمتين فأُدغم بغنة.',
      }),
    ],
  },

  'taj-u5-iqlab-ikhfa': {
    applicationConditions:
      'يشترط للإقلاب قلب النون الساكنة أو التنوين ميماً مخفاة عند الباء من غير كزّ للشفتين وبغنة حركتين؛ ويشترط للإخفاء الحقيقي النطق بالنون بحالة وسط بين الإظهار والإدغام عند ١٥ حرفاً مع تفخيم الغنة قبل (ص ض ط ظ ق) وترقيقها قبل غيرها.',
    lessonSummary:
      'الإقلاب يقع عند الباء وحدها فتُقلب النون ميماً مخفاة بغنة؛ والإخفاء الحقيقي يقع عند الـ ١٥ حرفاً الباقية المجموعة في أوائل بيت «صِفْ ذَا ثَنَا...»، وتتبع غنته الحرف التالي تفخيماً وترقيقاً.',
    reorderedPracticeFirst: {
      id: 'pr-u5-iq-1',
      options: ['مرققة', 'مفخمة لأن الطاء مستعلية', 'تُحذف الغنة'],
      correctOption: 'مفخمة لأن الطاء مستعلية',
    },
    extraPracticeItems: [
      {
        id: 'pr-u5-iq-2',
        prompt: 'علام تدل الميم الصغيرة (م) فوق النون في «لَيُنۢبَذَنَّ» في ضبط المصحف؟',
        targetToken: 'لَيُنۢبَذَنَّ',
        options: [
          'الإقلاب: قلب النون الساكنة ميماً مخفاة بغنة عند الباء',
          'الوقف اللازم',
          'الإظهار الحلقي',
        ],
        correctOption: 'الإقلاب: قلب النون الساكنة ميماً مخفاة بغنة عند الباء',
        feedbackText: 'صحيح! ترسم ميم صغيرة للدلالة على قلب النون ميماً مخفاة عند الباء.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u5-iq-1',
        lessonId: 'taj-u5-iqlab-ikhfa',
        topic: 'عدد حروف الإخفاء الحقيقي',
        questionType: 'multiple_choice',
        question: 'كم عدد حروف الإخفاء الحقيقي؟',
        options: ['٦ حروف', '١٥ حرفاً', '١٤ حرفاً'],
        correctIndex: 1,
        difficulty: 'easy',
        explanation:
          'حروف الإخفاء خمسة عشر حرفاً بعد استبعاد ٦ للإظهار و٦ للإدغام و١ للإقلاب.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u5-iq-2',
        lessonId: 'taj-u5-iqlab-ikhfa',
        topic: 'تفخيم وترقيق غنة الإخفاء',
        questionType: 'multiple_choice',
        question: 'في أيّ الكلمات التالية تكون غنة الإخفاء الحقيقي مفخمةً؟',
        options: ['مِن شَرِّ', 'أَنزَلْنَا', 'مِن قَبْلِكَ'],
        correctIndex: 2,
        difficulty: 'medium',
        explanation:
          'تُفخَّم غنة الإخفاء إذا تلا النون أحد حروف الاستعلاء الخمسة الواقعة في الإخفاء (ص، ض، ط، ظ، ق).',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u5-iq-3',
        lessonId: 'taj-u5-iqlab-ikhfa',
        topic: 'صفة الإقلاب العملي عند الباء',
        questionType: 'example_analysis',
        question: 'كيف ينبغي وضع الشفتين عند الإقلاب في «لَيُنۢبَذَنَّ»؟',
        options: [
          'تلامس لطيف بين الشفتين دون كزّ أو ضغط شديد، مع غنة حركتين',
          'فتح الفم تماماً مع إبقاء اللسان عند مخرج النون',
          'إسقاط الغنة والانتقال إلى الباء مباشرة',
        ],
        correctIndex: 0,
        difficulty: 'hard',
        explanation:
          'تُقلب النون ميماً مخفاة مع تلامس لطيف للشفتين بلا كزّ يولّد شدة زائدة قبل الباء.',
      }),
    ],
  },

  'taj-u6-ghunnah-mushaddad': {
    applicationConditions:
      'يشترط إظهار الغنة بمقدار حركتين من الخيشوم في كل نون مشددة أو ميم مشددة وقعت في وسط الكلمة أو في آخرها، سواء عند الوصل أم عند الوقف.',
    lessonSummary:
      'كل نون أو ميم مشددة يُسمى «حرف غنة مشدداً»، وحكمه وجوب إظهار الغنة فيه بمقدار حركتين كاملتين من الخيشوم وصلاً ووقفاً.',
    reorderedPracticeFirst: {
      id: 'pr-u6-1',
      options: [
        'تسقط الغنة عند الوقف',
        'نعم، تثبت الغنة وصلاً ووقفاً بمقدار حركتين',
        'تُمد ست حركات',
      ],
      correctOption: 'نعم، تثبت الغنة وصلاً ووقفاً بمقدار حركتين',
    },
    extraPracticeItems: [
      {
        id: 'pr-u6-2',
        prompt: 'كم مقدار الغنة الواجبة في النون والميم المشددتين؟',
        targetToken: 'ٱلنَّاسِ',
        options: ['ست حركات', 'أربع حركات', 'حركتان كاملتان'],
        correctOption: 'حركتان كاملتان',
        feedbackText: 'صحيح! الغنة الكاملة تُقدّر بحركتين بالتلقي والمشافهة حسب مرتبة القراءة.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u6-1',
        lessonId: 'taj-u6-ghunnah-mushaddad',
        topic: 'تسمية المشددتين في تحفة الأطفال',
        questionType: 'multiple_choice',
        question: 'بماذا يُسمى كل من النون والميم المشددتين في متن تحفة الأطفال؟',
        options: ['حرف لين', 'حرف غنة', 'حرف قلقلة'],
        correctIndex: 1,
        difficulty: 'easy',
        explanation: '«وَسَمِّ كُلًّا حَرْفَ غُنَّةٍ بَدَا».',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u6-2',
        lessonId: 'taj-u6-ghunnah-mushaddad',
        topic: 'مخرج صوت الغنة',
        questionType: 'multiple_choice',
        question: 'من أين يخرج صوت الغنة عند النطق بالنون والميم المشددتين؟',
        options: ['من الخيشوم', 'من الجوف', 'من أقصى الحلق'],
        correctIndex: 0,
        difficulty: 'easy',
        explanation: 'الغنة صوت رخيم يخرج من الخيشوم لا عمل للسان فيه.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u6-3',
        lessonId: 'taj-u6-ghunnah-mushaddad',
        topic: 'حكم الوقف على المشدد المتطرف',
        questionType: 'example_analysis',
        question: 'كيف يُوقف على كلمة «عَمَّ» في مستهل سورة النبأ؟',
        options: [
          'بتخفيف الميم وحذف الغنة',
          'بسكون الميم مع قلقلة',
          'بإظهار الميم مشددة موقوفاً عليها مع بقاء الغنة حركتين',
        ],
        correctIndex: 2,
        difficulty: 'hard',
        explanation:
          'تثبت الشدة والغنة في الميم المتطرفة وقفاً ووصلاً على السواء.',
      }),
    ],
  },

  'taj-u7-meem-rules': {
    applicationConditions:
      'يشترط ألا تقع الميم الساكنة إلا قبل الحروف المتحركة (إذ لا تقع قبل الألف اللينة ولا قبل الساكن إلا بتحريكها أو حذف مدها)، وأن تقع أحكامها من كلمتين في الإخفاء والإدغام، ومن كلمة أو كلمتين في الإظهار.',
    lessonSummary:
      'للميم الساكنة ثلاثة أحكام: الإخفاء الشفوي بغنة عند الباء، والإدغام الشفوي بمثلها عند الميم، والإظهار الشفوي عند الستة والعشرين حرفاً الباقية مع مزيد احتراز عند الواو والفاء.',
    reorderedPracticeFirst: {
      id: 'pr-u7-1',
      options: ['إخفاء شفوي', 'إظهار شفوي مؤكّد', 'إدغام مثلين'],
      correctOption: 'إظهار شفوي مؤكّد',
    },
    extraPracticeItems: [
      {
        id: 'pr-u7-2',
        prompt: 'ما حكم الميم الساكنة في «تَرْمِيهِم بِحِجَارَةٍ»؟',
        targetToken: 'تَرْمِيهِم بِحِجَارَةٍ',
        options: ['إظهار شفوي', 'إدغام مثلين', 'إخفاء شفوي بغنة حركتين'],
        correctOption: 'إخفاء شفوي بغنة حركتين',
        feedbackText: 'صحيح! لوقوع الباء بعد الميم الساكنة في كلمتين.',
      },
    ],
    quizQuestions: [
      makeAuditedQuizQuestion({
        id: 'q-u7-1',
        lessonId: 'taj-u7-meem-rules',
        topic: 'التحذير عند الواو والفاء',
        questionType: 'multiple_choice',
        question:
          'لماذا حذر كل من الجمزوري وابن الجزري من إخفاء الميم الساكنة عند الواو والفاء؟',
        options: [
          'لأن الواو والفاء من حروف الحلق',
          'لقرب مخرج الفاء واتحاد مخرج الواو مع الميم في الشفتين',
          'لأنهما تُقلقلان دائماً',
        ],
        correctIndex: 1,
        difficulty: 'medium',
        explanation:
          'اتحاد المخرج مع الواو وقربه مع الفاء قد يغري القارئ بإخفاء الميم عندهما، فنبّها على وجوب إظهارها.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u7-2',
        lessonId: 'taj-u7-meem-rules',
        topic: 'الإدغام الشفوي (المثلين الصغير)',
        questionType: 'example_analysis',
        question: 'ما الحكم في قوله تعالى «إِنَّهَا عَلَيْهِم مُّؤْصَدَةٌ»؟',
        options: [
          'إدغام مثلين صغير (إدغام شفوي بغنة حركتين)',
          'إخفاء شفوي',
          'إظهار شفوي',
        ],
        correctIndex: 0,
        difficulty: 'easy',
        explanation: 'ميم ساكنة تلتها ميم متحركة فتُدغمان ميماً مشددة بغنة.',
      }),
      makeAuditedQuizQuestion({
        id: 'q-u7-3',
        lessonId: 'taj-u7-meem-rules',
        topic: 'التفريق بين الإخفاء الشفوي والحقيقي',
        questionType: 'true_false',
        question:
          'صواب أم خطأ: لا يقع الإخفاء الشفوي أو الإدغام الشفوي إلا من كلمتين، بخلاف الإظهار الشفوي الذي يقع في كلمة وفي كلمتين.',
        options: ['خطأ', 'صواب'],
        correctIndex: 1,
        difficulty: 'hard',
        explanation:
          'لا تجتمع ميم ساكنة وبعدها باء أو ميم في كلمة واحدة في القرآن، ولذا يقعان من كلمتين فقط، أما الإظهار فيقع فيهما نحو «أَمْوَالٍ» و«عَلَيْهِمْ وَلَا».',
      }),
    ],
  },
};
