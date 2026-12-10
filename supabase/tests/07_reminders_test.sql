-- Slice 3 (#6): reminder rules, remote management, dose ticks and missed marking.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

-- The engine is global: start from no circles inside this rolled-back transaction.
delete from public.circles;

-- Owner (O), parent device (P, anonymous), backup (B), outsider (X).
insert into auth.users (id, email, aud, role, is_anonymous) values
  ('00000000-0000-0000-0000-00000000070a', 'o7@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000070c', null,              'authenticated', 'authenticated', true),
  ('00000000-0000-0000-0000-00000000070b', 'b7@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000070e', 'x7@example.test', 'authenticated', 'authenticated', false);
insert into public.profiles (user_id, display_name, time_zone) values
  ('00000000-0000-0000-0000-00000000070a', 'Ravi', 'America/New_York'),
  ('00000000-0000-0000-0000-00000000070c', 'Amma', 'Asia/Kolkata'),
  ('00000000-0000-0000-0000-00000000070b', 'Neighbour', 'Asia/Kolkata');
insert into public.circles (id, name, created_by) values
  ('77777777-7777-7777-7777-777777777777', 'Amma', '00000000-0000-0000-0000-00000000070a');
insert into public.circle_members (circle_id, user_id, role) values
  ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-00000000070a', 'owner'),
  ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-00000000070c', 'parent'),
  ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-00000000070b', 'backup');

create function pg_temp.act(p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

-- ---------------------------------------------------------------- occurrences (contract with TS)
select is(
  (select array_agg(o) from app_private.reminder_occurrences(
     '{"version":1,"times":["08:00","20:00"],"repeat":{"type":"daily"},"startDate":"2026-12-01","endDate":null}',
     'Asia/Kolkata', '2026-12-10 00:00+00', '2026-12-11 00:00+00') o),
  array['2026-12-10 02:30+00', '2026-12-10 14:30+00']::timestamptz[],
  'daily times are evaluated in the parent time zone');
select is(
  (select count(*)::int from app_private.reminder_occurrences(
     '{"version":1,"times":["09:00"],"repeat":{"type":"weekdays","days":[1,3,5]},"startDate":"2026-12-01","endDate":null}',
     'UTC', '2026-12-07 00:00+00', '2026-12-14 00:00+00')),
  3, 'weekday rules fire on the listed ISO weekdays only');
select is(
  (select array_agg(o) from app_private.reminder_occurrences(
     '{"version":1,"times":["10:00"],"repeat":{"type":"interval","everyDays":3},"startDate":"2026-12-01","endDate":"2026-12-10"}',
     'UTC', '2026-12-01 00:00+00', '2026-12-31 00:00+00') o),
  array['2026-12-01 10:00+00', '2026-12-04 10:00+00', '2026-12-07 10:00+00', '2026-12-10 10:00+00']::timestamptz[],
  'interval rules count from the start date and stop at the end date');
select is(
  (select array_agg(o) from app_private.reminder_occurrences(
     '{"version":1,"times":["02:30"],"repeat":{"type":"daily"},"startDate":"2026-03-07","endDate":null}',
     'America/New_York', '2026-03-08 00:00+00', '2026-03-09 00:00+00') o),
  array['2026-03-08 07:30+00']::timestamptz[],
  'a time inside the spring-forward gap uses the offset from before the change');
select is(
  (select array_agg(o) from app_private.reminder_occurrences(
     '{"version":1,"times":["01:30"],"repeat":{"type":"daily"},"startDate":"2026-10-31","endDate":null}',
     'America/New_York', '2026-11-01 00:00+00', '2026-11-02 00:00+00') o),
  array['2026-11-01 06:30+00']::timestamptz[],
  'an ambiguous fall-back time resolves to the later instant');
select is(
  (select count(*)::int from app_private.reminder_occurrences(
     '{"version":1,"times":["10:00"],"repeat":{"type":"once"},"startDate":"2026-12-12","endDate":null}',
     'UTC', '2026-12-01 00:00+00', '2026-12-31 00:00+00')),
  1, 'a once rule fires once');

-- ---------------------------------------------------------------- upsert_reminder
select pg_temp.act('00000000-0000-0000-0000-00000000070a');
select throws_ok($$select public.upsert_reminder('77777777-7777-7777-7777-777777777777', gen_random_uuid(), 'medicine', 'BP tablet',
    '{"version":1,"times":["08:00"],"repeat":{"type":"daily"},"startDate":"2026-12-01","endDate":null}', false)$$,
  '22023', 'confirmation_required', 'a medicine reminder needs the name and time confirmed');
select throws_ok($$select public.upsert_reminder('77777777-7777-7777-7777-777777777777', null, 'water', 'Water',
    '{"version":1,"times":["8am"],"repeat":{"type":"daily"},"startDate":"2026-12-01","endDate":null}', false)$$,
  '22023', 'invalid_rule', 'an invalid rule is rejected');
select throws_ok($$select public.upsert_reminder('77777777-7777-7777-7777-777777777777', null, 'water', '   ',
    '{"version":1,"times":["08:00"],"repeat":{"type":"daily"},"startDate":"2026-12-01","endDate":null}', false)$$,
  '22023', 'invalid_title', 'a blank title is rejected');
select isnt(set_config('test.med', public.upsert_reminder('77777777-7777-7777-7777-777777777777', null, 'medicine',
    ' BP tablet ', '{"version":1,"times":["00:00","06:00","12:00","18:00"],"repeat":{"type":"daily"},"startDate":"2026-12-01","endDate":null}',
    true)::text, true), null, 'the owner saves a confirmed medicine reminder remotely');
select isnt(set_config('test.water', public.upsert_reminder('77777777-7777-7777-7777-777777777777', null, 'water',
    'Drink water', '{"version":1,"times":["00:00","06:00","12:00","18:00"],"repeat":{"type":"daily"},"startDate":"2026-12-01","endDate":null}',
    false)::text, true), null, 'the owner saves a water reminder without confirmation');
reset role;

select is((select title from public.reminders where id = current_setting('test.med')::uuid), 'BP tablet',
  'titles are trimmed');
select ok((select confirmed_at is not null and confirmed_by = '00000000-0000-0000-0000-00000000070a'
             from public.reminders where id = current_setting('test.med')::uuid),
  'the confirmation is recorded with who confirmed');
select is((select count(*)::int from public.notification_outbox
            where event_type = 'reminders_changed' and recipient_user_id = '00000000-0000-0000-0000-00000000070c'),
  1, 'the parent phone gets one re-sync push for a burst of edits');
select is((select array_agg(k order by k) from public.notification_outbox, jsonb_object_keys(payload) k
            where event_type = 'reminders_changed'),
  array['circleId', 'type', 'v'], 'the re-sync push carries no reminder text');
select is((select count(*)::int from public.audit_log where entity = 'reminder' and action = 'create'), 2,
  'every reminder change is audited');

select pg_temp.act('00000000-0000-0000-0000-00000000070b');
select throws_ok($$select public.upsert_reminder('77777777-7777-7777-7777-777777777777', null, 'water', 'Water',
    '{"version":1,"times":["08:00"],"repeat":{"type":"daily"},"startDate":"2026-12-01","endDate":null}', false)$$,
  '42501', 'not_allowed', 'a local backup cannot manage reminders');
select is((select count(*)::int from public.reminders), 0, 'a local backup cannot read reminders');
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000070e');
select throws_ok($$select public.set_reminder_paused(current_setting('test.water')::uuid, true)$$,
  'P0002', 'not_found', 'an outsider cannot pause another family''s reminder');
select throws_ok($$select public.delete_reminder(current_setting('test.water')::uuid)$$,
  'P0002', 'not_found', 'an outsider cannot delete another family''s reminder');
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000070c');
select lives_ok($$select public.upsert_reminder('77777777-7777-7777-7777-777777777777', current_setting('test.water')::uuid,
    'water', 'Water, 1 glass', '{"version":1,"times":["00:00","06:00","12:00","18:00"],"repeat":{"type":"daily"},"startDate":"2026-12-01","endDate":null}',
    false)$$, 'the parent can edit their own reminders');
reset role;

-- ---------------------------------------------------------------- record_dose
-- Make the medicine rule older than the window so its past occurrences count.
alter table public.reminders disable trigger reminders_touch;
update public.reminders set created_at = now() - interval '3 days', updated_at = now() - interval '3 days';
alter table public.reminders enable trigger reminders_touch;
select set_config('test.occ', (select min(o)::text from app_private.reminder_occurrences(
  (select rule from public.reminders where id = current_setting('test.med')::uuid), 'Asia/Kolkata',
  now() - interval '26 hours', now() - interval '2 hours') o), true);

select pg_temp.act('00000000-0000-0000-0000-00000000070a');
select throws_ok($$select public.record_dose(current_setting('test.med')::uuid, current_setting('test.occ')::timestamptz,
    gen_random_uuid())$$, 'P0002', 'not_found', 'only the parent ticks a dose');
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000070c');
select throws_ok($$select public.record_dose(current_setting('test.med')::uuid,
    current_setting('test.occ')::timestamptz + interval '7 minutes', gen_random_uuid())$$,
  '22023', 'not_an_occurrence', 'a tick must match a real occurrence of the rule');
select throws_ok($$select public.record_dose(current_setting('test.med')::uuid, now() - interval '30 hours', gen_random_uuid())$$,
  '22023', 'outside_window', 'a tick older than 26 hours is refused');
select isnt(set_config('test.dose', public.record_dose(current_setting('test.med')::uuid,
    current_setting('test.occ')::timestamptz, '99999999-0000-0000-0000-000000000001')::text, true), null,
  'the parent ticks a dose');
select is(public.record_dose(current_setting('test.med')::uuid, current_setting('test.occ')::timestamptz,
    '99999999-0000-0000-0000-000000000001'), current_setting('test.dose')::uuid,
  'an offline retry with the same client id is idempotent');
select is(public.record_dose(current_setting('test.med')::uuid, current_setting('test.occ')::timestamptz,
    '99999999-0000-0000-0000-000000000002'), current_setting('test.dose')::uuid,
  'a second tick of the same dose from another queue entry returns the same row');
reset role;

-- ---------------------------------------------------------------- engine.mark_missed_doses
select is(engine.mark_missed_doses(now()),
  (select count(*)::int - 1 from app_private.reminder_occurrences(
     (select rule from public.reminders where id = current_setting('test.med')::uuid), 'Asia/Kolkata',
     now() - interval '26 hours', now() - interval '2 hours')),
  'every untaken medicine occurrence older than 2 hours is marked missed');
select is((select status::text from public.dose_events where id = current_setting('test.dose')::uuid), 'taken',
  'a ticked dose is never overwritten as missed');
select is((select count(*)::int from public.dose_events where reminder_id = current_setting('test.water')::uuid), 0,
  'non-medicine reminders are not marked missed');
select is(engine.mark_missed_doses(now()), 0, 'running the engine again marks nothing twice');

select set_config('test.missed', (select scheduled_for::text from public.dose_events
  where reminder_id = current_setting('test.med')::uuid and status = 'missed' order by scheduled_for limit 1), true);
select pg_temp.act('00000000-0000-0000-0000-00000000070c');
select lives_ok($$select public.record_dose(current_setting('test.med')::uuid, current_setting('test.missed')::timestamptz,
    gen_random_uuid())$$, 'a late tick is accepted');
reset role;
select is((select status::text from public.dose_events where reminder_id = current_setting('test.med')::uuid
            and scheduled_for = current_setting('test.missed')::timestamptz), 'taken', 'a late tick turns missed into taken');

select pg_temp.act('00000000-0000-0000-0000-00000000070a');
select lives_ok($$select public.delete_reminder(current_setting('test.med')::uuid)$$, 'the owner deletes a reminder');
reset role;
select is((select count(*)::int from public.dose_events where reminder_id = current_setting('test.med')::uuid), 0,
  'deleting a reminder erases its dose history');

select * from finish();
rollback;
