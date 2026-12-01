import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import {
  MemorizationLevel,
  MemorizationPlan,
  QuranAyah,
  SurahSummary,
} from '../types';
import { generateDailySchedule } from '../utils/quranQuizGenerator';

export const MEMORIZATION_LEVEL_META: Record<
  MemorizationLevel,
  { label: string; description: string; badgeClass: string }
> = {
  new: {
    label: 'جديد',
    description: 'حفظ جديد يحتاج تثبيتاً هادئاً وتكراراً مركزاً',
    badgeClass: 'text-[#9C6F21] dark:text-[#D6A954]',
  },
  needs_review: {
    label: 'يحتاج مراجعة',
    description: 'محفوظ سابقاً ويحتاج ربطاً وتداخلاً يومياً لتثبيته',
    badgeClass: 'text-[#B84A39] dark:text-[#FCA5A5]',
  },
  mastered: {
    label: 'متقن',
    description: 'حفظ متين تُجعل له مراجعة دورية سريعة للحفاظ عليه',
    badgeClass: 'text-[#1B6B46] dark:text-[#6EE7B7]',
  },
};

interface MemorizationPlanSetupFormProps {
  surahs: SurahSummary[];
  surahsLoading: boolean;
  surahsError: string | null;
  ayahsCache: Record<number, QuranAyah[]>;
  ayahsLoading: boolean;
  ayahsError: string | null;
  onReloadSurahs: () => Promise<void>;
  onEnsureSurahAyahs: (surahNumber: number) => Promise<QuranAyah[]>;
  onCreatePlan: (plan: MemorizationPlan) => void;
}

export const MemorizationPlanSetupForm: React.FC<
  MemorizationPlanSetupFormProps
> = ({
  surahs,
  surahsLoading,
  surahsError,
  ayahsCache,
  ayahsLoading,
  ayahsError,
  onReloadSurahs,
  onEnsureSurahAyahs,
  onCreatePlan,
}) => {
  const [surahSearch, setSurahSearch] = useState('');
  const [setupSurahNumber, setSetupSurahNumber] = useState<number>(112);
  const [setupFromAyah, setSetupFromAyah] = useState<number>(1);
  const [setupToAyah, setSetupToAyah] = useState<number>(4);
  const [setupAyahsPerDay, setSetupAyahsPerDay] = useState<number>(2);
  const [setupLevel, setSetupLevel] = useState<MemorizationLevel>('new');

  useEffect(() => {
    void onEnsureSurahAyahs(setupSurahNumber).catch(() => {});
  }, [setupSurahNumber]);

  const selectedSetupSurah = useMemo(
    () => surahs.find((s) => s.number === setupSurahNumber) ?? null,
    [surahs, setupSurahNumber]
  );

  const handleSelectSetupSurah = (surah: SurahSummary) => {
    setSetupSurahNumber(surah.number);
    setSetupFromAyah(1);
    const defaultEnd = Math.min(surah.numberOfAyahs, 10);
    setSetupToAyah(defaultEnd);
    setSetupAyahsPerDay(Math.min(defaultEnd, 5));
  };

  const filteredSurahs = useMemo(() => {
    const q = surahSearch.trim();
    if (!q) return surahs;
    return surahs.filter(
      (s) =>
        s.name.includes(q) ||
        s.englishName.toLowerCase().includes(q.toLowerCase()) ||
        String(s.number) === q
    );
  }, [surahs, surahSearch]);

  const previewSchedule = useMemo(
    () =>
      generateDailySchedule(
        setupFromAyah,
        setupToAyah,
        setupAyahsPerDay,
        setupLevel
      ),
    [setupFromAyah, setupToAyah, setupAyahsPerDay, setupLevel]
  );

  const setupPreviewAyahs = useMemo(() => {
    const list = ayahsCache[setupSurahNumber] ?? [];
    return list.filter(
      (a) => a.numberInSurah >= setupFromAyah && a.numberInSurah <= setupToAyah
    );
  }, [ayahsCache, setupSurahNumber, setupFromAyah, setupToAyah]);

  const handleCreateNewPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const surahName =
      selectedSetupSurah?.name ?? `سورة رقم ${setupSurahNumber}`;
    const maxAyahs = selectedSetupSurah?.numberOfAyahs ?? setupToAyah;
    const safeFrom = Math.max(1, Math.min(setupFromAyah, maxAyahs));
    const safeTo = Math.max(safeFrom, Math.min(setupToAyah, maxAyahs));
    const schedule = generateDailySchedule(
      safeFrom,
      safeTo,
      setupAyahsPerDay,
      setupLevel
    );

    const newPlan: MemorizationPlan = {
      id: `plan-${Date.now()}`,
      surahNumber: setupSurahNumber,
      surahName,
      fromAyah: safeFrom,
      toAyah: safeTo,
      ayahsPerDay: setupAyahsPerDay,
      level: setupLevel,
      createdAt: new Date().toISOString(),
      schedule,
    };

    try {
      await onEnsureSurahAyahs(setupSurahNumber);
    } catch {
      // Plan can still be created and will retry fetch when reading
    }

    onCreatePlan(newPlan);
  };

  return (
    <form
      onSubmit={handleCreateNewPlan}
      className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
    >
      {/* Left Form Controls (Right in RTL) */}
      <section className="lg:col-span-7 rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-6">
        <div className="space-y-3">
          <h3 className="font-display text-2xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
            ١. اختيار السورة
          </h3>

          <div className="relative">
            <Search
              className="w-4 h-4 text-[#7C7260] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={surahSearch}
              onChange={(e) => setSurahSearch(e.target.value)}
              placeholder="ابحث باسم السورة أو رقمها (مثلاً: الكهف، الملك، 112)..."
              className="w-full min-h-[44px] pr-10 pl-4 py-2 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] text-sm text-[#1A2A22] dark:text-[#F7F3EA]"
            />
          </div>

          {surahsLoading ? (
            <div className="p-4 text-sm text-[#6B6254] flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري تحميل قائمة السور الموثقة...</span>
            </div>
          ) : surahsError ? (
            <div className="p-4 rounded-xl bg-[#B84A39]/10 text-[#B84A39] dark:text-[#FCA5A5] text-sm flex items-center justify-between gap-2">
              <span>{surahsError}</span>
              <button
                type="button"
                onClick={() => void onReloadSurahs()}
                className="underline font-bold cursor-pointer"
              >
                إعادة المحاولة
              </button>
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto rounded-2xl border border-[#E5DEC9] dark:border-[#224434] divide-y divide-[#EFE8D8] dark:divide-[#1E3B2D]">
              {filteredSurahs.map((s) => {
                const selected = s.number === setupSurahNumber;
                return (
                  <button
                    key={s.number}
                    type="button"
                    onClick={() => handleSelectSetupSurah(s)}
                    className={`w-full min-h-[46px] px-4 py-2.5 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#133A2A] text-[#F7F3EA] dark:bg-[#C69749] dark:text-[#133A2A]'
                        : 'hover:bg-[#F7F3EA] dark:hover:bg-[#173326]'
                    }`}
                  >
                    <span className="font-display text-lg font-bold">
                      <span className="tabular-nums opacity-75 ml-2">
                        {s.number}.
                      </span>
                      {s.name}
                    </span>
                    <span className="text-xs tabular-nums opacity-80">
                      {s.numberOfAyahs} آية
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Ayah Range & 3. Daily Count */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#ECE4D4] dark:border-[#214232]">
          <div>
            <label
              htmlFor="from-ayah"
              className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] mb-1.5"
            >
              من الآية
            </label>
            <input
              id="from-ayah"
              type="number"
              min={1}
              max={selectedSetupSurah?.numberOfAyahs ?? 286}
              value={setupFromAyah}
              onChange={(e) => {
                const v = Math.max(1, Number(e.target.value) || 1);
                setSetupFromAyah(v);
                if (v > setupToAyah) setSetupToAyah(v);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] tabular-nums font-bold"
            />
          </div>

          <div>
            <label
              htmlFor="to-ayah"
              className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] mb-1.5"
            >
              إلى الآية
            </label>
            <input
              id="to-ayah"
              type="number"
              min={setupFromAyah}
              max={selectedSetupSurah?.numberOfAyahs ?? 286}
              value={setupToAyah}
              onChange={(e) => {
                const max = selectedSetupSurah?.numberOfAyahs ?? 286;
                const v = Math.min(
                  max,
                  Math.max(setupFromAyah, Number(e.target.value) || setupFromAyah)
                );
                setSetupToAyah(v);
              }}
              className="w-full min-h-[46px] px-3 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] tabular-nums font-bold"
            />
          </div>

          <div>
            <label
              htmlFor="ayahs-per-day"
              className="block text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] mb-1.5"
            >
              آيات يومياً
            </label>
            <input
              id="ayahs-per-day"
              type="number"
              min={1}
              max={50}
              value={setupAyahsPerDay}
              onChange={(e) =>
                setSetupAyahsPerDay(
                  Math.max(1, Math.min(50, Number(e.target.value) || 1))
                )
              }
              className="w-full min-h-[46px] px-3 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] tabular-nums font-bold"
            />
          </div>
        </div>

        {/* 4. Memorization Level */}
        <div className="space-y-3 pt-2 border-t border-[#ECE4D4] dark:border-[#214232]">
          <div className="text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA]">
            ٤. مستوى الحفظ الحالي لهذا المقطع
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(['new', 'needs_review', 'mastered'] as MemorizationLevel[]).map(
              (lvl) => {
                const active = setupLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSetupLevel(lvl)}
                    className={`p-4 rounded-2xl border text-right transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#133A2A] text-[#F7F3EA] border-[#133A2A] dark:bg-[#193B2C] dark:border-[#C69749]'
                        : 'bg-[#F7F3EA] dark:bg-[#0F241A] border-[#DFD6C5] dark:border-[#244736]'
                    }`}
                  >
                    <div className="font-bold text-base">
                      {MEMORIZATION_LEVEL_META[lvl].label}
                    </div>
                    <div
                      className={`text-xs mt-1 ${
                        active
                          ? 'text-[#E5DDCC]'
                          : 'text-[#6B6254] dark:text-[#BFB6A4]'
                      }`}
                    >
                      {MEMORIZATION_LEVEL_META[lvl].description}
                    </div>
                  </button>
                );
              }
            )}
          </div>
        </div>

        <button
          type="submit"
          className="min-h-[48px] w-full px-6 py-3 rounded-xl bg-[#C69749] hover:bg-[#B38538] text-[#133A2A] font-bold text-base transition-colors cursor-pointer"
        >
          إنشاء جدول المراجعة اليومي ({previewSchedule.length} أيام)
        </button>
      </section>

      {/* Verified Ayah Text Preview */}
      <section className="lg:col-span-5 rounded-3xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#DFD6C5] dark:border-[#244736] p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[#ECE4D4] dark:border-[#214232] pb-3">
          <h3 className="font-display text-xl font-bold text-[#133A2A] dark:text-[#F7F3EA]">
            معاينة النص القرآني الموثق
          </h3>
          <span className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
            الرسم العثماني
          </span>
        </div>

        {ayahsLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-[#6B6254]">
            <Loader2 className="w-5 h-5 animate-spin text-[#C69749]" />
            <span>جاري جلب الآيات الكريمة من المصدر الموثوق...</span>
          </div>
        ) : ayahsError ? (
          <div className="p-4 rounded-xl bg-[#B84A39]/10 text-[#B84A39] dark:text-[#FCA5A5] text-sm space-y-2">
            <p>{ayahsError}</p>
            <button
              type="button"
              onClick={() => void onEnsureSurahAyahs(setupSurahNumber)}
              className="underline font-bold cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto space-y-3 pl-1">
            {setupPreviewAyahs.slice(0, 12).map((ayah) => (
              <div
                key={ayah.number}
                dir="rtl"
                className="p-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] font-quran text-xl sm:text-2xl leading-[2.4] text-[#1A2A22] dark:text-[#F7F3EA]"
              >
                {ayah.text}{' '}
                <span className="text-[#9C6F21] dark:text-[#D6A954] text-base tabular-nums">
                  ﴿{ayah.numberInSurah}﴾
                </span>
              </div>
            ))}
            {setupPreviewAyahs.length > 12 && (
              <div className="text-xs text-center text-[#6B6254] dark:text-[#BFB6A4]">
                يعرض أول ١٢ آية من النطاق المختار ({setupPreviewAyahs.length} آية إجمالاً)
              </div>
            )}
          </div>
        )}
      </section>
    </form>
  );
};
