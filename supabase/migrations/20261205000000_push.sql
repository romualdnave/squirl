-- Push notifications (spec §12.5), first part: the devices of each member,
-- the notification types they muted, an outbox of notifications to send, and
-- the sender's key pair. The sender is the Edge Function `push`: pg_cron calls
-- it every minute through pg_net, once its URL is configured (only on the
-- hosted project; a local stack never sends anything).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-------------------------------------------------------------------------------
-- Devices and settings
-------------------------------------------------------------------------------

-- One row per device (browser) that accepted notifications, for the account
-- signed in on it.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  -- A short description of the device, such as "Android · Chrome".
  device text check (char_length(device) <= 80),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
revoke insert, update on public.push_subscriptions from authenticated;

create policy "members read their devices" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "members remove their devices" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Saves this device for the signed-in account. A device belongs to one
-- account at a time: whoever signed in last on it receives its notifications.
create function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_device text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (v_user, p_endpoint, p_p256dh, p_auth, nullif(trim(p_device), ''))
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        device = excluded.device,
        -- Same account: still the same device, enabled on the same day.
        created_at = case when public.push_subscriptions.user_id = excluded.user_id
                          then public.push_subscriptions.created_at else now() end
  returning id into v_id;
  return v_id;
end;
$$;

-- The notification types a member turned off, for all their devices.
create table public.notification_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  muted text[] not null default '{}' check (
    muted <@ array['member_joined', 'operation', 'month_prepared', 'income', 'share', 'share_paid', 'month_closed']
  ),
  updated_at timestamptz not null default now()
);

alter table public.notification_settings enable row level security;
revoke all on public.notification_settings from anon;
revoke update on public.notification_settings from authenticated;
grant update (muted, updated_at) on public.notification_settings to authenticated;

create policy "members read their settings" on public.notification_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "members add their settings" on public.notification_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "members change their settings" on public.notification_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-------------------------------------------------------------------------------
-- Outbox
-------------------------------------------------------------------------------

-- Notifications to send, one row per recipient and event. The sender writes
-- the text, in the recipient's language, from `type` and `data`.
create table private.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  -- The month it is about, if any.
  month date,
  data jsonb not null default '{}',
  -- Notifications with the same group key leave together, `wait` after the
  -- latest of them (several entries in a row become one notification).
  group_key text,
  wait interval not null default '0 seconds',
  -- Only to this device (the test notification); otherwise to all of them.
  subscription_id uuid references public.push_subscriptions (id) on delete cascade,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notifications_pending_idx on private.notifications (user_id) where sent_at is null;

-- The setting that turns a type off (spec §12.4); null: always sent.
create function private.notification_topic(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_type = 'N1' then 'member_joined'
    when p_type = 'N2' then 'month_closed'
    when p_type = 'N3' then 'operation'
    when p_type = 'N4' then 'month_prepared'
    when p_type in ('N5', 'N8') then 'income'
    when p_type in ('N6', 'N6+', 'R6', 'N9', 'N10') then 'share'
    when p_type = 'N7' then 'share_paid'
  end
$$;

-- Sends a test notification to the caller's device.
create function public.send_test_notification(p_endpoint text)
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
end;
$$;

-------------------------------------------------------------------------------
-- The sender's side (service role only)
-------------------------------------------------------------------------------

-- The VAPID key pair, generated once by the sender. The private key never
-- leaves the database and the Edge Function.
create table private.push_keys (
  id boolean primary key default true check (id),
  public_key text not null,
  private_key jsonb not null,
  created_at timestamptz not null default now()
);

-- The public key a browser subscribes with; null until the sender has run.
create function public.push_public_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public_key from private.push_keys
$$;

create function public.push_keys()
returns table (public_key text, private_key jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select public_key, private_key from private.push_keys
$$;

-- Keeps the first key pair ever stored, so two senders racing agree.
create function public.store_push_keys(p_public_key text, p_private_key jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.push_keys (public_key, private_key)
  values (p_public_key, p_private_key)
  on conflict (id) do nothing;
$$;

-- What a notification says, from what is known when it leaves.
create function private.notification_data(p_notification private.notifications)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select p_notification.data
$$;

-- Takes the notifications due now, marks them sent and returns them by
-- recipient and device target, with the recipient's language and devices.
-- Notifications of a type the recipient muted, or for a recipient without a
-- device, are dropped.
create function public.push_claim(p_now timestamptz default now())
returns table (user_id uuid, lang text, subscriptions jsonb, notifications jsonb)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    update private.notifications n
    set sent_at = p_now
    where n.id in (
      select c.id from private.notifications c
      where c.sent_at is null
        and c.created_at + c.wait <= p_now
        and (
          c.group_key is null
          or not exists (
            select 1 from private.notifications o
            where o.sent_at is null
              and o.user_id = c.user_id
              and o.group_key = c.group_key
              and o.created_at + o.wait > p_now
          )
        )
      for update skip locked
    )
    returning n.*
  ),
  kept as (
    select d.*
    from due d
    left join public.notification_settings s on s.user_id = d.user_id
    where private.notification_topic(d.type) is null
       or not coalesce(private.notification_topic(d.type) = any (s.muted), false)
  )
  select
    k.user_id,
    coalesce(nullif(u.raw_user_meta_data ->> 'locale', ''), 'fr'),
    (
      select jsonb_agg(jsonb_build_object('id', ps.id, 'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth))
      from public.push_subscriptions ps
      where ps.user_id = k.user_id
        and (k.subscription_id is null or ps.id = k.subscription_id)
    ),
    jsonb_agg(
      jsonb_build_object(
        'id', k.id,
        'type', k.type,
        'month', k.month,
        'data', private.notification_data(k::private.notifications),
        'createdAt', k.created_at
      )
      order by k.created_at, k.id
    )
  from kept k
  join auth.users u on u.id = k.user_id
  group by k.user_id, k.subscription_id, u.raw_user_meta_data
  having exists (
    select 1 from public.push_subscriptions ps
    where ps.user_id = k.user_id and (k.subscription_id is null or ps.id = k.subscription_id)
  );
end;
$$;

-- Removes devices whose subscription expired (the push service said so).
create function public.push_forget(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where id = any (p_ids);
$$;

revoke all on function
  public.save_push_subscription(text, text, text, text),
  public.send_test_notification(text),
  public.push_public_key(),
  public.push_keys(),
  public.store_push_keys(text, jsonb),
  public.push_claim(timestamptz),
  public.push_forget(uuid[])
from public, anon, authenticated;

grant execute on function
  public.save_push_subscription(text, text, text, text),
  public.send_test_notification(text),
  public.push_public_key()
to authenticated;

grant execute on function
  public.push_keys(),
  public.store_push_keys(text, jsonb),
  public.push_claim(timestamptz),
  public.push_forget(uuid[])
to service_role;

revoke all on function private.notification_data(private.notifications) from public, authenticated;

-------------------------------------------------------------------------------
-- Scheduling
-------------------------------------------------------------------------------

-- Where the sender lives, e.g. https://<project>.supabase.co/functions/v1/push.
-- Set by hand on the hosted project only.
create table private.settings (
  key text primary key,
  value text not null
);

-- Every minute: if something is due, wake the sender up. Sent notifications
-- are kept a month, for checking what went out.
create function private.push_tick(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select value from private.settings where key = 'push_url');
begin
  delete from private.notifications where sent_at < p_now - interval '30 days';

  if v_url is not null and exists (
    select 1 from private.notifications where sent_at is null and created_at + wait <= p_now
  ) then
    perform net.http_post(
      url := v_url,
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 20000
    );
  end if;
end;
$$;

revoke all on function private.push_tick(timestamptz) from public, authenticated;

select cron.schedule('squirl-push', '* * * * *', 'select private.push_tick()');
