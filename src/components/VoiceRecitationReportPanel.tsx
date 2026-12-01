import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Mic,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  RecitationAnalysisReport,
  RecitationWordOrderItem,
} from '../types';

function getWordOrderStyle(status: RecitationWordOrderItem['status']): {
  boxCls: string;
  subLabel: string;
} {
  switch (status) {
    case 'recognized':
      return {
        boxCls:
          'bg-[#1B6B46]/12 border-[#1B6B46]/40 text-[#133A2A] dark:text-[#6EE7B7]',
        subLabel: 'متعرف عليها',
      };
    case 'uncertain_audio':
      return {
        boxCls:
          'bg-[#C69749]/15 border-[#C69749]/50 text-[#8A6118] dark:text-[#E8C170]',
        subLabel: 'غير مؤكد (لا خصم)',
      };
    case 'missing_forgotten':
      return {
        boxCls:
          'bg-[#B84A39]/14 border-[#B84A39]/50 text-[#9E2A1C] dark:text-[#FCA5A5]',
        subLabel: 'نسيان/نقص محتمل',
      };
    case 'different':
      return {
        boxCls:
          'bg-[#B84A39]/14 border-[#B84A39]/50 text-[#9E2A1C] dark:text-[#FCA5A5]',
        subLabel: 'اختلاف محتمل',
      };
    case 'extra':
      return {
        boxCls:
          'bg-[#D97706]/12 border-[#D97706]/40 text-[#9A5B13] dark:text-[#FCD34D]',
        subLabel: 'كلمة زائدة',
      };
    case 'out_of_order':
      return {
        boxCls:
          'bg-[#D97706]/14 border-[#D97706]/50 text-[#9A5B13] dark:text-[#FCD34D]',
        subLabel: 'اختلاف في الترتيب',
      };
  }
}

interface VoiceRecitationReportPanelProps {
  report: RecitationAnalysisReport;
  subjectMode: 'quran' | 'hadith';
  toAyah: number;
  hidePassageText: boolean;
  quizSubmitted: boolean;
  hideQuizConfirmButtons: boolean;
  onRerecord: () => void;
  onCompleteEvaluation: (
    isCorrect: boolean,
    summaryNote: string,
    report?: RecitationAnalysisReport | null
  ) => void;
}

export const VoiceRecitationReportPanel: React.FC<
  VoiceRecitationReportPanelProps
> = ({
  report,
  subjectMode,
  toAyah,
  hidePassageText,
  quizSubmitted,
  hideQuizConfirmButtons,
  onRerecord,
  onCompleteEvaluation,
}) => {
  const confidencePct =
    report.confidenceScore ??
    (report.audioClarity === 'clear'
      ? 88
      : report.audioClarity === 'moderate'
        ? 68
        : 35);

  const isUnclearRetryNeeded =
    report.evaluationStatus === 'unclear_retry_needed' ||
    report.canFinalizeScore === false;

  const confidenceBadge =
    report.audioClarity === 'clear'
      ? {
          label: `درجة الثقة في التحليل: عالية (${confidencePct}%)`,
          cls: 'text-[#1B6B46] dark:text-[#6EE7B7]',
        }
      : report.audioClarity === 'moderate'
        ? {
            label: `درجة الثقة في التحليل: متوسطة (${confidencePct}%)`,
            cls: 'text-[#9C6F21] dark:text-[#D6A954]',
          }
        : {
            label: `درجة الثقة في التحليل: منخفضة (${confidencePct}%) — الصوت غير واضح`,
            cls: 'text-[#B84A39] dark:text-[#FCA5A5]',
          };

  return (
    <>
      <div className="p-5 rounded-2xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#C69749] space-y-5">
        {/* Header: Final Verdict & Confidence */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECE4D4] dark:border-[#214232] pb-4">
          <div className="space-y-1">
            <div className={`text-sm sm:text-base font-bold ${confidenceBadge.cls}`}>
              {confidenceBadge.label}
            </div>
            <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
              {report.clarityNote}
            </p>
          </div>

          {!isUnclearRetryNeeded &&
            typeof report.memorizationScorePct === 'number' && (
              <div className="flex flex-wrap items-center gap-2">
                {typeof report.confirmedErrorCount === 'number' && (
                  <div className="px-3.5 py-2 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] text-center tabular-nums">
                    <div className="text-[11px] text-[#6B6254] dark:text-[#BFB6A4]">
                      الأخطاء المؤكدة
                    </div>
                    <div
                      className={`text-lg font-bold ${
                        report.confirmedErrorCount <=
                        (report.maxAllowedConfirmedErrors ?? 0)
                          ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                          : 'text-[#B84A39] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {report.confirmedErrorCount}
                      {typeof report.maxAllowedConfirmedErrors === 'number' &&
                      report.maxAllowedConfirmedErrors > 0
                        ? ` / ${report.maxAllowedConfirmedErrors}`
                        : ''}
                    </div>
                  </div>
                )}
                <div className="px-4 py-2 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] text-center tabular-nums">
                  <div className="text-[11px] text-[#6B6254] dark:text-[#BFB6A4]">
                    نتيجة تقييم الحفظ
                  </div>
                  <div
                    className={`text-xl font-bold ${
                      report.evaluationStatus === 'passed'
                        ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                        : 'text-[#9C6F21] dark:text-[#D6A954]'
                    }`}
                  >
                    {report.memorizationScorePct}%
                  </div>
                </div>
              </div>
            )}
        </div>

        {/* Unclear Audio Retry Guard Notice */}
        {isUnclearRetryNeeded && (
          <div className="p-4 rounded-xl bg-[#C69749]/15 border border-[#C69749] space-y-3">
            <div className="flex items-start gap-2 text-sm font-bold text-[#8A6118] dark:text-[#E8C170]">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                لم يتم التأكد من الصوت بدرجة كافية — لم تُخصم أي درجات ولم تصدر نتيجة نهائية
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#E5DDCC] leading-relaxed">
              لا نحتسب عدم وضوح التسجيل خطأً في حفظك. يُرجى إعادة قراءة المقطع بصوت أوضح وبعيداً عن الضوضاء للمطابقة الدقيقة.
            </p>
            {!quizSubmitted && (
              <button
                type="button"
                onClick={onRerecord}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>إعادة التسميع المباشر</span>
              </button>
            )}
          </div>
        )}

        {/* Final Success Banner (Strict Non-Reveal When hidePassageText=true) */}
        {!isUnclearRetryNeeded && report.evaluationStatus === 'passed' && (
          <div className="p-4 rounded-xl bg-[#1B6B46]/12 border border-[#1B6B46]/40 text-sm sm:text-base font-bold text-[#1B6B46] dark:text-[#6EE7B7] flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>تم التسميع بنجاح</span>
          </div>
        )}

        {/* Completion, End-Reach & Stop Position Summary */}
        {!isUnclearRetryNeeded && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
            <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
              <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                هل أكمل المقطع المطلوب؟
              </div>
              <div
                className={`font-bold mt-1 ${
                  report.completedPassage
                    ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                    : 'text-[#9E2A1C] dark:text-[#FCA5A5]'
                }`}
              >
                {report.completedPassage
                  ? 'نعم، أُكمل المقطع المطلوب'
                  : 'لا، يوجد نقص أو عدم إكمال في المقطع'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
              <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                هل وصل إلى نهاية المقطع؟
              </div>
              <div
                className={`font-bold mt-1 ${
                  report.reachedPassageEnd
                    ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                    : 'text-[#9C6F21] dark:text-[#D6A954]'
                }`}
              >
                {report.reachedPassageEnd
                  ? subjectMode === 'hadith'
                    ? 'نعم، وصل إلى نهاية الحديث المطلوب'
                    : `نعم، وصل إلى نهاية المقطع (الآية ${toAyah})`
                  : 'لا، توقف قبل نهاية المقطع'}
              </div>
            </div>

            <div className="sm:col-span-2 p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
              <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                الموضع الذي توقف عنده:
              </div>
              <div className="font-bold text-[#133A2A] dark:text-[#F7F3EA] mt-1">
                {report.stoppedAtDescription ||
                  (report.reachedPassageEnd
                    ? subjectMode === 'hadith'
                      ? 'وصل إلى نهاية متن الحديث المطلوب.'
                      : `وصل إلى نهاية المقطع المطلوب (الآية ${toAyah}).`
                    : 'لم يُستكمل المقطع حتى نهايته.')}
              </div>
            </div>
          </div>
        )}

        {/* Full Transcript & Word Sequence Shown ONLY When NOT a Hidden-Passage Memory Test */}
        {!hidePassageText && (
          <>
            <div className="p-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-1.5">
              <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954]">
                ١. الآيات / النص الذي تم تسميعه:
              </div>
              <p
                dir="rtl"
                className="font-quran text-2xl leading-[2.35] text-[#1A2A22] dark:text-[#F7F3EA]"
              >
                {report.transcribedText || 'لم يتم استخراج نص واضح.'}
              </p>
            </div>

            {report.wordOrderComparison &&
              report.wordOrderComparison.length > 0 && (
                <div className="p-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-3">
                  <div className="text-xs font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                    ٢. مقارنة الكلمات وترتيبها مع النص القرآني الصحيح:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {report.wordOrderComparison.map((item, idx) => {
                      const style = getWordOrderStyle(item.status);
                      return (
                        <div
                          key={`wo-${idx}-${item.expectedWord}-${item.heardWord}`}
                          className={`px-2.5 py-1.5 rounded-xl border text-center ${style.boxCls}`}
                        >
                          <div
                            dir="rtl"
                            className="font-quran text-lg sm:text-xl leading-relaxed"
                          >
                            {item.expectedWord || item.heardWord}
                          </div>
                          <div className="text-[10px] font-bold opacity-85">
                            {style.subLabel}
                            {item.status === 'different' && item.heardWord
                              ? ` (سُمعت: ${item.heardWord})`
                              : ''}
                          </div>
                          {(typeof item.confidence === 'number' ||
                            typeof item.startMs === 'number') && (
                            <div className="text-[9px] opacity-70 tabular-nums mt-0.5">
                              {typeof item.confidence === 'number'
                                ? `ثقة ${Math.round(item.confidence * 100)}%`
                                : ''}
                              {typeof item.confidence === 'number' &&
                              typeof item.startMs === 'number'
                                ? ' · '
                                : ''}
                              {typeof item.startMs === 'number'
                                ? `${(item.startMs / 1000).toFixed(1)}ث`
                                : ''}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
          </>
        )}

        {/* Independent Memorization Breakdown */}
        <div className="space-y-2">
          <div className="text-xs sm:text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-[#C69749]" aria-hidden="true" />
            <span>
              {hidePassageText
                ? subjectMode === 'hadith'
                  ? 'تفاصيل الأخطاء والكلمات الناقصة (دون كشف متن الحديث كاملًا)'
                  : 'تفاصيل الأخطاء والكلمات الناقصة (دون كشف الآيات كاملة)'
                : subjectMode === 'hadith'
                  ? 'تقييم حفظ الحديث (الكلمات وترتيبها دون خلط الروايات)'
                  : 'تقييم الحفظ المستقل (الكلمات والحروف وترتيب الآيات)'}
            </span>
          </div>

          {report.memorizationSummary && (
            <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
              {report.memorizationSummary}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
            <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
              <div className="text-xs font-bold text-[#1B6B46] dark:text-[#6EE7B7] mb-1.5 tabular-nums">
                الكلمات الصحيحة المتعرف عليها ({report.recognizedWords.length})
              </div>
              {hidePassageText ? (
                <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0] tabular-nums">
                  تم التحقق من نطق {report.recognizedWords.length} كلمة بالترتيب الصحيح من ذاكرتك (مخفية حفاظاً على اختبار الحفظ).
                </p>
              ) : (
                <p
                  dir="rtl"
                  className="font-quran text-xl leading-[2.2] text-[#1A2A22] dark:text-[#F7F3EA]"
                >
                  {report.recognizedWords.length > 0
                    ? report.recognizedWords.join(' · ')
                    : 'لا توجد كلمات مؤكدة بعد.'}
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
              <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] mb-1.5 flex items-center gap-1 tabular-nums">
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  كلمات غير واضحة صوتياً — لا تُخصم ({report.unclearWords.length})
                </span>
              </div>
              {hidePassageText ? (
                <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0] tabular-nums">
                  {report.unclearWords.length > 0
                    ? `توجد ${report.unclearWords.length} كلمة لم يتضح صوتها ولم تُخصم من درجتك.`
                    : 'جميع الكلمات المسموعة كانت واضحة.'}
                </p>
              ) : (
                <p
                  dir="rtl"
                  className="font-quran text-xl leading-[2.2] text-[#1A2A22] dark:text-[#F7F3EA]"
                >
                  {report.unclearWords.length > 0
                    ? report.unclearWords.join(' · ')
                    : 'جميع الكلمات سُمعت بوضوح.'}
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
              <div className="text-xs font-bold text-[#9E2A1C] dark:text-[#FCA5A5] mb-1.5 tabular-nums">
                الكلمات التي أخطأ فيها ومواضعها (
                {report.mistakesWithPositions?.length ??
                  report.potentialDifferences.length}
                )
              </div>
              {(report.mistakesWithPositions?.length ??
                report.potentialDifferences.length) === 0 ? (
                <p className="text-xs sm:text-sm text-[#5C665E] dark:text-[#BFB6A4]">
                  لم تُرصد أخطاء في الكلمات المسموعة.
                </p>
              ) : report.mistakesWithPositions &&
                report.mistakesWithPositions.length > 0 ? (
                <ul className="space-y-1.5 text-xs sm:text-sm">
                  {report.mistakesWithPositions.map((m, i) => (
                    <li key={`${m.positionLabel}-${i}`}>
                      <span className="font-semibold text-[#6B6254] dark:text-[#BFB6A4]">
                        {m.positionLabel}:
                      </span>{' '}
                      <span className="font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                        الصحيح «{m.expectedWord}»
                      </span>
                      {m.heardAs ? ` · المسموع «${m.heardAs}»` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="space-y-1.5 text-xs sm:text-sm">
                  {report.potentialDifferences.map((d, i) => (
                    <li key={`${d.expectedWord}-${i}`}>
                      <span className="font-bold">الصحيح: «{d.expectedWord}»</span> ·{' '}
                      <span>المسموع: «{d.heardAs || '—'}»</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
              <div className="text-xs font-bold text-[#9E2A1C] dark:text-[#FCA5A5] mb-1.5 tabular-nums">
                الكلمات التي نسيها القارئ (
                {report.forgottenWithPositions?.length ??
                  report.forgottenWords?.length ??
                  0}
                )
              </div>
              {report.forgottenWithPositions &&
              report.forgottenWithPositions.length > 0 ? (
                <ul className="space-y-1.5 text-xs sm:text-sm">
                  {report.forgottenWithPositions.map((f, idx) => (
                    <li key={`${f.positionLabel}-${idx}`}>
                      <span className="font-semibold text-[#6B6254] dark:text-[#BFB6A4]">
                        {f.positionLabel}:
                      </span>{' '}
                      <span className="font-quran text-lg font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                        {f.expectedWord}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs sm:text-sm text-[#5C665E] dark:text-[#BFB6A4]">
                  {report.forgottenWords && report.forgottenWords.length > 0
                    ? report.forgottenWords.join(' · ')
                    : 'لم يُرصد نسيان كلمات مؤكدة.'}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Independent Tajweed Notice (Quran only) */}
        {subjectMode !== 'hadith' && (
          <div className="p-4 rounded-xl bg-[#F4EDE0] dark:bg-[#173326] border border-[#DFD6C5] dark:border-[#244736] space-y-2">
            <div className="text-xs sm:text-sm font-bold text-[#133A2A] dark:text-[#D6A954] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>تقييم التجويد المستقل</span>
            </div>
            <p className="text-xs text-[#46524B] dark:text-[#D8D0C0] leading-relaxed">
              {report.tajweedSectionNote ||
                'التعرّف الفوري على الكلمات يقيس صحة الحفظ وترتيب الآيات فقط ولا يغني عن المراجعة البشرية لأحكام التجويد.'}
            </p>
            {report.tajweedInitialNotes.length > 0 && (
              <ul className="list-disc pr-5 space-y-1 text-xs sm:text-sm text-[#1A2A22] dark:text-[#F7F3EA]">
                {report.tajweedInitialNotes.map((note, idx) => (
                  <li key={`tj-${idx}`}>{note}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {report.readingTips.length > 0 && (
          <div className="space-y-1 text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
            <div className="font-bold text-[#133A2A] dark:text-[#F7F3EA]">
              نصائح للتثبيت والتحسين:
            </div>
            <ul className="list-disc pr-5 space-y-1">
              {report.readingTips.map((tip, i) => (
                <li key={`tip-${i}`}>{tip}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Single-Attempt Quiz Outcome Confirmation Controls */}
      {!quizSubmitted && !hideQuizConfirmButtons && !isUnclearRetryNeeded && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {report.evaluationStatus === 'passed' ? (
            <button
              type="button"
              onClick={() =>
                onCompleteEvaluation(
                  true,
                  report.memorizationSummary ||
                    `تم التسميع الصوتي بنجاح (${report.memorizationScorePct ?? 100}%).`,
                  report
                )
              }
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#1B6B46] hover:bg-[#155739] text-white font-bold text-sm sm:text-base inline-flex items-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>اعتماد نتيجة التسميع الصوتي (إجابة صحيحة)</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  onCompleteEvaluation(
                    false,
                    report.memorizationSummary ||
                      'تسميع صوتي يحتاج لمراجعة وتثبيت المواضع المختلفة أو الناقصة.',
                    report
                  )
                }
                className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#B84A39] hover:bg-[#9E3C2D] text-white font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>اعتماد النتيجة وإضافة الموضع للمراجعة</span>
              </button>

              {report.audioClarity !== 'clear' && (
                <button
                  type="button"
                  onClick={() =>
                    onCompleteEvaluation(
                      true,
                      'تم تأكيد التسميع الصوتي (مع مراعاة عدم وضوح بعض الكلمات آلياً).',
                      report
                    )
                  }
                  className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1B6B46] hover:bg-[#155739] text-white font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>قرأت الآيات صحيحة — اعتماد الإجابة</span>
                </button>
              )}

              <button
                type="button"
                onClick={onRerecord}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>إعادة التسميع للتأكد قبل الاعتماد</span>
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
};
