-- Notification settings, written through one function: the member's muted
-- types replace the previous ones (spec §12.4).

revoke insert, update on public.notification_settings from authenticated;
drop policy "members add their settings" on public.notification_settings;
drop policy "members change their settings" on public.notification_settings;

create function public.set_notification_muted(p_muted text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_muted text[];
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.notification_settings (user_id, muted, updated_at)
  values (v_user, coalesce((select array_agg(distinct m order by m) from unnest(p_muted) m), '{}'), now())
  on conflict (user_id) do update set muted = excluded.muted, updated_at = excluded.updated_at
  returning muted into v_muted;
  return v_muted;
end;
$$;

revoke all on function public.set_notification_muted(text[]) from public, anon;
grant execute on function public.set_notification_muted(text[]) to authenticated;
