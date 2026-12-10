-- Slice 6 (#9): the parent phone reports "last seen" and battery, so the family can tell a dead
-- or forgotten phone from a real problem. Only the parent device writes; the circle reads (RLS).

-- Battery moves last with a null default (unknown on simulators and when the OS will not say).
-- PostgREST calls by name, so the order change is invisible to the app.
drop function public.heartbeat(uuid, numeric, text, public.platform);
create function public.heartbeat(p_circle_id uuid, p_app_version text, p_platform public.platform,
                                 p_battery numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
begin
  if not app_private.has_role(p_circle_id, array['parent']::public.member_role[]) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_battery is not null and (p_battery < 0 or p_battery > 1) then
    raise exception 'invalid_battery' using errcode = '22023';
  end if;
  if p_app_version is null or length(p_app_version) not between 1 and 32 then
    raise exception 'invalid_app_version' using errcode = '22023';
  end if;
  insert into public.device_heartbeats (circle_id, user_id, last_seen_at, battery, app_version, platform)
  values (p_circle_id, v_uid, now(), round(p_battery, 2), p_app_version, p_platform)
  on conflict (circle_id, user_id) do update
    set last_seen_at = excluded.last_seen_at, battery = excluded.battery,
        app_version = excluded.app_version, platform = excluded.platform;
end $$;

revoke all on function public.heartbeat(uuid, text, public.platform, numeric) from public, anon;
grant execute on function public.heartbeat(uuid, text, public.platform, numeric) to authenticated;

-- A check-in proves the phone is alive too, even if the separate heartbeat call was lost.
create function app_private.touch_heartbeat_on_checkin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.device_heartbeats
     set last_seen_at = greatest(last_seen_at, now()),
         battery = coalesce(new.battery, battery)
   where circle_id = new.circle_id and user_id = new.created_by;
  return new;
end $$;

create trigger checkins_touch_heartbeat after insert on public.checkins
  for each row execute function app_private.touch_heartbeat_on_checkin();

revoke all on function app_private.touch_heartbeat_on_checkin() from public, anon, authenticated;
