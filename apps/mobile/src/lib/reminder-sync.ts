import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { pushPayload, type PushPayload } from '@family-checkin/contracts';
import { buildLocalSchedule, slotText, type ReminderLike } from '@family-checkin/core';
import { api, reminderApi } from './supabase';
import { reminderCache, type CachedReminders } from './reminder-store';
import { deviceTimeZone } from './device';

export const REMINDER_CHANNEL = 'reminders';
const ID_PREFIX = 'rem:';
export const RESYNC_TASK = 'reminders-resync';

/**
 * Fetches the parent's reminder rules (falling back to the copy on the phone when offline)
 * and replaces this phone's pending reminder notifications with the next 48 hours of them.
 * Runs on app open, on every foreground, and on the silent "reminders_changed" push.
 */
export async function syncReminders(circleId: string): Promise<CachedReminders | null> {
  let data: CachedReminders | null;
  try {
    const [reminders, today] = await Promise.all([reminderApi.list(circleId), api.today(circleId)]);
    data = {
      timeZone: today.parentTimeZone ?? deviceTimeZone(),
      reminders: reminders.map(({ id, kind, title, rule, paused }): ReminderLike => ({
        id,
        kind,
        title,
        rule,
        paused,
      })),
    };
    reminderCache.save(circleId, data);
  } catch {
    data = reminderCache.load(circleId); // offline: keep the window rolling from the last copy
  }
  if (data) await scheduleLocal(data);
  return data;
}

async function scheduleLocal(data: CachedReminders): Promise<void> {
  const slots = buildLocalSchedule(data.reminders, data.timeZone, new Date());
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    pending
      .filter((n) => n.identifier.startsWith(ID_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  for (const slot of slots) {
    const { title, body } = slotText(slot);
    await Notifications.scheduleNotificationAsync({
      identifier: `${ID_PREFIX}${slot.at.getTime()}`,
      content: {
        title,
        body,
        sound: 'default',
        data: { type: 'reminder', at: slot.at.toISOString() },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: slot.at,
        channelId: REMINDER_CHANNEL,
      },
    });
  }
}

/** Removes this phone's reminder notifications (sign-out, device replaced). */
export async function clearLocalReminders(): Promise<void> {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    pending
      .filter((n) => n.identifier.startsWith(ID_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  reminderCache.clear();
}

/**
 * Finds a push payload in whatever shape the OS hands it over: a notification's content data,
 * a background task's data object, or a JSON string inside either.
 */
export function findPushPayload(input: unknown, depth = 0): PushPayload | null {
  if (depth > 4 || input === null || input === undefined) return null;
  if (typeof input === 'string') {
    try {
      return findPushPayload(JSON.parse(input), depth + 1);
    } catch {
      return null;
    }
  }
  if (typeof input !== 'object') return null;
  const direct = pushPayload.safeParse(input);
  if (direct.success) return direct.data;
  for (const value of Object.values(input)) {
    const found = findPushPayload(value, depth + 1);
    if (found) return found;
  }
  return null;
}

// A silent push can arrive while the app is in the background or closed. This task re-syncs
// the reminders then; it must be defined at module load (imported from index.ts).
TaskManager.defineTask(RESYNC_TASK, async ({ data, error }) => {
  if (error) return;
  const payload = findPushPayload(data);
  if (payload?.type === 'reminders_changed') await syncReminders(payload.circleId);
});

export async function registerBackgroundResync(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.registerTaskAsync(RESYNC_TASK);
}
