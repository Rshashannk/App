-- Data integrity rules enforced by the database itself.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', null, 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', null, 'authenticated', 'authenticated');
insert into public.circles (id, name, created_by) values
  ('11111111-1111-1111-1111-111111111111', 'Amma', '00000000-0000-0000-0000-00000000000a');
insert into public.circle_members (circle_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000c', 'parent');

select throws_ok(
  $$insert into public.circle_members (circle_id, user_id, role)
    values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000d', 'parent')$$,
  '23505', null, 'a circle has at most one parent');

select throws_ok(
  $$insert into public.reminders (circle_id, kind, title, rule, created_by)
    values ('11111111-1111-1111-1111-111111111111', 'medicine', 'BP tablet',
      '{"version":1,"times":["21:00"],"repeat":{"type":"daily"},"startDate":"2026-12-07","endDate":null}',
      '00000000-0000-0000-0000-00000000000a')$$,
  '23514', null, 'a medicine reminder cannot be saved without confirmation');

select lives_ok(
  $$insert into public.reminders (circle_id, kind, title, rule, created_by)
    values ('11111111-1111-1111-1111-111111111111', 'water', 'Drink water',
      '{"version":1,"times":["11:00"],"repeat":{"type":"daily"},"startDate":"2026-12-07","endDate":null}',
      '00000000-0000-0000-0000-00000000000a')$$,
  'a non-medicine reminder needs no confirmation');

select throws_ok(
  $$insert into public.reminders (circle_id, kind, title, rule, created_by)
    values ('11111111-1111-1111-1111-111111111111', 'walk', 'Walk',
      '{"version":1,"times":["25:00"],"repeat":{"type":"daily"},"startDate":"2026-12-07","endDate":null}',
      '00000000-0000-0000-0000-00000000000a')$$,
  '23514', null, 'an invalid reminder rule is rejected by the database');

select throws_ok(
  $$insert into public.profiles (user_id, display_name, locale, time_zone)
    values ('00000000-0000-0000-0000-00000000000d', 'X', 'en', 'Mars/Olympus')$$,
  '23514', null, 'an unknown time zone is rejected');

select throws_ok(
  $$insert into public.profiles (user_id, display_name, locale, time_zone)
    values ('00000000-0000-0000-0000-00000000000d', 'X', 'fr', 'Europe/Paris')$$,
  '23514', null, 'an unsupported locale is rejected');

select throws_ok(
  $$insert into public.checkins (circle_id, local_date, checked_at_device, battery, client_id, created_by)
    values ('11111111-1111-1111-1111-111111111111', '2026-12-07', now(), 1.2, gen_random_uuid(),
      '00000000-0000-0000-0000-00000000000c')$$,
  '23514', null, 'battery must be between 0 and 1');

insert into public.checkins (circle_id, local_date, checked_at_device, client_id, created_by)
values ('11111111-1111-1111-1111-111111111111', '2026-12-07', now(), '22222222-2222-2222-2222-222222222222',
        '00000000-0000-0000-0000-00000000000c');
select throws_ok(
  $$insert into public.checkins (circle_id, local_date, checked_at_device, client_id, created_by)
    values ('11111111-1111-1111-1111-111111111111', '2026-12-07', now(), gen_random_uuid(),
      '00000000-0000-0000-0000-00000000000c')$$,
  '23505', null, 'one check-in per circle per local day');

insert into public.alerts (id, circle_id, local_date, kind, state) values
  ('55555555-5555-5555-5555-555555555555', '11111111-1111-1111-1111-111111111111', '2026-12-08', 'missed_checkin', 'scheduled');
insert into public.alert_events (alert_id, from_state, to_state) values
  ('55555555-5555-5555-5555-555555555555', 'scheduled', 'parent_nudged');
insert into public.audit_log (circle_id, actor, action, entity) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'circle.create', 'circles');

select throws_ok($$update public.alert_events set note = 'edited'$$, 'P0001', null, 'alert history cannot be edited');
select throws_ok($$delete from public.alert_events$$, 'P0001', null, 'alert history cannot be deleted directly');
select throws_ok($$update public.audit_log set action = 'x'$$, 'P0001', null, 'audit log cannot be edited');
select throws_ok($$delete from public.audit_log$$, 'P0001', null, 'audit log cannot be deleted directly');

delete from public.circles where id = '11111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.alert_events where alert_id = '55555555-5555-5555-5555-555555555555'), 0, 'deleting a circle erases its alert history (right to erasure)');
select is((select count(*)::int from public.audit_log where circle_id = '11111111-1111-1111-1111-111111111111'), 0, 'deleting a circle erases its audit log');
select is((select count(*)::int from public.checkins where circle_id = '11111111-1111-1111-1111-111111111111'), 0, 'deleting a circle erases its check-ins');

-- RPC stubs exist and refuse politely until their slice implements them.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select throws_ok(
  $$select public.update_checkin_schedule('11111111-1111-1111-1111-111111111111', '10:00', 120, 60, 30)$$,
  '0A000', null, 'unimplemented RPCs raise feature_not_supported');
reset role;

-- The engine itself is tested in 06_escalation_test.sql; here only that it runs with nothing to do.
delete from public.circles;
select is(engine.escalation_tick('2026-12-07 12:00+00'), 0, 'the engine runs and does nothing when there are no circles');

select * from finish();
rollback;
