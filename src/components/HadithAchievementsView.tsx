import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { fetchHadithCurriculumMeta } from '../services/hadithApi';
import {
  HadithCurriculumManifest,
  HadithUserProgressState,
} from '../types';
import {
  computeHadithDashboardStats,
  formatArabicDateFromKey,
  getTodayIsoDateKey,
} from '../utils/hadithMemorizationEngine';

interface HadithAchievementsViewProps {
  userName: string;
  userState: HadithUserProgressState;
  onJumpToHadith: (unifiedId: string) => void;
  onOpenDailyProgram: () => void;
}

export const HadithAchievementsView: React.FC<HadithAchievementsViewProps> = ({
  userName,
  userState,
  onJumpToHadith,
  onOpenDailyProgram,
}) => {
  const [manifest, setManifest] = useState<HadithCurriculumManifest | null>(
    null
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void fetchHadithCurriculumMeta()
      .then((m) => {
        if (active) setManifest(m);
      })
      .catch(() => {
        // Fallback if meta unavailable
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalUnifiedCount = manifest?.totalUnifiedCount ?? 15000;
  const todayKey = getTodayIsoDateKey();

  const stats = useMemo(
    () => computeHadithDashboardStats(userState, totalUnifiedCount, todayKey),
    [userState, totalUnifiedCount, todayKey]
  );

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-3xl bg-[#133A2A] dark:bg-[#163628] text-[#F7F3EA] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold text-[#D6A954]">
              لوحة المتابعة والإتقان · الحساب النشط: {userName}
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-bold text-white">
              إنجازاتي في حفظ الحديث
            </h3>
            <p className="text-xs sm:text-sm text-[#DFD6C5] tabular-nums">
              نسبة التقدم الكلي في المكتبة الموحدة الخالية من التكرار:{' '}
              {stats.overallProgressPct}% ({stats.masteredCount.toLocaleString('en-US')} من{' '}
              {loading ? '...' : totalUnifiedCount.toLocaleString('en-US')} حديثاً فريداً)
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenDailyProgram}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#C69749] hover:bg-[#B38538] text-[#133A2A] text-sm font-bold self-start cursor-pointer"
          >
            متابعة حديث اليوم (#{userState.activeCurriculumIndex})
          </button>
        </div>

        {/* Overall Progress Bar */}
        <div className="space-y-2">
          <div className="h-3 w-full rounded-full bg-[#0D271C] overflow-hidden">
            <div
              className="h-full bg-[#D6A954] transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(stats.masteredCount > 0 ? 1 : 0, stats.overallProgressPct)
                )}%`,
              }}
            />
          </div>
          {manifest && (
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#CFC6B4] tabular-nums">
              <span>صحيح البخاري: {manifest.countsByBook.bukhari.toLocaleString('en-US')}</span>
              <span aria-hidden="true">·</span>
              <span>الجديد في صحيح مسلم: {manifest.countsByBook.muslim.toLocaleString('en-US')}</span>
              <span aria-hidden="true">·</span>
              <span>الجديد في سنن ابن ماجه: {manifest.countsByBook.ibnmajah.toLocaleString('en-US')}</span>
              <span aria-hidden="true">·</span>
              <span>المكررات المدمجة: {manifest.deduplicatedMergedCount.toLocaleString('en-US')}</span>
            </div>
          )}
        </div>
      </section>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4]">
            <BookOpen className="w-4 h-4 text-[#9C6F21] dark:text-[#D6A954]" />
            <span>أحاديث تمت قراءتها</span>
          </div>
          <div className="text-3xl font-bold text-[#133A2A] dark:text-[#F7F3EA] tabular-nums">
            {stats.readCount}
          </div>
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
            سجلات دخلت مرحلة التعلم
          </div>
        </div>

        <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4]">
            <CheckCircle2 className="w-4 h-4 text-[#1B6B46] dark:text-[#6EE7B7]" />
            <span>الأحاديث المتقنة</span>
          </div>
          <div className="text-3xl font-bold text-[#1B6B46] dark:text-[#6EE7B7] tabular-nums">
            {stats.masteredCount}
          </div>
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
            منها {stats.currentlySolidMasteredCount} مستقرة حالياً
          </div>
        </div>

        <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4]">
            <AlertTriangle className="w-4 h-4 text-[#B84A39] dark:text-[#FCA5A5]" />
            <span>تحتاج مراجعة أو تثبيت</span>
          </div>
          <div className="text-3xl font-bold text-[#B84A39] dark:text-[#FCA5A5] tabular-nums">
            {stats.dueTodayReviewCount}
          </div>
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
            منها {stats.needsStabilizationCount} تحتاج تثبيتاً
          </div>
        </div>

        <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4]">
            <Award className="w-4 h-4 text-[#C69749]" />
            <span>أعلى درجات الاختبارات</span>
          </div>
          <div className="text-3xl font-bold text-[#133A2A] dark:text-[#D6A954] tabular-nums">
            {stats.bestScorePct}%
          </div>
          <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
            المتوسط الأعلى: {stats.averageBestScorePct}%
          </div>
        </div>
      </div>

      {/* Detailed Lists: Unpassed / Needs Stabilization & Upcoming Spaced Reviews */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Needs Stabilization OR Unpassed */}
        <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#ECE4D4] dark:border-[#214232] pb-3">
            <div className="inline-flex items-center gap-2 font-bold text-base text-[#133A2A] dark:text-[#F7F3EA]">
              <RotateCcw className="w-4 h-4 text-[#B84A39]" />
              <span>أحاديث لم تُجتز بعد أو تحتاج إلى تثبيت</span>
            </div>
            <span className="text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
              {stats.unpassedCount + stats.needsStabilizationCount}
            </span>
          </div>

          {stats.stabilizationRecords.length === 0 &&
          stats.unpassedRecords.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] text-sm text-[#5C665E] dark:text-[#BFB6A4] text-center">
              لا توجد أحاديث متعثرة أو منتظرة للتثبيت حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {stats.stabilizationRecords.map((rec) => (
                <div
                  key={`stab-${rec.unifiedId}`}
                  className="p-4 rounded-2xl bg-[#B84A39]/10 border border-[#B84A39]/40 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-[#9E2A1C] dark:text-[#FCA5A5] tabular-nums">
                      تحتاج إلى تثبيت · {rec.bookTitle} ({rec.hadithNumber}) · أعلى درجة: {rec.bestScorePct}%
                    </div>
                    <div className="font-display text-base font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                      {rec.firstLinePreview}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToHadith(rec.unifiedId)}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#B84A39] text-white text-xs font-bold cursor-pointer"
                  >
                    تثبيت الآن
                  </button>
                </div>
              ))}

              {stats.unpassedRecords.map((rec) => (
                <div
                  key={`unp-${rec.unifiedId}`}
                  className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] tabular-nums">
                      لم يُجتز بعد (#{rec.curriculumIndex}) · {rec.bookTitle} ({rec.hadithNumber}) · أفضل درجة: {rec.bestScorePct}%
                    </div>
                    <div className="font-display text-base font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                      {rec.firstLinePreview}
                    </div>
                    <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
                      الاختبار ١: {rec.exam1Passed ? 'مجتاز' : 'قيد التدريب'} · الاختبار ٢:{' '}
                      {rec.exam2Passed ? 'مجتاز' : 'بانتظار الاجتياز'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToHadith(rec.unifiedId)}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A] text-xs font-bold cursor-pointer"
                  >
                    متابعة الاختبار
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming Spaced Reviews & Best Scores */}
        <section className="rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#ECE4D4] dark:border-[#214232] pb-3">
            <div className="inline-flex items-center gap-2 font-bold text-base text-[#133A2A] dark:text-[#F7F3EA]">
              <CalendarClock className="w-4 h-4 text-[#1B6B46]" />
              <span>مواعيد المراجعة القادمة وأعلى الدرجات</span>
            </div>
            <span className="text-xs font-bold text-[#6B6254] dark:text-[#BFB6A4] tabular-nums">
              {stats.upcomingReviews.length}
            </span>
          </div>

          {stats.upcomingReviews.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] text-sm text-[#5C665E] dark:text-[#BFB6A4] text-center">
              ستظهر هنا مواعيد المراجعة المجدولة (بعد ١ و٣ و٧ و٣٠ يومًا) فور إتقان أول حديث عبر الاختبارين.
            </div>
          ) : (
            <div className="space-y-3">
              {stats.upcomingReviews.map((rec) => {
                const isDue = rec.nextReviewAt && rec.nextReviewAt <= todayKey;
                const stageDays =
                  userState.settings.reviewIntervalDays[rec.reviewStageIndex] ??
                  30;
                return (
                  <div
                    key={`rev-${rec.unifiedId}`}
                    className="p-4 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold tabular-nums flex flex-wrap items-center gap-2">
                        <span
                          className={
                            isDue
                              ? 'text-[#B84A39] dark:text-[#FCA5A5]'
                              : 'text-[#1B6B46] dark:text-[#6EE7B7]'
                          }
                        >
                          {isDue
                            ? 'مستحقة اليوم'
                            : `القادمة: ${formatArabicDateFromKey(rec.nextReviewAt)}`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#9C6F21] dark:text-[#D6A954]">
                          دورة {stageDays} يوم
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#133A2A] dark:text-[#F7F3EA]">
                          أعلى درجة: {rec.bestScorePct}%
                        </span>
                      </div>
                      <div className="font-display text-base font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                        {rec.firstLinePreview}
                      </div>
                      <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                        {rec.bookTitle} ({rec.hadithNumber}) · إتقان مبدئي:{' '}
                        {rec.initialMasteredAt
                          ? formatArabicDateFromKey(rec.initialMasteredAt.slice(0, 10))
                          : '—'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onJumpToHadith(rec.unifiedId)}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-xs font-bold cursor-pointer"
                    >
                      مراجعة الآن
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
