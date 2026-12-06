import { z } from 'zod';

/**
 * Push payload contract (server -> device). Relayed by Expo, FCM and APNs, so it must never
 * carry health data: no medicine names, moods, notes or free text. Details are fetched under RLS.
 */
export const pushEventType = z.enum([
  'checkin_nudge',
  'family_alert',
  'alert_claimed',
  'backup_check',
  'alert_resolved',
  'test_alert',
  'reminders_changed',
]);
export type PushEventType = z.infer<typeof pushEventType>;

export const pushPayload = z.strictObject({
  v: z.literal(1),
  type: pushEventType,
  circleId: z.uuid(),
  alertId: z.uuid().optional(),
  /** Display name of the parent, shown in the notification title. */
  parentName: z.string().min(1).max(80).optional(),
});
export type PushPayload = z.infer<typeof pushPayload>;
