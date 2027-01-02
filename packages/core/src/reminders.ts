/**
 * Optional local daily reminders (from v0.4, adapted for 0.6): pure scheduling. The app turns these into
 * one-shot local notifications (no server, no push service). Off by default; the learner chooses the time.
 * With a plan, only its study days are scheduled; without a plan (free mode), every day is.
 */
import type { MemorizationPlan } from './memorization';
import { weekday } from './memorization';
import { addDaysToIsoDate } from './review';

export interface ReminderPrefs { enabled: boolean; hour: number; minute: number;
  /** 0.7.2: the learner's follow-up times, the daily inspiration and the surprise quiz. */ times?: ReminderTime[]; inspire?: InspirePrefs; surprise?: SurprisePrefs }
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

// ───────────── 0.7.2 (owner, 2 Jan 2027): two kinds of notifications and a surprise quiz ─────────────
/** A follow-up time the learner sets for memorization, review, or both. `days`: 0 = Sunday … 6 = Saturday (absent = every day). */
export interface ReminderTime { id: string; kind: 'hifz' | 'review' | 'both'; hour: number; minute: number; days?: number[] }
export interface InspirePrefs { enabled: boolean; hour: number; minute: number }
export interface SurprisePrefs { enabled: boolean; fromHour: number; toHour: number }
export const DEFAULT_INSPIRE: InspirePrefs = { enabled: true, hour: 8, minute: 0 };
export const DEFAULT_SURPRISE: SurprisePrefs = { enabled: true, fromHour: 10, toHour: 21 };
export const FOLLOW_KIND_AR: Record<ReminderTime['kind'], { title: string; body: string }> = {
  hifz: { title: 'موعد الحفظ', body: 'حان موعد حفظك — وردك الجديد بانتظارك في رفيق.' },
  review: { title: 'موعد المراجعة', body: 'حان موعد مراجعتك — ثبّت ما حفظت قبل أن يتفلّت.' },
  both: { title: 'موعد وردك', body: REMINDER_BODY_AR },
};
export const SURPRISE_AR = { title: 'سؤال مفاجئ من حفظك', body: 'هل تذكر ما حفظت؟ ثلاثة أسئلة سريعة من محفوظك — اضغط وابدأ.' };
export type NotificationKind = 'follow' | 'inspire' | 'surprise';
export interface ScheduledNotice { id: string; kind: NotificationKind; date: string; hour: number; minute: number; title: string; body: string; open?: 'today' | 'surprise' }
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; };
/** The surprise quiz time for a day: spread over the learner's window, the same all day on every device. */
export function surpriseTimeFor(date: string, p: SurprisePrefs): { hour: number; minute: number } {
  const from = Math.max(0, Math.min(23, Math.floor(p.fromHour))), to = Math.max(from + 1, Math.min(24, Math.floor(p.toHour)));
  const m = from * 60 + hash('surprise:' + date) % ((to - from) * 60);
  return { hour: Math.floor(m / 60), minute: m % 60 };
}
export const NOTICE_HORIZON_DAYS = 14;
/**
 * Every local notification for the next days (pure; the device layer only schedules it).
 * Follow-up: the learner's times (memorization times only on the plan's study days); without times, the single 0.6 reminder.
 * Daily inspiration: one text a day. Surprise quiz: one random time a day, only when something is memorized.
 */
export function notificationSchedule(args: {
  plan: Pick<MemorizationPlan, 'startDate' | 'studyDays'> | null; follow: ReminderPrefs; times?: readonly ReminderTime[];
  inspire?: InspirePrefs; surprise?: SurprisePrefs; hasMemorized: boolean; today: string; nowMinutes: number;
  inspiration: (date: string) => { title: string; body: string }; isDayComplete?: (date: string) => boolean;
}): ScheduledNotice[] {
  const { plan, today, nowMinutes } = args, out: ScheduledNotice[] = [];
  const future = (date: string, h: number, m: number) => date > today || h * 60 + m > nowMinutes;
  if (args.times?.length) {
    for (let i = 0; i < NOTICE_HORIZON_DAYS; i++) {
      const date = addDaysToIsoDate(today, i), wd = weekday(date);
      for (const t of args.times) {
        const h = Math.min(23, Math.max(0, Math.floor(t.hour))), m = Math.min(59, Math.max(0, Math.floor(t.minute)));
        if (t.days?.length && !t.days.includes(wd)) continue;
        if (t.kind === 'hifz' && plan && (date < plan.startDate || !plan.studyDays.includes(wd))) continue;
        if (!future(date, h, m) || (i === 0 && args.isDayComplete?.(date))) continue;
        out.push({ id: `rafiq-reminder-${t.id}-${date}`, kind: 'follow', date, hour: h, minute: m, ...FOLLOW_KIND_AR[t.kind], open: 'today' });
      }
    }
  } else {
    for (const s of reminderSlots(plan, args.follow, today, nowMinutes, args.isDayComplete, NOTICE_HORIZON_DAYS))
      out.push({ id: s.id, kind: 'follow', date: s.date, hour: s.hour, minute: s.minute, title: REMINDER_TITLE_AR, body: REMINDER_BODY_AR, open: 'today' });
  }
  const ins = args.inspire;
  if (ins?.enabled) for (let i = 0; i < NOTICE_HORIZON_DAYS; i++) {
    const date = addDaysToIsoDate(today, i);
    if (!future(date, ins.hour, ins.minute)) continue;
    out.push({ id: `rafiq-inspire-${date}`, kind: 'inspire', date, hour: ins.hour, minute: ins.minute, ...args.inspiration(date) });
  }
  const sp = args.surprise;
  if (sp?.enabled && args.hasMemorized) for (let i = 0; i < 7; i++) {
    const date = addDaysToIsoDate(today, i), t = surpriseTimeFor(date, sp);
    if (!future(date, t.hour, t.minute)) continue;
    out.push({ id: `rafiq-surprise-${date}`, kind: 'surprise', date, ...t, ...SURPRISE_AR, open: 'surprise' });
  }
  return out;
}
