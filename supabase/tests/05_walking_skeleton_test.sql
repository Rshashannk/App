-- Slice 1 (#4): create circle, invite code, redeem, check in. Every call runs as `authenticated`
-- with the given user's JWT claims, exactly as the app calls it through PostgREST.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- Owner (O, email), family-to-be (F, email), parent device (P, anonymous),
-- replacement parent device (Q, anonymous), outsider (X, email), guesser (G, anonymous).
insert into auth.users (id, email, aud, role, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test',    'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000000f', 'family@example.test',   'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000000c', null,                    'authenticated', 'authenticated', true),
  ('00000000-0000-0000-0000-0000000000cc', null,                    'authenticated', 'authenticated', true),
  ('00000000-0000-0000-0000-0000000000ee', 'outsider@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-0000000000a9', null,                    'authenticated', 'authenticated', true);
-- Everyone here has already agreed to the privacy notice (consent itself is tested in 10_privacy).
insert into public.consents (user_id, version)
select id, app_private.current_consent_version() from auth.users
 where id::text like '00000000-0000-0000-0000-0000000000%';

create function pg_temp.act(p_uid text, p_anon boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'is_anonymous', p_anon)::text, true);
  set local role authenticated;
end $$;

-- ---------------------------------------------------------------- create_circle
select pg_temp.act('00000000-0000-0000-0000-00000000000c', true);
select throws_ok($$select public.create_circle('Amma', 'Amma', 'Asia/Kolkata', 'te')$$,
  '42501', 'sign_in_required', 'an anonymous user cannot create a circle');
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select throws_ok($$select public.create_circle('Amma', 'Ravi', 'Mars/Olympus', 'en')$$,
  '23514', null, 'an invalid time zone is rejected');
select isnt(set_config('test.circle', public.create_circle('Amma', 'Ravi', 'America/Chicago', 'en')::text, true),
  null, 'the owner creates a circle');
reset role;

select is((select role::text from public.circle_members
            where circle_id = current_setting('test.circle')::uuid
              and user_id = '00000000-0000-0000-0000-00000000000a'), 'owner', 'the creator is the owner');
select is((select count(*)::int from public.checkin_schedules where circle_id = current_setting('test.circle')::uuid),
  1, 'a default check-in schedule is created');
select is((select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  'Ravi', 'the owner profile is saved');
select is((select count(*)::int from public.audit_log
            where circle_id = current_setting('test.circle')::uuid and action = 'create' and entity = 'circle'),
  1, 'circle creation is audited');

-- ---------------------------------------------------------------- create_invite
select pg_temp.act('00000000-0000-0000-0000-0000000000ee');
select throws_ok($$select public.create_invite(current_setting('test.circle')::uuid, 'parent')$$,
  '42501', 'not_allowed', 'an outsider cannot create an invite');
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select throws_ok($$select public.create_invite(current_setting('test.circle')::uuid, 'owner')$$,
  '22023', 'invalid_role', 'nobody can be invited as owner');
select set_config('test.old_code', public.create_invite(current_setting('test.circle')::uuid, 'parent'), true);
select matches(set_config('test.code', public.create_invite(current_setting('test.circle')::uuid, 'parent'), true),
  '^\d{6}$', 'the owner gets a 6-digit parent code');
select set_config('test.family_code', public.create_invite(current_setting('test.circle')::uuid, 'family'), true);
reset role;

select is((select count(*)::int from public.invites
            where circle_id = current_setting('test.circle')::uuid and role = 'parent' and used_at is null),
  1, 'a new parent code revokes the earlier unused one');
select is((select count(*)::int from public.invites
            where code_hash in (current_setting('test.code'), current_setting('test.family_code'))), 0,
  'codes are never stored in plain text');
select is((select expires_at - created_at from public.invites
            where code_hash = encode(extensions.digest(current_setting('test.code'), 'sha256'), 'hex')),
  interval '24 hours', 'codes expire after 24 hours');

-- ---------------------------------------------------------------- redeem_invite
select pg_temp.act('00000000-0000-0000-0000-00000000000c', true);
select is(public.redeem_invite(current_setting('test.old_code'), 'Amma', 'Asia/Kolkata', 'te'), null,
  'a revoked code does not work');
select is(public.redeem_invite(current_setting('test.code'), 'Amma', 'Asia/Kolkata', 'te'),
  current_setting('test.circle')::uuid, 'the parent device redeems the code anonymously');
select throws_ok($$select public.redeem_invite(current_setting('test.family_code'), 'Amma', 'Asia/Kolkata', 'te')$$,
  '42501', 'sign_in_required', 'an anonymous user cannot join as family');
reset role;

select is((select role::text from public.circle_members
            where circle_id = current_setting('test.circle')::uuid
              and user_id = '00000000-0000-0000-0000-00000000000c'), 'parent', 'the redeemer is the parent');
select isnt((select used_at from public.invites
              where code_hash = encode(extensions.digest(current_setting('test.code'), 'sha256'), 'hex')),
  null, 'the code is marked used');

select pg_temp.act('00000000-0000-0000-0000-0000000000cc', true);
select is(public.redeem_invite(current_setting('test.code'), 'Amma', 'Asia/Kolkata', 'te'), null,
  'a used code cannot be redeemed again');
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000000f');
select is(public.redeem_invite(current_setting('test.family_code'), 'Priya', 'America/New_York', 'en'),
  current_setting('test.circle')::uuid, 'a signed-in family member joins with a family code');
reset role;

-- Expiry: a code past its 24 h is refused.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select set_config('test.backup_code', public.create_invite(current_setting('test.circle')::uuid, 'backup'), true);
reset role;
update public.invites set expires_at = now() - interval '1 second'
 where code_hash = encode(extensions.digest(current_setting('test.backup_code'), 'sha256'), 'hex');
select pg_temp.act('00000000-0000-0000-0000-0000000000ee');
select is(public.redeem_invite(current_setting('test.backup_code'), 'Neighbour', 'Asia/Kolkata', 'hi'), null,
  'an expired code is refused');
reset role;

-- Lockout: 5 wrong tries lock the caller, even for a correct code.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select set_config('test.code2', public.create_invite(current_setting('test.circle')::uuid, 'parent'), true);
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000a9', true);
select public.redeem_invite('abc', 'G', 'UTC', 'en');
select public.redeem_invite(lpad(((current_setting('test.code2')::int + 1) % 1000000)::text, 6, '0'), 'G', 'UTC', 'en');
select public.redeem_invite(lpad(((current_setting('test.code2')::int + 2) % 1000000)::text, 6, '0'), 'G', 'UTC', 'en');
select public.redeem_invite(lpad(((current_setting('test.code2')::int + 3) % 1000000)::text, 6, '0'), 'G', 'UTC', 'en');
select public.redeem_invite(lpad(((current_setting('test.code2')::int + 4) % 1000000)::text, 6, '0'), 'G', 'UTC', 'en');
select throws_ok($$select public.redeem_invite(current_setting('test.code2'), 'G', 'UTC', 'en')$$,
  'PT429', 'too_many_attempts', 'after 5 wrong tries the caller is locked out, even with the right code');
reset role;
select is((select count(*)::int from app_private.redeem_failures
            where user_id = '00000000-0000-0000-0000-0000000000a9'), 5, 'failed attempts survive (not rolled back)');

-- ---------------------------------------------------------------- check_in
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$select public.check_in(current_setting('test.circle')::uuid, gen_random_uuid(), now(), null, null)$$,
  '42501', 'not_allowed', 'only the parent can check in');
reset role;

select pg_temp.act('00000000-0000-0000-0000-00000000000c', true);
select set_config('test.checkin', public.check_in(current_setting('test.circle')::uuid,
  '33333333-3333-3333-3333-333333333333', now(), 'good', 0.42)::text, true);
select is(public.check_in(current_setting('test.circle')::uuid,
  '33333333-3333-3333-3333-333333333333', now(), 'good', 0.42), current_setting('test.checkin')::uuid,
  'a retry with the same client_id returns the same check-in');
select is(public.check_in(current_setting('test.circle')::uuid, gen_random_uuid(), now(), 'okay', null),
  current_setting('test.checkin')::uuid, 'a second tap the same day returns the first check-in');
reset role;

select is((select count(*)::int from public.checkins where circle_id = current_setting('test.circle')::uuid),
  1, 'exactly one check-in is stored');
select is((select local_date from public.checkins where id = current_setting('test.checkin')::uuid),
  (now() at time zone 'Asia/Kolkata')::date, 'the local day is the parent''s day in their time zone');

-- The family reads it through RLS (the feed).
select pg_temp.act('00000000-0000-0000-0000-00000000000f');
select is((select battery from public.checkins where circle_id = current_setting('test.circle')::uuid),
  0.42::numeric(3,2), 'family sees today''s check-in in the feed');
reset role;

-- A replacement parent device takes over; the old device loses access.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select set_config('test.code3', public.create_invite(current_setting('test.circle')::uuid, 'parent'), true);
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000cc', true);
select is(public.redeem_invite(current_setting('test.code3'), 'Amma', 'Asia/Kolkata', 'te'),
  current_setting('test.circle')::uuid, 'a new parent code works on a replacement phone');
reset role;
select pg_temp.act('00000000-0000-0000-0000-00000000000c', true);
select throws_ok(
  $$select public.check_in(current_setting('test.circle')::uuid, gen_random_uuid(), now(), null, null)$$,
  '42501', 'not_allowed', 'the replaced parent device can no longer check in');
reset role;

-- Device clock bounds: a clock 10 days behind cannot back-fill an old day.
delete from public.checkins where circle_id = current_setting('test.circle')::uuid;
select pg_temp.act('00000000-0000-0000-0000-0000000000cc', true);
select set_config('test.backfill', public.check_in(current_setting('test.circle')::uuid, gen_random_uuid(),
  now() - interval '10 days', null, null)::text, true);
reset role;
select is((select local_date from public.checkins where id = current_setting('test.backfill')::uuid),
  ((now() - interval '26 hours') at time zone 'Asia/Kolkata')::date,
  'a wrong device clock is clamped to at most 26 hours back');

select * from finish();
rollback;
