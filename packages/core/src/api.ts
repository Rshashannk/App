import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';
import {
  CONSENT_VERSION,
  reminderRule,
  rpcArgs,
  type Locale,
  type Mood,
  type Platform,
  type ReminderKind,
  type ReminderRule,
} from '@family-checkin/contracts';
import type { Database } from '@family-checkin/db-types';
import { AppError, toAppError } from './errors';
import { localDate } from './local-date';
import type { DoseEventLike, ReminderLike } from './reminders';
import type { PendingDose } from './dose-queue';

export type Client = SupabaseClient<Database>;

export interface CircleSummary {
  id: string;
  name: string;
  role: Database['public']['Enums']['member_role'];
}

export interface ParentDevice {
  lastSeenAt: string;
  /** 0 to 1, or null when the phone could not tell. */
  battery: number | null;
  platform: Platform;
  appVersion: string;
}

export interface TodayStatus {
  parentName: string | null;
  parentTimeZone: string | null;
  /** Today's date in the parent's time zone, or null when no parent has joined yet. */
  today: string | null;
  checkedInAt: string | null;
}

function parse(schema: z.ZodType, value: unknown): void {
  if (!schema.safeParse(value).success) throw new AppError('invalid_input');
}

/** Typed, validated access to the backend. Every write is an RPC; reads go through RLS. */
export function createApi(client: Client) {
  return {
    async createCircle(input: {
      name: string;
      displayName: string;
      timeZone: string;
      locale: Locale;
    }) {
      const args = {
        p_name: input.name,
        p_display_name: input.displayName,
        p_time_zone: input.timeZone,
        p_locale: input.locale,
      };
      parse(rpcArgs.create_circle, args);
      const { data, error } = await client.rpc('create_circle', args);
      if (error) throw toAppError(error);
      return data;
    },

    async createInvite(circleId: string, role: 'parent' | 'family' | 'backup') {
      const args = { p_circle_id: circleId, p_role: role };
      parse(rpcArgs.create_invite, args);
      const { data, error } = await client.rpc('create_invite', args);
      if (error) throw toAppError(error);
      return data;
    },

    /** Returns the joined circle id, or null when the code is wrong, used or expired. */
    async redeemInvite(input: {
      code: string;
      displayName: string;
      timeZone: string;
      locale: Locale;
    }) {
      const args = {
        p_code: input.code,
        p_display_name: input.displayName,
        p_time_zone: input.timeZone,
        p_locale: input.locale,
      };
      parse(rpcArgs.redeem_invite, args);
      const { data, error } = await client.rpc('redeem_invite', args);
      if (error) throw toAppError(error);
      const joined: string | null = data;
      return joined;
    },

    async checkIn(input: {
      circleId: string;
      clientId: string;
      checkedAt: string;
      mood: Mood | null;
      battery: number | null;
    }) {
      const args = {
        p_circle_id: input.circleId,
        p_client_id: input.clientId,
        p_checked_at: input.checkedAt,
        p_mood: input.mood,
        p_battery: input.battery,
      };
      parse(rpcArgs.check_in, args);
      // Optional SQL arguments default to null; send only the ones that are set.
      const { data, error } = await client.rpc('check_in', {
        p_circle_id: args.p_circle_id,
        p_client_id: args.p_client_id,
        p_checked_at: args.p_checked_at,
        ...(args.p_mood !== null ? { p_mood: args.p_mood } : {}),
        ...(args.p_battery !== null ? { p_battery: args.p_battery } : {}),
      });
      if (error) throw toAppError(error);
      return data;
    },

    async myCircles(): Promise<CircleSummary[]> {
      const { data: auth } = await client.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new AppError('not_authenticated');
      const { data, error } = await client
        .from('circle_members')
        .select('role, circles(id, name)')
        .eq('user_id', uid)
        .order('joined_at');
      if (error) throw toAppError(error);
      return data.flatMap((m) =>
        m.circles ? [{ id: m.circles.id, name: m.circles.name, role: m.role }] : [],
      );
    },

    /** The family feed for one circle: has the parent checked in today, in the parent's day? */
    /** Records that this person agreed to the current privacy notice, on their own device. */
    async recordConsent(): Promise<void> {
      const args = { p_version: CONSENT_VERSION };
      parse(rpcArgs.record_consent, args);
      const { error } = await client.rpc('record_consent', args);
      if (error) throw toAppError(error);
    },

    /** Everything this person can take with them, as one JSON document. */
    async exportMyData(): Promise<unknown> {
      const { data, error } = await client.rpc('export_my_data');
      if (error) throw toAppError(error);
      return data;
    },

    async leaveCircle(circleId: string): Promise<void> {
      const { error } = await client.rpc('leave_circle', { p_circle_id: circleId });
      if (error) throw toAppError(error);
    },

    async removeMember(circleId: string, userId: string): Promise<void> {
      const { error } = await client.rpc('remove_member', {
        p_circle_id: circleId,
        p_user_id: userId,
      });
      if (error) throw toAppError(error);
    },

    async deleteCircle(circleId: string): Promise<void> {
      const { error } = await client.rpc('delete_circle', { p_circle_id: circleId });
      if (error) throw toAppError(error);
    },

    /** Deletes the account and every piece of this person's data. Cannot be undone. */
    async deleteMyAccount(): Promise<void> {
      const { error } = await client.rpc('delete_my_account');
      if (error) throw toAppError(error);
      await client.auth.signOut({ scope: 'local' });
    },

    /** The parent phone says it is alive: on open, on foreground and after a check-in. */
    async heartbeat(input: {
      circleId: string;
      battery: number | null;
      appVersion: string;
      platform: Platform;
    }): Promise<void> {
      const args = {
        p_circle_id: input.circleId,
        p_battery: input.battery,
        p_app_version: input.appVersion,
        p_platform: input.platform,
      };
      parse(rpcArgs.heartbeat, args);
      const { error } = await client.rpc('heartbeat', {
        p_circle_id: args.p_circle_id,
        p_app_version: args.p_app_version,
        p_platform: args.p_platform,
        ...(args.p_battery !== null ? { p_battery: args.p_battery } : {}),
      });
      if (error) throw toAppError(error);
    },

    /** Last seen and battery of the circle's parent phone, or null before it ever reported. */
    async parentDevice(circleId: string): Promise<ParentDevice | null> {
      const { data, error } = await client
        .from('device_heartbeats')
        // Only parent phones write heartbeats (see the heartbeat RPC); the newest is the live one.
        .select('last_seen_at, battery, platform, app_version')
        .eq('circle_id', circleId)
        .order('last_seen_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw toAppError(error);
      if (!data) return null;
      return {
        lastSeenAt: new Date(data.last_seen_at).toISOString(),
        battery: data.battery === null ? null : Number(data.battery),
        platform: data.platform,
        appVersion: data.app_version,
      };
    },

    /** Saves this person's app language, so their pushes arrive in it. */
    async setMyLocale(locale: Locale): Promise<void> {
      const args = { p_locale: locale };
      parse(rpcArgs.set_my_locale, args);
      const { error } = await client.rpc('set_my_locale', args);
      if (error) throw toAppError(error);
    },

    async today(circleId: string, now: Date = new Date()): Promise<TodayStatus> {
      const parent = await client
        .from('circle_members')
        .select('user_id')
        .eq('circle_id', circleId)
        .eq('role', 'parent')
        .maybeSingle();
      if (parent.error) throw toAppError(parent.error);
      if (!parent.data)
        return { parentName: null, parentTimeZone: null, today: null, checkedInAt: null };

      const profile = await client
        .from('profiles')
        .select('display_name, time_zone')
        .eq('user_id', parent.data.user_id)
        .single();
      if (profile.error) throw toAppError(profile.error);

      const today = localDate(now, profile.data.time_zone);
      const checkin = await client
        .from('checkins')
        .select('checked_at_device')
        .eq('circle_id', circleId)
        .eq('local_date', today)
        .maybeSingle();
      if (checkin.error) throw toAppError(checkin.error);
      return {
        parentName: profile.data.display_name,
        parentTimeZone: profile.data.time_zone,
        today,
        checkedInAt: checkin.data?.checked_at_device ?? null,
      };
    },
  };
}

export type Api = ReturnType<typeof createApi>;

export type AlertRow = Pick<
  Database['public']['Tables']['alerts']['Row'],
  | 'id'
  | 'local_date'
  | 'state'
  | 'claimed_by'
  | 'claimed_at'
  | 'outcome'
  | 'nudged_at'
  | 'family_alerted_at'
>;

export interface Delivery {
  name: string;
  role: Database['public']['Enums']['member_role'];
  status: 'delivered' | 'sent' | 'sending' | 'notifications_off' | 'failed';
}

/** Alert actions: the open missed-check-in alert, "I'll call", the outcome, the test alert. */
export function createAlertApi(client: Client) {
  return {
    async openAlert(circleId: string): Promise<AlertRow | null> {
      const { data, error } = await client
        .from('alerts')
        .select(
          'id, local_date, state, claimed_by, claimed_at, outcome, nudged_at, family_alerted_at',
        )
        .eq('circle_id', circleId)
        .eq('kind', 'missed_checkin')
        .neq('state', 'resolved')
        .order('local_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw toAppError(error);
      return data;
    },

    async claim(alertId: string): Promise<void> {
      parse(rpcArgs.claim_alert, { p_alert_id: alertId });
      const { error } = await client.rpc('claim_alert', { p_alert_id: alertId });
      if (error) throw toAppError(error);
    },

    async resolve(alertId: string, outcome: 'fine' | 'needs_help'): Promise<void> {
      parse(rpcArgs.resolve_alert, { p_alert_id: alertId, p_outcome: outcome });
      const { error } = await client.rpc('resolve_alert', {
        p_alert_id: alertId,
        p_outcome: outcome,
      });
      if (error) throw toAppError(error);
    },

    async sendTest(circleId: string): Promise<string> {
      parse(rpcArgs.send_test_alert, { p_circle_id: circleId });
      const { data, error } = await client.rpc('send_test_alert', { p_circle_id: circleId });
      if (error) throw toAppError(error);
      return data;
    },

    async deliveries(alertId: string): Promise<Delivery[]> {
      parse(rpcArgs.alert_deliveries, { p_alert_id: alertId });
      const { data, error } = await client.rpc('alert_deliveries', { p_alert_id: alertId });
      if (error) throw toAppError(error);
      return data.map((d) => ({
        name: d.display_name,
        role: d.role,
        status: isDeliveryStatus(d.status) ? d.status : 'failed',
      }));
    },

    async registerPushToken(token: string, platform: 'ios' | 'android'): Promise<void> {
      const args = { p_token: token, p_platform: platform };
      parse(rpcArgs.register_push_token, args);
      const { error } = await client.rpc('register_push_token', args);
      if (error) throw toAppError(error);
    },
  };
}

export type AlertApi = ReturnType<typeof createAlertApi>;

const DELIVERY_STATUSES: readonly string[] = [
  'delivered',
  'sent',
  'sending',
  'notifications_off',
  'failed',
];
function isDeliveryStatus(s: string): s is Delivery['status'] {
  return DELIVERY_STATUSES.includes(s);
}

export interface ReminderRow extends ReminderLike {
  updatedAt: string;
}

/** Reminders and dose ticks (slice 3). Writes are RPCs; reads go through RLS. */
export function createReminderApi(client: Client) {
  return {
    async list(circleId: string): Promise<ReminderRow[]> {
      const { data, error } = await client
        .from('reminders')
        .select('id, kind, title, rule, paused, updated_at')
        .eq('circle_id', circleId)
        .order('created_at');
      if (error) throw toAppError(error);
      return data.flatMap((r) => {
        const rule = reminderRule.safeParse(r.rule);
        // A rule the app cannot read (written by a newer version) is skipped, never guessed.
        return rule.success
          ? [
              {
                id: r.id,
                kind: r.kind,
                title: r.title,
                rule: rule.data,
                paused: r.paused,
                updatedAt: r.updated_at,
              },
            ]
          : [];
      });
    },

    async save(input: {
      circleId: string;
      /** A new reminder gets a fresh client-generated UUID. */
      id: string;
      kind: ReminderKind;
      title: string;
      rule: ReminderRule;
      confirmed: boolean;
    }): Promise<string> {
      const args = {
        p_circle_id: input.circleId,
        p_reminder_id: input.id,
        p_kind: input.kind,
        p_title: input.title,
        p_rule: input.rule,
        p_confirmed: input.confirmed,
      };
      parse(rpcArgs.upsert_reminder, args);
      const { data, error } = await client.rpc('upsert_reminder', args);
      if (error) throw toAppError(error);
      return data;
    },

    async setPaused(reminderId: string, paused: boolean): Promise<void> {
      const args = { p_reminder_id: reminderId, p_paused: paused };
      parse(rpcArgs.set_reminder_paused, args);
      const { error } = await client.rpc('set_reminder_paused', args);
      if (error) throw toAppError(error);
    },

    async remove(reminderId: string): Promise<void> {
      const args = { p_reminder_id: reminderId };
      parse(rpcArgs.delete_reminder, args);
      const { error } = await client.rpc('delete_reminder', args);
      if (error) throw toAppError(error);
    },

    async recordDose(input: PendingDose): Promise<string> {
      const args = {
        p_reminder_id: input.reminderId,
        p_scheduled_for: input.scheduledFor,
        p_client_id: input.clientId,
      };
      parse(rpcArgs.record_dose, args);
      const { data, error } = await client.rpc('record_dose', args);
      if (error) throw toAppError(error);
      return data;
    },

    /** Dose rows (taken or missed) recorded since `since`. */
    async doseEvents(circleId: string, since: Date): Promise<DoseEventLike[]> {
      const { data, error } = await client
        .from('dose_events')
        .select('reminder_id, scheduled_for, status')
        .eq('circle_id', circleId)
        .gte('scheduled_for', since.toISOString());
      if (error) throw toAppError(error);
      return data.map((d) => ({
        reminderId: d.reminder_id,
        scheduledFor: new Date(d.scheduled_for).toISOString(), // one format for comparisons
        status: d.status,
      }));
    },
  };
}

export type ReminderApi = ReturnType<typeof createReminderApi>;
