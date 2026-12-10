-- Slice 5 (#8): each member's language, and the recipient locale handed to the push dispatcher.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

delete from public.notification_outbox;

insert into auth.users (id, email, aud, role, is_anonymous) values
  ('00000000-0000-0000-0000-00000000080a', 'o8@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000080c', null,              'authenticated', 'authenticated', true),
  ('00000000-0000-0000-0000-00000000080e', 'x8@example.test', 'authenticated', 'authenticated', false);
insert into public.profiles (user_id, display_name, time_zone) values
  ('00000000-0000-0000-0000-00000000080a', 'Ravi', 'America/New_York'),
  ('00000000-0000-0000-0000-00000000080c', 'Amma', 'Asia/Kolkata');
insert into public.circles (id, name, created_by) values
  ('88888888-8888-8888-8888-888888888888', 'Amma', '00000000-0000-0000-0000-00000000080a');

create function pg_temp.act(p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

select pg_temp.act('00000000-0000-0000-0000-00000000080c');
select lives_ok($$ select public.set_my_locale('te') $$, 'a member sets their own language');
select throws_ok($$ select public.set_my_locale('fr') $$, '22023', 'invalid_locale',
  'only en, hi, es and te are accepted');
select throws_ok($$ select public.set_my_locale(null) $$, '22023', 'invalid_locale',
  'null is not a language');
select pg_temp.act('00000000-0000-0000-0000-00000000080e');
select throws_ok($$ select public.set_my_locale('hi') $$, 'P0002', 'not_found',
  'a user without a profile gets not_found');
reset role;
select pg_temp.act('00000000-0000-0000-0000-00000000080a');
select public.set_my_locale('es');
reset role;

select is((select locale from public.profiles where user_id = '00000000-0000-0000-0000-00000000080c'),
  'te', 'the parent''s choice is saved');
select is((select locale from public.profiles where user_id = '00000000-0000-0000-0000-00000000080a'),
  'es', 'each member keeps their own language');

-- The dispatcher gets each recipient's locale; 'en' for someone with no profile.
insert into public.notification_outbox (circle_id, recipient_user_id, event_type, payload, dedupe_key) values
  ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-00000000080c', 'checkin_nudge', '{"v":1,"type":"checkin_nudge"}', 'l8-1'),
  ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-00000000080e', 'test_alert', '{"v":1,"type":"test_alert"}', 'l8-2');
select is(
  (select array_agg(locale order by recipient_user_id) from public.outbox_claim(500)),
  array['te', 'en'], 'outbox_claim returns the recipient locale');

select ok(not has_function_privilege('authenticated', 'public.outbox_claim(int)', 'execute'),
  'app users still cannot claim the outbox');

select * from finish();
rollback;
