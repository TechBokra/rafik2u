/**
 * @rafiq/quran-text — verified Hafs (Madani, 604-page) Uthmani text and navigation.
 * Data is generated and verified by scripts/build-data.mjs; never edit data/ by hand.
 *
 * The data is injected once with `loadQuran(data)` so each app decides how to ship it:
 * the mobile app bundles it, the web app lazy-loads it as a separate chunk.
 */
export interface SurahInfo { n: number; name: string; ayahs: number; type: string; firstAyahId: number }
export interface QuranData {
  format: string; riwaya: string; mushaf: string;
  sources: Record<string, { package: string; integrity: string; license: string; origin?: string }>;
  surahs: SurahInfo[]; pageStart: number[]; juzStart: number[]; ayahs: string[];
}
export interface AyahRef { surah: number; ayah: number; id: number; text: string }

export const TOTAL_PAGES = 604;
export const TOTAL_AYAHS = 6236;

let Q: QuranData | null = null;

export function loadQuran(data: QuranData): void {
  if (data.format !== 'rafiq-quran-hafs/1' || data.ayahs.length !== TOTAL_AYAHS || data.pageStart.length !== TOTAL_PAGES) {
    throw new Error('Unexpected Quran data format');
  }
  Q = data;
}
export const isQuranLoaded = () => Q !== null;
function q(): QuranData { if (!Q) throw new Error('Quran data not loaded'); return Q; }

export const surahs = (): SurahInfo[] => q().surahs;
export const getSurah = (n: number): SurahInfo => {
  const s = q().surahs[n - 1];
  if (!s) throw new RangeError(`Invalid surah ${n}`);
  return s;
};

/** Global 1-based ayah id → surah/ayah. */
export function refFromId(id: number): AyahRef {
  const d = q();
  if (id < 1 || id > TOTAL_AYAHS) throw new RangeError(`Invalid ayah id ${id}`);
  let lo = 0, hi = d.surahs.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (d.surahs[mid].firstAyahId <= id) lo = mid; else hi = mid - 1; }
  const s = d.surahs[lo];
  return { surah: s.n, ayah: id - s.firstAyahId + 1, id, text: d.ayahs[id - 1] };
}

export function ayahId(surah: number, ayah: number): number {
  const s = getSurah(surah);
  if (ayah < 1 || ayah > s.ayahs) throw new RangeError(`Invalid ayah ${surah}:${ayah}`);
  return s.firstAyahId + ayah - 1;
}

export const getAyah = (surah: number, ayah: number): AyahRef => refFromId(ayahId(surah, ayah));

/** Page (1..604) that contains an ayah. */
export function pageOfAyahId(id: number): number {
  const ps = q().pageStart;
  let lo = 0, hi = ps.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ps[mid] <= id) lo = mid; else hi = mid - 1; }
  return lo + 1;
}

export function juzOfAyahId(id: number): number {
  const js = q().juzStart;
  let j = 1;
  for (let i = 0; i < js.length; i++) if (js[i] <= id) j = i + 1;
  return j;
}

/** Pages of a juz (1–30): from the page where it starts to the page before the next juz starts (or shares that page). */
export function juzPages(j: number): { fromPage: number; toPage: number } {
  const js = q().juzStart;
  if (!(j >= 1 && j <= 30)) throw new RangeError('juz out of range');
  const from = pageOfAyahId(js[j - 1]), to = j === 30 ? 604 : pageOfAyahId(js[j] - 1);
  return { fromPage: from, toPage: to };
}

/** All ayahs on a mushaf page, in order. */
export function getPage(page: number): AyahRef[] {
  const ps = q().pageStart;
  if (page < 1 || page > TOTAL_PAGES) throw new RangeError(`Invalid page ${page}`);
  const first = ps[page - 1];
  const last = page === TOTAL_PAGES ? TOTAL_AYAHS : ps[page] - 1;
  const out: AyahRef[] = [];
  for (let id = first; id <= last; id++) out.push(refFromId(id));
  return out;
}

/** Short label like «البقرة ٢٥٥» or a page range description. */
export function pageLabel(page: number): string {
  const ayahs = getPage(page);
  const a = ayahs[0], b = ayahs[ayahs.length - 1];
  const nm = (n: number) => getSurah(n).name;
  return a.surah === b.surah ? `${nm(a.surah)} ${a.ayah}–${b.ayah}` : `${nm(a.surah)} ${a.ayah} – ${nm(b.surah)} ${b.ayah}`;
}

export const firstPageOfSurah = (n: number) => pageOfAyahId(getSurah(n).firstAyahId);
export const lastPageOfSurah = (n: number) => pageOfAyahId(getSurah(n).firstAyahId + getSurah(n).ayahs - 1);
export const sourcesInfo = () => q().sources;

/**
 * Pages whose every ayah belongs to the given surahs. Pages shared with an unselected surah are
 * returned separately as `partial`, so the student decides about them explicitly.
 */
export function pagesCoveredBySurahs(selected: Iterable<number>): { full: number[]; partial: number[] } {
  const set = new Set(selected);
  const full: number[] = [], partial: number[] = [];
  for (let p = 1; p <= TOTAL_PAGES; p++) {
    const ss = new Set(getPage(p).map(a => a.surah));
    const hit = [...ss].filter(s => set.has(s)).length;
    if (hit === ss.size) full.push(p); else if (hit > 0) partial.push(p);
  }
  return { full, partial };
}

/**
 * Display mapping for the KFGQPC text. The King Fahd Complex encoding uses three code points as
 * *open (staggered) tanween* by font convention; Unicode has dedicated characters for them.
 *   U+0657 → U+08F0 ARABIC OPEN FATHATAN
 *   U+065E → U+08F1 ARABIC OPEN DAMMATAN
 *   U+0656 → U+08F2 ARABIC OPEN KASRATAN
 * Applied only when rendering with a standards-based font (Amiri Quran). The stored canonical
 * text, its checksum and the comparison engine are never changed.
 */
const DISPLAY_MAP: Record<string, string> = { '\u0657': '\u08F0', '\u065E': '\u08F1', '\u0656': '\u08F2' };
export function toDisplayText(text: string): string {
  return text.replace(/[\u0656\u0657\u065E]/g, c => DISPLAY_MAP[c]);
}

/**
 * Pause marks (waqf signs ۖ ۗ ۘ ۙ ۚ ۛ ۜ) from Tanzil's "with pause marks" edition of the same release,
 * kept apart from the canonical text (data/pause-marks.json, verified by scripts/build-data.mjs).
 * For DISPLAY only: comparison, search and checksums always use the canonical text without them.
 */
export interface PauseMarksData { format: string; ayahs: string[] }
let PM: string[] | null = null;
export function loadPauseMarks(data: PauseMarksData): void {
  if (data.format !== 'rafiq-pause-marks/1' || data.ayahs.length !== TOTAL_AYAHS) throw new Error('Unexpected pause-marks format');
  PM = data.ayahs;
}
export const hasPauseMarks = () => PM !== null;
/** The ayah's canonical text with its pause marks inserted after their words (unchanged if marks are not loaded). */
export function withPauseMarks(ref: AyahRef): string {
  const e = PM?.[ref.id - 1];
  if (!e) return ref.text;
  const words = ref.text.split(' '), after = new Map<number, string>();
  // Two marks after one word stay two tokens, as in the source line (e.g. «ۜ ۗ»).
  for (const m of e.split(',')) { const k = parseInt(m, 10), mark = m.slice(String(k).length); after.set(k, after.has(k) ? `${after.get(k)} ${mark}` : mark); }
  return words.map((w, i) => after.has(i + 1) ? `${w} ${after.get(i + 1)}` : w).join(' ');
}
export * from './content';
