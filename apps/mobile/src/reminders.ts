/**
 * Local daily reminders (ported from v0.4 for 0.6): one-shot local notifications for the next days, rebuilt
 * from the pure schedule in @rafiq/core. No push service, no server, nothing leaves the device. Off by default;
 * the notification permission is asked only when the learner turns reminders on.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { exactCoverage, inspirationFor, inspirationText, notificationSchedule, REMINDER_BODY_AR, REMINDER_TITLE_AR, type MemorizationPlan, type ReminderPrefs, type StudentSnapshot } from '@rafiq/core';
import { getAyah, surahs, toDisplayText } from '@rafiq/quran-text';

const CHANNEL = 'rafiq-reminders';
const CHANNEL_DAILY = 'rafiq-daily';
const CHANNEL_QUIZ = 'rafiq-quiz';
const PREFIXES = ['rafiq-reminder-', 'rafiq-inspire-', 'rafiq-surprise-'];

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export type ReminderPermission = 'granted' | 'denied' | 'undetermined';
export async function reminderPermission(): Promise<ReminderPermission> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}
/** Asked only when the learner turns reminders on. */
export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'مواعيد الحفظ والمراجعة', importance: Notifications.AndroidImportance.DEFAULT, sound: null, vibrationPattern: [0, 200] });
    await Notifications.setNotificationChannelAsync(CHANNEL_DAILY, { name: 'آية وحكمة اليوم', importance: Notifications.AndroidImportance.DEFAULT, sound: null, vibrationPattern: [0, 100] });
    await Notifications.setNotificationChannelAsync(CHANNEL_QUIZ, { name: 'السؤال المفاجئ', importance: Notifications.AndroidImportance.DEFAULT, sound: null, vibrationPattern: [0, 200] });
  }
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

/** Cancel every Rafiq reminder. Rafiq schedules no other notifications, so if listing fails we cancel all of them. */
async function cancelOurs(): Promise<number> {
  try {
    const ours = (await Notifications.getAllScheduledNotificationsAsync()).filter(n => PREFIXES.some(p => n.identifier.startsWith(p)));
    await Promise.all(ours.map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
    return ours.length;
  } catch (e) {
    console.warn('[reminders] listing failed, cancelling all', String(e));
    await Notifications.cancelAllScheduledNotificationsAsync();
    return -1;
  }
}

/** Rebuild every Rafiq notification (follow-up times, daily inspiration, surprise quiz). Safe to call often. */
export async function syncReminders(snap: StudentSnapshot | null, prefs: ReminderPrefs, today: string): Promise<number> {
  try {
    const cancelled = await cancelOurs();
    const perm = prefs.enabled ? await reminderPermission() : 'n/a';
    console.log(`[reminders] cancelled=${cancelled} enabled=${prefs.enabled} permission=${perm}`);
    if (!prefs.enabled || perm !== 'granted') return 0;
    const now = new Date();
    let hasMemorized = false;
    try { hasMemorized = !!snap && exactCoverage(snap).all.length > 0; } catch { /* no data yet */ }
    const list = notificationSchedule({
      plan: snap?.plan ?? null, follow: prefs, times: prefs.times, inspire: prefs.inspire, surprise: prefs.surprise, hasMemorized, today,
      nowMinutes: now.getHours() * 60 + now.getMinutes(),
      inspiration: d => {
        try { return inspirationText(inspirationFor(d), (s, a) => toDisplayText(getAyah(s, a).text), s => surahs()[s - 1]?.name ?? ''); }
        catch { return { title: REMINDER_TITLE_AR, body: REMINDER_BODY_AR }; }   // Quran data not loaded yet: a plain reminder
      },
    });
    for (const n of list) {
      const [y, m, d] = n.date.split('-').map(Number);
      await Notifications.scheduleNotificationAsync({
        identifier: n.id,
        content: { title: n.title, body: n.body, data: { open: n.open ?? 'today', kind: n.kind } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(y, m - 1, d, n.hour, n.minute), channelId: n.kind === 'inspire' ? CHANNEL_DAILY : n.kind === 'surprise' ? CHANNEL_QUIZ : CHANNEL },
      });
    }
    console.log(`[reminders] scheduled=${list.length}`);
    return list.length;
  } catch (e) { console.warn('[reminders] sync failed', String(e)); return 0; }
}

/** For device reviews: one reminder about a minute from now, so testers need not wait for the chosen time. */
export async function scheduleTestReminder(): Promise<boolean> {
  if ((await reminderPermission()) !== 'granted') return false;
  await Notifications.scheduleNotificationAsync({
    identifier: 'rafiq-test-reminder',
    content: { title: REMINDER_TITLE_AR, body: REMINDER_BODY_AR },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + 60_000), channelId: CHANNEL },
  });
  return true;
}
