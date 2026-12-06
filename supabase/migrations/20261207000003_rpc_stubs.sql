-- Public RPC functions: the only write path for clients. Signatures are the contract
-- (generated into packages/db-types and mirrored by packages/contracts/src/rpc.ts).
-- Bodies are stubs that raise feature_not_supported until the slice named in each one lands.

create function app_private.not_implemented(p_slice text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception 'not implemented yet (%)', p_slice using errcode = '0A000';
end $$;

create function public.create_circle(p_name text, p_display_name text, p_time_zone text, p_locale text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 1, #4'); return null; end $$;

create function public.create_invite(p_circle_id uuid, p_role public.member_role)
returns text language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 1, #4'); return null; end $$;

create function public.redeem_invite(p_code text, p_display_name text, p_time_zone text, p_locale text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 1, #4'); return null; end $$;

create function public.check_in(p_circle_id uuid, p_client_id uuid, p_checked_at timestamptz,
                                p_mood public.mood, p_battery numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 1, #4'); return null; end $$;

create function public.update_checkin_schedule(p_circle_id uuid, p_remind_at time, p_deadline_minutes int,
                                               p_family_alert_after_minutes int, p_backup_after_minutes int)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 2, #5'); end $$;

create function public.upsert_reminder(p_circle_id uuid, p_reminder_id uuid, p_kind public.reminder_kind,
                                       p_title text, p_rule jsonb, p_confirmed boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 3, #6'); return null; end $$;

create function public.set_reminder_paused(p_reminder_id uuid, p_paused boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 3, #6'); end $$;

create function public.delete_reminder(p_reminder_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 3, #6'); end $$;

create function public.record_dose(p_reminder_id uuid, p_scheduled_for timestamptz, p_client_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 3, #6'); return null; end $$;

create function public.heartbeat(p_circle_id uuid, p_battery numeric, p_app_version text, p_platform public.platform)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 6, #9'); end $$;

create function public.register_push_token(p_token text, p_platform public.platform)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 2, #5'); end $$;

create function public.claim_alert(p_alert_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 2, #5'); end $$;

create function public.resolve_alert(p_alert_id uuid, p_outcome public.alert_outcome)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 2, #5'); end $$;

create function public.send_test_alert(p_circle_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 2, #5'); return null; end $$;

create function public.remove_member(p_circle_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 7, #10'); end $$;

create function public.leave_circle(p_circle_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 7, #10'); end $$;

create function public.delete_circle(p_circle_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 7, #10'); end $$;

create function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin perform app_private.not_implemented('slice 7, #10'); end $$;

-- Only signed-in users may call RPCs; anonymous API keys may not.
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.create_circle(text, text, text, text),
  public.create_invite(uuid, public.member_role),
  public.redeem_invite(text, text, text, text),
  public.check_in(uuid, uuid, timestamptz, public.mood, numeric),
  public.update_checkin_schedule(uuid, time, int, int, int),
  public.upsert_reminder(uuid, uuid, public.reminder_kind, text, jsonb, boolean),
  public.set_reminder_paused(uuid, boolean),
  public.delete_reminder(uuid),
  public.record_dose(uuid, timestamptz, uuid),
  public.heartbeat(uuid, numeric, text, public.platform),
  public.register_push_token(text, public.platform),
  public.claim_alert(uuid),
  public.resolve_alert(uuid, public.alert_outcome),
  public.send_test_alert(uuid),
  public.remove_member(uuid, uuid),
  public.leave_circle(uuid),
  public.delete_circle(uuid),
  public.delete_my_account()
to authenticated;
