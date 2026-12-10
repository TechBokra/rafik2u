import { describe, expect, it } from 'vitest';
import { defaultPlan, reminderSlots } from '../src';

const p = defaultPlan('2026-12-01', { studyDays: [0, 1, 2, 3, 4] }); // Sun–Thu
const on = { enabled: true, hour: 20, minute: 30 };
describe('local reminders schedule (v0.4.0)', () => {
  it('off by default / without a plan: nothing is scheduled', () => {
    expect(reminderSlots(p, { ...on, enabled: false }, '2026-12-10', 600, () => false)).toEqual([]);
    expect(reminderSlots(null, on, '2026-12-10', 600, () => false)).toEqual([]);
  });
  it('only study days within the horizon, at the chosen time', () => {
    const s = reminderSlots(p, on, '2026-12-10', 600, () => false, 7); // 2026-12-10 is a Thursday
    expect(s.map(x => x.date)).toEqual(['2026-12-10', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']);
    expect(s.every(x => x.hour === 20 && x.minute === 30)).toBe(true);
  });
  it('today is skipped when already complete or the time has passed', () => {
    expect(reminderSlots(p, on, '2026-12-10', 600, d => d === '2026-12-10', 3)[0]?.date).not.toBe('2026-12-10');
    expect(reminderSlots(p, on, '2026-12-10', 21 * 60, () => false, 3)[0]?.date).not.toBe('2026-12-10');
  });
  it('nothing before the plan starts', () => {
    const late = defaultPlan('2026-12-20', { studyDays: [0, 1, 2, 3, 4, 5, 6] });
    expect(reminderSlots(late, on, '2026-12-10', 0, () => false, 14)[0].date).toBe('2026-12-20');
  });
});
