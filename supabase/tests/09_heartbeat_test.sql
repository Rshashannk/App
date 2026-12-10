-- Slice 6 (#9): last seen and battery from the parent phone.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

delete from public.circles;

insert into auth.users (id, email, aud, role, is_anonymous) values
  ('00000000-0000-0000-0000-00000000090a', 'o9@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000090c', null,              'authenticated', 'authenticated', true),
  ('00000000-0000-0000-0000-00000000090b', 'b9@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000090e', 'x9@example.test', 'authenticated', 'authenticated', false);
insert into public.profiles (user_id, display_name, time_zone) values
  ('00000000-0000-0000-0000-00000000090a', 'Ravi', 'America/New_York'),
  ('00000000-0000-0000-0000-00000000090c', 'Amma', 'Asia/Kolkata');
insert into public.circles (id, name, created_by) values
  ('99999999-9999-9999-9999-999999999999', 'Amma', '00000000-0000-0000-0000-00000000090a');
insert into public.circle_members (circle_id, user_id, role) values
  ('99999999-9999-9999-9999-999999999999', '00000000-0000-0000-0000-00000000090a', 'owner'),
  ('99999999-9999-9999-9999-999999999999', '00000000-0000-0000-0000-00000000090c', 'parent'),
  ('99999999-9999-9999-9999-999999999999', '00000000-0000-0000-0000-00000000090b', 'backup');

create function pg_temp.act(p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

select pg_temp.act('00000000-0000-0000-0000-00000000090c');
select lives_ok($$ select public.heartbeat('99999999-9999-9999-9999-999999999999', '1.2.0', 'android', 0.734) $$,
  'the parent phone reports battery and version');
select lives_ok($$ select public.heartbeat('99999999-9999-9999-9999-999999999999', '1.2.0', 'ios', null) $$,
  'battery may be unknown (simulator, permission)');
select throws_ok($$ select public.heartbeat('99999999-9999-9999-9999-999999999999', '1.2.0', 'ios', 1.5) $$,
  '22023', 'invalid_battery', 'battery above 1 is refused');
select throws_ok($$ select public.heartbeat('99999999-9999-9999-9999-999999999999', '', 'ios', 0.5) $$,
  '22023', 'invalid_app_version', 'an empty app version is refused');
select public.heartbeat('99999999-9999-9999-9999-999999999999', '1.2.0', 'android', 0.734);
reset role;

select is((select (battery, app_version, platform::text)::text from public.device_heartbeats
            where user_id = '00000000-0000-0000-0000-00000000090c'),
  '(0.73,1.2.0,android)', 'one row per parent phone, battery rounded to 2 places');

select pg_temp.act('00000000-0000-0000-0000-00000000090a');
select throws_ok($$ select public.heartbeat('99999999-9999-9999-9999-999999999999', '1.0', 'ios', 0.5) $$,
  '42501', 'not_allowed', 'a family phone does not write heartbeats');
select is((select count(*)::int from public.device_heartbeats), 1, 'the family reads the parent''s last seen');
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000090b');
select is((select count(*)::int from public.device_heartbeats), 0, 'a backup contact does not see battery');
reset role;
select pg_temp.act('00000000-0000-0000-0000-00000000090e');
select is((select count(*)::int from public.device_heartbeats), 0, 'an outsider sees nothing');
reset role;

-- A check-in refreshes last seen and battery even without a separate heartbeat.
update public.device_heartbeats set last_seen_at = now() - interval '2 days';
insert into public.checkins (circle_id, local_date, checked_at_device, battery, client_id, created_by)
values ('99999999-9999-9999-9999-999999999999', current_date, now(), 0.15, gen_random_uuid(),
        '00000000-0000-0000-0000-00000000090c');
select ok((select last_seen_at > now() - interval '1 minute' from public.device_heartbeats),
  'a check-in updates last seen');
select is((select battery from public.device_heartbeats), 0.15::numeric, 'and the battery it carried');

select * from finish();
rollback;
