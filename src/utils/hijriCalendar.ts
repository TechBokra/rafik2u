import type { PointsLedger } from '../types.ts';

export interface HijriDateKeys {
  dailyDateKey: string;
  weekKey: string;
  hijriYearKey: string;
  hijriMonthKey: string;
  hijriMonthNumber: number;
  hijriMonthLabelAr: string;
  hijriYearLabelAr: string;
  hijriFullDateAr: string;
}

const HIJRI_MONTH_NAMES_AR = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
];

function getGregorianDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes ISO-like Saturday-based Islamic study week key so points reset cleanly each week.
 */
export function getWeekKey(date: Date): string {
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  // Day of week: 0=Sun..6=Sat -> start week on Saturday (6)
  const day = local.getDay();
  const diffToSaturday = (day + 1) % 7;
  local.setDate(local.getDate() - diffToSaturday);
  return getGregorianDateKey(local);
}

/**
 * Deterministic Hijri (Umm al-Qura) year and month keys using standard Intl APIs.
 */
export function getHijriKeys(date: Date = new Date()): HijriDateKeys {
  const dailyDateKey = getGregorianDateKey(date);
  const weekKey = getWeekKey(date);

  let hijriYearNum = 1448;
  let hijriMonthNum = 1;
  let hijriDayNum = 1;

  try {
    const formatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
    const parts = formatter.formatToParts(date);
    const yearPart = parts.find((p) => p.type === 'year')?.value ?? '';
    const monthPart = parts.find((p) => p.type === 'month')?.value ?? '';
    const dayPart = parts.find((p) => p.type === 'day')?.value ?? '';

    const parsedY = parseInt(yearPart.replace(/\D/g, ''), 10);
    const parsedM = parseInt(monthPart.replace(/\D/g, ''), 10);
    const parsedD = parseInt(dayPart.replace(/\D/g, ''), 10);

    if (Number.isFinite(parsedY) && parsedY > 1300) hijriYearNum = parsedY;
    if (Number.isFinite(parsedM) && parsedM >= 1 && parsedM <= 12) hijriMonthNum = parsedM;
    if (Number.isFinite(parsedD) && parsedD >= 1 && parsedD <= 31) hijriDayNum = parsedD;
  } catch {
    // Fallback if runtime lacks ICU islamic-umalqura
    try {
      const altFormatter = new Intl.DateTimeFormat('en-u-ca-islamic', {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
      });
      const parts = altFormatter.formatToParts(date);
      const parsedY = parseInt(
        (parts.find((p) => p.type === 'year')?.value ?? '').replace(/\D/g, ''),
        10
      );
      const parsedM = parseInt(
        (parts.find((p) => p.type === 'month')?.value ?? '').replace(/\D/g, ''),
        10
      );
      const parsedD = parseInt(
        (parts.find((p) => p.type === 'day')?.value ?? '').replace(/\D/g, ''),
        10
      );
      if (Number.isFinite(parsedY) && parsedY > 1300) hijriYearNum = parsedY;
      if (Number.isFinite(parsedM) && parsedM >= 1 && parsedM <= 12) hijriMonthNum = parsedM;
      if (Number.isFinite(parsedD) && parsedD >= 1 && parsedD <= 31) hijriDayNum = parsedD;
    } catch {
      // Keep safe defaults
    }
  }

  const hijriYearKey = String(hijriYearNum);
  const hijriMonthKey = `${hijriYearKey}-${String(hijriMonthNum).padStart(2, '0')}`;
  const hijriMonthLabelAr =
    HIJRI_MONTH_NAMES_AR[hijriMonthNum - 1] ?? `الشهر ${hijriMonthNum}`;
  const hijriYearLabelAr = `${hijriYearNum} هـ`;
  const hijriFullDateAr = `${hijriDayNum} ${hijriMonthLabelAr} ${hijriYearNum} هـ`;

  return {
    dailyDateKey,
    weekKey,
    hijriYearKey,
    hijriMonthKey,
    hijriMonthNumber: hijriMonthNum,
    hijriMonthLabelAr,
    hijriYearLabelAr,
    hijriFullDateAr,
  };
}

export function createZeroPointsLedger(date: Date = new Date()): PointsLedger {
  const keys = getHijriKeys(date);
  return {
    totalPoints: 0,
    dailyPoints: 0,
    dailyDateKey: keys.dailyDateKey,
    weeklyPoints: 0,
    weekKey: keys.weekKey,
    hijriMonthlyPoints: 0,
    hijriMonthKey: keys.hijriMonthKey,
    hijriYearlyPoints: 0,
    hijriYearKey: keys.hijriYearKey,
    lastAwardedAt: null,
  };
}

/**
 * Ensures period counters roll over automatically when day / week / Hijri month / Hijri year changes,
 * while preserving totalPoints intact.
 */
export function normalizePointsLedgerForDate(
  ledger: PointsLedger,
  date: Date = new Date()
): PointsLedger {
  const keys = getHijriKeys(date);
  return {
    totalPoints: Math.max(0, Math.round(ledger.totalPoints || 0)),
    dailyPoints:
      ledger.dailyDateKey === keys.dailyDateKey
        ? Math.max(0, Math.round(ledger.dailyPoints || 0))
        : 0,
    dailyDateKey: keys.dailyDateKey,
    weeklyPoints:
      ledger.weekKey === keys.weekKey
        ? Math.max(0, Math.round(ledger.weeklyPoints || 0))
        : 0,
    weekKey: keys.weekKey,
    hijriMonthlyPoints:
      ledger.hijriMonthKey === keys.hijriMonthKey
        ? Math.max(0, Math.round(ledger.hijriMonthlyPoints || 0))
        : 0,
    hijriMonthKey: keys.hijriMonthKey,
    hijriYearlyPoints:
      ledger.hijriYearKey === keys.hijriYearKey
        ? Math.max(0, Math.round(ledger.hijriYearlyPoints || 0))
        : 0,
    hijriYearKey: keys.hijriYearKey,
    lastAwardedAt: ledger.lastAwardedAt ?? null,
  };
}

export function awardPointsToLedger(
  ledger: PointsLedger,
  pointsDelta: number,
  date: Date = new Date()
): PointsLedger {
  const normalized = normalizePointsLedgerForDate(ledger, date);
  const delta = Math.max(0, Math.round(pointsDelta));
  if (delta <= 0) return normalized;

  return {
    ...normalized,
    totalPoints: normalized.totalPoints + delta,
    dailyPoints: normalized.dailyPoints + delta,
    weeklyPoints: normalized.weeklyPoints + delta,
    hijriMonthlyPoints: normalized.hijriMonthlyPoints + delta,
    hijriYearlyPoints: normalized.hijriYearlyPoints + delta,
    lastAwardedAt: date.toISOString(),
  };
}

export function computeProgressLevelLabel(params: {
  totalPoints: number;
  approvedPages: number;
  masteredHadiths: number;
  passedTajweed: number;
}): string {
  const score =
    params.totalPoints +
    params.approvedPages * 30 +
    params.masteredHadiths * 25 +
    params.passedTajweed * 15;
  if (score >= 1800) return 'حافظ راسخ';
  if (score >= 900) return 'متقن متقدّم';
  if (score >= 400) return 'مجتهد مثابر';
  if (score >= 120) return 'مواظب على الورد';
  return 'مبتدئ في المسار';
}
