-- Row level security: who can read what. Fixture rows are inserted as the table owner,
-- then each assertion runs as the `authenticated` role with a given user id.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- Users: owner (O), family (F), parent device (P), local backup (B), outsider (X).
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test',    'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000f', 'family@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'backup@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', null,                    'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000ee', 'outsider@example.test', 'authenticated', 'authenticated');

insert into public.profiles (user_id, display_name, locale, time_zone) values
  ('00000000-0000-0000-0000-00000000000a', 'Ravi',  'en', 'America/Chicago'),
  ('00000000-0000-0000-0000-00000000000f', 'Priya', 'en', 'America/New_York'),
  ('00000000-0000-0000-0000-00000000000b', 'Neighbour', 'hi', 'Asia/Kolkata'),
  ('00000000-0000-0000-0000-00000000000c', 'Amma',  'te', 'Asia/Kolkata'),
  ('00000000-0000-0000-0000-0000000000ee', 'Stranger', 'es', 'Europe/Madrid');

insert into public.circles (id, name, created_by) values
  ('11111111-1111-1111-1111-111111111111', 'Amma', '00000000-0000-0000-0000-00000000000a');

insert into public.circle_members (circle_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000f', 'family'),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000b', 'backup'),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000c', 'parent');

insert into public.checkin_schedules (circle_id) values ('11111111-1111-1111-1111-111111111111');

insert into public.invites (circle_id, role, code_hash, expires_at, created_by) values
  ('11111111-1111-1111-1111-111111111111', 'family', 'x', now() + interval '1 day', '00000000-0000-0000-0000-00000000000a');

insert into public.checkins (circle_id, local_date, checked_at_device, mood, battery, client_id, created_by) values
  ('11111111-1111-1111-1111-111111111111', '2026-12-07', '2026-12-07 10:01+05:30', 'good', 0.80,
   '22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-00000000000c');

insert into public.reminders (id, circle_id, kind, title, rule, created_by, confirmed_by, confirmed_at) values
  ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'medicine', 'BP tablet',
   '{"version":1,"times":["21:00"],"repeat":{"type":"daily"},"startDate":"2026-12-07","endDate":null}',
   '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', now());

insert into public.dose_events (reminder_id, circle_id, scheduled_for, status, client_id) values
  ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', '2026-12-07 21:00+05:30', 'taken',
   '44444444-4444-4444-4444-444444444444');

insert into public.device_heartbeats (circle_id, user_id, last_seen_at, battery, app_version, platform) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000c', now(), 0.5, '0.1.0', 'android');

insert into public.push_tokens (user_id, token, platform) values
  ('00000000-0000-0000-0000-00000000000a', 'ExponentPushToken[owner]', 'ios'),
  ('00000000-0000-0000-0000-00000000000c', 'ExponentPushToken[parent]', 'android');

insert into public.alerts (id, circle_id, local_date, kind, state) values
  ('55555555-5555-5555-5555-555555555555', '11111111-1111-1111-1111-111111111111', '2026-12-08', 'missed_checkin', 'family_alerted'),
  ('66666666-6666-6666-6666-666666666666', '11111111-1111-1111-1111-111111111111', '2026-12-09', 'missed_checkin', 'backup_alerted');
update public.alerts set backup_alerted_at = now() where id = '66666666-6666-6666-6666-666666666666';

insert into public.alert_events (alert_id, from_state, to_state) values
  ('55555555-5555-5555-5555-555555555555', 'parent_nudged', 'family_alerted');

insert into public.notification_outbox (recipient_user_id, circle_id, event_type, payload, dedupe_key) values
  ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'family_alert',
   '{"v":1,"type":"family_alert","circleId":"11111111-1111-1111-1111-111111111111"}', 'k1');

insert into public.audit_log (circle_id, actor, action, entity, entity_id) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'reminder.create', 'reminders',
   '33333333-3333-3333-3333-333333333333');

-- Run the rest as a given user through the authenticated role.
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

-- Outsider sees nothing anywhere.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000ee');
select is((select count(*)::int from public.circles), 0, 'outsider: circles');
select is((select count(*)::int from public.circle_members), 0, 'outsider: circle_members');
select is((select count(*)::int from public.checkin_schedules), 0, 'outsider: checkin_schedules');
select is((select count(*)::int from public.checkins), 0, 'outsider: checkins');
select is((select count(*)::int from public.reminders), 0, 'outsider: reminders');
select is((select count(*)::int from public.dose_events), 0, 'outsider: dose_events');
select is((select count(*)::int from public.device_heartbeats), 0, 'outsider: device_heartbeats');
select is((select count(*)::int from public.alerts), 0, 'outsider: alerts');
select is((select count(*)::int from public.alert_events), 0, 'outsider: alert_events');
select is((select count(*)::int from public.audit_log), 0, 'outsider: audit_log');
select is((select count(*)::int from public.push_tokens), 0, 'outsider: push_tokens of others');
select is((select array_agg(display_name) from public.profiles), array['Stranger'], 'outsider: only own profile');

-- Family member sees the circle's data, but never other people''s push tokens.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select is((select count(*)::int from public.circles), 1, 'family: circle');
select is((select count(*)::int from public.circle_members), 4, 'family: all members');
select is((select count(*)::int from public.checkins), 1, 'family: checkins');
select is((select count(*)::int from public.reminders), 1, 'family: reminders');
select is((select count(*)::int from public.dose_events), 1, 'family: doses');
select is((select count(*)::int from public.alerts), 2, 'family: alerts');
select is((select count(*)::int from public.audit_log), 1, 'family: audit log');
select is((select count(*)::int from public.push_tokens), 0, 'family: no push tokens of others');
select is((select count(*)::int from public.profiles), 4, 'family: profiles of circle members only');

-- Local backup sees only alerts escalated to backups, and no health data.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select array_agg(id) from public.alerts), array['66666666-6666-6666-6666-666666666666'::uuid], 'backup: only backup-escalated alerts');
select is((select count(*)::int from public.checkins), 0, 'backup: no check-ins (mood, battery)');
select is((select count(*)::int from public.reminders), 0, 'backup: no reminders (medicine names)');
select is((select count(*)::int from public.dose_events), 0, 'backup: no doses');
select is((select count(*)::int from public.alert_events), 0, 'backup: no alert history');
select is((select count(*)::int from public.audit_log), 0, 'backup: no audit log');

-- Parent device sees its own circle's data and its own push token.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.reminders), 1, 'parent: own reminders');
select is((select array_agg(token) from public.push_tokens), array['ExponentPushToken[parent]'], 'parent: only own push token');

select * from finish();
rollback;
