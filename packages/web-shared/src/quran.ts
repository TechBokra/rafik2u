import { isQuranLoaded, loadPauseMarks, loadQuran, type PauseMarksData, type QuranData } from '@rafiq/quran-text';

let pending: Promise<void> | null = null;

/** Lazy-loads the verified Quran data as its own chunk (≈1.3 MB, cached by the browser). */
export function ensureQuran(): Promise<void> {
  if (isQuranLoaded()) return Promise.resolve();
  pending ??= Promise.all([import('@rafiq/quran-text/data'), import('@rafiq/quran-text/pause-marks')]).then(([m, pm]) => {
    loadQuran((m.default ?? m) as unknown as QuranData);
    loadPauseMarks((pm.default ?? pm) as unknown as PauseMarksData);   // display-only waqf signs (≈36 KB)
  });
  return pending;
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const arNum = (n: number | string) => String(n).replace(/[0-9]/g, d => AR_DIGITS[Number(d)]);
