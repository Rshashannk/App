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
/**
 * Version of the plain-language privacy notice the app shows. Must equal
 * app_private.current_consent_version() in SQL; bump both together when the notice changes.
 */
export const CONSENT_VERSION = 'privacy-2026-12';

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
    p_reminder_id: uuid, // client-generated for a new reminder, so a retried save is idempotent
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
  alert_deliveries: z.strictObject({ p_alert_id: uuid }),
  remove_member: z.strictObject({ p_circle_id: uuid, p_user_id: uuid }),
  leave_circle: z.strictObject({ p_circle_id: uuid }),
  delete_circle: z.strictObject({ p_circle_id: uuid }),
  delete_my_account: z.strictObject({}),
  set_my_locale: z.strictObject({ p_locale: locale }),
  record_consent: z.strictObject({ p_version: z.literal(CONSENT_VERSION) }),
  export_my_data: z.strictObject({}),
} as const;

export type RpcName = keyof typeof rpcArgs;

/** Result of sending one claimed outbox row (dispatch-push -> outbox_complete). */
export const outboxResult = z.strictObject({
  id: uuid,
  tickets: z
    .array(z.strictObject({ token: z.string().min(1), ticketId: z.string().min(1) }))
    .optional(),
  error: z.string().max(200).nullable().optional(),
  retryable: z.boolean().optional(),
  deadTokens: z.array(z.string().min(1)).optional(),
});

/** One Expo push receipt (check-receipts -> receipts_complete). */
export const receiptResult = z.strictObject({
  ticketId: z.string().min(1),
  status: z.enum(['ok', 'error', 'pending']),
  error: z.string().max(200).nullable().optional(),
});

/**
 * RPCs callable only by the Edge Functions with the service role key. Clients get no EXECUTE grant
 * (proved in supabase/tests/01_schema_security_test.sql).
 */
export const serverRpcArgs = {
  outbox_claim: z.strictObject({ p_limit: z.number().int().min(1).max(500).optional() }),
  outbox_complete: z.strictObject({ p_results: z.array(outboxResult) }),
  receipts_due: z.strictObject({ p_limit: z.number().int().min(1).max(1000).optional() }),
  receipts_complete: z.strictObject({ p_receipts: z.array(receiptResult) }),
} as const;
export type RpcArgs<N extends RpcName> = z.infer<(typeof rpcArgs)[N]>;
