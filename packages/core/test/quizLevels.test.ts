import { beforeAll, describe, expect, it } from 'vitest';
import data from '../../quran-text/data/quran-hafs.json';
import { getAyah, loadQuran } from '@rafiq/quran-text';
import { buildExam, examGradeAr, examTrend, gradeOrder, gradeTextChoice, makeQuizQuestion, pushExamHistory, QUIZ_LEVEL_MODES, type QuizHints } from '../src';
beforeAll(() => loadQuran(data as never));
const read = (s: number, a: number) => getAyah(s, a).text;
const seg = [{ surah: 67, from: 1, to: 30 }, { surah: 55, from: 1, to: 30 }];
// Al-Rahman's refrain recurs: a realistic look-alike set without the QUL file.
const hints: QuizHints = { similarAyahs: (s, a) => s === 55 && a === 16 ? [{ surah: 55, ayah: 13 }, { surah: 55, ayah: 18 }] : s === 67 && a === 3 ? [{ surah: 71, ayah: 15 }] : [] };
describe('quiz levels and new question types (owner, 2 Jan 2027)', () => {
  it('next word: 4 distinct choices, one right, never shows the answer in the prompt', () => {
    for (let seed = 0; seed < 20; seed++) {
      const q = makeQuizQuestion(seg, 'nextWord', read, seed, undefined, hints)!;
      expect(q.choices).toHaveLength(4); expect(q.choices).toContain(q.expected);
      expect(new Set(q.choices).size).toBe(4);
      expect(read(q.surah, q.ayah).startsWith(q.before!)).toBe(true);
      expect(gradeTextChoice(q, q.expected)).toBe(true); expect(gradeTextChoice(q, q.choices!.find(c => c !== q.expected)!)).toBe(false);
    }
  });
  it('choose the next ayah and order the ayahs', () => {
    const q = makeQuizQuestion(seg, 'nextChoice', read, 5, undefined, hints)!;
    expect(q.promptAyah).toBe(q.ayah - 1); expect(q.choices).toHaveLength(4); expect(q.choices).toContain(read(q.surah, q.ayah));
    const o = makeQuizQuestion(seg, 'order', read, 9)!;
    expect(o.order!.length).toBeGreaterThanOrEqual(3);
    expect(o.order!.join(',')).not.toBe(o.expected);
    expect(gradeOrder(o, [...o.order!].sort((a, b) => a - b))).toBe(true); expect(gradeOrder(o, o.order!)).toBe(false);
  });
  it('mutashabihat: only ayahs with look-alikes, options are the look-alike texts', () => {
    const q = makeQuizQuestion([{ surah: 67, from: 1, to: 5 }], 'mutashabih', read, 2, undefined, hints)!;
    expect(q.surah).toBe(67); expect(q.ayah).toBe(3); expect(q.promptAyah).toBe(2);
    expect(q.choices).toEqual(expect.arrayContaining([read(67, 3), read(71, 15)]));
    // identical refrains (al-Rahman) cannot be told apart by text: no question
    expect(makeQuizQuestion([{ surah: 55, from: 15, to: 17 }], 'mutashabih', read, 2, undefined, hints)).toBeNull();
    expect(makeQuizQuestion([{ surah: 112, from: 1, to: 4 }], 'mutashabih', read, 1, undefined, hints)).toBeNull();
  });
  it('level exams mix their own types and fill the count', () => {
    const easy = buildExam(seg, read, 10, 4, QUIZ_LEVEL_MODES.easy, [], hints);
    expect(easy).toHaveLength(10); expect(easy.every(q => QUIZ_LEVEL_MODES.easy.includes(q.mode))).toBe(true);
    expect(new Set(easy.map(q => q.mode)).size).toBe(4);
    const master = buildExam(seg, read, 10, 4, QUIZ_LEVEL_MODES.master, [], hints);
    expect(master.every(q => QUIZ_LEVEL_MODES.master.includes(q.mode))).toBe(true);
  });
  it('grade labels, history and trend', () => {
    expect(examGradeAr(95).label).toBe('ممتاز'); expect(examGradeAr(59).label).toBe('يحتاج مراجعة');
    let h = pushExamHistory(null, { at: 1, level: 'easy', total: 10, correct: 5, percent: 50, scope: 'x' });
    for (let i = 2; i <= 6; i++) h = pushExamHistory(h, { at: i, level: 'easy', total: 10, correct: 5 + i, percent: 50 + i * 8, scope: 'x' });
    expect(h[0].at).toBe(6); expect(examTrend(h)).toBeGreaterThan(0);
    expect(pushExamHistory([{ bad: 1 } as never], h[0])).toHaveLength(1);
  });
});
