-- Slice 5 (#8): each member picks their own language. The app saves it here so that pushes reach
-- every person in their own language; outbox_claim now hands the dispatcher the recipient's locale.

create function public.set_my_locale(p_locale text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_uid();
begin
  if p_locale is null or p_locale not in ('en', 'hi', 'es', 'te') then
    raise exception 'invalid_locale' using errcode = '22023';
  end if;
  update public.profiles set locale = p_locale where user_id = v_uid;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end $$;

revoke all on function public.set_my_locale(text) from public, anon;
grant execute on function public.set_my_locale(text) to authenticated;

-- Same claim as before, plus the recipient's locale ('en' when they have no profile yet).
drop function public.outbox_claim(int);
create function public.outbox_claim(p_limit int default 100)
returns table (id uuid, recipient_user_id uuid, event_type text, payload jsonb, tokens text[], locale text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select o.id from public.notification_outbox o
     where o.status in ('pending', 'failed', 'sending') and o.next_attempt_at <= now()
     order by o.next_attempt_at
     limit least(greatest(p_limit, 1), 500)
     for update skip locked
  ), claimed as (
    update public.notification_outbox o
       set status = 'sending', attempts = o.attempts + 1, next_attempt_at = now() + interval '5 minutes'
      from due where o.id = due.id
    returning o.id, o.recipient_user_id, o.event_type, o.payload
  )
  select c.id, c.recipient_user_id, c.event_type, c.payload,
         coalesce((select array_agg(t.token order by t.updated_at desc) from public.push_tokens t
                    where t.user_id = c.recipient_user_id and t.status = 'ok'), '{}'),
         coalesce((select p.locale from public.profiles p where p.user_id = c.recipient_user_id), 'en')
    from claimed c;
end $$;

revoke all on function public.outbox_claim(int) from public, anon, authenticated;
grant execute on function public.outbox_claim(int) to service_role;
