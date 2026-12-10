-- pg_cron -> Edge Functions with Supabase's secret API keys.
-- Supabase is retiring the JWT-based service_role key (end of 2026). The new secret key
-- (`sb_secret_...`) is not a JWT, so it travels on the `apikey` header, and dispatch-push and
-- check-receipts now run with verify_jwt = false and check the key themselves
-- (supabase/functions/_shared/auth.ts). Vault secret `secret_key` is preferred; the legacy
-- `service_role_key` still works, and is also sent as a Bearer token, until it is removed.
create or replace function app_private.invoke_edge_function(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_key text;
  v_headers jsonb;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'secret_key';
  if v_key is null then
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
  end if;
  if v_url is null or v_key is null then
    return;
  end if;
  v_headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_key);
  if v_key like 'eyJ%' then
    v_headers := v_headers || jsonb_build_object('Authorization', 'Bearer ' || v_key);
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/' || p_name,
    headers := v_headers,
    body := '{}'::jsonb,
    timeout_milliseconds := 10000);
end $$;
revoke all on function app_private.invoke_edge_function(text) from public;
