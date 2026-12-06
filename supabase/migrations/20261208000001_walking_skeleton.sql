-- Slice 1 (#4): walking skeleton. Family creates a circle and an invite code, the parent redeems it
-- on their own device and checks in. Every write goes through these SECURITY DEFINER functions.

-- ---------------------------------------------------------------------------
-- Invite codes
-- ---------------------------------------------------------------------------
-- A wrong code identifies no circle, so failed attempts cannot be counted per circle. They are
-- counted per caller instead (5 wrong tries in 24 h locks that user). New anonymous users are
-- rate-limited by Supabase Auth to 30 per hour per IP, so one IP gets at most 150 guesses an hour
-- against a space of 1,000,000 codes that each live 24 h.
alter table public.invites drop column failed_attempts;

create table app_private.redeem_failures (
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now()
);
create index redeem_failures_user on app_private.redeem_failures (user_id, at desc);

-- At most one live (unused) invite per code hash, so a code always resolves to one circle.
create unique index invites_live_code on public.invites (code_hash) where used_at is null;

create function app_private.hash_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p_code, 'sha256'), 'hex');
$$;

-- Uniform 6-digit code from a CSPRNG (rejection sampling avoids modulo bias).
create function app_private.random_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v bigint;
begin
  loop
    v := ('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint;
    exit when v < 4294000000;  -- largest multiple of 1,000,000 below 2^32
  end loop;
  return lpad((v % 1000000)::text, 6, '0');
end $$;

create function app_private.is_anonymous() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;

create function app_private.require_uid() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v uuid := auth.uid();
begin
  if v is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  return v;
end $$;

create function app_private.upsert_profile(p_user_id uuid, p_display_name text, p_time_zone text, p_locale text)
returns void language sql set search_path = '' as $$
  insert into public.profiles (user_id, display_name, time_zone, locale)
  values (p_user_id, btrim(p_display_name), p_time_zone, p_locale)
  on conflict (user_id) do update
    set display_name = excluded.display_name, time_zone = excluded.time_zone, locale = excluded.locale;
$$;

-- ---------------------------------------------------------------------------
-- create_circle: a signed-in (non-anonymous) family member starts a circle and becomes its owner.
-- ---------------------------------------------------------------------------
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

  perform app_private.upsert_profile(v_uid, p_display_name, p_time_zone, p_locale);

  insert into public.circles (name, created_by) values (btrim(p_name), v_uid) returning id into v_circle;
  insert into public.circle_members (circle_id, user_id, role) values (v_circle, v_uid, 'owner');
  insert into public.checkin_schedules (circle_id, updated_by) values (v_circle, v_uid);
  insert into public.audit_log (circle_id, actor, action, entity, entity_id)
  values (v_circle, v_uid, 'create', 'circle', v_circle);
  return v_circle;
end $$;

-- ---------------------------------------------------------------------------
-- create_invite: owner or family issues a 6-digit code (shown once, stored hashed, 24 h, single use).
-- Issuing a new code for a role revokes that role's earlier unused codes in the circle.
-- ---------------------------------------------------------------------------
create or replace function public.create_invite(p_circle_id uuid, p_role public.member_role)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_code text;
  v_hash text;
  v_invite uuid;
begin
  if not app_private.has_role(p_circle_id, array['owner', 'family']::public.member_role[]) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_role not in ('family', 'parent', 'backup') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;

  delete from public.invites
   where circle_id = p_circle_id and role = p_role and used_at is null;

  for i in 1..10 loop
    v_code := app_private.random_code();
    v_hash := app_private.hash_code(v_code);
    -- A stale (expired, unused) invite elsewhere may hold this hash; it can never be redeemed.
    delete from public.invites where code_hash = v_hash and used_at is null and expires_at <= now();
    begin
      insert into public.invites (circle_id, role, code_hash, expires_at, created_by)
      values (p_circle_id, p_role, v_hash, now() + interval '24 hours', v_uid)
      returning id into v_invite;
      exit;
    exception when unique_violation then
      v_invite := null;  -- live collision with another circle's code: draw again
    end;
  end loop;
  if v_invite is null then
    raise exception 'code_space_exhausted' using errcode = '54000';
  end if;

  insert into public.audit_log (circle_id, actor, action, entity, entity_id)
  values (p_circle_id, v_uid, 'create', 'invite', v_invite);
  return v_code;
end $$;

-- ---------------------------------------------------------------------------
-- redeem_invite: binds the caller to the invite's circle. Returns the circle id, or null for a
-- wrong, used or expired code (no detail, so codes cannot be probed). Raises PT429 when locked.
-- A failed attempt is recorded and the function returns normally, so the record is not rolled back.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- check_in: the parent's "I'm okay". Idempotent on client_id, and one check-in per local day:
-- a second tap the same day returns the first check-in's id. The local day comes from the device
-- time in the parent's time zone, clamped to [received - 26 h, received + 5 min] so a wrong
-- device clock cannot back-fill old days or claim future ones.
-- ---------------------------------------------------------------------------
-- Mood and battery default to null, so clients omit them rather than send null.
create or replace function public.check_in(p_circle_id uuid, p_client_id uuid, p_checked_at timestamptz,
                                           p_mood public.mood default null, p_battery numeric default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_id uuid;
  v_tz text;
  v_effective timestamptz;
  v_local_date date;
begin
  if not app_private.has_role(p_circle_id, array['parent']::public.member_role[]) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_client_id is null or p_checked_at is null then
    raise exception 'missing_argument' using errcode = '22004';
  end if;

  select id into v_id from public.checkins where circle_id = p_circle_id and client_id = p_client_id;
  if v_id is not null then
    return v_id;
  end if;

  select time_zone into strict v_tz from public.profiles where user_id = v_uid;
  v_effective := least(greatest(p_checked_at, now() - interval '26 hours'), now() + interval '5 minutes');
  v_local_date := (v_effective at time zone v_tz)::date;

  insert into public.checkins (circle_id, local_date, checked_at_device, mood, battery, client_id, created_by)
  values (p_circle_id, v_local_date, p_checked_at, p_mood, p_battery, p_client_id, v_uid)
  on conflict do nothing  -- a concurrent retry (same client_id) or another tap the same day
  returning id into v_id;

  if v_id is null then
    select id into strict v_id from public.checkins
     where circle_id = p_circle_id and (client_id = p_client_id or local_date = v_local_date)
     order by (client_id = p_client_id) desc
     limit 1;
  end if;
  return v_id;
end $$;

revoke all on function app_private.hash_code(text), app_private.random_code(), app_private.is_anonymous(),
  app_private.require_uid(), app_private.upsert_profile(uuid, text, text, text) from public;

