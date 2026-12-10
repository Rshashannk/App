-- pg_cron -> Edge Function calls: which key goes on which header (20261215000001_edge_secret_key).
-- net.http_post only queues the request inside this transaction, so the headers can be read back
-- from net.http_request_queue and nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create temporary table sent as select max(id) as last_id from net.http_request_queue;
create function pg_temp.last_headers() returns jsonb language sql as $$
  select headers from net.http_request_queue where id > (select coalesce(last_id, 0) from sent)
   order by id desc limit 1
$$;

-- No Vault secrets: nothing is sent (local development, CI).
delete from vault.secrets where name in ('project_url', 'service_role_key', 'secret_key');
select app_private.invoke_edge_function('dispatch-push');
select is(pg_temp.last_headers(), null, 'without Vault secrets nothing is queued');

select vault.create_secret('https://example.test', 'project_url');

-- Legacy only: the JWT goes on apikey and as a Bearer token, as before.
select vault.create_secret('eyJlegacy.jwt.value', 'service_role_key');
select app_private.invoke_edge_function('dispatch-push');
select is(pg_temp.last_headers() ->> 'apikey', 'eyJlegacy.jwt.value', 'legacy key is sent on apikey');
select is(pg_temp.last_headers() ->> 'Authorization', 'Bearer eyJlegacy.jwt.value',
          'legacy key is also sent as a Bearer token');

-- A secret key wins over the legacy one, and is never sent as a Bearer token (it is not a JWT).
select vault.create_secret('sb_secret_test_value', 'secret_key');
select app_private.invoke_edge_function('check-receipts');
select is(pg_temp.last_headers() ->> 'apikey', 'sb_secret_test_value', 'secret key is preferred');
select ok(not (pg_temp.last_headers() ? 'Authorization'), 'secret key is not sent as a Bearer token');
select is((select url from net.http_request_queue order by id desc limit 1),
          'https://example.test/functions/v1/check-receipts', 'calls the named function');

select * from finish();
rollback;
