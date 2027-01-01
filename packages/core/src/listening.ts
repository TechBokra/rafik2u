/**
 * «الاستماع» (Omar 0.7, item 10): whole surahs by any reciter in MP3Quran's catalogue, with search by name.
 * The catalogue is read at run time from MP3Quran's public API (https://www.mp3quran.net/api/v3/reciters) and cached.
 * Rights: MP3Quran's own statement allows use of its files and links (docs/AUDIO-RIGHTS-REGISTER.md); producers' rights
 * are not cleared, so this section follows the same release gate as the other MP3Quran sources (internal builds and
 * allow-listed web accounts only) until the owner approves it for production.
 */
export const MP3QURAN_RECITERS_API = 'https://www.mp3quran.net/api/v3/reciters?language=ar';
export interface ListenMoshaf { id: number; name: string; server: string; surahs: number[] }
export interface ListenReciter { id: number; name: string; moshaf: ListenMoshaf[] }

/** Parse the API response; keeps only https servers and valid surah numbers, sorted by Arabic name. */
export function parseMp3QuranReciters(json: unknown): ListenReciter[] {
  const list = (json as { reciters?: unknown[] })?.reciters;
  if (!Array.isArray(list)) throw new Error('Unexpected MP3Quran response');
  const out: ListenReciter[] = [];
  for (const r of list as { id?: unknown; name?: unknown; moshaf?: unknown[] }[]) {
    if (typeof r.id !== 'number' || typeof r.name !== 'string' || !Array.isArray(r.moshaf)) continue;
    const moshaf: ListenMoshaf[] = [];
    for (const m of r.moshaf as { id?: unknown; name?: unknown; server?: unknown; surah_list?: unknown }[]) {
      if (typeof m.id !== 'number' || typeof m.name !== 'string' || typeof m.server !== 'string' || !/^https:\/\/[a-z0-9.-]+\.mp3quran\.net\//i.test(m.server)) continue;
      const surahs = String(m.surah_list ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 114);
      if (surahs.length) moshaf.push({ id: m.id, name: m.name.trim(), server: m.server.endsWith('/') ? m.server : m.server + '/', surahs: [...new Set(surahs)].sort((a, b) => a - b) });
    }
    if (moshaf.length) out.push({ id: r.id, name: r.name.trim(), moshaf });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

const fold = (t: string) => t.normalize('NFC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
/** «ابحث عن قارئ»: tolerant of hamza/alif forms, ta marbuta, tashkeel and word order. */
export function searchReciters(list: readonly ListenReciter[], query: string): ListenReciter[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return [...list];
  return list.filter(r => { const n = fold(r.name); return words.every(w => n.includes(w)); });
}
/** URL of a whole surah in a moshaf (three-digit file names, e.g. 001.mp3). */
export function surahFileUrl(m: ListenMoshaf, surah: number): string {
  if (!m.surahs.includes(surah)) throw new RangeError('surah not in this recitation');
  return m.server + String(surah).padStart(3, '0') + '.mp3';
}
/** Moshaf names that are Hafs 'an 'Asim come first (the riwaya of the app's text). */
export const isHafs = (m: ListenMoshaf) => /حفص/.test(m.name);
