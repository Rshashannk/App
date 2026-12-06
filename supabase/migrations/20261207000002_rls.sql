-- Row level security and grants. Clients (role `authenticated`) can only SELECT, and only
-- rows of circles they belong to. Local backups see alerts escalated to them and nothing else.

-- RLS helpers run as definer so a policy on circle_members does not recurse into itself.
create function app_private.has_role(p_circle_id uuid, p_roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.circle_members m
     where m.circle_id = p_circle_id and m.user_id = (select auth.uid()) and m.role = any (p_roles)
  );
$$;

create function app_private.is_member(p_circle_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.circle_members m
     where m.circle_id = p_circle_id and m.user_id = (select auth.uid())
  );
$$;

create function app_private.shares_circle_with(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.circle_members mine
      join public.circle_members theirs on theirs.circle_id = mine.circle_id
     where mine.user_id = (select auth.uid()) and theirs.user_id = p_user_id
  );
$$;

revoke all on all functions in schema app_private from public;
grant usage on schema app_private to authenticated;
grant execute on function app_private.has_role(uuid, public.member_role[]) to authenticated;
grant execute on function app_private.is_member(uuid) to authenticated;
grant execute on function app_private.shares_circle_with(uuid) to authenticated;

-- Enable RLS everywhere.
alter table public.profiles            enable row level security;
alter table public.circles             enable row level security;
alter table public.circle_members      enable row level security;
alter table public.invites             enable row level security;
alter table public.checkin_schedules   enable row level security;
alter table public.checkins            enable row level security;
alter table public.reminders           enable row level security;
alter table public.dose_events         enable row level security;
alter table public.device_heartbeats   enable row level security;
alter table public.push_tokens         enable row level security;
alter table public.alerts              enable row level security;
alter table public.alert_events        enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.audit_log           enable row level security;

-- Grants: start from nothing, then allow SELECT on readable tables only.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant select on public.profiles, public.circles, public.circle_members, public.checkin_schedules,
  public.checkins, public.reminders, public.dose_events, public.device_heartbeats, public.push_tokens,
  public.alerts, public.alert_events, public.audit_log
  to authenticated;
-- invites and notification_outbox: no client grant at all (codes are hashed; outbox is server-only).

-- Policies (SELECT only; there are no INSERT/UPDATE/DELETE policies by design).
create policy profiles_read on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or app_private.shares_circle_with(user_id));

create policy circles_read on public.circles for select to authenticated
  using (app_private.is_member(id));

create policy circle_members_read on public.circle_members for select to authenticated
  using (app_private.is_member(circle_id));

create policy checkin_schedules_read on public.checkin_schedules for select to authenticated
  using (app_private.has_role(circle_id, array['owner', 'family', 'parent']::public.member_role[]));

create policy checkins_read on public.checkins for select to authenticated
  using (app_private.has_role(circle_id, array['owner', 'family', 'parent']::public.member_role[]));

create policy reminders_read on public.reminders for select to authenticated
  using (app_private.has_role(circle_id, array['owner', 'family', 'parent']::public.member_role[]));

create policy dose_events_read on public.dose_events for select to authenticated
  using (app_private.has_role(circle_id, array['owner', 'family', 'parent']::public.member_role[]));

create policy device_heartbeats_read on public.device_heartbeats for select to authenticated
  using (app_private.has_role(circle_id, array['owner', 'family', 'parent']::public.member_role[]));

create policy push_tokens_read_own on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));

create policy alerts_read_family on public.alerts for select to authenticated
  using (app_private.has_role(circle_id, array['owner', 'family', 'parent']::public.member_role[]));

create policy alerts_read_backup on public.alerts for select to authenticated
  using (backup_alerted_at is not null
         and app_private.has_role(circle_id, array['backup']::public.member_role[]));

create policy alert_events_read on public.alert_events for select to authenticated
  using (exists (
    select 1 from public.alerts a
     where a.id = alert_id
       and app_private.has_role(a.circle_id, array['owner', 'family', 'parent']::public.member_role[])
  ));

create policy audit_log_read on public.audit_log for select to authenticated
  using (app_private.has_role(circle_id, array['owner', 'family']::public.member_role[]));
