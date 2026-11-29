import React from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  HelpCircle,
  Keyboard,
  Mic,
  RotateCcw,
} from 'lucide-react';
import { MemorizationPlan } from '../types';
import {
  buildUnifiedQuizReport,
  getAnswerMethodLabelAr,
  QuestionAttemptOutcome,
} from '../utils/quizUnifiedScoring';

export type { QuestionAttemptOutcome };

interface QuizEndReportCardProps {
  outcomes: QuestionAttemptOutcome[];
  plans: MemorizationPlan[];
  sessionSaved: boolean;
  onSaveSession: () => void;
  onRetryMistakesNow: () => void;
  onBackToSchedule: () => void;
}

export const QuizEndReportCard: React.FC<QuizEndReportCardProps> = ({
  outcomes,
  plans,
  sessionSaved,
  onSaveSession,
  onRetryMistakesNow,
  onBackToSchedule,
}) => {
  const report = buildUnifiedQuizReport(outcomes, plans);

  return (
    <div className="space-y-6 py-2">
      {/* Header Banner */}
      <div className="text-center space-y-2">
        <CheckCircle2
          className="w-14 h-14 text-[#C69749] mx-auto"
          aria-hidden="true"
        />
        <h3 className="font-display text-3xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
          تقرير نهاية الاختبار
        </h3>
        <p className="text-sm sm:text-base text-[#46524B] dark:text-[#D8D0C0]">
          مستوى الاسترجاع:{' '}
          <span className="font-bold text-[#133A2A] dark:text-[#D6A954]">
            {report.retrievalLevelLabel}
          </span>
        </p>
      </div>

      {/* 4 Core KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
            عدد الأسئلة (محسوبة لمرة واحدة)
          </div>
          <div className="text-2xl font-bold text-[#133A2A] dark:text-[#F7F3EA] mt-1">
            {report.totalQuestions} أسئلة
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
            الإجابات الصحيحة
          </div>
          <div className="text-2xl font-bold text-[#1B6B46] dark:text-[#6EE7B7] mt-1">
            {report.correctCount} ({report.scorePct}%)
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
            مواضع تحتاج إلى مراجعة
          </div>
          <div className="text-2xl font-bold text-[#9C6F21] dark:text-[#D6A954] mt-1">
            {report.ayahsNeedingReview.length} مواضع
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
            نسبة تغطية المحفوظات
          </div>
          <div className="text-2xl font-bold text-[#133A2A] dark:text-[#F7F3EA] mt-1">
            {report.memorizedCoveragePct}%
          </div>
        </div>
      </div>

      {/* Method Split: Writing Result vs Voice Recitation Result */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
        <div className="p-5 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-[#133A2A] dark:text-[#D6A954] flex items-center gap-2">
              <Keyboard className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>نتيجة الكتابة</span>
            </div>
            <span className="text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]">
              {report.writingSummary.scorePct !== null
                ? `${report.writingSummary.scorePct}%`
                : 'لم يُستخدم'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
            {report.writingSummary.total > 0
              ? `أُجيب كتابياً عن ${report.writingSummary.total} سؤالاً — الصحيح منها ${report.writingSummary.correct} من ${report.writingSummary.total}.`
              : 'لم تُعتمد إجابات كتابية في هذه الجلسة.'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-[#133A2A] dark:text-[#D6A954] flex items-center gap-2">
              <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>نتيجة التسميع الصوتي</span>
            </div>
            <span className="text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]">
              {report.voiceSummary.scorePct !== null
                ? `${report.voiceSummary.scorePct}%`
                : 'لم يُستخدم'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
            {report.voiceSummary.total > 0
              ? `أُجيب بالتسميع الصوتي عن ${report.voiceSummary.total} سؤالاً — الصحيح منها ${report.voiceSummary.correct} من ${report.voiceSummary.total}.`
              : 'لم تُعتمد إجابات بالتسميع الصوتي في هذه الجلسة.'}
          </p>
        </div>
      </div>

      {/* Detailed Character & Word Diagnostics */}
      <div className="p-5 rounded-2xl bg-[#F4EDE0] dark:bg-[#173326] border border-[#DFD6C5] dark:border-[#244736] space-y-4">
        <div className="text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]">
          تحليل دقة الحفظ (الحروف والكلمات وترتيب الآيات)
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
          <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
            <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
              عدد الحروف المختلفة
            </div>
            <div className="text-xl font-bold text-[#9E2A1C] dark:text-[#FCA5A5] mt-1">
              {report.totalDiffCharCount} حرف
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
            <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
              عدد الكلمات الناقصة
            </div>
            <div className="text-xl font-bold text-[#9E2A1C] dark:text-[#FCA5A5] mt-1">
              {report.totalMissingWordsCount} كلمة
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
            <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
              عدد الكلمات الزائدة
            </div>
            <div className="text-xl font-bold text-[#9C6F21] dark:text-[#D6A954] mt-1">
              {report.totalExtraWordsCount} كلمة
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
            <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>عدد الكلمات غير المؤكدة</span>
            </div>
            <div className="text-xl font-bold text-[#133A2A] dark:text-[#F7F3EA] mt-1">
              {report.totalUncertainWordsCount} كلمة
            </div>
            <div className="text-[11px] text-[#5C665E] dark:text-[#BFB6A4] mt-0.5">
              مستبعدة من الخصم لحين إعادة التسميع
            </div>
          </div>
        </div>

        {report.totalKeyboardVariantCount > 0 && (
          <div className="p-3 rounded-xl bg-[#FFFDF9] dark:bg-[#0F241A] border border-[#C69749]/40 text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
            تم رصد{' '}
            <span className="font-bold text-[#133A2A] dark:text-[#D6A954] tabular-nums">
              {report.totalKeyboardVariantCount}
            </span>{' '}
            اختلافاً في كتابة الهمزات أو التاء أو الياء بلوحة المفاتيح؛ وقد فُصلت تماماً عن أخطاء الحفظ ولم تُخصم من نتيجتك.
          </div>
        )}
      </div>

      {/* Surahs & Juz Tested */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-2">
          <div className="text-sm font-bold text-[#133A2A] dark:text-[#D6A954]">
            السور التي تم اختبارها ({report.surahsTested.length})
          </div>
          <p className="text-sm text-[#1A2A22] dark:text-[#F7F3EA] leading-relaxed">
            {report.surahsTested.length > 0
              ? report.surahsTested.join(' · ')
              : '—'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-2">
          <div className="text-sm font-bold text-[#133A2A] dark:text-[#D6A954]">
            الأجزاء التي تم اختبارها ({report.juzTested.length})
          </div>
          <p className="text-sm text-[#1A2A22] dark:text-[#F7F3EA] tabular-nums leading-relaxed">
            {report.juzTested.length > 0
              ? report.juzTested.map((j) => `الجزء ${j}`).join(' · ')
              : '—'}
          </p>
        </div>
      </div>

      {/* Ayahs Needing Review */}
      {report.ayahsNeedingReview.length > 0 ? (
        <div className="p-5 rounded-2xl bg-[#F4EDE0] dark:bg-[#173326] border border-[#DFD6C5] dark:border-[#244736] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-base text-[#133A2A] dark:text-[#F7F3EA] flex items-center gap-2">
              <AlertCircle
                className="w-4 h-4 text-[#B84A39] dark:text-[#FCA5A5]"
                aria-hidden="true"
              />
              <span>مواضع الآيات التي تحتاج إلى مراجعة</span>
            </div>
            <button
              type="button"
              onClick={onRetryMistakesNow}
              className="text-xs sm:text-sm font-bold text-[#133A2A] dark:text-[#D6A954] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>مراجعة هذه المواضع الآن</span>
            </button>
          </div>
          <ul className="space-y-3 text-sm">
            {report.ayahsNeedingReview.map((item) => (
              <li
                key={item.questionId}
                className="p-4 rounded-xl bg-[#FFFDF9] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                    {item.surahName} · الآية ({item.ayahNumber}
                    {item.endAyahNumber && item.endAyahNumber > item.ayahNumber
                      ? `–${item.endAyahNumber}`
                      : ''}
                    ) · الجزء ({item.juzNumber})
                  </span>
                  <span className="text-xs font-semibold text-[#9C6F21] dark:text-[#D6A954]">
                    {getAnswerMethodLabelAr(item.answerMethod)} ·{' '}
                    {item.questionTypeLabel}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
                  {item.explanation}
                </p>

                {item.mistakesSummaryItems.length > 0 && (
                  <ul className="p-2.5 rounded-lg bg-[#F7F3EA] dark:bg-[#132B20] space-y-1 text-xs text-[#1A2A22] dark:text-[#F7F3EA]">
                    {item.mistakesSummaryItems.slice(0, 6).map((line, i) => (
                      <li key={`err-${item.questionId}-${i}`}>{line}</li>
                    ))}
                  </ul>
                )}

                {!item.hidePassageText && item.userAnswerText && (
                  <div className="p-2.5 rounded-lg bg-[#F7F3EA] dark:bg-[#132B20] text-xs space-y-1">
                    <span className="font-bold text-[#6B6254] dark:text-[#BFB6A4]">
                      إجابتك المعتمدة:
                    </span>
                    <p
                      dir="rtl"
                      className="font-quran text-lg leading-[2.1] text-[#1A2A22] dark:text-[#F7F3EA]"
                    >
                      {item.userAnswerText}
                    </p>
                  </div>
                )}

                {(item.metrics.diffCharCount > 0 ||
                  item.metrics.missingWordsCount > 0 ||
                  item.metrics.extraWordsCount > 0 ||
                  item.metrics.uncertainWordsCount > 0) && (
                  <div className="text-[11px] text-[#6B6254] dark:text-[#BFB6A4] tabular-nums flex flex-wrap gap-3">
                    <span>حروف مختلفة: {item.metrics.diffCharCount}</span>
                    <span>كلمات ناقصة: {item.metrics.missingWordsCount}</span>
                    <span>كلمات زائدة: {item.metrics.extraWordsCount}</span>
                    {item.metrics.uncertainWordsCount > 0 && (
                      <span>
                        كلمات غير مؤكدة (لا تُخصم):{' '}
                        {item.metrics.uncertainWordsCount}
                      </span>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-[#1B6B46]/12 border border-[#1B6B46]/30 text-sm font-bold text-[#1B6B46] dark:text-[#6EE7B7] flex items-center justify-center gap-2">
          <Award className="w-5 h-5" aria-hidden="true" />
          <span>
            ما شاء الله! أجبت عن جميع المواضع بإتقان دون أخطاء مسجلة في هذه الجلسة.
          </span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={onSaveSession}
          disabled={sessionSaved}
          className={`min-h-[48px] px-7 py-3 rounded-xl font-bold text-base transition-colors cursor-pointer ${
            sessionSaved
              ? 'bg-[#1B6B46] text-white'
              : 'bg-[#C69749] hover:bg-[#B38538] text-[#133A2A]'
          }`}
        >
          {sessionSaved ? 'تم تسجيل الإنجاز في سجلك' : 'تسجيل إنجاز الجلسة'}
        </button>

        <button
          type="button"
          onClick={onBackToSchedule}
          className="min-h-[48px] px-6 py-3 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] font-semibold text-base cursor-pointer"
        >
          العودة للجدول والمراجعة
        </button>
      </div>
    </div>
  );
};

