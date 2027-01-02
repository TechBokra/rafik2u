/**
 * Reading aids for the Mushaf, from the same reviewed sources as Mahyay (docs/CONTENT-LICENSES.md):
 * «المختصر في التفسير» and «الوجيز» (tafsir, shown as written), surah info and aims, hizb quarters and sajdas.
 * Never mixed into the canonical Quran text.
 */
export interface SurahInfo { s: number; nuzul: number; type: string; cls: string; sujud: string; words: number; letters: number; begin: string; goal: string }
export interface ContentMeta { format: string; surahInfo: SurahInfo[]; surahInfoCredit: string; quarterStartIds: number[]; sajdaIds: number[]; quartersCredit: string }
export interface TafsirData { format: string; sourceId: string; credit: string; ayahs: string[] }
export type TafsirKind = 'mukhtasar' | 'wajiz';

let META: ContentMeta | null = null;
const TAFSIR: Partial<Record<TafsirKind, TafsirData>> = {};
export function loadContentMeta(d: ContentMeta): void {
  if (d.format !== 'rafiq-content-meta/1' || d.surahInfo.length !== 114 || d.quarterStartIds.length !== 240) throw new Error('Unexpected content meta');
  META = d;
}
export const hasContentMeta = () => META !== null;
export const surahInfo = (n: number): SurahInfo | null => META?.surahInfo[n - 1] ?? null;
export const surahInfoCredit = () => META?.surahInfoCredit ?? '';

/** Hizb quarter containing the ayah: hizb 1–60, quarter 1–4 (1 = start of the hizb). */
export function quarterOfId(id: number): { hizb: number; quarter: number } | null {
  if (!META) return null;
  let i = 0; while (i + 1 < 240 && META.quarterStartIds[i + 1] <= id) i++;
  return { hizb: Math.floor(i / 4) + 1, quarter: (i % 4) + 1 };
}
/** Quarters that begin inside [fromId, toId] (for the page header: «بداية الحزب ٣» / «ربع الحزب ٣»). */
export function quarterStartsIn(fromId: number, toId: number): { id: number; hizb: number; quarter: number }[] {
  if (!META) return [];
  return META.quarterStartIds.flatMap((id, i) => id >= fromId && id <= toId ? [{ id, hizb: Math.floor(i / 4) + 1, quarter: (i % 4) + 1 }] : []);
}
export const isSajdaId = (id: number) => !!META?.sajdaIds.includes(id);
/** Arabic label for a quarter start, as printed in the Mushaf margin. */
export const QUARTER_AR = ['بداية الحزب', 'ربع الحزب', 'نصف الحزب', 'ثلاثة أرباع الحزب'] as const;

export function loadTafsir(kind: TafsirKind, d: TafsirData): void {
  if (d.format !== 'rafiq-tafsir/1' || d.ayahs.length !== 6236) throw new Error('Unexpected tafsir data');
  TAFSIR[kind] = d;
}
export const hasTafsir = (kind: TafsirKind) => !!TAFSIR[kind];
/** The tafsir text for an ayah id, or '' when this tafsir has no comment on it (al-Wajiz skips many ayahs). */
export const tafsirOf = (kind: TafsirKind, id: number): string => TAFSIR[kind]?.ayahs[id - 1] ?? '';
export const tafsirCredit = (kind: TafsirKind) => TAFSIR[kind]?.credit ?? '';
