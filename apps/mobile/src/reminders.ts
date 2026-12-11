/**
 * Local daily reminders (v0.4.0): one-shot local notifications for the next study days, rebuilt from the
 * pure schedule in @rafiq/core. No push service, no server, nothing leaves the device. Off by default.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { isDayComplete, buildDailyTasks, reminderSlots, REMINDER_BODY_AR, REMINDER_TITLE_AR, type ReminderPrefs, type StudentSnapshot } from '@rafiq/core';

const CHANNEL = 'rafiq-reminders';
const PREFIX = 'rafiq-reminder-';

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
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'تذكير الورد اليومي', importance: Notifications.AndroidImportance.DEFAULT, sound: null, vibrationPattern: [0, 200] });
  }
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

/** Cancel every reminder. Rafiq schedules no other notifications, so if listing fails we cancel all of them. */
async function cancelOurs(): Promise<number> {
  try {
    const ours = (await Notifications.getAllScheduledNotificationsAsync()).filter(n => n.identifier.startsWith(PREFIX));
    await Promise.all(ours.map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
    return ours.length;
  } catch (e) {
    console.warn('[reminders] listing failed, cancelling all', String(e));
    await Notifications.cancelAllScheduledNotificationsAsync();
    return -1;
  }
}

/** Rebuild the schedule for the current owner. Safe to call often. Returns how many were scheduled. */
export async function syncReminders(snap: StudentSnapshot | null, prefs: ReminderPrefs, today: string): Promise<number> {
  try {
    const cancelled = await cancelOurs();
    const perm = prefs.enabled ? await reminderPermission() : 'n/a';
    console.log(`[reminders] cancelled=${cancelled} enabled=${prefs.enabled} permission=${perm}`);
    if (!snap?.plan || !prefs.enabled || perm !== 'granted') return 0;
    const now = new Date();
    const doneToday = (date: string) => date === today && isDayComplete(buildDailyTasks(snap.plan!, snap.progress, today, snap.surahs));
    const slots = reminderSlots(snap.plan, prefs, today, now.getHours() * 60 + now.getMinutes(), doneToday);
    for (const s of slots) {
      const [y, m, d] = s.date.split('-').map(Number);
      await Notifications.scheduleNotificationAsync({
        identifier: s.id,
        content: { title: REMINDER_TITLE_AR, body: REMINDER_BODY_AR },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(y, m - 1, d, s.hour, s.minute), channelId: CHANNEL },
      });
    }
    console.log(`[reminders] scheduled=${slots.length}`);
    return slots.length;
  } catch (e) { console.warn('[reminders] sync failed', String(e)); return 0; }
}
/** Sign-out / account change: remove every reminder scheduled for the previous owner. */
export const clearReminders = () => cancelOurs().catch(e => { console.warn('[reminders] clear failed', String(e)); });
