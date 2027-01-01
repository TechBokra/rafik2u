import { isQuranLoaded, loadContentMeta, loadPauseMarks, loadQuran, loadTafsir, hasTafsir, type ContentMeta, type PauseMarksData, type QuranData, type TafsirData, type TafsirKind } from '@rafiq/quran-text';

let pending: Promise<void> | null = null;

/** Lazy-loads the verified Quran data as its own chunk (≈1.3 MB, cached by the browser). */
export function ensureQuran(): Promise<void> {
  if (isQuranLoaded()) return Promise.resolve();
  pending ??= Promise.all([import('@rafiq/quran-text/data'), import('@rafiq/quran-text/pause-marks'), import('@rafiq/quran-text/content-meta')]).then(([m, pm, cm]) => {
    loadQuran((m.default ?? m) as unknown as QuranData);
    loadContentMeta((cm.default ?? cm) as unknown as ContentMeta);   // surah info, hizb quarters (≈28 KB)
    loadPauseMarks((pm.default ?? pm) as unknown as PauseMarksData);   // display-only waqf signs (≈36 KB)
  });
  return pending;
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const arNum = (n: number | string) => String(n).replace(/[0-9]/g, d => AR_DIGITS[Number(d)]);

/** Tafsir is large (≈1–2 MB), so it loads only when the reader first opens it. */
const tafsirPending: Partial<Record<TafsirKind, Promise<void>>> = {};
export function ensureTafsir(kind: TafsirKind): Promise<void> {
  if (hasTafsir(kind)) return Promise.resolve();
  return tafsirPending[kind] ??= (kind === 'mukhtasar' ? import('@rafiq/quran-text/tafsir-mukhtasar') : import('@rafiq/quran-text/tafsir-wajiz'))
    .then(m => loadTafsir(kind, (m.default ?? m) as unknown as TafsirData));
}
