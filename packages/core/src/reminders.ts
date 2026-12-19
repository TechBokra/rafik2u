/**
 * Optional local daily reminders (from v0.4, adapted for 0.6): pure scheduling. The app turns these into
 * one-shot local notifications (no server, no push service). Off by default; the learner chooses the time.
 * With a plan, only its study days are scheduled; without a plan (free mode), every day is.
 */
import type { MemorizationPlan } from './memorization';
import { weekday } from './memorization';
import { addDaysToIsoDate } from './review';

export interface ReminderPrefs { enabled: boolean; hour: number; minute: number }
export const DEFAULT_REMINDER: ReminderPrefs = { enabled: false, hour: 20, minute: 0 };
export interface ReminderSlot { date: string; hour: number; minute: number; id: string }
export const REMINDER_TITLE_AR = 'رفيق';
export const REMINDER_BODY_AR = 'وردك اليوم بانتظارك — بضع دقائق مع القرآن.';
export const REMINDER_HORIZON_DAYS = 28;
export const REMINDER_HOURS = [5, 7, 9, 13, 17, 20, 22] as const;

export function reminderSlots(
  plan: Pick<MemorizationPlan, 'startDate' | 'studyDays'> | null, prefs: ReminderPrefs, today: string, nowMinutes: number,
  isDayComplete: (date: string) => boolean = () => false, horizonDays = REMINDER_HORIZON_DAYS,
): ReminderSlot[] {
  if (!prefs.enabled) return [];
  const hour = Math.min(23, Math.max(0, Math.floor(prefs.hour))), minute = Math.min(59, Math.max(0, Math.floor(prefs.minute)));
  const out: ReminderSlot[] = [];
  for (let i = 0; i < horizonDays; i++) {
    const date = addDaysToIsoDate(today, i);
    if (plan && (date < plan.startDate || !plan.studyDays.includes(weekday(date)))) continue;
    if (i === 0 && (hour * 60 + minute <= nowMinutes || isDayComplete(date))) continue;
    out.push({ date, hour, minute, id: `rafiq-reminder-${date}` });
  }
  return out;
}
