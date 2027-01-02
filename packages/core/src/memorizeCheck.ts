import type { SurahAyahRange } from './ayahRanges';

/**
 * End of a new-memorization segment (Omar, 0.7 review): «هل أتممت حفظك أم تبقّى لديك بعض الآيات؟»
 * The learner types the ayahs still left, e.g. «١-١٠», «1، 2، 3» or «٣ و٥ إلى ٧».
 * Returns the ayah numbers left (inside the segment), or an Arabic error message.
 */
export function parseRemainingAyahs(input: string, segment: SurahAyahRange): { ayahs: number[] } | { error: string } {
  const t = input.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/(\d)\s*(?:-|–|—|إلى|الى|حتى)\s*(\d)/g, '$1-$2');
  const parts = t.split(/[\s،,؛;و]+/).map(x => x.trim()).filter(Boolean);
  if (!parts.length) return { error: 'اكتب أرقام الآيات المتبقية، مثل ٣-٥ أو ٣، ٤.' };
  const out = new Set<number>();
  for (const p of parts) {
    const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(p);
    if (!m) return { error: `لم أفهم «${p}». اكتب أرقامًا فقط، مثل ٣-٥ أو ٣، ٤.` };
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    if (a > b) return { error: `البداية أكبر من النهاية في «${p}».` };
    if (a < segment.from || b > segment.to) return { error: `الآيات يجب أن تكون بين ${segment.from} و${segment.to}.` };
    for (let x = a; x <= b; x++) out.add(x);
  }
  return { ayahs: [...out].sort((x, y) => x - y) };
}

/** The parts of the segment the learner did memorize (everything except the ayahs left). */
export function memorizedParts(segment: SurahAyahRange, left: readonly number[]): SurahAyahRange[] {
  const skip = new Set(left), out: SurahAyahRange[] = [];
  for (let a = segment.from; a <= segment.to; a++) {
    if (skip.has(a)) continue;
    const last = out[out.length - 1];
    if (last && last.to === a - 1) last.to = a; else out.push({ surah: segment.surah, from: a, to: a });
  }
  return out;
}
