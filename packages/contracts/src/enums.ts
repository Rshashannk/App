import { z } from 'zod';

/** Mirrors the Postgres enums in supabase/migrations. Kept in sync by the db-types drift check. */
export const memberRole = z.enum(['owner', 'family', 'parent', 'backup']);
export type MemberRole = z.infer<typeof memberRole>;

export const inviteRole = z.enum(['family', 'parent', 'backup']);
export type InviteRole = z.infer<typeof inviteRole>;

export const mood = z.enum(['good', 'okay', 'not_great']);
export type Mood = z.infer<typeof mood>;

export const locale = z.enum(['en', 'hi', 'es', 'te']);
export type Locale = z.infer<typeof locale>;

export const platform = z.enum(['ios', 'android']);
export type Platform = z.infer<typeof platform>;

export const reminderKind = z.enum([
  'medicine',
  'water',
  'walk',
  'blood_pressure',
  'sugar',
  'eye_drops',
  'appointment',
  'bill',
  'call_family',
  'custom',
]);
export type ReminderKind = z.infer<typeof reminderKind>;

export const doseStatus = z.enum(['taken', 'missed']);
export type DoseStatus = z.infer<typeof doseStatus>;

export const alertKind = z.enum(['missed_checkin', 'test']);
export type AlertKind = z.infer<typeof alertKind>;

export const alertState = z.enum([
  'scheduled',
  'parent_nudged',
  'family_alerted',
  'claimed',
  'backup_alerted',
  'resolved',
]);
export type AlertState = z.infer<typeof alertState>;

export const alertOutcome = z.enum(['fine', 'needs_help', 'checked_in_late']);
export type AlertOutcome = z.infer<typeof alertOutcome>;
