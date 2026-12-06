import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';
import { rpcArgs, type Locale, type Mood } from '@family-checkin/contracts';
import type { Database } from '@family-checkin/db-types';
import { AppError, toAppError } from './errors';
import { localDate } from './local-date';

export type Client = SupabaseClient<Database>;

export interface CircleSummary {
  id: string;
  name: string;
  role: Database['public']['Enums']['member_role'];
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
