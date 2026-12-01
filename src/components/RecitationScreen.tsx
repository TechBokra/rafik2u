import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { fetchAllSurahs, fetchSurahAyahsUthmani } from '../services/quranApi';
import {
  MemorizationPlan,
  QuranAyah,
  RecitationAnalysisReport,
  SurahSummary,
} from '../types';
import {
  normalizeArabicForComparison,
  stripOptionalLeadingBasmalah,
} from '../utils/quranQuizGenerator';
import { useAuth } from '../contexts/AuthContext';
import { QuizVoiceRecitationInput } from './QuizVoiceRecitationInput';

interface RecitationScreenProps {
  activePlan: MemorizationPlan | null;
  onLogSession: () => void;
  onVoiceReportReady?: (report: RecitationAnalysisReport, title: string) => void;
  sessionsCount: number;
  fontSizeClass: string;
}

export const RecitationScreen: React.FC<RecitationScreenProps> = ({
  activePlan,
  onLogSession,
  onVoiceReportReady,
  sessionsCount,
  fontSizeClass,
}) => {
  // Reference Surah & Ayah Range Selection
  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [surahNumber, setSurahNumber] = useState<number>(
    activePlan?.surahNumber ?? 112
  );
  const [fromAyah, setFromAyah] = useState<number>(activePlan?.fromAyah ?? 1);
  const [toAyah, setToAyah] = useState<number>(activePlan?.toAyah ?? 4);
  const [surahAyahs, setSurahAyahs] = useState<QuranAyah[]>([]);
  const [ayahsLoading, setAyahsLoading] = useState(false);
  const [ayahsError, setAyahsError] = useState<string | null>(null);
  const [hideTextForRecitation, setHideTextForRecitation] = useState(false);

  const { isAuthenticated } = useAuth();
  // Synced report state from real-time streaming input for inline Uthmani word highlights
  const [report, setReport] = useState<RecitationAnalysisReport | null>(null);
  const [sessionLoggedNotice, setSessionLoggedNotice] = useState(false);

  // Load 114 Surahs
  useEffect(() => {
    void fetchAllSurahs()
      .then(setSurahs)
      .catch(() => {});
  }, []);

  // Load verified Uthmani ayahs when Surah changes
  useEffect(() => {
    let active = true;
    setAyahsLoading(true);
    setAyahsError(null);
    void fetchSurahAyahsUthmani(surahNumber)
      .then((list) => {
        if (!active) return;
        setSurahAyahs(list);
      })
      .catch((err) => {
        if (!active) return;
        setAyahsError(
          err instanceof Error
            ? err.message
            : 'تعذر تحميل الآيات الموثقة للمراجعة.'
        );
      })
      .finally(() => {
        if (active) setAyahsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [surahNumber]);

  const selectedSurah = useMemo(
    () => surahs.find((s) => s.number === surahNumber) ?? null,
    [surahs, surahNumber]
  );

  const referenceAyahs = useMemo(
    () =>
      surahAyahs.filter(
        (a) => a.numberInSurah >= fromAyah && a.numberInSurah <= toAyah
      ),
    [surahAyahs, fromAyah, toAyah]
  );

  const ayahBoundaries = useMemo(
    () =>
      referenceAyahs.map((a) => ({
        ayahNumber: a.numberInSurah,
        text: stripOptionalLeadingBasmalah(
          a.text,
          surahNumber,
          a.numberInSurah
        ),
      })),
    [referenceAyahs, surahNumber]
  );

  const referenceCombinedText = useMemo(
    () => ayahBoundaries.map((b) => b.text).join(' ').trim(),
    [ayahBoundaries]
  );

  const flaggedNormalizedSet = useMemo(() => {
    if (!report) return new Set<string>();
    const words = [
      ...report.unclearWords,
      ...report.potentialDifferences.map((d) => d.expectedWord),
      ...(report.forgottenWords ?? []),
    ];
    return new Set(
      words.map((w) => normalizeArabicForComparison(w)).filter(Boolean)
    );
  }, [report]);

  const handleLiveReportReady = (nextReport: RecitationAnalysisReport) => {
    setReport(nextReport);
    const title = `${selectedSurah?.name ?? `سورة ${surahNumber}`} (${fromAyah}–${toAyah})`;
    onVoiceReportReady?.(nextReport, title);
    if (nextReport.canFinalizeScore !== false) {
      onLogSession();
      if (isAuthenticated) {
        setSessionLoggedNotice(true);
        window.setTimeout(() => setSessionLoggedNotice(false), 3500);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
            التدريب على التلاوة الصوتية
          </h2>
          <p className="text-sm text-[#6B6254] dark:text-[#BFB6A4] mt-1 tabular-nums">
            التعرف الفوري على تلاوتك أثناء القراءة ومطابقتها بالرسم العثماني الموثق · الجلسات المسجلة: {sessionsCount}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setHideTextForRecitation((h) => !h)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-sm font-semibold inline-flex items-center gap-2 self-start whitespace-nowrap shrink-0 cursor-pointer"
        >
          {hideTextForRecitation ? (
            <>
              <Eye className="w-4 h-4" />
              <span>إظهار الآيات</span>
            </>
          ) : (
            <>
              <EyeOff className="w-4 h-4" />
              <span>التلاوة غيباً (إخفاء النص)</span>
            </>
          )}
        </button>
      </div>

      {/* Step 1: Select Verified Ayahs for Recitation */}
      <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 font-bold text-base text-[#133A2A] dark:text-[#F7F3EA]">
            <BookOpen className="w-5 h-5 text-[#C69749]" aria-hidden="true" />
            <span>١. الآيات المحددة للمراجعة والقراءة</span>
          </div>

          <div className="flex items-center gap-3">
            {sessionLoggedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B6B46] dark:text-[#6EE7B7]">
                <CheckCircle2 className="w-4 h-4" />
                <span>سُجّلت جلسة التدريب</span>
              </span>
            )}
            {activePlan && (
              <button
                type="button"
                onClick={() => {
                  setSurahNumber(activePlan.surahNumber);
                  setFromAyah(activePlan.fromAyah);
                  setToAyah(Math.min(activePlan.toAyah, activePlan.fromAyah + 9));
                  setReport(null);
                }}
                className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] hover:underline cursor-pointer"
              >
                استخدام نطاق خطتي الحالية ({activePlan.surahName})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="rec-surah" className="block text-xs font-bold mb-1">
              السورة
            </label>
            <select
              id="rec-surah"
              value={surahNumber}
              onChange={(e) => {
                const nextNum = Number(e.target.value);
                setSurahNumber(nextNum);
                setFromAyah(1);
                const found = surahs.find((s) => s.number === nextNum);
                setToAyah(Math.min(found?.numberOfAyahs ?? 5, 5));
                setReport(null);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-sm font-semibold"
            >
              {surahs.length === 0 ? (
                <option value={112}>112. سُورَةُ ٱلْإِخْلَاصِ</option>
              ) : (
                surahs.map((s) => (
                  <option key={s.number} value={s.number}>
                    {s.number}. {s.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="rec-from" className="block text-xs font-bold mb-1">
              من الآية
            </label>
            <input
              id="rec-from"
              type="number"
              min={1}
              max={selectedSurah?.numberOfAyahs ?? 286}
              value={fromAyah}
              onChange={(e) => {
                const v = Math.max(1, Number(e.target.value) || 1);
                setFromAyah(v);
                if (v > toAyah) setToAyah(v);
                setReport(null);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-sm font-bold tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="rec-to" className="block text-xs font-bold mb-1">
              إلى الآية
            </label>
            <input
              id="rec-to"
              type="number"
              min={fromAyah}
              max={selectedSurah?.numberOfAyahs ?? 286}
              value={toAyah}
              onChange={(e) => {
                const max = selectedSurah?.numberOfAyahs ?? 286;
                const v = Math.min(
                  max,
                  Math.max(fromAyah, Number(e.target.value) || fromAyah)
                );
                setToAyah(v);
                setReport(null);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-sm font-bold tabular-nums"
            />
          </div>
        </div>

        {/* Reference Uthmani Text Box */}
        <div className="rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E6DEC9] dark:border-[#224434] p-5">
          {ayahsLoading ? (
            <div className="py-4 flex items-center justify-center gap-2 text-sm text-[#6B6254]">
              <Loader2 className="w-4 h-4 animate-spin text-[#C69749]" />
              <span>جاري جلب الآيات الكريمة بالرسم العثماني...</span>
            </div>
          ) : ayahsError ? (
            <div className="text-sm text-[#B84A39] dark:text-[#FCA5A5]">
              {ayahsError}
            </div>
          ) : hideTextForRecitation ? (
            <div className="py-4 text-center text-sm text-[#6B6254] dark:text-[#BFB6A4]">
              النص مخفي للتلاوة من الذاكرة · اضغط «إظهار الآيات» عند الحاجة للمراجعة.
            </div>
          ) : (
            <div className="space-y-2">
              <div
                dir="rtl"
                className={`font-quran ${
                  fontSizeClass === 'text-xl'
                    ? 'text-3xl leading-[2.5]'
                    : fontSizeClass === 'text-lg'
                      ? 'text-2xl sm:text-3xl leading-[2.45]'
                      : 'text-2xl leading-[2.4]'
                } text-[#1A2A22] dark:text-[#F7F3EA]`}
              >
                {referenceAyahs.map((ayah) => (
                  <span key={ayah.number} className="inline">
                    {ayah.text.split(/\s+/).map((word, wIdx) => {
                      const norm = normalizeArabicForComparison(word);
                      const needsReview =
                        norm.length > 0 && flaggedNormalizedSet.has(norm);
                      return (
                        <span
                          key={`${ayah.number}-${wIdx}`}
                          className={
                            needsReview
                              ? 'bg-[#C69749]/25 text-[#9C6F21] dark:text-[#D6A954] px-1 rounded-md underline decoration-2'
                              : undefined
                          }
                        >
                          {word}{' '}
                        </span>
                      );
                    })}
                    <span className="text-[#9C6F21] dark:text-[#D6A954] text-lg tabular-nums mx-1">
                      ﴿{ayah.numberInSurah}﴾{' '}
                    </span>
                  </span>
                ))}
              </div>
              {report && flaggedNormalizedSet.size > 0 && (
                <div className="text-xs font-semibold text-[#9C6F21] dark:text-[#D6A954] pt-2">
                  الكلمات المظللة في النص هي مواضع قد تحتاج إلى إعادة قراءة أو مراجعة.
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Step 2: Real-Time Streaming Voice Recitation & Instant Report */}
      {referenceCombinedText && (
        <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-4">
          <div className="font-bold text-base text-[#133A2A] dark:text-[#F7F3EA]">
            ٢. التسميع الصوتي المباشر والتصحيح الفوري
          </div>
          <QuizVoiceRecitationInput
            key={`rec-live-${surahNumber}-${fromAyah}-${toAyah}`}
            subjectMode="quran"
            surahNumber={surahNumber}
            surahName={selectedSurah?.name ?? `سورة رقم ${surahNumber}`}
            fromAyah={fromAyah}
            toAyah={toAyah}
            referenceText={referenceCombinedText}
            ayahBoundaries={ayahBoundaries}
            hidePassageText={hideTextForRecitation}
            quizSubmitted={false}
            hideQuizConfirmButtons={true}
            onReportReady={handleLiveReportReady}
            onCompleteEvaluation={() => {}}
          />
        </section>
      )}
    </div>
  );
};
