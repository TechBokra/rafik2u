/**
 * Gradual hiding of words (memorization method, 0.6): the learner keeps the start of each ayah as a cue and hides
 * more of it step by step. Level 0 shows everything; 1 hides the last quarter of the words; 2 the last half;
 * 3 all but the first word; 4 every word. Pause and other marks are never hidden. The canonical text is not changed:
 * the function only says which words to cover.
 */
export const HIDE_LEVELS = [0, 1, 2, 3, 4] as const;
export const HIDE_LEVEL_AR = ['النص كاملًا', 'إخفاء الربع الأخير', 'إخفاء النصف الأخير', 'أول كلمة فقط', 'إخفاء الكل'] as const;
export type MaskedWord = { text: string; hidden: boolean };
const lexical = (w: string) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(w);

export function maskAyahWords(canonical: string, level: number): MaskedWord[] {
  const words = canonical.trim().split(/\s+/).filter(Boolean);
  const lex = words.map((w, i) => (lexical(w) ? i : -1)).filter(i => i >= 0);
  const n = lex.length, lv = Math.max(0, Math.min(4, Math.floor(level)));
  const keep = lv === 0 ? n : lv === 1 ? Math.ceil(n * 0.75) : lv === 2 ? Math.ceil(n * 0.5) : lv === 3 ? Math.min(1, n) : 0;
  const hidden = new Set(lex.slice(keep));
  return words.map((text, i) => ({ text, hidden: hidden.has(i) }));
}

/** Cue for hidden self-recitation: first words of the first ayah and last words of the last ayah (canonical text). */
export function segmentCue(first: string, last: string, n = 3): { start: string; end: string } {
  const w = (t: string) => t.trim().split(/\s+/).filter(Boolean);
  const a = w(first), b = w(last).filter(lexical);
  return { start: a.slice(0, Math.min(n, a.length)).join(' '), end: b.slice(Math.max(0, b.length - n)).join(' ') };
}
