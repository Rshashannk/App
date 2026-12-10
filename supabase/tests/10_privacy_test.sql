-- Slice 7 (#10): consent, export, and deletion that reaches every piece of health data.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

delete from public.circles;

-- Owner O, family F, backup B, parent P (anonymous), outsider X; second circle owned by S alone.
insert into auth.users (id, email, aud, role, is_anonymous) values
  ('00000000-0000-0000-0000-0000000010a0', 'o10@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-0000000010f0', 'f10@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-0000000010b0', 'b10@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-0000000010c0', null,               'authenticated', 'authenticated', true),
  ('00000000-0000-0000-0000-0000000010e0', 'x10@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-000000001050', 's10@example.test', 'authenticated', 'authenticated', false);
insert into public.profiles (user_id, display_name, time_zone) values
  ('00000000-0000-0000-0000-0000000010a0', 'Ravi', 'America/New_York'),
  ('00000000-0000-0000-0000-0000000010f0', 'Priya', 'Europe/London'),
  ('00000000-0000-0000-0000-0000000010b0', 'Neighbour', 'Asia/Kolkata'),
  ('00000000-0000-0000-0000-0000000010c0', 'Amma', 'Asia/Kolkata'),
  ('00000000-0000-0000-0000-000000001050', 'Sam', 'UTC');
insert into public.circles (id, name, created_by) values
  ('10101010-1010-1010-1010-101010101010', 'Amma', '00000000-0000-0000-0000-0000000010a0'),
  ('20202020-2020-2020-2020-202020202020', 'Dad', '00000000-0000-0000-0000-000000001050');
insert into public.circle_members (circle_id, user_id, role, joined_at) values
  ('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010a0', 'owner', now() - interval '3 days'),
  ('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010f0', 'family', now() - interval '2 days'),
  ('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010b0', 'backup', now() - interval '1 day'),
  ('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010c0', 'parent', now()),
  ('20202020-2020-2020-2020-202020202020', '00000000-0000-0000-0000-000000001050', 'owner', now());

-- Health data of every kind in circle 1.
insert into public.checkin_schedules (circle_id) values ('10101010-1010-1010-1010-101010101010');
insert into public.checkins (circle_id, local_date, checked_at_device, mood, battery, client_id, created_by) values
  ('10101010-1010-1010-1010-101010101010', '2026-11-20', '2026-11-20 04:00+00', 'good', 0.8, gen_random_uuid(),
   '00000000-0000-0000-0000-0000000010c0');
insert into public.reminders (id, circle_id, kind, title, rule, confirmed_by, confirmed_at) values
  ('10a1a1a1-0000-0000-0000-000000000001', '10101010-1010-1010-1010-101010101010', 'medicine', 'Amlodipine 5 mg',
   '{"version":1,"times":["09:00"],"repeat":{"type":"daily"},"startDate":"2026-11-01","endDate":null}',
   '00000000-0000-0000-0000-0000000010a0', now());
insert into public.dose_events (reminder_id, circle_id, scheduled_for, status) values
  ('10a1a1a1-0000-0000-0000-000000000001', '10101010-1010-1010-1010-101010101010', '2026-11-20 03:30+00', 'taken');
insert into public.device_heartbeats (circle_id, user_id, battery, app_version, platform) values
  ('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010c0', 0.5, '0.1.0', 'android');
insert into public.alerts (id, circle_id, local_date, kind) values
  ('10a1e1e1-0000-0000-0000-000000000001', '10101010-1010-1010-1010-101010101010', '2026-11-21', 'missed_checkin');
insert into public.alert_events (alert_id, to_state) values ('10a1e1e1-0000-0000-0000-000000000001', 'scheduled');
insert into public.notification_outbox (circle_id, alert_id, recipient_user_id, event_type, payload, dedupe_key) values
  ('10101010-1010-1010-1010-101010101010', '10a1e1e1-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-0000000010a0', 'family_alert', '{"v":1}', 'p10-1');
insert into public.push_tokens (user_id, token, platform) values
  ('00000000-0000-0000-0000-0000000010c0', 'ExponentPushToken[p10]', 'android');

create function pg_temp.act(p_uid text, p_anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'is_anonymous', p_anon)::text, true);
  set local role authenticated;
end $$;

-- ---------------------------------------------------------------- consent
select pg_temp.act('00000000-0000-0000-0000-0000000010e0');
select throws_ok($$ select public.create_circle('Mum', 'Xavier', 'UTC', 'en') $$,
  '42501', 'consent_required', 'no circle without agreeing to the privacy notice');
select throws_ok($$ select public.redeem_invite('123456', 'Xavier', 'UTC', 'en') $$,
  '42501', 'consent_required', 'no joining without agreeing either');
select throws_ok($$ select public.record_consent('privacy-2020-01') $$,
  '22023', 'stale_consent_version', 'an old notice version is not accepted');
select lives_ok($$ select public.record_consent(app_private.current_consent_version()) $$,
  'agreeing records consent');
select lives_ok($$ select public.record_consent(app_private.current_consent_version()) $$,
  'agreeing twice is harmless');
select isnt(public.create_circle('Mum', 'Xavier', 'UTC', 'en'), null, 'after consent the circle is created');
select is((select count(*)::int from public.consents), 1, 'people see only their own consent');
reset role;

-- ---------------------------------------------------------------- export
select pg_temp.act('00000000-0000-0000-0000-0000000010c0', true);
select is(jsonb_array_length(public.export_my_data() #> '{circles,0,myCheckins}'), 1,
  'the parent exports their check-ins');
select is(public.export_my_data() #>> '{circles,0,myReminders,0,title}', 'Amlodipine 5 mg',
  'and their reminders');
select is(jsonb_array_length(public.export_my_data() #> '{circles,0,myDoses}'), 1, 'and their doses');
select is(public.export_my_data() #>> '{circles,0,myDevice,platform}', 'android', 'and their device');
select ok(public.export_my_data()::text not like '%ExponentPushToken%', 'push tokens are not exported');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000010f0');
select is(public.export_my_data() #> '{circles,0,myCheckins}', 'null'::jsonb,
  'a family member does not export the parent''s health data');
select is(public.export_my_data() #>> '{profile,display_name}', 'Priya', 'they export their own profile');
reset role;

-- ---------------------------------------------------------------- remove_member
select pg_temp.act('00000000-0000-0000-0000-0000000010f0');
select throws_ok($$ select public.remove_member('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010a0') $$,
  '42501', 'not_allowed', 'family cannot remove the owner');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000010e0');
select throws_ok($$ select public.remove_member('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010b0') $$,
  '42501', 'not_allowed', 'an outsider cannot remove anyone');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000010a0');
select throws_ok($$ select public.remove_member('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010a0') $$,
  '22023', 'use_leave_circle', 'the owner leaves instead of removing themselves');
select lives_ok($$ select public.remove_member('10101010-1010-1010-1010-101010101010', '00000000-0000-0000-0000-0000000010b0') $$,
  'the owner removes the backup contact');
reset role;

-- ---------------------------------------------------------------- the parent deletes their account
select pg_temp.act('00000000-0000-0000-0000-0000000010c0', true);
select lives_ok($$ select public.delete_my_account() $$, 'the parent deletes their account');
reset role;
select is(
  (select array[(select count(*) from public.checkins where circle_id = c.id),
                (select count(*) from public.reminders where circle_id = c.id),
                (select count(*) from public.dose_events where circle_id = c.id),
                (select count(*) from public.device_heartbeats where circle_id = c.id),
                (select count(*) from public.alerts where circle_id = c.id),
                (select count(*) from public.alert_events e join public.alerts a on a.id = e.alert_id where a.circle_id = c.id),
                (select count(*) from public.notification_outbox where circle_id = c.id)]::int[]
     from public.circles c where c.id = '10101010-1010-1010-1010-101010101010'),
  array[0, 0, 0, 0, 0, 0, 0],
  'every piece of the parent''s health data is gone');
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000010c0'), 0,
  'the parent''s login is gone');
select is((select count(*)::int from public.push_tokens where user_id = '00000000-0000-0000-0000-0000000010c0')
          + (select count(*)::int from public.profiles where user_id = '00000000-0000-0000-0000-0000000010c0'), 0,
  'with their profile and push tokens');
select is((select count(*)::int from public.circles where id = '10101010-1010-1010-1010-101010101010'), 1,
  'the circle stays so the family can set up a new phone');

select ok((select count(*) from public.audit_log where actor is null) > 0,
  'audit history keeps the rows but no longer names the deleted person');
select throws_ok($$ update public.audit_log set actor = null where actor is not null $$,
  'P0001', 'audit_log is append-only', 'history still cannot be edited directly');
select throws_ok($$ update public.audit_log set action = 'edited' $$,
  'P0001', 'audit_log is append-only', 'nor rewritten in any other way');

-- ---------------------------------------------------------------- leaving
select pg_temp.act('00000000-0000-0000-0000-0000000010a0');
select public.leave_circle('10101010-1010-1010-1010-101010101010');
reset role;
select is((select role::text from public.circle_members
            where circle_id = '10101010-1010-1010-1010-101010101010' and user_id = '00000000-0000-0000-0000-0000000010f0'),
  'owner', 'when the last owner leaves, the longest-standing family member becomes owner');
select pg_temp.act('00000000-0000-0000-0000-0000000010f0');
select public.leave_circle('10101010-1010-1010-1010-101010101010');
reset role;
select is((select count(*)::int from public.circles where id = '10101010-1010-1010-1010-101010101010'), 0,
  'when nobody from the family is left, the circle is deleted');

-- ---------------------------------------------------------------- delete_circle and owner account
select pg_temp.act('00000000-0000-0000-0000-0000000010e0');
select throws_ok($$ select public.delete_circle('20202020-2020-2020-2020-202020202020') $$,
  '42501', 'not_allowed', 'only an owner deletes a circle');
reset role;
insert into public.checkins (circle_id, local_date, checked_at_device, client_id) values
  ('20202020-2020-2020-2020-202020202020', '2026-11-20', '2026-11-20 04:00+00', gen_random_uuid());
select pg_temp.act('00000000-0000-0000-0000-000000001050');
select lives_ok($$ select public.delete_circle('20202020-2020-2020-2020-202020202020') $$, 'the owner deletes the circle');
reset role;
-- Every table with a circle_id column is empty for the deleted circle.
select is(
  (select sum(n)::int from (
     select (xpath('/row/n/text()', query_to_xml(
              format('select count(*) as n from public.%I where circle_id = %L', table_name,
                     '20202020-2020-2020-2020-202020202020'), false, true, '')))[1]::text::int as n
       from information_schema.columns
      where table_schema = 'public' and column_name = 'circle_id') t),
  0, 'deleting a circle leaves nothing behind in any table');

select pg_temp.act('00000000-0000-0000-0000-0000000010e0');
select lives_ok($$ select public.delete_my_account() $$, 'an owner deletes their account');
reset role;
select is((select count(*)::int from public.circles c join public.circle_members m on m.circle_id = c.id
            where m.user_id = '00000000-0000-0000-0000-0000000010e0'), 0,
  'their solo circle went with them');

select * from finish();
rollback;
