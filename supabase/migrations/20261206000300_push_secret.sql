-- The sender (the push Edge Function) answers only callers that know a
-- secret: the database's scheduler. The secret is generated here, kept in
-- private.settings, and copied by hand into the function's PUSH_SECRET.

insert into private.settings (key, value)
values (
  'push_secret',
  replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
)
on conflict (key) do nothing;

-- Wakes the sender up, with the secret. Nothing without its address.
create function private.push_now()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select value from private.settings where key = 'push_url');
  v_secret text := (select value from private.settings where key = 'push_secret');
begin
  if v_url is not null and v_secret is not null then
    perform net.http_post(
      url := v_url,
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
      timeout_milliseconds := 20000
    );
  end if;
end;
$$;

-- Every minute: if something is due, wake the sender up.
create or replace function private.push_tick(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.notifications where sent_at < p_now - interval '30 days';
  delete from private.sent_once where sent_at < p_now - interval '400 days';
  perform private.process_share_checks(p_now);

  if exists (
    select 1 from private.notifications where sent_at is null and created_at + wait <= p_now
  ) then
    perform private.push_now();
  end if;
end;
$$;

-- A test notification leaves at once: the app can no longer call the sender.
create or replace function public.send_test_notification(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subscription uuid;
begin
  select id into v_subscription from public.push_subscriptions
  where endpoint = p_endpoint and user_id = auth.uid();
  if v_subscription is null then
    raise exception 'Notifications are not enabled on this device' using errcode = 'P0002';
  end if;
  insert into private.notifications (user_id, type, subscription_id)
  values (auth.uid(), 'test', v_subscription);
  perform private.push_now();
end;
$$;

revoke all on function private.push_now() from public, anon, authenticated;
