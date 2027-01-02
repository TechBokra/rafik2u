/**
 * RESEARCH TRACK R1 (hidden mushaf with live recognition) — not used by any learner screen.
 * Aligns recognized words (from a speech recognizer, possibly partial) to the canonical words of a passage, so a
 * prototype can reveal words as they are recited and mark the ones that differ. Deterministic; the recognizer is
 * outside this module. A "wrong" mark here only means "the recognizer's text differs", never a verdict on the
 * reciter: recognizers make mistakes, and no accuracy may be claimed before it is measured on consented audio.
 */
import { isWordMatchingUthmaniWord } from './quran/textDiff';

export type TrackedWord = { text: string; status: 'pending' | 'matched' | 'differs' | 'skipped'; heard?: string };
const lexical = (w: string) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(w);
const fold = (w: string) => w.replace(/[^\u0621-\u063A\u0641-\u064A\u0671]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** 0 for a match; 0.5–1.3 for a substitution, cheaper when the letters are close (so a near-miss aligns to its word). */
const subCost = (a: string, b: string) => { const x = fold(a), y = fold(b); const sim = 1 - lev(x, y) / Math.max(1, x.length, y.length); return 0.5 + 0.8 * (1 - sim); };

/** Needleman–Wunsch over words; only the expected prefix that the recognized text reaches is decided. */
export function trackRecitation(expected: readonly string[], recognized: string): TrackedWord[] {
  const exp = expected.filter(lexical), heard = recognized.trim().split(/\s+/).filter(Boolean);
  const out: TrackedWord[] = exp.map(text => ({ text, status: 'pending' }));
  if (!heard.length) return out;
  const n = exp.length, m = heard.length, INF = 1e9;
  const same = (i: number, j: number) => isWordMatchingUthmaniWord(heard[j], exp[i]);
  // cost[i][j]: aligning exp[0..i) with heard[0..j); free trailing expected words (not yet recited).
  const cost = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(INF));
  const move = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  cost[0][0] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (i === 0 && j === 0) continue;
    let best = INF, mv = 0;
    if (i > 0 && j > 0) { const c = cost[i - 1][j - 1] + (same(i - 1, j - 1) ? 0 : subCost(exp[i - 1], heard[j - 1])); if (c < best) { best = c; mv = 1; } }
    if (i > 0) { const c = cost[i - 1][j] + 0.9; if (c < best) { best = c; mv = 2; } }   // expected word skipped
    if (j > 0) { const c = cost[i][j - 1] + 1; if (c < best) { best = c; mv = 3; } }   // extra heard word
    cost[i][j] = best; move[i][j] = mv;
  }
  let end = 0;
  for (let i = 0; i <= n; i++) if (cost[i][m] < cost[end][m] || (cost[i][m] === cost[end][m] && i > end && cost[i][m] < INF)) end = i;
  let i = end, j = m;
  while (i > 0 || j > 0) {
    const mv = move[i][j];
    if (mv === 1) { out[i - 1] = { text: exp[i - 1], status: same(i - 1, j - 1) ? 'matched' : 'differs', heard: heard[j - 1] }; i--; j--; }
    else if (mv === 2) { out[i - 1] = { text: exp[i - 1], status: 'skipped' }; i--; }
    else j--;
  }
  return out;
}

/** Live recognition works on segments of at most ~25 s (whisper's window is 30 s). Finished segments are joined
 *  with the text of the segment still being recognized; whisper's own punctuation and digits are dropped. */
export function joinSegments(committed: readonly string[], current: string): string {
  return [...committed, current].map(t => t.replace(/[^\u0600-\u06FF\s]/g, ' ').replace(/[\u060C\u061B\u061F\u06D4]/g, ' ')).join(' ').replace(/\s+/g, ' ').trim();
}

export type RecitationBoard = { recited: number; matched: number; differs: { index: number; text: string; heard: string }[]; skipped: { index: number; text: string }[]; pending: number };
/** The end-of-recitation board: which words the recognizer heard differently or not at all. Never a score. */
export function recitationBoard(tracked: readonly TrackedWord[]): RecitationBoard {
  const b: RecitationBoard = { recited: 0, matched: 0, differs: [], skipped: [], pending: 0 };
  tracked.forEach((w, index) => {
    if (w.status === 'pending') { b.pending++; return; }
    b.recited++;
    if (w.status === 'matched') b.matched++;
    else if (w.status === 'differs') b.differs.push({ index, text: w.text, heard: w.heard ?? '' });
    else b.skipped.push({ index, text: w.text });
  });
  return b;
}
