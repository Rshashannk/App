-- Slice 3 (#6): reminders and medicine ticks.
-- The server stores reminder rules only. The parent's phone schedules local notifications for a
-- rolling 48-hour window (packages/core/src/reminders.ts). A dose row is written when the parent
-- ticks, or by engine.mark_missed_doses when a medicine dose is 2 hours overdue.

-- ---------------------------------------------------------------------------
-- Occurrences of a rule between two instants, evaluated in an IANA time zone.
-- Must match occurrences() in packages/core/src/reminders.ts, including daylight-saving
-- handling: a wall time inside a spring-forward gap uses the offset from before the change, an
-- ambiguous fall-back time resolves to the later instant (Postgres AT TIME ZONE semantics).
-- ---------------------------------------------------------------------------
create function app_private.reminder_occurrences(p_rule jsonb, p_tz text,
                                                 p_from timestamptz, p_to timestamptz)
returns setof timestamptz language sql stable set search_path = '' as $$
  select o from (
    select ((d::date + t::time)::timestamp at time zone p_tz) as o
      from generate_series((p_from at time zone p_tz)::date - 1,
                           (p_to at time zone p_tz)::date + 1,
                           interval '1 day') as d,
           jsonb_array_elements_text(p_rule -> 'times') as t
     where d::date >= (p_rule ->> 'startDate')::date
       and (p_rule ->> 'endDate' is null or d::date <= (p_rule ->> 'endDate')::date)
       and case p_rule -> 'repeat' ->> 'type'
             when 'daily' then true
             when 'weekdays' then (p_rule -> 'repeat' -> 'days') @> to_jsonb(extract(isodow from d)::int)
             when 'interval' then
               ((d::date - (p_rule ->> 'startDate')::date) % (p_rule -> 'repeat' ->> 'everyDays')::int) = 0
             when 'once' then d::date = (p_rule ->> 'startDate')::date
             else false
           end
  ) x
  where o >= p_from and o < p_to
  order by o;
$$;

-- The parent's time zone for a circle, or null while no parent has joined.
create function app_private.parent_time_zone(p_circle_id uuid) returns text
language sql stable set search_path = '' as $$
  select p.time_zone
    from public.circle_members m join public.profiles p on p.user_id = m.user_id
   where m.circle_id = p_circle_id and m.role = 'parent'
   limit 1;
$$;

-- Tells the parent's phone to re-sync its local reminders. Silent push (no visible text); the
-- dedupe key is bucketed per minute so a burst of edits sends one push, later edits send again.
create function app_private.notify_reminders_changed(p_circle_id uuid, p_actor uuid)
returns void language plpgsql set search_path = '' as $$
declare
  r record;
begin
  for r in select user_id from public.circle_members
            where circle_id = p_circle_id and role = 'parent' and user_id is distinct from p_actor
  loop
    insert into public.notification_outbox
      (circle_id, recipient_user_id, event_type, payload, dedupe_key)
    values (p_circle_id, r.user_id, 'reminders_changed',
            jsonb_build_object('v', 1, 'type', 'reminders_changed', 'circleId', p_circle_id),
            p_circle_id::text || ':reminders_changed:' || r.user_id::text || ':'
              || floor(extract(epoch from now()) / 60)::bigint::text)
    on conflict (dedupe_key) do nothing;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- upsert_reminder: owners, family and the parent manage a circle's reminders. A medicine
-- reminder needs p_confirmed = true on every save (PRD story 7: a person confirmed name and time).
-- ---------------------------------------------------------------------------
create or replace function public.upsert_reminder(p_circle_id uuid, p_reminder_id uuid,
                                                  p_kind public.reminder_kind, p_title text,
                                                  p_rule jsonb, p_confirmed boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_id uuid;
  v_confirmed_at timestamptz := case when p_confirmed then now() end;
begin
  if not app_private.has_role(p_circle_id, array['owner', 'family', 'parent']::public.member_role[]) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 120 then
    raise exception 'invalid_title' using errcode = '22023';
  end if;
  if p_rule is null or not app_private.is_valid_reminder_rule(p_rule) then
    raise exception 'invalid_rule' using errcode = '22023';
  end if;
  if p_kind = 'medicine' and p_confirmed is not true then
    raise exception 'confirmation_required' using errcode = '22023',
      hint = 'Confirm the medicine name and time before saving.';
  end if;

  -- The app sends a client-generated id for a new reminder, so a retried save cannot create two.
  if p_reminder_id is not null and exists (select 1 from public.reminders where id = p_reminder_id) then
    update public.reminders
       set kind = p_kind, title = btrim(p_title), rule = p_rule,
           confirmed_by = case when p_confirmed then v_uid else confirmed_by end,
           confirmed_at = coalesce(v_confirmed_at, confirmed_at)
     where id = p_reminder_id and circle_id = p_circle_id
    returning id into v_id;
    if v_id is null then  -- the id belongs to another circle
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    insert into public.audit_log (circle_id, actor, action, entity, entity_id)
    values (p_circle_id, v_uid, 'update', 'reminder', v_id);
  else
    if (select count(*) from public.reminders where circle_id = p_circle_id) >= 50 then
      raise exception 'reminder_limit_reached' using errcode = '54000';
    end if;
    insert into public.reminders (id, circle_id, kind, title, rule, confirmed_by, confirmed_at, created_by)
    values (coalesce(p_reminder_id, gen_random_uuid()), p_circle_id, p_kind, btrim(p_title), p_rule,
            case when p_confirmed then v_uid end, v_confirmed_at, v_uid)
    returning id into v_id;
    insert into public.audit_log (circle_id, actor, action, entity, entity_id)
    values (p_circle_id, v_uid, 'create', 'reminder', v_id);
  end if;

  perform app_private.notify_reminders_changed(p_circle_id, v_uid);
  return v_id;
end $$;

create or replace function public.set_reminder_paused(p_reminder_id uuid, p_paused boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_circle uuid;
begin
  select circle_id into v_circle from public.reminders where id = p_reminder_id;
  if v_circle is null
     or not app_private.has_role(v_circle, array['owner', 'family', 'parent']::public.member_role[]) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_paused is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update public.reminders set paused = p_paused where id = p_reminder_id and paused <> p_paused;
  if found then
    insert into public.audit_log (circle_id, actor, action, entity, entity_id)
    values (v_circle, v_uid, case when p_paused then 'pause' else 'resume' end, 'reminder', p_reminder_id);
    perform app_private.notify_reminders_changed(v_circle, v_uid);
  end if;
end $$;

create or replace function public.delete_reminder(p_reminder_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  v_circle uuid;
begin
  select circle_id into v_circle from public.reminders where id = p_reminder_id;
  if v_circle is null
     or not app_private.has_role(v_circle, array['owner', 'family', 'parent']::public.member_role[]) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from public.reminders where id = p_reminder_id;
  insert into public.audit_log (circle_id, actor, action, entity, entity_id)
  values (v_circle, v_uid, 'delete', 'reminder', p_reminder_id);
  perform app_private.notify_reminders_changed(v_circle, v_uid);
end $$;

-- ---------------------------------------------------------------------------
-- record_dose: the parent ticks one occurrence. Idempotent on client_id (offline retries) and on
-- (reminder, occurrence). A late tick turns an engine "missed" into "taken". The occurrence must
-- be a real one of the rule, within the last 26 hours or up to 1 hour early.
-- ---------------------------------------------------------------------------
create or replace function public.record_dose(p_reminder_id uuid, p_scheduled_for timestamptz,
                                              p_client_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
  r public.reminders;
  v_tz text;
  v_id uuid;
begin
  select * into r from public.reminders where id = p_reminder_id;
  if r.id is null or not app_private.has_role(r.circle_id, array['parent']::public.member_role[]) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_client_id is null or p_scheduled_for is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  select id into v_id from public.dose_events where circle_id = r.circle_id and client_id = p_client_id;
  if v_id is not null then
    return v_id;
  end if;

  if p_scheduled_for > now() + interval '1 hour' or p_scheduled_for < now() - interval '26 hours' then
    raise exception 'outside_window' using errcode = '22023';
  end if;
  v_tz := app_private.parent_time_zone(r.circle_id);
  if not exists (select 1 from app_private.reminder_occurrences(r.rule, v_tz, p_scheduled_for,
                                                               p_scheduled_for + interval '1 minute')) then
    raise exception 'not_an_occurrence' using errcode = '22023';
  end if;

  insert into public.dose_events (reminder_id, circle_id, scheduled_for, status, client_id)
  values (r.id, r.circle_id, p_scheduled_for, 'taken', p_client_id)
  on conflict (reminder_id, scheduled_for) do update
    set status = 'taken', recorded_at = now(),
        client_id = coalesce(public.dose_events.client_id, excluded.client_id)
    where public.dose_events.status = 'missed'
  returning id into v_id;
  if v_id is null then  -- already ticked from another retry or device
    select id into v_id from public.dose_events
     where reminder_id = r.id and scheduled_for = p_scheduled_for;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- engine.mark_missed_doses: a medicine dose with no tick 2 hours after its time is "missed".
-- Feed only, no push in v1. Occurrences before the rule's last change are ignored, so creating,
-- editing or resuming a reminder never back-fills misses.
-- ---------------------------------------------------------------------------
create function engine.mark_missed_doses(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.dose_events (reminder_id, circle_id, scheduled_for, status, recorded_at)
  select r.id, r.circle_id, o, 'missed', p_now
    from public.reminders r
    cross join lateral (select app_private.parent_time_zone(r.circle_id) as tz) z
    cross join lateral app_private.reminder_occurrences(r.rule, z.tz,
                                                        p_now - interval '26 hours',
                                                        p_now - interval '2 hours') o
   where r.kind = 'medicine' and not r.paused and z.tz is not null and o > r.updated_at
  on conflict (reminder_id, scheduled_for) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function engine.mark_missed_doses(timestamptz) from public, anon, authenticated;
revoke all on function app_private.reminder_occurrences(jsonb, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function app_private.parent_time_zone(uuid) from public, anon, authenticated;
revoke all on function app_private.notify_reminders_changed(uuid, uuid) from public, anon, authenticated;

select cron.schedule('mark-missed-doses', '*/5 * * * *', 'select engine.mark_missed_doses()');
