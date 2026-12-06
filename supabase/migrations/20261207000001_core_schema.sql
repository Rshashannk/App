-- Core schema for the daily family check-in app.
-- Design: docs/architecture/daily-check-in.md. Clients never write tables directly:
-- every write goes through a SECURITY DEFINER RPC function (see 20261207000003_rpc_stubs.sql).

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app_private;  -- helpers for RLS and validation; not exposed by the API
create schema if not exists engine;       -- escalation engine; never reachable by clients
revoke all on schema app_private from public;
revoke all on schema engine from public;

-- ---------------------------------------------------------------------------
-- Enums (mirrored in packages/contracts/src/enums.ts)
-- ---------------------------------------------------------------------------
create type public.member_role   as enum ('owner', 'family', 'parent', 'backup');
create type public.mood          as enum ('good', 'okay', 'not_great');
create type public.platform      as enum ('ios', 'android');
create type public.reminder_kind as enum ('medicine', 'water', 'walk', 'blood_pressure', 'sugar',
                                          'eye_drops', 'appointment', 'bill', 'call_family', 'custom');
create type public.dose_status   as enum ('taken', 'missed');
create type public.alert_kind    as enum ('missed_checkin', 'test');
create type public.alert_state   as enum ('scheduled', 'parent_nudged', 'family_alerted', 'claimed',
                                          'backup_alerted', 'resolved');
create type public.alert_outcome as enum ('fine', 'needs_help', 'checked_in_late');
create type public.outbox_status as enum ('pending', 'sending', 'sent', 'failed', 'dead');
create type public.push_token_status as enum ('ok', 'dead');

-- ---------------------------------------------------------------------------
-- Validation helpers (IMMUTABLE so they can back CHECK constraints)
-- ---------------------------------------------------------------------------
create function app_private.is_valid_time_zone(tz text) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if tz is null or length(tz) > 64 then return false; end if;
  perform ('2000-01-01 00:00:00+00'::timestamptz at time zone tz);
  return true;
exception when others then
  return false;
end $$;

create function app_private.is_valid_iso_date(s jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare d date;
begin
  if jsonb_typeof(s) <> 'string' or (s #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  d := (s #>> '{}')::date;
  return to_char(d, 'YYYY-MM-DD') = (s #>> '{}');
exception when others then
  return false;
end $$;

-- Mirrors packages/contracts/src/reminder-rule.ts exactly; proven by the shared fixtures
-- in supabase/tests/04_contract_reminder_rule_test.sql.
create function app_private.is_valid_reminder_rule(r jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  rep jsonb;
  rtype text;
  n numeric;
  v jsonb;
begin
  if r is null or jsonb_typeof(r) <> 'object' then return false; end if;
  if (select array_agg(k order by k) from jsonb_object_keys(r) k)
     is distinct from array['endDate','repeat','startDate','times','version'] then return false; end if;

  if jsonb_typeof(r->'version') <> 'number' or (r->>'version')::numeric <> 1 then return false; end if;

  -- times: 1..12 distinct HH:MM strings
  if jsonb_typeof(r->'times') <> 'array' then return false; end if;
  if jsonb_array_length(r->'times') not between 1 and 12 then return false; end if;
  for v in select * from jsonb_array_elements(r->'times') loop
    if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false; end if;
  end loop;
  if (select count(distinct e) from jsonb_array_elements_text(r->'times') e) <> jsonb_array_length(r->'times') then
    return false;
  end if;

  -- dates
  if not app_private.is_valid_iso_date(r->'startDate') then return false; end if;
  if jsonb_typeof(r->'endDate') <> 'null' then
    if not app_private.is_valid_iso_date(r->'endDate') then return false; end if;
    if (r->>'endDate')::date < (r->>'startDate')::date then return false; end if;
  end if;

  -- repeat
  rep := r->'repeat';
  if jsonb_typeof(rep) <> 'object' or jsonb_typeof(rep->'type') <> 'string' then return false; end if;
  rtype := rep->>'type';
  if rtype in ('daily', 'once') then
    if (select array_agg(k) from jsonb_object_keys(rep) k) <> array['type'] then return false; end if;
    if rtype = 'once' and jsonb_typeof(r->'endDate') <> 'null' and r->>'endDate' <> r->>'startDate' then
      return false;
    end if;
  elsif rtype = 'weekdays' then
    if (select array_agg(k order by k) from jsonb_object_keys(rep) k) <> array['days','type'] then return false; end if;
    if jsonb_typeof(rep->'days') <> 'array' or jsonb_array_length(rep->'days') not between 1 and 7 then
      return false;
    end if;
    for v in select * from jsonb_array_elements(rep->'days') loop
      if jsonb_typeof(v) <> 'number' then return false; end if;
      n := (v #>> '{}')::numeric;
      if n <> trunc(n) or n < 1 or n > 7 then return false; end if;
    end loop;
    if (select count(distinct e::numeric) from jsonb_array_elements_text(rep->'days') e) <> jsonb_array_length(rep->'days') then
      return false;
    end if;
  elsif rtype = 'interval' then
    if (select array_agg(k order by k) from jsonb_object_keys(rep) k) <> array['everyDays','type'] then
      return false;
    end if;
    if jsonb_typeof(rep->'everyDays') <> 'number' then return false; end if;
    n := (rep->>'everyDays')::numeric;
    if n <> trunc(n) or n < 2 or n > 365 then return false; end if;
  else
    return false;
  end if;

  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  locale       text not null default 'en' check (locale in ('en', 'hi', 'es', 'te')),
  time_zone    text not null check (app_private.is_valid_time_zone(time_zone)),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.circles (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(btrim(name)) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.circle_members (
  circle_id         uuid not null references public.circles (id) on delete cascade,
  user_id           uuid not null references auth.users (id) on delete cascade,
  role              public.member_role not null,
  quiet_hours_start time,
  quiet_hours_end   time,
  joined_at         timestamptz not null default now(),
  primary key (circle_id, user_id),
  check ((quiet_hours_start is null) = (quiet_hours_end is null))
);
create unique index circle_members_one_parent on public.circle_members (circle_id) where role = 'parent';
create index circle_members_user on public.circle_members (user_id);

create table public.invites (
  id              uuid primary key default gen_random_uuid(),
  circle_id       uuid not null references public.circles (id) on delete cascade,
  role            public.member_role not null check (role in ('family', 'parent', 'backup')),
  code_hash       text not null,
  expires_at      timestamptz not null,
  used_at         timestamptz,
  used_by         uuid references auth.users (id) on delete set null,
  failed_attempts int not null default 0 check (failed_attempts >= 0),
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now()
);
create index invites_circle on public.invites (circle_id);

create table public.checkin_schedules (
  circle_id                  uuid primary key references public.circles (id) on delete cascade,
  remind_at                  time not null default '10:00',
  deadline_minutes           int  not null default 120 check (deadline_minutes between 15 and 720),
  family_alert_after_minutes int  not null default 60  check (family_alert_after_minutes between 15 and 720),
  backup_after_minutes       int  not null default 30  check (backup_after_minutes between 10 and 720),
  updated_at                 timestamptz not null default now(),
  updated_by                 uuid references auth.users (id) on delete set null
);

create table public.checkins (
  id                uuid primary key default gen_random_uuid(),
  circle_id         uuid not null references public.circles (id) on delete cascade,
  local_date        date not null,
  checked_at_device timestamptz not null,
  received_at       timestamptz not null default now(),
  mood              public.mood,
  battery           numeric(3,2) check (battery between 0 and 1),
  client_id         uuid not null,
  created_by        uuid references auth.users (id) on delete set null,
  unique (circle_id, local_date),
  unique (circle_id, client_id)
);

create table public.reminders (
  id           uuid primary key default gen_random_uuid(),
  circle_id    uuid not null references public.circles (id) on delete cascade,
  kind         public.reminder_kind not null,
  title        text not null check (length(btrim(title)) between 1 and 120),
  rule         jsonb not null check (app_private.is_valid_reminder_rule(rule)),
  paused       boolean not null default false,
  confirmed_by uuid references auth.users (id) on delete set null,
  confirmed_at timestamptz,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- PRD story 7: a medicine reminder is never saved without a person confirming name and time.
  constraint medicine_requires_confirmation check (kind <> 'medicine' or confirmed_at is not null)
);
create index reminders_circle on public.reminders (circle_id);

create table public.dose_events (
  id            uuid primary key default gen_random_uuid(),
  reminder_id   uuid not null references public.reminders (id) on delete cascade,
  circle_id     uuid not null references public.circles (id) on delete cascade,
  scheduled_for timestamptz not null,
  status        public.dose_status not null,
  recorded_at   timestamptz not null default now(),
  client_id     uuid,
  unique (reminder_id, scheduled_for),
  unique (circle_id, client_id)
);
create index dose_events_circle_time on public.dose_events (circle_id, scheduled_for desc);

create table public.device_heartbeats (
  circle_id    uuid not null references public.circles (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  battery      numeric(3,2) check (battery between 0 and 1),
  app_version  text not null check (length(app_version) between 1 and 32),
  platform     public.platform not null,
  primary key (circle_id, user_id)
);

-- Push tokens are personal: only their owner can read them (see RLS).
create table public.push_tokens (
  user_id    uuid not null references auth.users (id) on delete cascade,
  token      text not null check (length(token) between 1 and 256),
  platform   public.platform not null,
  status     public.push_token_status not null default 'ok',
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

create table public.alerts (
  id                uuid primary key default gen_random_uuid(),
  circle_id         uuid not null references public.circles (id) on delete cascade,
  local_date        date not null,
  kind              public.alert_kind not null,
  state             public.alert_state not null default 'scheduled',
  claimed_by        uuid references auth.users (id) on delete set null,
  claimed_at        timestamptz,
  backup_alerted_at timestamptz,
  outcome           public.alert_outcome,
  resolved_at       timestamptz,
  created_at        timestamptz not null default now(),
  check ((state = 'resolved') = (resolved_at is not null)),
  check ((outcome is null) or state = 'resolved')
);
create unique index alerts_one_missed_per_day on public.alerts (circle_id, local_date) where kind = 'missed_checkin';
create index alerts_open on public.alerts (circle_id, state) where state <> 'resolved';

create table public.alert_events (
  id         bigint generated always as identity primary key,
  alert_id   uuid not null references public.alerts (id) on delete cascade,
  from_state public.alert_state,
  to_state   public.alert_state not null,
  actor      uuid references auth.users (id) on delete set null,
  note       text check (length(note) <= 200),
  at         timestamptz not null default now()
);
create index alert_events_alert on public.alert_events (alert_id, at);

-- Transactional outbox: written in the same transaction as the state change, drained by the
-- dispatch-push Edge Function. Never readable by clients.
create table public.notification_outbox (
  id                uuid primary key default gen_random_uuid(),
  circle_id         uuid not null references public.circles (id) on delete cascade,
  alert_id          uuid references public.alerts (id) on delete cascade,
  recipient_user_id uuid not null references auth.users (id) on delete cascade,
  event_type        text not null,
  payload           jsonb not null,
  dedupe_key        text not null unique,
  status            public.outbox_status not null default 'pending',
  attempts          int not null default 0,
  next_attempt_at   timestamptz not null default now(),
  expo_ticket_id    text,
  last_error        text,
  created_at        timestamptz not null default now(),
  sent_at           timestamptz
);
create index outbox_due on public.notification_outbox (next_attempt_at) where status in ('pending', 'failed');

create table public.audit_log (
  id        bigint generated always as identity primary key,
  circle_id uuid not null references public.circles (id) on delete cascade,
  actor     uuid references auth.users (id) on delete set null,
  action    text not null check (length(action) between 1 and 64),
  entity    text not null check (length(entity) between 1 and 64),
  entity_id uuid,
  at        timestamptz not null default now()
);
create index audit_log_circle on public.audit_log (circle_id, at desc);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create function app_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch  before update on public.profiles  for each row execute function app_private.touch_updated_at();
create trigger reminders_touch before update on public.reminders for each row execute function app_private.touch_updated_at();

-- Append-only history. Rows may only disappear through a cascade from a deleted circle or
-- alert (trigger depth > 1), which is how account and circle erasure work.
create function app_private.forbid_history_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'P0001';
end $$;

create trigger alert_events_append_only before update or delete on public.alert_events
  for each row execute function app_private.forbid_history_change();
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function app_private.forbid_history_change();
