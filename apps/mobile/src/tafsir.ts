import { hasTafsir, loadTafsir, type TafsirData, type TafsirKind } from '@rafiq/quran-text';
/** Tafsir data (≈1–2 MB each) is required only when the reader first opens it. */
export function ensureTafsir(kind: TafsirKind): void {
  if (hasTafsir(kind)) return;
  const d = (kind === 'mukhtasar' ? require('@rafiq/quran-text/tafsir-mukhtasar') : require('@rafiq/quran-text/tafsir-wajiz')) as { default?: TafsirData } & TafsirData;
  loadTafsir(kind, d.default ?? d);
}
