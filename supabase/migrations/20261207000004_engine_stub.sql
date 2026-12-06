-- Escalation engine entry point (implemented in slice 2, #5). Runs under pg_cron as the
-- database owner; takes `p_now` so tests can drive it with a frozen clock.
create function engine.escalation_tick(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
begin
  -- Stub: processes nothing until slice 2.
  return 0;
end $$;

revoke all on function engine.escalation_tick(timestamptz) from public, anon, authenticated;
