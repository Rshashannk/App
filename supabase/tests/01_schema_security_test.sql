-- Structural security guarantees for every public table and function.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select is(
  (select array_agg(c.relname::text order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  null,
  'every table in public has row level security enabled'
);

select is(
  (select array_agg(c.relname::text order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'),
  array['alert_events','alerts','audit_log','checkin_schedules','checkins','circle_members','circles',
        'consents','device_heartbeats','dose_events','invites','notification_outbox','profiles','push_tickets','push_tokens','reminders'],
  'public holds exactly the designed tables'
);

select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'anon'),
  0,
  'anon has no privilege on any public table'
);

select is(
  (select array_agg(distinct privilege_type::text) from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'authenticated'),
  array['SELECT'],
  'authenticated can only SELECT tables; all writes go through RPC functions'
);

select is(
  (select array_agg(c.relname::text order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and has_table_privilege('authenticated', c.oid, 'SELECT')),
  array['alert_events','alerts','audit_log','checkin_schedules','checkins','circle_members','circles',
        'consents','device_heartbeats','dose_events','profiles','push_tokens','reminders'],
  'invites, notification_outbox and push_tickets are not readable by clients at all'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')),
  null,
  'anon cannot execute any public function'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and (not p.prosecdef or p.proconfig is null
           or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))),
  null,
  'every public function is SECURITY DEFINER with a pinned search_path'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  array['alert_deliveries','check_in','claim_alert','create_circle','create_invite','delete_circle','delete_my_account',
        'delete_reminder','export_my_data','heartbeat','leave_circle','record_consent','record_dose','redeem_invite','register_push_token',
        'remove_member','resolve_alert','send_test_alert','set_my_locale','set_reminder_paused','update_checkin_schedule',
        'upsert_reminder'],
  'authenticated can execute exactly the designed RPC functions'
);

select ok(
  not has_function_privilege('authenticated', 'engine.escalation_tick(timestamptz)', 'EXECUTE'),
  'clients cannot run the escalation engine'
);

select ok(
  not has_schema_privilege('authenticated', 'engine', 'USAGE'),
  'clients have no access to the engine schema'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private' and p.prokind = 'f' and not p.prosecdef
      and p.proname in ('is_member','has_role')),
  null,
  'RLS helper functions run as definer so policies do not recurse'
);

select * from finish();
rollback;
