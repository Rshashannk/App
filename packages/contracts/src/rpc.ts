import { z } from 'zod';
import { alertOutcome, inviteRole, locale, mood, platform, reminderKind } from './enums';
import { reminderRule } from './reminder-rule';

/**
 * Arguments of every public RPC function, parsed on the client before the call.
 * Names and argument keys match the SQL signatures in supabase/migrations exactly
 * (checked at compile time in packages/db-types/test/rpc-contract.check.ts).
 */
const uuid = z.uuid();
const displayName = z.string().trim().min(1).max(80);
const timeZone = z.string().min(1).max(64);
const battery = z.number().min(0).max(1).nullable();

export const rpcArgs = {
  create_circle: z.strictObject({
    p_name: z.string().trim().min(1).max(80),
    p_display_name: displayName,
    p_time_zone: timeZone,
    p_locale: locale,
  }),
  create_invite: z.strictObject({ p_circle_id: uuid, p_role: inviteRole }),
  redeem_invite: z.strictObject({
    p_code: z.string().regex(/^\d{6}$/),
    p_display_name: displayName,
    p_time_zone: timeZone,
    p_locale: locale,
  }),
  check_in: z.strictObject({
    p_circle_id: uuid,
    p_client_id: uuid,
    p_checked_at: z.iso.datetime({ offset: true }),
    p_mood: mood.nullable(),
    p_battery: battery,
  }),
  update_checkin_schedule: z.strictObject({
    p_circle_id: uuid,
    p_remind_at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    p_deadline_minutes: z.number().int().min(15).max(720),
    p_family_alert_after_minutes: z.number().int().min(15).max(720),
    p_backup_after_minutes: z.number().int().min(10).max(720),
  }),
  upsert_reminder: z.strictObject({
    p_circle_id: uuid,
    p_reminder_id: uuid.nullable(),
    p_kind: reminderKind,
    p_title: z.string().trim().min(1).max(120),
    p_rule: reminderRule,
    p_confirmed: z.boolean(),
  }),
  set_reminder_paused: z.strictObject({ p_reminder_id: uuid, p_paused: z.boolean() }),
  delete_reminder: z.strictObject({ p_reminder_id: uuid }),
  record_dose: z.strictObject({
    p_reminder_id: uuid,
    p_scheduled_for: z.iso.datetime({ offset: true }),
    p_client_id: uuid,
  }),
  heartbeat: z.strictObject({
    p_circle_id: uuid,
    p_battery: battery,
    p_app_version: z.string().min(1).max(32),
    p_platform: platform,
  }),
  register_push_token: z.strictObject({
    p_token: z.string().min(1).max(256),
    p_platform: platform,
  }),
  claim_alert: z.strictObject({ p_alert_id: uuid }),
  resolve_alert: z.strictObject({
    p_alert_id: uuid,
    p_outcome: alertOutcome.exclude(['checked_in_late']),
  }),
  send_test_alert: z.strictObject({ p_circle_id: uuid }),
  remove_member: z.strictObject({ p_circle_id: uuid, p_user_id: uuid }),
  leave_circle: z.strictObject({ p_circle_id: uuid }),
  delete_circle: z.strictObject({ p_circle_id: uuid }),
  delete_my_account: z.strictObject({}),
} as const;

export type RpcName = keyof typeof rpcArgs;
export type RpcArgs<N extends RpcName> = z.infer<(typeof rpcArgs)[N]>;
