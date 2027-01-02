import { describe, expect, it } from 'vitest';
import { DEFAULT_INSPIRE, DEFAULT_SURPRISE, notificationSchedule, surpriseTimeFor } from '../src';
const base = { plan: { startDate: '2027-01-01', studyDays: [0, 1, 2, 3, 4] }, follow: { enabled: false, hour: 20, minute: 0 }, hasMemorized: true, today: '2027-01-02', nowMinutes: 9 * 60, inspiration: () => ({ title: 't', body: 'b' }) };
describe('notifications (owner, 2 Jan 2027)', () => {
  it('follow-up times: memorization only on study days, review every day, nothing in the past', () => {
    const n = notificationSchedule({ ...base, times: [{ id: 'a', kind: 'hifz', hour: 6, minute: 0 }, { id: 'b', kind: 'review', hour: 21, minute: 30 }] });
    const hifz = n.filter(x => x.id.includes('-a-')), rev = n.filter(x => x.id.includes('-b-'));
    expect(hifz.every(x => ![5, 6].includes(new Date(x.date + 'T12:00:00Z').getUTCDay()))).toBe(true);
    expect(hifz.some(x => x.date === '2027-01-02')).toBe(false); // Saturday, not a study day
    expect(rev).toHaveLength(14); expect(rev[0].date).toBe('2027-01-02'); expect(rev[0].title).toBe('موعد المراجعة');
  });
  it('daily inspiration and one surprise quiz a day inside the window', () => {
    const n = notificationSchedule({ ...base, inspire: DEFAULT_INSPIRE, surprise: DEFAULT_SURPRISE });
    expect(n.filter(x => x.kind === 'inspire')).toHaveLength(13);      // 08:00 today already passed
    const s = n.filter(x => x.kind === 'surprise');
    expect(s.length).toBeGreaterThanOrEqual(6); expect(s.every(x => x.hour >= 10 && x.hour < 21 && x.open === 'surprise')).toBe(true);
    expect(new Set(s.map(x => x.hour * 60 + x.minute)).size).toBeGreaterThan(2);
    expect(notificationSchedule({ ...base, surprise: DEFAULT_SURPRISE, hasMemorized: false }).some(x => x.kind === 'surprise')).toBe(false);
    expect(surpriseTimeFor('2027-01-05', DEFAULT_SURPRISE)).toEqual(surpriseTimeFor('2027-01-05', DEFAULT_SURPRISE));
  });
  it('without times the single 0.6 reminder still works', () => {
    const n = notificationSchedule({ ...base, follow: { enabled: true, hour: 20, minute: 0 } });
    expect(n.length).toBeGreaterThan(5); expect(n[0].id).toMatch(/^rafiq-reminder-2027-01-/);
  });
});
import { memorizedSegments, surpriseDue, surpriseTimeFor as st2 } from '../src';
describe('surprise quiz on the home screen', () => {
  it('is due after its time, once a day', () => {
    const t = st2('2027-01-02', DEFAULT_SURPRISE), m = t.hour * 60 + t.minute;
    expect(surpriseDue('2027-01-02', m - 1, null)).toBe(false);
    expect(surpriseDue('2027-01-02', m, null)).toBe(true);
    expect(surpriseDue('2027-01-02', m + 60, '2027-01-02')).toBe(false);
    expect(surpriseDue('2027-01-02', m, null, { ...DEFAULT_SURPRISE, enabled: false })).toBe(false);
    expect(memorizedSegments({ memorizedInventory: { version: 1, bits: '0'.repeat(6230) + '111111' }, progress: {}, surahs: {} }, '2027-01-02')).toEqual([{ surah: 114, from: 1, to: 6 }]);
    expect(memorizedSegments(null, '2027-01-02')).toEqual([]);
  });
});
import { parseAppConfig, DEFAULT_APP_CONFIG } from '../src';
describe('app settings', () => {
  it('falls back to defaults', () => {
    expect(parseAppConfig(undefined)).toEqual(DEFAULT_APP_CONFIG);
    expect(parseAppConfig({ announcement: { active: true, text: 'x', tone: 'warn' }, features: { liveText: false } })).toEqual({ announcement: { active: true, text: 'x', tone: 'warn' }, features: { surpriseQuiz: true, inspire: true, liveText: false } });
  });
});
