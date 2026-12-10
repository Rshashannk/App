-- Slice 7 (#10): privacy. Consent before joining, export of one's own data, and deletion that
-- reaches every piece of health data. Health data in this app = check-ins (mood, battery),
-- reminders (medicine names), dose events, device heartbeats, alerts and their events.

-- ---------------------------------------------------------------------------
-- Consent: each person agrees to the plain-language notice on their own device. A new notice
-- version needs a new agreement before the next join or circle creation.
-- ---------------------------------------------------------------------------
create table public.consents (
  user_id     uuid not null references auth.users (id) on delete cascade,
  version     text not null check (length(version) between 1 and 32),
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table public.consents enable row level security;
create policy consents_read_own on public.consents for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.consents from anon, authenticated;
grant select on public.consents to authenticated;

create function app_private.current_consent_version() returns text
language sql immutable as $$ select 'privacy-2026-12'::text $$;

create function app_private.require_consent(p_uid uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.consents
                  where user_id = p_uid and version = app_private.current_consent_version()) then
    raise exception 'consent_required' using errcode = '42501',
      hint = 'Show the privacy notice and record agreement first.';
  end if;
end $$;

create function public.record_consent(p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
begin
  if p_version is distinct from app_private.current_consent_version() then
    raise exception 'stale_consent_version' using errcode = '22023',
      hint = 'Update the app to see the current privacy notice.';
  end if;
  insert into public.consents (user_id, version) values (v_uid, p_version)
  on conflict (user_id, version) do nothing;
end $$;

create or replace function public.create_circle(p_name text, p_display_name text, p_time_zone text, p_locale text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_circle uuid;
begin
  if app_private.is_anonymous() then
    raise exception 'sign_in_required' using errcode = '42501',
      hint = 'Family members sign in with email, Google or Apple before creating a circle.';
  end if;
  if (select count(*) from public.circle_members where user_id = v_uid and role = 'owner') >= 5 then
    raise exception 'circle_limit_reached' using errcode = '54000';
  end if;

  perform app_private.require_consent(v_uid);
  perform app_private.upsert_profile(v_uid, p_display_name, p_time_zone, p_locale);

  insert into public.circles (name, created_by) values (btrim(p_name), v_uid) returning id into v_circle;
  insert into public.circle_members (circle_id, user_id, role) values (v_circle, v_uid, 'owner');
  insert into public.checkin_schedules (circle_id, updated_by) values (v_circle, v_uid);
  insert into public.audit_log (circle_id, actor, action, entity, entity_id)
  values (v_circle, v_uid, 'create', 'circle', v_circle);
  return v_circle;
end $$;

create or replace function public.redeem_invite(p_code text, p_display_name text, p_time_zone text, p_locale text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_inv public.invites%rowtype;
  v_old_parent uuid;
begin
  if (select count(*) from app_private.redeem_failures
       where user_id = v_uid and at > now() - interval '24 hours') >= 5 then
    raise exception 'too_many_attempts' using errcode = 'PT429',
      hint = 'Ask your family for a new code and try again tomorrow.';
  end if;

  if p_code ~ '^\d{6}$' then
    select * into v_inv from public.invites
     where code_hash = app_private.hash_code(p_code) and used_at is null and expires_at > now()
     for update;
  end if;

  -- Consent is checked before the code is used up, so a parent who has not agreed loses nothing.
  perform app_private.require_consent(v_uid);

  if v_inv.id is null then
    insert into app_private.redeem_failures (user_id) values (v_uid);
    return null;
  end if;

  if v_inv.role in ('family', 'backup') and app_private.is_anonymous() then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;
  if exists (select 1 from public.circle_members where circle_id = v_inv.circle_id and user_id = v_uid) then
    raise exception 'already_member' using errcode = '23505';
  end if;

  perform app_private.upsert_profile(v_uid, p_display_name, p_time_zone, p_locale);

  if v_inv.role = 'parent' then
    -- A new parent code replaces the old parent device (lost or replaced phone).
    delete from public.circle_members
     where circle_id = v_inv.circle_id and role = 'parent'
    returning user_id into v_old_parent;
    if v_old_parent is not null then
      insert into public.audit_log (circle_id, actor, action, entity, entity_id)
      values (v_inv.circle_id, v_uid, 'replace_parent_device', 'member', v_old_parent);
    end if;
  end if;

  insert into public.circle_members (circle_id, user_id, role) values (v_inv.circle_id, v_uid, v_inv.role);
  update public.invites set used_at = now(), used_by = v_uid where id = v_inv.id;
  delete from app_private.redeem_failures where user_id = v_uid;
  insert into public.audit_log (circle_id, actor, action, entity, entity_id)
  values (v_inv.circle_id, v_uid, 'join', 'member', v_uid);
  return v_inv.circle_id;
end $$;

-- History stays append-only, but when a person deletes their account the foreign key nulls
-- their id in audit_log.actor and alert_events.actor (the row stays, the person is gone).
-- Allow exactly that: a cascaded UPDATE whose only change is actor -> null.
create or replace function app_private.forbid_history_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and new.actor is null
     and (to_jsonb(new) - 'actor') = (to_jsonb(old) - 'actor') then
    return new;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'P0001';
end $$;

-- ---------------------------------------------------------------------------
-- Membership changes and deletion.
-- ---------------------------------------------------------------------------

-- Removes everything about the parent's health from one circle (check-ins, reminders with their
-- dose events, heartbeats, alerts with their events and pending pushes). The circle stays, so the
-- family can invite a new parent device.
create function app_private.erase_parent_health(p_circle_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.checkins where circle_id = p_circle_id;
  delete from public.reminders where circle_id = p_circle_id;          -- cascades dose_events
  delete from public.dose_events where circle_id = p_circle_id;
  delete from public.device_heartbeats where circle_id = p_circle_id;
  delete from public.alerts where circle_id = p_circle_id;             -- cascades alert_events, outbox
end $$;

-- One person leaves one circle. A parent leaving takes their health data with them. When the
-- last owner leaves, the longest-standing family member becomes owner; when no owner or family
-- member would remain, the whole circle is deleted (a parent cannot run a circle alone).
create function app_private.leave(p_circle_id uuid, p_user_id uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.member_role;
  v_heir uuid;
begin
  select role into v_role from public.circle_members
   where circle_id = p_circle_id and user_id = p_user_id for update;
  if v_role is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_role = 'parent' then
    perform app_private.erase_parent_health(p_circle_id);
  end if;
  delete from public.circle_members where circle_id = p_circle_id and user_id = p_user_id;
  delete from public.device_heartbeats where circle_id = p_circle_id and user_id = p_user_id;
  delete from public.notification_outbox where circle_id = p_circle_id and recipient_user_id = p_user_id;

  if not exists (select 1 from public.circle_members
                  where circle_id = p_circle_id and role in ('owner', 'family')) then
    delete from public.circles where id = p_circle_id;   -- cascades everything in the circle
    return;
  end if;
  if v_role = 'owner' and not exists (select 1 from public.circle_members
                                       where circle_id = p_circle_id and role = 'owner') then
    select user_id into v_heir from public.circle_members
     where circle_id = p_circle_id and role = 'family' order by joined_at, user_id limit 1;
    update public.circle_members set role = 'owner' where circle_id = p_circle_id and user_id = v_heir;
    insert into public.audit_log (circle_id, actor, action, entity, entity_id)
    values (p_circle_id, p_actor, 'promote_owner', 'member', v_heir);
  end if;
  insert into public.audit_log (circle_id, actor, action, entity, entity_id)
  values (p_circle_id, p_actor, case when p_actor = p_user_id then 'leave' else 'remove' end,
          'member', p_user_id);
end $$;

create or replace function public.leave_circle(p_circle_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
begin
  perform app_private.leave(p_circle_id, v_uid, v_uid);
end $$;

-- Owners remove anyone but themselves (they use leave_circle); family members may remove a
-- backup contact or the parent device. Nobody outside the circle learns whether a user exists.
create or replace function public.remove_member(p_circle_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_target public.member_role;
begin
  if not app_private.has_role(p_circle_id, array['owner', 'family']::public.member_role[]) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_user_id = v_uid then
    raise exception 'use_leave_circle' using errcode = '22023';
  end if;
  select role into v_target from public.circle_members where circle_id = p_circle_id and user_id = p_user_id;
  if v_target is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not app_private.has_role(p_circle_id, array['owner']::public.member_role[])
     and v_target not in ('backup', 'parent') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform app_private.leave(p_circle_id, p_user_id, v_uid);
end $$;

create or replace function public.delete_circle(p_circle_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_uid();
  if not app_private.has_role(p_circle_id, array['owner']::public.member_role[]) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.circles where id = p_circle_id;   -- cascades every table that holds circle data
end $$;

-- Leaves every circle (with the rules above), then deletes the auth user, which cascades the
-- profile, push tokens, consents and any remaining rows keyed to the user.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_circle uuid;
begin
  for v_circle in select circle_id from public.circle_members where user_id = v_uid loop
    perform app_private.leave(v_circle, v_uid, v_uid);
  end loop;
  delete from app_private.redeem_failures where user_id = v_uid;
  delete from auth.users where id = v_uid;
end $$;

-- ---------------------------------------------------------------------------
-- Export: everything this person can rightfully take with them, as one JSON document.
-- A parent gets their own health data; family members get their profile, memberships and the
-- actions they took. Push tokens are left out (device secrets), and other people's data too.
-- ---------------------------------------------------------------------------
create function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
begin
  return jsonb_build_object(
    'exportedAt', now(),
    'format', 'family-checkin-export/1',
    'profile', (select to_jsonb(p) - 'user_id' from public.profiles p where p.user_id = v_uid),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('version', c.version, 'acceptedAt', c.accepted_at))
                            from public.consents c where c.user_id = v_uid), '[]'),
    'circles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'circleId', m.circle_id,
        'name', ci.name,
        'role', m.role,
        'joinedAt', m.joined_at,
        'myCheckins', case when m.role = 'parent' then coalesce((
            select jsonb_agg(jsonb_build_object('localDate', k.local_date, 'checkedAt', k.checked_at_device,
                                                'mood', k.mood, 'battery', k.battery) order by k.local_date)
              from public.checkins k where k.circle_id = m.circle_id), '[]') end,
        'myReminders', case when m.role = 'parent' then coalesce((
            select jsonb_agg(jsonb_build_object('kind', r.kind, 'title', r.title, 'rule', r.rule, 'paused', r.paused))
              from public.reminders r where r.circle_id = m.circle_id), '[]') end,
        'myDoses', case when m.role = 'parent' then coalesce((
            select jsonb_agg(jsonb_build_object('scheduledFor', d.scheduled_for, 'status', d.status) order by d.scheduled_for)
              from public.dose_events d where d.circle_id = m.circle_id), '[]') end,
        'myDevice', (select jsonb_build_object('lastSeenAt', h.last_seen_at, 'battery', h.battery,
                                               'platform', h.platform, 'appVersion', h.app_version)
                       from public.device_heartbeats h where h.circle_id = m.circle_id and h.user_id = v_uid),
        'myActions', coalesce((
            select jsonb_agg(jsonb_build_object('action', a.action, 'entity', a.entity, 'at', a.at) order by a.at)
              from public.audit_log a where a.circle_id = m.circle_id and a.actor = v_uid), '[]')
      ))
        from public.circle_members m join public.circles ci on ci.id = m.circle_id
       where m.user_id = v_uid), '[]')
  );
end $$;

revoke all on function public.record_consent(text), public.export_my_data() from public, anon;
grant execute on function public.record_consent(text), public.export_my_data() to authenticated;
revoke all on function app_private.require_consent(uuid), app_private.erase_parent_health(uuid),
  app_private.leave(uuid, uuid, uuid) from public, anon, authenticated;
