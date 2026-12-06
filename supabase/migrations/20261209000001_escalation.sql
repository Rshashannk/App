-- Slice 2 (#5): escalation engine, transactional outbox, alert RPCs, push token registration and
-- the server side of push delivery. The engine does no network I/O: it only changes rows and
-- writes outbox rows in the same transaction. Edge Functions do the sending.
--
--   (no row)  --deadline passed, no check-in-->  parent_nudged     outbox: checkin_nudge to parent
--   parent_nudged  --+family_alert_after-->      family_alerted    outbox: family_alert to owner/family
--   family_alerted --"I'll call"-->              claimed           outbox: alert_claimed to the others
--   family_alerted --+backup_after, unclaimed--> backup_alerted    outbox: backup_check to backups
--   backup_alerted --"I'll call"-->              claimed
--   any open state --outcome recorded-->         resolved (fine | needs_help)
--   any open state --check-in for that day-->    resolved (checked_in_late)
-- The 'scheduled' state is implicit: a day has no alert row until the deadline passes.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------------------------------------------------------------------------
-- Schema additions
-- ---------------------------------------------------------------------------
alter table public.alerts
  add column nudged_at         timestamptz,
  add column family_alerted_at timestamptz,
  add column created_by        uuid references auth.users (id) on delete set null;

-- One row per Expo push ticket, so receipts can be checked and dead tokens found.
create table public.push_tickets (
  ticket_id  text primary key,
  outbox_id  uuid not null references public.notification_outbox (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  token      text not null,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  receipt    text
);
create index push_tickets_unchecked on public.push_tickets (created_at) where checked_at is null;
alter table public.push_tickets enable row level security;  -- server-only: no grants, no policies

create index outbox_alert on public.notification_outbox (alert_id);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- Is `p_at` inside the member's quiet hours, in their own time zone? Handles windows past midnight.
create function app_private.in_quiet_hours(p_circle_id uuid, p_user_id uuid, p_at timestamptz)
returns timestamptz  -- the end of the quiet window when inside it, else null
language plpgsql stable set search_path = '' as $$
declare
  v_start time;
  v_end   time;
  v_tz    text;
  v_local timestamp;
  v_t     time;
  v_end_local timestamp;
begin
  select m.quiet_hours_start, m.quiet_hours_end, p.time_zone
    into v_start, v_end, v_tz
    from public.circle_members m join public.profiles p on p.user_id = m.user_id
   where m.circle_id = p_circle_id and m.user_id = p_user_id;
  if v_start is null or v_tz is null then
    return null;
  end if;
  v_local := p_at at time zone v_tz;
  v_t := v_local::time;
  if v_start <= v_end then
    if v_t >= v_start and v_t < v_end then
      v_end_local := v_local::date + v_end;
    end if;
  elsif v_t >= v_start then
    v_end_local := v_local::date + 1 + v_end;
  elsif v_t < v_end then
    v_end_local := v_local::date + v_end;
  end if;
  return v_end_local at time zone v_tz;
end $$;

-- Queue one push for one recipient. Urgent pushes (alerts) ignore quiet hours; others wait until
-- the recipient's quiet hours end. The dedupe key makes every enqueue idempotent.
create function app_private.enqueue(p_circle_id uuid, p_alert_id uuid, p_recipient uuid,
                                    p_type text, p_urgent boolean, p_now timestamptz)
returns void language plpgsql set search_path = '' as $$
declare
  v_parent_name text;
  v_payload jsonb;
  v_quiet_end timestamptz;
begin
  select p.display_name into v_parent_name
    from public.circle_members m join public.profiles p on p.user_id = m.user_id
   where m.circle_id = p_circle_id and m.role = 'parent';

  -- Must match packages/contracts/src/push.ts: type, ids and the parent's name only.
  v_payload := jsonb_strip_nulls(jsonb_build_object(
    'v', 1, 'type', p_type, 'circleId', p_circle_id, 'alertId', p_alert_id, 'parentName', v_parent_name));

  if not p_urgent then
    v_quiet_end := app_private.in_quiet_hours(p_circle_id, p_recipient, p_now);
  end if;

  insert into public.notification_outbox
    (circle_id, alert_id, recipient_user_id, event_type, payload, dedupe_key, next_attempt_at)
  values (p_circle_id, p_alert_id, p_recipient, p_type, v_payload,
          coalesce(p_alert_id::text, p_circle_id::text) || ':' || p_type || ':' || p_recipient,
          coalesce(v_quiet_end, p_now))
  on conflict (dedupe_key) do nothing;
end $$;

create function app_private.enqueue_roles(p_alert public.alerts, p_roles public.member_role[],
                                          p_type text, p_urgent boolean, p_now timestamptz,
                                          p_except uuid default null)
returns int language plpgsql set search_path = '' as $$
declare
  r record;
  n int := 0;
begin
  for r in select user_id from public.circle_members
            where circle_id = p_alert.circle_id and role = any (p_roles)
              and user_id is distinct from p_except
  loop
    perform app_private.enqueue(p_alert.circle_id, p_alert.id, r.user_id, p_type, p_urgent, p_now);
    n := n + 1;
  end loop;
  return n;
end $$;

create function app_private.transition(p_alert public.alerts, p_to public.alert_state,
                                       p_actor uuid, p_note text, p_now timestamptz)
returns void language sql set search_path = '' as $$
  insert into public.alert_events (alert_id, from_state, to_state, actor, note, at)
  values (p_alert.id, p_alert.state, p_to, p_actor, p_note, p_now);
$$;

-- Resolves an open missed-check-in alert for that day because the check-in arrived late.
create function app_private.resolve_late(p_circle_id uuid, p_local_date date, p_now timestamptz)
returns void language plpgsql set search_path = '' as $$
declare
  a public.alerts;
begin
  select * into a from public.alerts
   where circle_id = p_circle_id and local_date = p_local_date
     and kind = 'missed_checkin' and state <> 'resolved'
   for update;
  if a.id is null then
    return;
  end if;
  perform app_private.transition(a, 'resolved', null, 'checked in late', p_now);
  update public.alerts set state = 'resolved', outcome = 'checked_in_late', resolved_at = p_now
   where id = a.id;
  -- Tell whoever was alerted that it's fine; the parent only got their own nudge.
  if a.family_alerted_at is not null then
    perform app_private.enqueue_roles(a, array['owner', 'family']::public.member_role[],
                                      'alert_resolved', false, p_now);
  end if;
  if a.backup_alerted_at is not null then
    perform app_private.enqueue_roles(a, array['backup']::public.member_role[],
                                      'alert_resolved', false, p_now);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The engine. Called every minute by pg_cron; `p_now` is injectable for tests.
-- Returns the number of transitions made.
-- ---------------------------------------------------------------------------
create or replace function engine.escalation_tick(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int := 0;
  r record;
  a public.alerts;
begin
  -- Never run two ticks at once (a slow tick overlapping the next minute).
  if not pg_try_advisory_xact_lock(hashtext('engine.escalation_tick')) then
    return 0;
  end if;

  -- 0. Safety net: an open alert whose day now has a check-in is resolved as late.
  for r in select a2.circle_id, a2.local_date from public.alerts a2
            where a2.kind = 'missed_checkin' and a2.state <> 'resolved'
              and exists (select 1 from public.checkins c
                           where c.circle_id = a2.circle_id and c.local_date = a2.local_date)
  loop
    perform app_private.resolve_late(r.circle_id, r.local_date, p_now);
    n := n + 1;
  end loop;

  -- 1. Deadline passed with no check-in today (in the parent's time zone): nudge the parent.
  for r in
    select m.circle_id, m.user_id as parent_id, d.local_date
      from public.circle_members m
      join public.profiles p on p.user_id = m.user_id
      join public.checkin_schedules s on s.circle_id = m.circle_id
      cross join lateral (select (p_now at time zone p.time_zone)::date as local_date) d
      cross join lateral (
        select ((d.local_date + s.remind_at) at time zone p.time_zone)
               + make_interval(mins => s.deadline_minutes) as deadline) dl
     where m.role = 'parent'
       and p_now >= dl.deadline
       and m.joined_at < dl.deadline  -- a parent who joined after today's deadline starts tomorrow
       and not exists (select 1 from public.checkins c
                        where c.circle_id = m.circle_id and c.local_date = d.local_date)
       and not exists (select 1 from public.alerts x
                        where x.circle_id = m.circle_id and x.local_date = d.local_date
                          and x.kind = 'missed_checkin')
  loop
    insert into public.alerts (circle_id, local_date, kind, state, nudged_at, created_at)
    values (r.circle_id, r.local_date, 'missed_checkin', 'parent_nudged', p_now, p_now)
    on conflict do nothing
    returning * into a;
    if a.id is not null then
      insert into public.alert_events (alert_id, from_state, to_state, at)
      values (a.id, 'scheduled', 'parent_nudged', p_now);
      perform app_private.enqueue(a.circle_id, a.id, r.parent_id, 'checkin_nudge', true, p_now);
      n := n + 1;
    end if;
  end loop;

  -- 2. Nudged and still nothing after family_alert_after_minutes: alert the family.
  for a in
    select al.* from public.alerts al
      join public.checkin_schedules s on s.circle_id = al.circle_id
     where al.kind = 'missed_checkin' and al.state = 'parent_nudged'
       and p_now >= al.nudged_at + make_interval(mins => s.family_alert_after_minutes)
     for update of al
  loop
    perform app_private.transition(a, 'family_alerted', null, null, p_now);
    update public.alerts set state = 'family_alerted', family_alerted_at = p_now where id = a.id;
    perform app_private.enqueue_roles(a, array['owner', 'family']::public.member_role[],
                                      'family_alert', true, p_now);
    n := n + 1;
  end loop;

  -- 3. Family alerted, nobody said "I'll call" within backup_after_minutes: alert local backups.
  for a in
    select al.* from public.alerts al
      join public.checkin_schedules s on s.circle_id = al.circle_id
     where al.kind = 'missed_checkin' and al.state = 'family_alerted'
       and p_now >= al.family_alerted_at + make_interval(mins => s.backup_after_minutes)
       and exists (select 1 from public.circle_members b
                    where b.circle_id = al.circle_id and b.role = 'backup')
     for update of al
  loop
    perform app_private.transition(a, 'backup_alerted', null, null, p_now);
    update public.alerts set state = 'backup_alerted', backup_alerted_at = p_now where id = a.id;
    perform app_private.enqueue_roles(a, array['backup']::public.member_role[],
                                      'backup_check', true, p_now);
    n := n + 1;
  end loop;

  return n;
end $$;
revoke all on function engine.escalation_tick(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- check_in: unchanged behaviour, plus a late check-in resolves that day's open alert.
-- ---------------------------------------------------------------------------
alter function public.check_in(uuid, uuid, timestamptz, public.mood, numeric) rename to check_in_v1;
alter function public.check_in_v1(uuid, uuid, timestamptz, public.mood, numeric) set schema app_private;
revoke all on function app_private.check_in_v1(uuid, uuid, timestamptz, public.mood, numeric) from public, anon, authenticated;

create function public.check_in(p_circle_id uuid, p_client_id uuid, p_checked_at timestamptz,
                                p_mood public.mood default null, p_battery numeric default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_date date;
begin
  v_id := app_private.check_in_v1(p_circle_id, p_client_id, p_checked_at, p_mood, p_battery);
  select local_date into v_date from public.checkins where id = v_id;
  perform app_private.resolve_late(p_circle_id, v_date, now());
  return v_id;
end $$;
revoke all on function public.check_in(uuid, uuid, timestamptz, public.mood, numeric) from public, anon;
grant execute on function public.check_in(uuid, uuid, timestamptz, public.mood, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- "I'll call": claims an alerted day so the others know someone is on it.
-- ---------------------------------------------------------------------------
create or replace function public.claim_alert(p_alert_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  a public.alerts;
begin
  select * into a from public.alerts where id = p_alert_id for update;
  if a.id is null
     or not (app_private.has_role(a.circle_id, array['owner', 'family']::public.member_role[])
             or (a.backup_alerted_at is not null
                 and app_private.has_role(a.circle_id, array['backup']::public.member_role[]))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if a.state = 'claimed' and a.claimed_by = v_uid then
    return;  -- idempotent retry
  end if;
  if a.state not in ('family_alerted', 'backup_alerted') then
    raise exception 'alert_not_claimable' using errcode = '55000', hint = a.state::text;
  end if;

  perform app_private.transition(a, 'claimed', v_uid, null, now());
  update public.alerts set state = 'claimed', claimed_by = v_uid, claimed_at = now() where id = a.id;
  perform app_private.enqueue_roles(a, array['owner', 'family']::public.member_role[],
                                    'alert_claimed', true, now(), v_uid);
  if a.backup_alerted_at is not null then
    perform app_private.enqueue_roles(a, array['backup']::public.member_role[],
                                      'alert_claimed', true, now(), v_uid);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Outcome: "they're fine" or "they need help". Closes the alert and tells the others.
-- ---------------------------------------------------------------------------
create or replace function public.resolve_alert(p_alert_id uuid, p_outcome public.alert_outcome)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  a public.alerts;
begin
  if p_outcome not in ('fine', 'needs_help') then
    raise exception 'invalid_outcome' using errcode = '22023';
  end if;
  select * into a from public.alerts where id = p_alert_id for update;
  if a.id is null
     or not (app_private.has_role(a.circle_id, array['owner', 'family']::public.member_role[])
             or (a.backup_alerted_at is not null
                 and app_private.has_role(a.circle_id, array['backup']::public.member_role[]))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if a.state = 'resolved' and a.outcome = p_outcome then
    return;  -- idempotent retry
  end if;
  if a.state not in ('family_alerted', 'claimed', 'backup_alerted') then
    raise exception 'alert_not_open' using errcode = '55000', hint = a.state::text;
  end if;

  perform app_private.transition(a, 'resolved', v_uid, p_outcome::text, now());
  update public.alerts set state = 'resolved', outcome = p_outcome, resolved_at = now() where id = a.id;
  -- "Needs help" is urgent for everyone already alerted; "fine" can wait for quiet hours.
  perform app_private.enqueue_roles(a, array['owner', 'family']::public.member_role[],
                                    'alert_resolved', p_outcome = 'needs_help', now(), v_uid);
  if a.backup_alerted_at is not null then
    perform app_private.enqueue_roles(a, array['backup']::public.member_role[],
                                      'alert_resolved', p_outcome = 'needs_help', now(), v_uid);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Test alert: sends a real alert push to every owner, family member and backup, so the family can
-- see who actually receives alerts. Max 5 per circle per day.
-- ---------------------------------------------------------------------------
create or replace function public.send_test_alert(p_circle_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  a public.alerts;
begin
  if not app_private.has_role(p_circle_id, array['owner', 'family']::public.member_role[]) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if (select count(*) from public.alerts
       where circle_id = p_circle_id and kind = 'test' and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'too_many_test_alerts' using errcode = 'PT429';
  end if;

  insert into public.alerts (circle_id, local_date, kind, state, resolved_at, created_by, backup_alerted_at)
  values (p_circle_id, current_date, 'test', 'resolved', now(), v_uid, now())
  returning * into a;
  insert into public.alert_events (alert_id, from_state, to_state, actor, note)
  values (a.id, null, 'resolved', v_uid, 'test alert');
  perform app_private.enqueue_roles(a, array['owner', 'family', 'backup']::public.member_role[],
                                    'test_alert', true, now());
  insert into public.audit_log (circle_id, actor, action, entity, entity_id)
  values (p_circle_id, v_uid, 'send_test', 'alert', a.id);
  return a.id;
end $$;

-- Who an alert reached: one row per recipient with the delivery status. Readable by the circle's
-- owner and family (not by the parent or backups).
create function public.alert_deliveries(p_alert_id uuid)
returns table (user_id uuid, display_name text, role public.member_role, status text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_circle uuid;
begin
  perform app_private.require_uid();
  select circle_id into v_circle from public.alerts where id = p_alert_id;
  if v_circle is null or not app_private.has_role(v_circle, array['owner', 'family']::public.member_role[]) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select o.recipient_user_id, p.display_name, m.role,
           case
             when o.status = 'sent' and exists (select 1 from public.push_tickets t
                                                 where t.outbox_id = o.id and t.receipt = 'ok') then 'delivered'
             when o.status = 'sent' then 'sent'
             when o.status = 'dead' and o.last_error = 'no_token' then 'notifications_off'
             when o.status = 'dead' then 'failed'
             else 'sending'
           end,
           coalesce(o.sent_at, o.created_at)
      from public.notification_outbox o
      join public.circle_members m on m.circle_id = o.circle_id and m.user_id = o.recipient_user_id
      left join public.profiles p on p.user_id = o.recipient_user_id
     where o.alert_id = p_alert_id
     order by p.display_name;
end $$;

-- ---------------------------------------------------------------------------
-- Push tokens: the app registers its Expo push token after sign-in. At most 5 per user.
-- ---------------------------------------------------------------------------
create or replace function public.register_push_token(p_token text, p_platform public.platform)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
begin
  if p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$' then
    raise exception 'invalid_token' using errcode = '22023';
  end if;
  insert into public.push_tokens (user_id, token, platform, status, updated_at)
  values (v_uid, p_token, p_platform, 'ok', now())
  on conflict (user_id, token) do update set platform = excluded.platform, status = 'ok', updated_at = now();
  delete from public.push_tokens
   where user_id = v_uid
     and token not in (select token from public.push_tokens where user_id = v_uid
                        order by updated_at desc limit 5);
end $$;

-- ---------------------------------------------------------------------------
-- Delivery side, for the dispatch-push and check-receipts Edge Functions only (service_role).
-- ---------------------------------------------------------------------------
-- Claims due outbox rows (FOR UPDATE SKIP LOCKED, so concurrent dispatchers never double-send) and
-- returns each with the recipient's live tokens. A claimed row is reclaimable after 5 minutes if
-- its dispatcher died mid-send.
create function public.outbox_claim(p_limit int default 100)
returns table (id uuid, recipient_user_id uuid, event_type text, payload jsonb, tokens text[])
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select o.id from public.notification_outbox o
     where o.status in ('pending', 'failed', 'sending') and o.next_attempt_at <= now()
     order by o.next_attempt_at
     limit least(greatest(p_limit, 1), 500)
     for update skip locked
  ), claimed as (
    update public.notification_outbox o
       set status = 'sending', attempts = o.attempts + 1, next_attempt_at = now() + interval '5 minutes'
      from due where o.id = due.id
    returning o.id, o.recipient_user_id, o.event_type, o.payload
  )
  select c.id, c.recipient_user_id, c.event_type, c.payload,
         coalesce((select array_agg(t.token order by t.updated_at desc) from public.push_tokens t
                    where t.user_id = c.recipient_user_id and t.status = 'ok'), '{}')
    from claimed c;
end $$;

-- Records the result of sending each claimed row.
-- p_results: [{ "id": uuid, "tickets": [{ "token": text, "ticketId": text }], "error": text|null,
--               "retryable": bool, "deadTokens": [text] }]
create function public.outbox_complete(p_results jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  v_id uuid;
  v_attempts int;
  v_user uuid;
begin
  for r in select * from jsonb_array_elements(p_results) loop
    v_id := (r ->> 'id')::uuid;
    select attempts, recipient_user_id into v_attempts, v_user
      from public.notification_outbox where id = v_id and status = 'sending' for update;
    continue when v_attempts is null;

    update public.push_tokens set status = 'dead', updated_at = now()
     where user_id = v_user and token in (select jsonb_array_elements_text(coalesce(r -> 'deadTokens', '[]')));

    insert into public.push_tickets (ticket_id, outbox_id, user_id, token)
    select t ->> 'ticketId', v_id, v_user, t ->> 'token'
      from jsonb_array_elements(coalesce(r -> 'tickets', '[]')) t
    on conflict (ticket_id) do nothing;

    if jsonb_array_length(coalesce(r -> 'tickets', '[]')) > 0 then
      update public.notification_outbox set status = 'sent', sent_at = now(), last_error = null
       where id = v_id;
    elsif r ->> 'error' = 'no_token' or not coalesce((r ->> 'retryable')::boolean, false) or v_attempts >= 8 then
      update public.notification_outbox
         set status = 'dead', last_error = left(coalesce(r ->> 'error', 'unknown'), 200)
       where id = v_id;
    else
      -- Exponential backoff: 1, 2, 4 ... 64 minutes.
      update public.notification_outbox
         set status = 'failed', last_error = left(coalesce(r ->> 'error', 'unknown'), 200),
             next_attempt_at = now() + make_interval(mins => (2 ^ (v_attempts - 1))::int)
       where id = v_id;
    end if;
  end loop;
end $$;

-- Tickets old enough (15 min) for Expo to have a receipt.
create function public.receipts_due(p_limit int default 1000)
returns table (ticket_id text)
language sql stable security definer set search_path = '' as $$
  select t.ticket_id from public.push_tickets t
   where t.checked_at is null and t.created_at <= now() - interval '15 minutes'
   order by t.created_at
   limit least(greatest(p_limit, 1), 1000);
$$;

-- p_receipts: [{ "ticketId": text, "status": "ok"|"error"|"pending", "error": text|null }]
-- DeviceNotRegistered marks that token dead, so the feed can show "notifications are off".
create function public.receipts_complete(p_receipts jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  t public.push_tickets;
begin
  for r in select * from jsonb_array_elements(p_receipts) loop
    continue when r ->> 'status' = 'pending';
    update public.push_tickets
       set checked_at = now(), receipt = coalesce(nullif(r ->> 'error', ''), r ->> 'status')
     where ticket_id = r ->> 'ticketId'
    returning * into t;
    if t.ticket_id is not null and r ->> 'error' = 'DeviceNotRegistered' then
      update public.push_tokens set status = 'dead', updated_at = now()
       where user_id = t.user_id and token = t.token;
    end if;
  end loop;
end $$;

revoke all on function public.outbox_claim(int), public.outbox_complete(jsonb),
  public.receipts_due(int), public.receipts_complete(jsonb) from public, anon, authenticated;
grant execute on function public.outbox_claim(int), public.outbox_complete(jsonb),
  public.receipts_due(int), public.receipts_complete(jsonb) to service_role;

revoke all on function public.alert_deliveries(uuid) from public, anon;
grant execute on function public.alert_deliveries(uuid) to authenticated;

revoke all on function app_private.in_quiet_hours(uuid, uuid, timestamptz),
  app_private.enqueue(uuid, uuid, uuid, text, boolean, timestamptz),
  app_private.enqueue_roles(public.alerts, public.member_role[], text, boolean, timestamptz, uuid),
  app_private.transition(public.alerts, public.alert_state, uuid, text, timestamptz),
  app_private.resolve_late(uuid, date, timestamptz) from public;

-- ---------------------------------------------------------------------------
-- Schedules. The engine runs every minute. The Edge Functions are invoked over pg_net with the
-- project URL and service key from Vault (secrets `project_url`, `service_role_key`); until those
-- secrets exist (local development, CI) the calls are skipped.
-- ---------------------------------------------------------------------------
create function app_private.invoke_edge_function(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_key text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
  if v_url is null or v_key is null then
    return;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000);
end $$;
revoke all on function app_private.invoke_edge_function(text) from public;

select cron.schedule('escalation-tick', '* * * * *', 'select engine.escalation_tick()');
select cron.schedule('dispatch-push', '* * * * *', $$select app_private.invoke_edge_function('dispatch-push')$$);
select cron.schedule('check-receipts', '*/15 * * * *', $$select app_private.invoke_edge_function('check-receipts')$$);
