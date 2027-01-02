/**
 * Mutashabihat and similar ayahs (QUL, CC BY 4.0; see docs/CONTENT-LICENSES.md). Pure helpers over the vendored
 * datasets, which the apps load lazily. Word positions in the datasets follow Tanzil numbering: in ayah 1 of every
 * surah except al-Fatiha and at-Tawbah they count the 4 basmala words, which Rafiq's ayah text does not contain.
 */
export type MutashabihEntry = { id: number; source: string; range: [number, number]; ayahs: Record<string, [number, number][]> };
export type SimilarAyahData = Record<string, { key: string; score: number; coverage: number; words: [number, number][] }[]>;
const lexical = (w: string) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(w);
const basmalaOffset = (surah: number, ayah: number) => (ayah === 1 && surah !== 1 && surah !== 9 ? 4 : 0);
const parseKey = (k: string) => { const [s, a] = k.split(':').map(Number); return { surah: s, ayah: a }; };

/** The words of `text` at Tanzil positions [from, to] (1-based, inclusive), or null when they fall outside the ayah. */
export function wordsAt(text: string, surah: number, ayah: number, [from, to]: [number, number]): string | null {
  const ws = text.split(/\s+/).filter(lexical), off = basmalaOffset(surah, ayah);
  const a = from - off, b = to - off;
  if (a < 1 || b > ws.length || a > b) return null;
  return ws.slice(a - 1, b).join(' ');
}

export function indexMutashabihat(entries: readonly MutashabihEntry[]): Map<string, MutashabihEntry[]> {
  const m = new Map<string, MutashabihEntry[]>();
  for (const e of entries) for (const k of Object.keys(e.ayahs)) { const l = m.get(k) ?? []; l.push(e); m.set(k, l); }
  return m;
}
export interface MutashabihNote { surah: number; ayah: number; phrase: string; elsewhere: { surah: number; ayah: number }[] }
/** Repeated phrases in ayahs from..to of a surah, each with the other places it occurs (outside this passage). */
export function mutashabihatIn(index: Map<string, MutashabihEntry[]>, textAt: (s: number, a: number) => string, surah: number, from: number, to: number, limit = 8): MutashabihNote[] {
  const out: MutashabihNote[] = [], seen = new Set<number>();
  for (let a = from; a <= to && out.length < limit; a++) {
    for (const e of index.get(`${surah}:${a}`) ?? []) {
      if (seen.has(e.id)) continue;
      const pos = e.ayahs[`${surah}:${a}`]?.[0];
      const phrase = pos ? wordsAt(textAt(surah, a), surah, a, pos) : null;
      if (!phrase) continue;
      const elsewhere = Object.keys(e.ayahs).map(parseKey).filter(x => !(x.surah === surah && x.ayah >= from && x.ayah <= to)).sort((x, y) => x.surah - y.surah || x.ayah - y.ayah);
      if (!elsewhere.length) continue;
      seen.add(e.id);
      out.push({ surah, ayah: a, phrase, elsewhere });
      if (out.length >= limit) break;
    }
  }
  return out;
}
/** Ayahs outside the passage that closely resemble one inside it (highest score first). */
export function similarAyahsIn(data: SimilarAyahData, surah: number, from: number, to: number, minScore = 70, limit = 6): { surah: number; ayah: number; like: { surah: number; ayah: number }; score: number }[] {
  const out: { surah: number; ayah: number; like: { surah: number; ayah: number }; score: number }[] = [];
  for (let a = from; a <= to; a++) for (const s of data[`${surah}:${a}`] ?? []) {
    const like = parseKey(s.key);
    if (s.score < minScore || (like.surah === surah && like.ayah >= from && like.ayah <= to)) continue;
    out.push({ surah, ayah: a, like, score: s.score });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, limit);
}

/** Surahs of the ayahs most similar to this one (for quiz distractors), best first, excluding its own surah. */
export function similarSurahsOf(data: SimilarAyahData, surah: number, ayah: number, minScore = 60): number[] {
  const out: number[] = [];
  for (const s of [...(data[`${surah}:${ayah}`] ?? [])].sort((a, b) => b.score - a.score)) {
    const n = Number(s.key.split(':')[0]);
    if (s.score >= minScore && n !== surah && !out.includes(n)) out.push(n);
  }
  return out;
}

/** Ayahs most similar to this one (mutashabihat quiz options), best first, excluding itself. */
export function similarAyahRefsOf(data: SimilarAyahData, surah: number, ayah: number, minScore = 60, limit = 6): { surah: number; ayah: number }[] {
  return [...(data[`${surah}:${ayah}`] ?? [])].filter(s => s.score >= minScore).sort((a, b) => b.score - a.score)
    .map(s => parseKey(s.key)).filter(r => !(r.surah === surah && r.ayah === ayah)).slice(0, limit);
}
