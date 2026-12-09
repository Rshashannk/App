-- Slice 2 (#5): escalation engine over a frozen clock, alert RPCs, quiet hours, delivery tracking.
begin;
create extension if not exists pgtap with schema extensions;
select plan(55);

-- Isolation: the engine processes every circle, so start from an empty set (rolled back at the end).
delete from public.circles;

-- Circle A: parent in Asia/Kolkata, owner and family in America/Chicago, a local backup.
-- Circle N: parent in America/New_York (DST), owner only, no backup.
insert into auth.users (id, email, aud, role, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test',  'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000000f', 'family@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000000b', 'backup@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000000c', null,                  'authenticated', 'authenticated', true),
  ('00000000-0000-0000-0000-0000000000ee', 'x@example.test',      'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-0000000000d0', 'nyowner@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-0000000000d1', null,                  'authenticated', 'authenticated', true);
insert into public.profiles (user_id, display_name, locale, time_zone) values
  ('00000000-0000-0000-0000-00000000000a', 'Ravi',      'en', 'America/Chicago'),
  ('00000000-0000-0000-0000-00000000000f', 'Priya',     'en', 'America/Chicago'),
  ('00000000-0000-0000-0000-00000000000b', 'Neighbour', 'hi', 'Asia/Kolkata'),
  ('00000000-0000-0000-0000-00000000000c', 'Amma',      'te', 'Asia/Kolkata'),
  ('00000000-0000-0000-0000-0000000000ee', 'Stranger',  'en', 'UTC'),
  ('00000000-0000-0000-0000-0000000000d0', 'Sam',       'en', 'America/Chicago'),
  ('00000000-0000-0000-0000-0000000000d1', 'Dad',       'en', 'America/New_York');
insert into public.circles (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Amma'),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Dad');
-- Ravi has quiet hours covering the whole day, to prove alerts ignore them and other pushes wait.
insert into public.circle_members (circle_id, user_id, role, joined_at, quiet_hours_start, quiet_hours_end) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', 'owner',  '2026-01-01', '00:00', '23:59:59'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000f', 'family', '2026-01-01', null, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000b', 'backup', '2026-01-01', null, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000c', 'parent', '2026-01-01', null, null),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', '00000000-0000-0000-0000-0000000000d0', 'owner',  '2026-01-01', null, null),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', '00000000-0000-0000-0000-0000000000d1', 'parent', '2026-01-01', null, null);
-- 10:00 reminder, deadline +120 min (12:00 local), family +60 min, backup +30 min.
insert into public.checkin_schedules (circle_id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), ('dddddddd-dddd-dddd-dddd-dddddddddddd');

create function pg_temp.act(p_uid text, p_anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'is_anonymous', p_anon)::text, true);
  set local role authenticated;
end $$;

create function pg_temp.alert_a(p_date date) returns public.alerts language sql as $$
  select * from public.alerts
   where circle_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and local_date = p_date and kind = 'missed_checkin';
$$;

create function pg_temp.recipients(p_alert uuid, p_type text) returns text[] language sql as $$
  select coalesce(array_agg(p.display_name order by p.display_name), '{}')
    from public.notification_outbox o join public.profiles p on p.user_id = o.recipient_user_id
   where o.alert_id = p_alert and o.event_type = p_type;
$$;

-- ============================================================ Day 1: full escalation (Kolkata)
-- 12:00 IST on 2026-11-10 is 06:30 UTC.
select is(engine.escalation_tick('2026-11-10 06:29:59+00'), 0, 'nothing happens before the deadline');
select is(pg_temp.alert_a('2026-11-10'), null, 'no alert row before the deadline');

select is(engine.escalation_tick('2026-11-10 06:30+00'), 1, 'deadline passed without a check-in: one transition');
select is((pg_temp.alert_a('2026-11-10')).state::text, 'parent_nudged', 'the parent is nudged first');
select is(pg_temp.recipients((pg_temp.alert_a('2026-11-10')).id, 'checkin_nudge'), array['Amma'],
  'the nudge goes to the parent only');
select is(engine.escalation_tick('2026-11-10 06:31+00'), 0, 'a second tick changes nothing (idempotent)');
select is((select count(*)::int from public.notification_outbox
            where alert_id = (pg_temp.alert_a('2026-11-10')).id), 1, 'and queues nothing twice');

select is(engine.escalation_tick('2026-11-10 07:29:59+00'), 0, 'family is not alerted before +60 min');
select is(engine.escalation_tick('2026-11-10 07:30+00'), 1, 'family is alerted at +60 min');
select is((pg_temp.alert_a('2026-11-10')).state::text, 'family_alerted', 'state is family_alerted');
select is(pg_temp.recipients((pg_temp.alert_a('2026-11-10')).id, 'family_alert'), array['Priya', 'Ravi'],
  'the alert goes to the owner and family, not the parent or the backup');
select is((select next_attempt_at from public.notification_outbox o
            where o.alert_id = (pg_temp.alert_a('2026-11-10')).id and o.event_type = 'family_alert'
              and o.recipient_user_id = '00000000-0000-0000-0000-00000000000a'),
  '2026-11-10 07:30+00'::timestamptz, 'a family alert ignores quiet hours (sent at once)');
select is((select count(*)::int from public.notification_outbox o
            where o.alert_id = (pg_temp.alert_a('2026-11-10')).id
              and (o.payload - array['v', 'type', 'circleId', 'alertId', 'parentName']) <> '{}'::jsonb), 0,
  'push payloads carry only type, ids and the parent''s name (no health data)');
select is((select payload ->> 'parentName' from public.notification_outbox o
            where o.alert_id = (pg_temp.alert_a('2026-11-10')).id and o.event_type = 'family_alert' limit 1),
  'Amma', 'the payload names the parent');

select pg_temp.act('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.alerts), 0, 'the backup cannot see the alert before being alerted');
reset role;

select is(engine.escalation_tick('2026-11-10 07:59:59+00'), 0, 'the backup is not alerted before +30 min');
select is(engine.escalation_tick('2026-11-10 08:00+00'), 1, 'nobody said "I''ll call" in 30 min: backup alerted');
select is((pg_temp.alert_a('2026-11-10')).state::text, 'backup_alerted', 'state is backup_alerted');
select is(pg_temp.recipients((pg_temp.alert_a('2026-11-10')).id, 'backup_check'), array['Neighbour'],
  'the backup gets "please check on them"');

select pg_temp.act('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.alerts), 1, 'the backup now sees the alert');
select lives_ok(format('select public.claim_alert(%L)', (select id from public.alerts limit 1)),
  'the backup taps "I''ll call"');
select lives_ok(format('select public.claim_alert(%L)', (select id from public.alerts limit 1)),
  'claiming twice is a harmless retry');
reset role;
select is((pg_temp.alert_a('2026-11-10')).state::text, 'claimed', 'state is claimed');
select is(pg_temp.recipients((pg_temp.alert_a('2026-11-10')).id, 'alert_claimed'), array['Priya', 'Ravi'],
  'everyone else hears who is calling');

select pg_temp.act('00000000-0000-0000-0000-00000000000f');
select throws_ok(format('select public.claim_alert(%L)', (pg_temp.alert_a('2026-11-10')).id),
  '55000', 'alert_not_claimable', 'a claimed alert cannot be claimed by someone else');
select throws_ok(format('select public.resolve_alert(%L, %L)', (pg_temp.alert_a('2026-11-10')).id, 'checked_in_late'),
  '22023', 'invalid_outcome', 'people record fine or needs help, not checked_in_late');
select lives_ok(format('select public.resolve_alert(%L, %L)', (pg_temp.alert_a('2026-11-10')).id, 'fine'),
  'family records "they''re fine"');
reset role;
select is((pg_temp.alert_a('2026-11-10')).outcome::text, 'fine', 'the outcome is recorded');
select is(pg_temp.recipients((pg_temp.alert_a('2026-11-10')).id, 'alert_resolved'), array['Neighbour', 'Ravi'],
  'the others hear it is resolved');
select ok((select next_attempt_at > now() from public.notification_outbox o
            where o.alert_id = (pg_temp.alert_a('2026-11-10')).id and o.event_type = 'alert_resolved'
              and o.recipient_user_id = '00000000-0000-0000-0000-00000000000a'),
  'a non-urgent "resolved: fine" waits for the end of quiet hours');
select is((select array_agg(to_state::text order by id) from public.alert_events
            where alert_id = (pg_temp.alert_a('2026-11-10')).id),
  array['parent_nudged', 'family_alerted', 'backup_alerted', 'claimed', 'resolved'],
  'every transition is in the append-only history');

-- Who may act.
select pg_temp.act('00000000-0000-0000-0000-00000000000c', true);
select throws_ok(format('select public.claim_alert(%L)', (select id from public.alerts limit 1)),
  '42501', 'not_allowed', 'the parent cannot claim their own alert');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000ee');
select throws_ok(format('select public.resolve_alert(%L, %L)', (pg_temp.alert_a('2026-11-10')).id, 'fine'),
  '42501', 'not_allowed', 'an outsider cannot resolve an alert');
reset role;

-- ============================================================ Day 2: late check-in auto-resolves
select engine.escalation_tick('2026-11-11 06:30+00');
select engine.escalation_tick('2026-11-11 07:30+00');
insert into public.checkins (circle_id, local_date, checked_at_device, client_id, created_by)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-11-11', '2026-11-11 07:40+00', gen_random_uuid(),
        '00000000-0000-0000-0000-00000000000c');
select is(engine.escalation_tick('2026-11-11 07:41+00'), 1, 'the engine notices a late check-in');
select is((pg_temp.alert_a('2026-11-11')).outcome::text, 'checked_in_late', 'and resolves the alert as checked in late');
select is(pg_temp.recipients((pg_temp.alert_a('2026-11-11')).id, 'alert_resolved'), array['Priya', 'Ravi'],
  'the alerted family hears it is fine');
select is(engine.escalation_tick('2026-11-11 08:30+00'), 0, 'a resolved alert never escalates to the backup');

-- Check-in through the RPC resolves today's open alert in the same transaction.
insert into public.alerts (circle_id, local_date, kind, state, nudged_at, family_alerted_at)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', (now() at time zone 'Asia/Kolkata')::date, 'missed_checkin',
        'family_alerted', now() - interval '2 hours', now() - interval '1 hour');
select pg_temp.act('00000000-0000-0000-0000-00000000000c', true);
select public.check_in('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', gen_random_uuid(), now());
reset role;
select is((pg_temp.alert_a((now() at time zone 'Asia/Kolkata')::date)).outcome::text, 'checked_in_late',
  'tapping "I''m okay" late resolves today''s alert at once');

-- An on-time check-in means no alert at all.
insert into public.checkins (circle_id, local_date, checked_at_device, client_id, created_by)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-11-12', '2026-11-12 05:00+00', gen_random_uuid(),
        '00000000-0000-0000-0000-00000000000c');
select engine.escalation_tick('2026-11-12 09:00+00');
select is(pg_temp.alert_a('2026-11-12'), null, 'an on-time check-in never creates an alert');

-- ============================================================ New York: DST and no backups
-- (Ticks here also process circle A, so these checks look at circle D's alert rows only.)
create function pg_temp.state_d(p_date date) returns text language sql as $$
  select coalesce((select state::text from public.alerts
                    where circle_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd' and local_date = p_date), 'none');
$$;
-- 2026-03-08 (clocks go forward): 12:00 EDT = 16:00 UTC, not 17:00.
select engine.escalation_tick('2026-03-08 15:59+00');
select is(pg_temp.state_d('2026-03-08'), 'none', 'spring forward: no alert at 11:59 EDT');
select engine.escalation_tick('2026-03-08 16:00+00');
select is(pg_temp.state_d('2026-03-08'), 'parent_nudged', 'spring forward: alert at 12:00 EDT (16:00 UTC)');
-- 2026-11-01 (clocks go back): 12:00 EST = 17:00 UTC, not 16:00.
select engine.escalation_tick('2026-11-01 16:59+00');
select is(pg_temp.state_d('2026-11-01'), 'none', 'fall back: no alert at 11:59 EST');
select engine.escalation_tick('2026-11-01 17:00+00');
select is(pg_temp.state_d('2026-11-01'), 'parent_nudged', 'fall back: alert at 12:00 EST (17:00 UTC)');
select engine.escalation_tick('2026-11-01 18:00+00');
select is(pg_temp.state_d('2026-11-01'), 'family_alerted', 'family alerted an hour later');
select engine.escalation_tick('2026-11-01 19:00+00');
select is(pg_temp.state_d('2026-11-01'), 'family_alerted', 'with no local backup the alert stays with the family');

-- A parent who joined after today's deadline is not alerted until tomorrow.
update public.circle_members set joined_at = '2026-11-02 18:00+00'
 where circle_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd' and role = 'parent';
select engine.escalation_tick('2026-11-02 18:01+00');
select is(pg_temp.state_d('2026-11-02'), 'none', 'no alert on the day the parent joined after the deadline');
select engine.escalation_tick('2026-11-03 17:00+00');
select is(pg_temp.state_d('2026-11-03'), 'parent_nudged', 'but they are covered from the next day');

-- ============================================================ Test alert and delivery tracking
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select public.register_push_token('ExponentPushToken[ravi-phone-123456]', 'ios');
select set_config('test.alert', public.send_test_alert('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')::text, true);
reset role;
select is(pg_temp.recipients(current_setting('test.alert')::uuid, 'test_alert'), array['Neighbour', 'Priya', 'Ravi'],
  'a test alert goes to owner, family and backup');

select set_config('test.results', jsonb_build_array(
  jsonb_build_object('id', (select id from public.notification_outbox where alert_id = current_setting('test.alert')::uuid
                              and recipient_user_id = '00000000-0000-0000-0000-00000000000a'),
                     'tickets', jsonb_build_array(jsonb_build_object('token', 'ExponentPushToken[ravi-phone-123456]',
                                                                     'ticketId', 'ticket-1'))),
  jsonb_build_object('id', (select id from public.notification_outbox where alert_id = current_setting('test.alert')::uuid
                              and recipient_user_id = '00000000-0000-0000-0000-00000000000f'),
                     'error', 'no_token', 'retryable', false),
  jsonb_build_object('id', (select id from public.notification_outbox where alert_id = current_setting('test.alert')::uuid
                              and recipient_user_id = '00000000-0000-0000-0000-00000000000b'),
                     'error', 'expo_unavailable', 'retryable', true))::text, true);
set local role service_role;
select is((select array_agg(cardinality(tokens) order by recipient_user_id) from public.outbox_claim(500)
            where event_type = 'test_alert'), array[1, 0, 0],
  'the dispatcher claims due rows with each recipient''s live tokens');
select public.outbox_complete(current_setting('test.results')::jsonb);
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select is((select array_agg(display_name || ':' || status order by display_name)
             from public.alert_deliveries(current_setting('test.alert')::uuid)),
  array['Neighbour:sending', 'Priya:notifications_off', 'Ravi:sent'],
  'the family sees who the test alert reached');
reset role;
select pg_temp.act('00000000-0000-0000-0000-00000000000c', true);
select throws_ok(format('select * from public.alert_deliveries(%L)', current_setting('test.alert')),
  '42501', 'not_allowed', 'the parent cannot read delivery details');
reset role;
select ok((select status = 'failed' and next_attempt_at > now() from public.notification_outbox
            where alert_id = current_setting('test.alert')::uuid
              and recipient_user_id = '00000000-0000-0000-0000-00000000000b'),
  'a retryable failure is retried later with backoff');

update public.push_tickets set created_at = now() - interval '20 minutes';
set local role service_role;
select is((select array_agg(ticket_id) from public.receipts_due()), array['ticket-1'], 'receipts are checked after 15 minutes');
select public.receipts_complete('[{"ticketId": "ticket-1", "status": "error", "error": "DeviceNotRegistered"}]');
reset role;
select is((select status::text from public.push_tokens where user_id = '00000000-0000-0000-0000-00000000000a'),
  'dead', 'DeviceNotRegistered marks the token dead');

select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select throws_ok($$select public.register_push_token('not-a-token', 'ios')$$, '22023', 'invalid_token',
  'only Expo push tokens are accepted');
reset role;

select * from finish();
rollback;
